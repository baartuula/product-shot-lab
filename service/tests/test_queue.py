"""A worker can die or stall at any point: no job is lost, none is done twice."""
import os
import shutil
import signal
import subprocess
import sys
import time

import pytest
import redis
from fastapi.testclient import TestClient
from PIL import Image

from app.config import SERVICE, Settings
from app.main import create_app
from app.store import GROUP, STREAM, BudgetExceeded, LeaseLost, Store
from app.worker import Worker

from .conftest import PICTURES


@pytest.fixture
def settings(tmp_path):
    """The real pictures as thumbnails: these tests are about the queue, and the server that runs them is small."""
    small = tmp_path / "fixtures"
    (small / "pictures").mkdir(parents=True)
    shutil.copy(SERVICE / "fixtures/manifest.json", small)
    for f in PICTURES.iterdir():
        im = Image.open(f)
        im.draft("RGB", (180, 180))
        im.thumbnail((64, 64))
        im.save(small / "pictures" / f.name)
    return Settings(data_dir=tmp_path, fixtures_dir=small)


@pytest.fixture(autouse=True)
def small_views(monkeypatch):
    monkeypatch.setattr("app.images.VIEW_SIDE", 64)


@pytest.fixture
def add(api, settings):
    def add(product="tea-box"):
        photo = (settings.fixtures_dir / "pictures" / f"{product}-input.jpg").read_bytes()
        return api.post("/jobs", files={"photo": photo}, data={"scene": "Stone."})
    return add


def expire(store):
    """As if the owner of every unfinished job had been silent for an hour."""
    ids = [m["message_id"] for m in store.r.xpending_range(STREAM, GROUP, "-", "+", 10)]
    store.r.xclaim(STREAM, GROUP, "dead", 0, ids, idle=3_600_000, justid=True)


class Crash(BaseException):
    """Like kill -9: nothing in the worker catches it."""


def crash_on(monkeypatch, target, name, call):
    real, count = getattr(target, name), [0]

    def step(*a, **kw):
        count[0] += 1
        if count[0] == call:
            raise Crash
        return real(*a, **kw)
    monkeypatch.setattr(target, name, step)
    return count


def test_two_workers_never_get_the_same_job(add, store):
    ids = {add().json()["id"] for _ in range(3)}
    assert {store.claim(f"w{i}", 1).job_id for i in range(3)} == ids
    assert store.claim("w4", 1) is None


@pytest.mark.parametrize("save", range(1, 10))
def test_crash_at_every_save(monkeypatch, add, api, store, settings, worker, save):
    """The dutch oven has three attempts with three saves each."""
    job_id = add("dutch-oven").json()["id"]
    crash_on(monkeypatch, store, "save_attempt", save)
    with pytest.raises(Crash):
        worker.once()
    other = Worker(store, settings, "w2")
    assert not other.once(1)  # the lease still holds
    expire(store)
    generated = crash_on(monkeypatch, other.dry.generator, "generate", 0)
    assert other.once(1)
    job = api.get(f"/jobs/{job_id}").json()
    assert (job["status"], job["attempts"], job["deliveries"]) == ("done", 3, 2)
    assert generated[0] == 3 - save // 3  # pictures that were already saved are not made again
    assert len(api.get("/log.json").json()) == 3
    assert store.r.xlen(STREAM) == 0


def test_crash_before_finish(monkeypatch, add, store, settings, worker):
    add()
    crash_on(monkeypatch, store, "finish", 1)
    with pytest.raises(Crash):
        worker.once()
    expire(store)
    other = Worker(store, settings, "w2")
    generated = crash_on(monkeypatch, other.dry.generator, "generate", 0)
    assert other.once(1) and generated[0] == 0
    assert store.r.xlen(STREAM) == 0


def test_a_stalled_worker_cannot_write(add, store, settings):
    job_id = add().json()["id"]
    old = store.claim("w1", 1)
    expire(store)
    new = store.claim("w2", 1)
    assert new.job_id == job_id
    for write in (lambda: store.save_attempt(old, 1, {}), lambda: store.finish(old, "done"), lambda: store.heartbeat(old)):
        with pytest.raises(LeaseLost):
            write()
    store.finish(new, "done", "pass")
    assert store.job(job_id)["status"] == "done"


def test_heartbeat_keeps_the_job(add, store):
    add()
    lease = store.claim("w1", 1)
    expire(store)
    store.heartbeat(lease)
    assert store.claim("w2", 1) is None


def test_job_that_kills_workers_is_given_up(monkeypatch, add, store, settings, worker):
    job_id = add().json()["id"]
    monkeypatch.setattr(worker.dry.generator, "generate", lambda _: 1 / 0)
    for _ in range(settings.max_deliveries):
        assert worker.once(1)
        expire(store)
    assert not worker.once(1)
    assert store.job(job_id)["status"] == "failed" and "given up" in store.job(job_id)["error"]
    assert store.r.xlen(STREAM) == 0


def test_budget(store):
    store.reserve("a", 1, 12, 20, 24)
    store.reserve("a", 1, 12, 20, 24)  # the same attempt again: counted once
    with pytest.raises(BudgetExceeded, match="service"):
        store.reserve("b", 1, 12, 20, 24)
    store.settle("a", 1, 5)
    store.reserve("b", 1, 12, 20, 24)
    with pytest.raises(BudgetExceeded, match="job"):
        store.reserve("a", 2, 12, 100, 16)
    store.reserve("a", 2, 12, 100, 17)


def test_killed_worker_with_real_redis(tmp_path, settings):
    """Real Redis, real processes, a real kill -9. The Docker smoke test does the same with containers."""
    binary = os.environ.get("REDIS_SERVER") or shutil.which("redis-server")
    if not binary:
        pytest.skip("redis-server is not installed; set REDIS_SERVER to its path")
    sock = str(tmp_path / "r.sock")
    env = {**os.environ, "REDIS_URL": f"unix://{sock}", "DATA_DIR": str(tmp_path), "FIXTURES_DIR": str(settings.fixtures_dir), "LEASE_SECONDS": "1.5", "DRY_RUN_STEP_SECONDS": "0.4"}
    procs = [subprocess.Popen([binary, "--port", "0", "--unixsocket", sock, "--save", "", "--dir", str(tmp_path)], stdout=subprocess.DEVNULL)]

    def start_worker():
        procs.append(subprocess.Popen([sys.executable, "-m", "app.worker"], cwd=SERVICE, env=env))
        return procs[-1]

    def until(ready, seconds=90):
        end = time.monotonic() + seconds
        while not ready():
            assert time.monotonic() < end, "timeout"
            time.sleep(0.05)
    try:
        until(lambda: os.path.exists(sock))
        store = Store(redis.Redis(unix_socket_path=sock, decode_responses=True), 1.5)
        with TestClient(create_app(settings, store)) as api:
            def add(product):
                return api.post("/jobs", files={"photo": (settings.fixtures_dir / "pictures" / f"{product}-input.jpg").read_bytes()}, data={"scene": "Stone."}).json()["id"]
            killed = start_worker()
            first = add("dutch-oven")  # about 2.5 s of work, longer than the lease, so heartbeats matter too
            until(lambda: store.attempts(first))
            killed.send_signal(signal.SIGKILL)
            killed.wait()
            assert store.job(first)["status"] == "running"
            others = [add("pitchers"), add("tea-box")]
            start_worker(), start_worker()
            until(lambda: all(store.job(j)["status"] == "done" for j in (first, *others)))
            assert [store.job(j)["deliveries"] for j in (first, *others)] == [2, 1, 1]
            rows = [(r["job_id"], r["attempt"]) for r in api.get("/log.json").json()]
            assert len(rows) == len(set(rows)) == 6
            assert store.r.xlen(STREAM) == 0
    finally:
        for p in reversed(procs):
            p.kill()
            p.wait()
