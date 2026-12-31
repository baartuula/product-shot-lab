#!/usr/bin/env python3
"""Smoke test of the whole stack in Docker: up, dry-run jobs, report, a killed worker, a restarted Redis, down.

  python3 service/scripts/smoke.py

Needs Docker with Compose v2, nothing else. No keys, no paid calls. It uses its own project name, port and volumes,
and removes them at the end, also after a failure. The built image stays.
"""
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

SERVICE = Path(__file__).resolve().parent.parent
PORT = os.environ.get("SMOKE_PORT", "18765")
BASE = f"http://127.0.0.1:{PORT}"
ENV = {**os.environ, "PORT": PORT, "WORKERS": "2", "LEASE_SECONDS": "4", "DRY_RUN_STEP_SECONDS": "1",
       "LIVE_ENABLED": "false", "LIVE_CREDIT_LIMIT": "0", "COMFY_CLOUD_API_KEY": "", "ANTHROPIC_API_KEY": ""}
COMPOSE = ["docker", "compose", "-p", "psl-smoke", "--project-directory", str(SERVICE), "-f", str(SERVICE / "docker-compose.yml")]


def compose(*args, check=True):
    print("$ docker compose", *args, flush=True)
    return subprocess.run([*COMPOSE, *args], env=ENV, check=check)


def call(path, data=None, headers=None):
    try:
        with urllib.request.urlopen(urllib.request.Request(BASE + path, data, headers or {}), timeout=20) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def add_job(product, **fields):
    photo = (SERVICE / "fixtures/pictures" / f"{product}-input.jpg").read_bytes()
    edge, body = uuid.uuid4().hex, b""
    for name, value in {"scene": "Plain stone worktop, soft daylight.", **fields}.items():
        body += f'--{edge}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode()
    body += f'--{edge}\r\nContent-Disposition: form-data; name="photo"; filename="p.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'.encode()
    body += photo + f"\r\n--{edge}--\r\n".encode()
    status, answer = call("/jobs", body, {"Content-Type": f"multipart/form-data; boundary={edge}"})
    return status, json.loads(answer)


def wait(job_id, wanted, seconds=60):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        job = json.loads(call(f"/jobs/{job_id}")[1])
        if job["status"] in wanted:
            return job
        time.sleep(0.3)
    raise AssertionError(f"job {job_id} is still {job['status']} after {seconds} s")


def same(what, got, wanted):
    if got != wanted:
        raise AssertionError(f"{what}: got {got!r}, wanted {wanted!r}")
    print(f"ok  {what}: {got!r}", flush=True)


def checks():
    ids = {p: add_job(p)[1]["id"] for p in ("tea-box", "pitchers", "dutch-oven")}
    for product, qa, attempts, result in (("tea-box", "pass", 1, 200), ("pitchers", "review", 2, 200), ("dutch-oven", "reject", 3, 409)):
        job = wait(ids[product], ("done", "failed"))
        same(f"{product} status, verdict, attempts", (job["status"], job["qa_status"], job["attempts"]), ("done", qa, attempts))
        same(f"{product} result", call(f"/jobs/{job['id']}/result")[0], result)
        report = json.loads(call(f"/jobs/{job['id']}/report")[1])
        same(f"{product} seeds in the report", [a["seed"] for a in report["attempts"]], [4101, 4102, 4103][:attempts])
        same(f"{product} credits spent", report["spent_credits"], 0)
    same("live job on a dry-run server", add_job("tea-box", dry_run="false")[0], 403)

    crash = add_job("dutch-oven")[1]["id"]
    wait(crash, ("running",))
    compose("kill", "-s", "KILL", "worker")
    same("job after its worker was killed", json.loads(call(f"/jobs/{crash}")[1])["status"], "running")
    compose("up", "-d", "--no-build", "--wait")
    job = wait(crash, ("done", "failed"))
    same("job finished by another worker", (job["status"], job["attempts"], job["deliveries"]), ("done", 3, 2))

    compose("restart", "redis")
    compose("up", "-d", "--no-build", "--wait")
    rows = json.loads(call("/log.json")[1])
    same("log rows after a Redis restart, none lost, none doubled", (len(rows), len({(r["job_id"], r["attempt"]) for r in rows})), (9, 9))
    same("lines in the CSV log", len(call("/log.csv")[1].splitlines()), 10)


def main():
    try:
        compose("up", "-d", "--build", "--wait")
        checks()
    except (AssertionError, subprocess.CalledProcessError, OSError) as e:
        compose("logs", "--tail", "60", check=False)
        print(f"SMOKE TEST FAILED: {e}", file=sys.stderr)
        return 1
    finally:
        compose("down", "-v", "--remove-orphans", check=False)
    print("SMOKE TEST PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
