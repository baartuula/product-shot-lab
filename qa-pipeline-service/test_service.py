from decimal import Decimal
from uuid import uuid4

import fakeredis
import pytest
from fastapi.testclient import TestClient

from pipeline import Assessment, Job, Request
from providers import Mock, OpenAI
from service import ACTIVE, PENDING, Memory, RedisStore, create_app

payload = dict(product="Lamp", prompt="White background", max_cost_usd="0.06")


class Script(Mock):
    def __init__(self, verdicts):
        self.verdicts = iter(verdicts)
        self.feedback = []

    def generate(self, request, feedback):
        self.feedback.append(feedback)
        return super().generate(request, feedback)

    def assess(self, request, image):
        verdict = next(self.verdicts)
        return Assessment(
            verdict=verdict, reason="Remove shadow" if verdict == "reject" else "OK"
        )


@pytest.mark.parametrize(
    "verdicts,budget,status,n",
    [
        (["pass"], "0.02", "pass", 1),
        (["review"], "0.06", "review", 1),
        (["reject", "pass"], "0.04", "pass", 2),
        (["reject"] * 3 + ["pass"], "1", "reject", 3),
        (["pass"], "0.019999", "review", 0),
        (["reject", "pass"], "0.039999", "review", 1),
    ],
)
def test_pipeline(verdicts, budget, status, n):
    provider = Script(verdicts)
    client = TestClient(create_app(Memory(), provider))
    response = client.post("/jobs", json={**payload, "max_cost_usd": budget})
    assert response.status_code == 202
    job = client.get("/jobs/" + response.json()["id"]).json()
    assert job["status"] == status
    assert len(job["attempts"]) == n
    assert provider.feedback == ([None] + ["Remove shadow"] * 2)[:n]
    assert Decimal(job["total_cost_usd"]) == Decimal("0.02") * n <= Decimal(budget)
    if n < len(verdicts) and n < 3:
        assert job["reason"] == "budget_exhausted"
    assert client.get("/metrics").json() == dict(
        completed=1,
        pass_rate=float(status == "pass"),
        avg_latency_ms=job["latency_ms"],
        total_cost_usd=n * 0.02,
        avg_retries=max(0, n - 1),
    )


def test_validation():
    client = TestClient(create_app(Memory(), Mock()))
    assert client.get("/jobs/" + uuid4().hex).status_code == 404
    for value in ["-1", "NaN", "0.0000001"]:
        assert (
            client.post("/jobs", json={**payload, "max_cost_usd": value}).status_code
            == 422
        )
    assert client.get("/metrics").json()["completed"] == 0


def test_redis_fifo_and_recovery():
    db = fakeredis.FakeRedis(decode_responses=True)
    store = RedisStore(db)
    client = TestClient(create_app(store))
    first, second = [client.post("/jobs", json=payload).json()["id"] for _ in range(2)]
    store.work_once(Script(["reject", "pass"]))
    assert client.get("/jobs/" + first).json()["status"] == "pass"
    assert db.rpoplpush(PENDING, ACTIVE) == second
    interrupted = Job.model_validate_json(store.get(second))
    interrupted.status = "running"
    store.save(interrupted)
    store.work_once(Mock())
    assert client.get("/jobs/" + second).json()["reason"] == "worker_interrupted"
    assert db.llen(ACTIVE) == 0
    metrics = client.get("/metrics").json()
    assert metrics["avg_retries"] == metrics["pass_rate"] == 0.5
    assert metrics["total_cost_usd"] == 0.04


def test_provider_failure():
    client = TestClient(create_app(Memory(), Script([])))
    key = client.post("/jobs", json=payload).json()["id"]
    job = client.get("/jobs/" + key).json()
    assert job["reason"] == "provider_error"
    assert job["total_cost_usd"] == "0.02"


def test_adapter(monkeypatch, tmp_path):
    monkeypatch.setenv("OPENAI_API_KEY", uuid4().hex)
    monkeypatch.setenv("ATTEMPT_COST_USD", "0.1")
    monkeypatch.setenv("ARTIFACT_DIR", str(tmp_path))
    provider = OpenAI()

    def post(path, **params):
        if path == "images/generations":
            assert "Remove shadow" in params["prompt"]
            return {"data": [{"b64_json": "YWJj"}]}
        assert params["messages"][1]["content"][1]["image_url"]["url"].endswith("YWJj")
        return {
            "choices": [{"message": {"content": '{"verdict":"pass","reason":"OK"}'}}]
        }

    monkeypatch.setattr(provider, "post", post)
    request = Request(**payload)
    image = provider.generate(request, "Remove shadow")
    assert provider.assess(request, image).verdict == "pass"


def test_empty_key(monkeypatch):
    monkeypatch.setenv("ATTEMPT_COST_USD", "0.1")
    monkeypatch.setenv("OPENAI_API_KEY", "")
    with pytest.raises(ValueError, match="OPENAI_API_KEY"):
        OpenAI()
