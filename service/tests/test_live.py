"""The paid clients against a fake server in memory. Nothing here proves that the real services accept these requests."""
import base64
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
from app.qa import ClaudeQa, RecordedQa, consistent
from app.worker import live_pipeline

from .conftest import png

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
