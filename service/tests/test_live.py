"""The paid clients against a fake server in memory. Nothing here proves that the real services accept these requests."""
import base64
import csv
import io
import json

import anthropic
import httpx
import httpx2
import pytest
from PIL import Image
from pydantic import SecretStr

from app import images
from app.comfy import Client, Unknown
from app.generators import ComfyCloud, GenerationFailed, Task
from app.models import Defect, Verdict
from app.pipeline import Pipeline
from app.qa import ClaudeQa, RecordedQa, consistent
from app.worker import live_pipeline

from .conftest import png
from .test_queue import Crash, expire

KEY = "comfy-test-key"


class FakeComfy:
    """Creates one job per Idempotency-Key, as the real server promises."""

    def __init__(self):
        self.jobs, self.submits, self.storage_headers, self.cancelled = {}, [], [], False
        self.lose_answers, self.refuse, self.status, self.metrics = 0, False, "succeeded", {"execution_ms": 18000}

    def __call__(self, r: httpx.Request):
        if r.url.host == "storage.test":
            self.storage_headers.append(r.headers)
            return httpx.Response(200, content=png())
        assert KEY in r.headers.get("Authorization", "") + r.headers.get("X-API-Key", "")
        path = r.url.path
        if path == "/api/v2/assets":
            return httpx.Response(200, json={"id": "photo-1"})
        if path == "/api/v2/jobs":
            self.submits.append(r.headers["Idempotency-Key"])
            if self.refuse:
                return httpx.Response(400, json={"error": {"code": "bad", "message": f"no, {KEY}"}})
            job = self.jobs.setdefault(r.headers["Idempotency-Key"], {"id": f"job-{len(self.jobs)}", "body": r.content.decode()})
            if self.lose_answers:
                self.lose_answers -= 1
                raise httpx.ReadTimeout("lost")
            return httpx.Response(200, json={"id": job["id"]})
        if path == "/api/jobs":
            return httpx.Response(200, json={"jobs": [{"id": j["id"]} for j in self.jobs.values()]})
        if path.startswith("/api/jobs/"):
            return httpx.Response(200, text=next(j["body"] for j in self.jobs.values() if path.endswith(j["id"])))
        if path.endswith("/cancel"):
            self.cancelled, self.status = True, "canceled"
            return httpx.Response(200, json={})
        if path.startswith("/api/v2/jobs/"):
            return httpx.Response(200, json={"status": self.status, "metrics": self.metrics, "outputs": [{"node_id": "11", "id": "out"}]})
        return httpx.Response(302, headers={"Location": "https://storage.test/signed"})


@pytest.fixture
def comfy(store, settings):
    server, clock = FakeComfy(), [1000.0]
    settings.live_credit_limit = 30

    def sleep(seconds):
        clock[0] += seconds
    client = Client("https://comfy.test", KEY, sleep=sleep, transport=httpx.MockTransport(server))
    return server, ComfyCloud(client, store, settings, now=lambda: clock[0], sleep=sleep)


def task(progress=None, saved=None, attempt=1):
    return Task("job", attempt, 4101, "Stone worktop.", png(), "x", progress or {}, (saved if saved is not None else []).append)


def test_picture_and_cost(comfy, store):
    server, g = comfy
    p = g.generate(task())
    assert p.estimated_credits == round(18 * 0.274 * 1.1, 3)
    assert store.r.hgetall("psl:budget") == {"job:1": str(p.estimated_credits)}
    graph = json.loads(server.jobs[server.submits[0]]["body"])["workflow"]
    assert graph["9"]["inputs"]["seed"] == 4101 and "Stone worktop." in graph["6"]["inputs"]["text"]
    for node in graph.values():
        assert all(v[0] in graph for v in node["inputs"].values() if isinstance(v, list))
    assert not any(KEY in str(h) for h in server.storage_headers)


def test_lost_answer_is_paid_once(comfy):
    server, g = comfy
    server.lose_answers = 1
    g.generate(task())
    assert len(server.submits) == 2 and len(server.jobs) == 1


def test_worker_dies_after_sending(comfy):
    """The job was accepted, the worker died before it could write that down."""
    server, g = comfy
    saved = []
    server.lose_answers = 99
    with pytest.raises(Unknown):
        g.generate(task(saved=saved))
    server.lose_answers = 0
    server.submits.clear()
    g.generate(task(saved[-1]))
    assert server.submits == [] and len(server.jobs) == 1  # found by its tag, not sent again


def test_old_request_is_not_sent_again(comfy):
    server, g = comfy
    saved = []
    server.lose_answers = 99
    with pytest.raises(Unknown):
        g.generate(task(saved=saved))
    server.jobs.clear()
    server.submits.clear()
    g.sleep(24 * 3600)
    with pytest.raises(GenerationFailed, match="expired"):
        g.generate(task(saved[-1]))
    assert server.submits == []


def test_refused_job_costs_nothing_and_hides_the_key(comfy, store):
    server, g = comfy
    server.refuse = True
    with pytest.raises(GenerationFailed) as e:
        g.generate(task())
    assert KEY not in str(e.value) and store.r.hgetall("psl:budget") == {"job:1": "0"}


def test_credit_limit_stops_before_sending(comfy, settings):
    server, g = comfy
    settings.live_credit_limit = 11
    with pytest.raises(GenerationFailed, match="credit limit"):
        g.generate(task())
    assert server.submits == []


def test_long_job_is_cancelled_and_keeps_its_reserve(comfy, store):
    server, g = comfy
    server.status, server.metrics = "running", {}
    with pytest.raises(GenerationFailed, match="canceled"):
        g.generate(task())
    assert server.cancelled and store.r.hgetall("psl:budget") == {"job:1": "12.0"}


# ----- the vision model -----

def claude(answer, stop="end_turn", seen=None):
    def handler(r: httpx2.Request):
        if seen is not None:
            seen.append(json.loads(r.content))
        return httpx2.Response(200, json={
            "id": "msg", "type": "message", "role": "assistant", "model": "claude-opus-5-6", "stop_reason": stop, "stop_sequence": None,
            "content": [{"type": "text", "text": answer}] if answer else [], "usage": {"input_tokens": 10000, "output_tokens": 500}})
    return ClaudeQa(anthropic.Anthropic(api_key="test", http_client=httpx2.Client(transport=httpx2.MockTransport(handler))), "claude-opus-5-6")


def answer(status, *severities):
    return Verdict(status=status, reason="r", defects=[Defect(kind="print", severity=s, where="top_left", description="d") for s in severities])


def test_qa_request():
    seen = []
    got = claude(answer("reject", "major").model_dump_json(), seen=seen).check(png(), png((800, 600)), "Stone.")
    assert got.verdict.status == "reject" and got.cost_usd == 0.05
    blocks = seen[0]["messages"][0]["content"]
    pictures = [base64.b64decode(b["source"]["data"]) for b in blocks if b["type"] == "image"]
    assert len(pictures) == 5  # the original and four quarters
    assert all(max(Image.open(io.BytesIO(p)).size) == images.VIEW_SIDE for p in pictures[1:])
    assert seen[0]["output_config"]["format"]["type"] == "json_schema" and seen[0]["output_config"]["effort"] == "medium"


@pytest.mark.parametrize("text, stop", [("", "refusal"), ("", "schema_enforcement_failed"), ('{"status": "pa', "max_tokens"), ('{"status": "ok"}', "end_turn")])
def test_no_verdict_is_never_a_pass(text, stop):
    assert claude(text, stop).check(png(), png(), "Stone.").verdict.status == "review"


@pytest.mark.parametrize("given, wanted", [
    (answer("pass"), "pass"), (answer("pass", "minor"), "review"), (answer("reject", "major"), "reject"),
    (answer("reject", "minor"), "review"), (answer("review", "major"), "review")])
def test_status_follows_defects(given, wanted):
    assert consistent(given).status == wanted


def test_mock_is_deterministic():
    qa = RecordedQa({})
    assert qa.check(png(), png(), "a") == qa.check(png(), png(), "b")


def test_quarters_cover_the_picture():
    q = images.quarters(Image.new("RGB", (1000, 400)))
    assert list(q) == list(images.WHERE) and {im.size for im in q.values()} == {(1536, 614)}


def test_live_needs_everything(store, settings):
    assert live_pipeline(store, settings) is None
    full = {"live_enabled": True, "live_credit_limit": 10, "comfy_cloud_api_key": SecretStr("a"), "anthropic_api_key": SecretStr("b")}
    assert live_pipeline(store, settings.model_copy(update=full)) is not None
    for name in full:
        assert live_pipeline(store, settings.model_copy(update={**full, name: getattr(settings, name)})) is None


# ----- paid jobs from the API to the log -----

class FakeClaude:
    """Answers with the given steps, one per call: a verdict, an HTTP status, or an exception. The last step repeats."""

    def __init__(self, *steps):
        self.steps, self.calls = steps, 0

    def __call__(self, r):
        step = self.steps[min(self.calls, len(self.steps) - 1)]
        self.calls += 1
        if isinstance(step, int):
            return httpx2.Response(step, json={"type": "error", "error": {"type": "e", "message": "m"}})
        if isinstance(step, type):
            raise step("fake")
        return httpx2.Response(200, json={
            "id": "msg", "type": "message", "role": "assistant", "model": "claude-opus-5-6", "stop_reason": "end_turn", "stop_sequence": None,
            "content": [{"type": "text", "text": step.model_dump_json()}], "usage": {"input_tokens": 10000, "output_tokens": 500}})


@pytest.fixture
def paid(monkeypatch, comfy, api, add, worker, store, settings):
    monkeypatch.setattr(images, "VIEW_SIDE", 64)
    settings.live_enabled, settings.live_credit_limit = True, 100
    server, generator = comfy

    def run(*steps, deliveries=1):
        """Returns the job, its report, its log rows as JSON and as CSV, and the fake vision model."""
        model = FakeClaude(*steps)
        client = anthropic.Anthropic(api_key="test", http_client=httpx2.Client(transport=httpx2.MockTransport(model)))
        worker.live = Pipeline(store, settings, generator, ClaudeQa(client, settings.qa_model))
        job_id = add(png(), dry_run="false").json()["id"]
        for i in range(deliveries):
            if i:
                expire(store)
            try:
                worker.once(1)
            except Crash:
                pass
        report = api.get(f"/jobs/{job_id}/report").json()
        rows = api.get("/log.json").json()
        assert rows == [{k: v for k, v in a.items() if k != "verdict"} for a in report["attempts"]]
        return report["job"], report, rows, list(csv.DictReader(io.StringIO(api.get("/log.csv").text))), model
    return run


COST = round(18 * 0.274 * 1.1, 3)


def test_paid_job(paid):
    job, report, rows, _, model = paid(answer("reject", "major"), answer("pass"))
    assert (job["status"], job["qa_status"], job["attempts"], model.calls) == ("done", "pass", 2, 2)
    assert (report["spent_credits"], report["qa_cost_usd"]) == (2 * COST, 0.1)
    assert (report["cost_incomplete"], report["reserved_credits"], report["qa_reserved_usd"]) == (False, 0, 0)


@pytest.mark.parametrize("metrics, spent, reserved, qa", [({"execution_ms": 18000}, COST, 0, None), (None, None, 12, "review")])
def test_failed_paid_attempt_is_in_the_log(comfy, paid, metrics, spent, reserved, qa):
    comfy[0].status, comfy[0].metrics = "failed", metrics
    job, report, rows, table, model = paid(answer("pass"))
    assert (job["status"], job["qa_status"], job["attempts"], model.calls) == ("failed", qa, 1, 0)
    row = rows[0]
    assert (row["state"], row["spent_credits"], row["reserved_credits"], row["qa_status"]) == ("failed", spent, reserved, qa)
    assert row["cost_incomplete"] is report["cost_incomplete"] is (spent is None)
    assert row["model"] == "FLUX 3 Image Klein" and "ended as failed" in row["error"]
    assert (table[0]["state"], table[0]["spent_credits"], table[0]["cost_incomplete"]) == ("failed", "" if spent is None else str(spent), str(spent is None))


def test_unknown_cost_is_not_zero(comfy, paid):
    comfy[0].metrics = None
    job, report, rows, table, _ = paid(answer("pass"))
    assert job["status"] == "done" and rows[0]["spent_credits"] is None and table[0]["spent_credits"] == ""
    assert (report["spent_credits"], report["cost_incomplete"], report["reserved_credits"]) == (0, True, 12)


def test_given_up_job_keeps_its_cost_in_the_log(comfy, paid, settings):
    comfy[0].lose_answers = 999
    comfy[1].client.find_by_tag = lambda *_, **__: None  # accepted or not? nobody can tell
    job, report, rows, _, _ = paid(answer("pass"), deliveries=settings.max_deliveries + 1)
    assert (job["status"], job["qa_status"]) == ("failed", "review") and "given up" in rows[0]["error"]
    assert (rows[0]["state"], rows[0]["spent_credits"], rows[0]["reserved_credits"], report["cost_incomplete"]) == ("failed", None, 12, True)
    assert len(comfy[0].jobs) == 1


def test_cost_is_kept_when_the_download_fails(comfy, paid, settings, monkeypatch):
    def download(_):
        raise httpx.ReadTimeout("lost")
    monkeypatch.setattr(comfy[1].client, "download", download)
    job, _, rows, _, _ = paid(answer("pass"), deliveries=settings.max_deliveries + 1)
    assert job["status"] == "failed" and (rows[0]["state"], rows[0]["spent_credits"], rows[0]["cost_incomplete"]) == ("failed", COST, False)


def test_interrupted_qa_goes_to_review_and_is_not_paid_twice(paid, store, monkeypatch):
    seen, real = [], ClaudeQa.check

    def check(self, *a):
        seen.append(store.rows(store.r.zrange("psl:jobs", 0, 0)[0])[0])  # what a crash now would leave behind
        real(self, *a)
        raise Crash
    monkeypatch.setattr(ClaudeQa, "check", check)
    job, report, rows, _, model = paid(answer("pass"), deliveries=2)
    assert (seen[0]["state"], seen[0]["qa_reserved_usd"], seen[0]["qa_cost_usd"]) == ("checking", 0.5, None)
    assert model.calls == 1 and (job["status"], job["qa_status"], job["deliveries"]) == ("done", "review", 2)
    assert (rows[0]["qa_cost_usd"], rows[0]["qa_reserved_usd"], rows[0]["qa_calls"], report["cost_incomplete"]) == (None, 0.5, 1, True)


@pytest.mark.parametrize("step", [500, httpx2.ReadTimeout])
def test_unclear_qa_call_goes_to_review(paid, step):
    job, report, rows, _, model = paid(step)
    assert (job["status"], job["qa_status"], model.calls) == ("done", "review", 1)
    assert rows[0]["qa_cost_usd"] is None and report["qa_reserved_usd"] == 0.5


def test_refused_qa_call_is_repeated_and_counted(comfy, paid):
    job, report, rows, _, model = paid(429, 529, answer("pass"), deliveries=3)
    assert (job["status"], job["qa_status"], model.calls, rows[0]["qa_calls"]) == ("done", "pass", 3, 3)
    assert (rows[0]["qa_cost_usd"], report["cost_incomplete"], len(comfy[0].jobs)) == (0.05, False, 1)


def test_job_limits(comfy, paid, settings):
    settings.job_qa_usd_limit = 0.52
    job, _, rows, _, model = paid(answer("reject", "major"))
    assert (job["status"], job["qa_status"], model.calls) == ("done", "review", 1)
    assert [r["qa_calls"] for r in rows] == [1, 0] and rows[1]["qa_cost_usd"] == 0


def test_job_credit_limit(comfy, paid, settings):
    settings.job_credit_limit = 13
    job, report, rows, _, _ = paid(answer("reject", "major"))
    assert job["status"] == "failed" and "credit limit of the job" in job["error"]
    assert (len(comfy[0].submits), len(rows), rows[1]["spent_credits"], report["spent_credits"]) == (1, 2, 0, COST)
