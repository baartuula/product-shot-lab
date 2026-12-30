"""The whole dry run through the HTTP API."""
import csv
import io
import json
import uuid

import pytest

from app import images
from app.store import STREAM

from .conftest import png


@pytest.mark.parametrize("product, qa, seeds, recorded", [
    ("tea-box", "pass", [4101], [4101]),
    ("pitchers", "review", [4101, 4102], [4101, 4102]),
    ("dutch-oven", "reject", [4101, 4102, 4103], [4101, 4101, 4101]),
])
def test_dry_run(api, add, worker, settings, product, qa, seeds, recorded):
    r = add(product)
    assert r.status_code == 202 and r.json()["status"] == "queued" and r.json()["dry_run"] is True
    job_id = r.json()["id"]
    assert api.get(f"/jobs/{job_id}/result").status_code == 409  # not ready
    assert worker.once()
    job = api.get(f"/jobs/{job_id}").json()
    assert (job["status"], job["qa_status"], job["attempts"]) == ("done", qa, len(seeds))

    report = api.get(f"/jobs/{job_id}/report").json()
    assert [a["seed"] for a in report["attempts"]] == seeds
    assert [a["recorded_seed"] for a in report["attempts"]] == recorded
    assert report["spent_credits"] == 0 and report["estimated_cost_credits"] > 0
    assert json.loads((settings.data_dir / "jobs" / job_id / "report.json").read_text()) == report

    result = api.get(f"/jobs/{job_id}/result")
    if qa == "reject":
        assert result.status_code == 409 and "rejected" in result.json()["detail"]
    else:
        assert result.status_code == 200 and result.headers["X-QA-Status"] == qa
        images.open_image(result.content)
    first = api.get(f"/jobs/{job_id}/attempts/1/picture")
    assert first.status_code == 200 and first.headers["X-QA-Status"] == report["attempts"][0]["qa_status"]


def test_unknown_photo_never_passes(api, add, worker):
    job_id = add(png()).json()["id"]
    worker.once()
    a = api.get(f"/jobs/{job_id}/report").json()["attempts"]
    assert [(x["qa_status"], x["model"]) for x in a] == [("review", "none")]


def test_log(api, add, worker):
    add("tea-box"), add("pitchers")
    worker.once(), worker.once()
    rows = api.get("/log.json").json()
    assert len(rows) == 3
    assert {"time", "model", "model_version", "license", "seed", "qa_status", "attempt", "estimated_cost_credits"} <= rows[0].keys()
    table = list(csv.DictReader(io.StringIO(api.get("/log.csv").text)))
    assert [t["seed"] for t in table] == [str(r["seed"]) for r in rows]


def test_live_is_refused_by_default(add, store):
    assert add(dry_run="false").status_code == 403
    assert store.r.xlen(STREAM) == 0


@pytest.mark.parametrize("photo, status", [(b"not a picture", 422), (png()[:60], 422), (b"x" * (15 * 1024 * 1024 + 1), 413)])
def test_bad_uploads(add, store, photo, status):
    assert add(photo).status_code == status
    assert store.r.xlen(STREAM) == 0


def test_bad_requests(api, add):
    assert add(scene="").status_code == 422
    assert api.get(f"/jobs/{uuid.uuid4()}").status_code == 404
    assert api.get("/jobs/..%2f..%2fetc").status_code in (404, 422)


def test_too_many_pixels(monkeypatch, add):
    monkeypatch.setattr(images, "MAX_PIXELS", 100)
    assert add(png()).status_code == 422
