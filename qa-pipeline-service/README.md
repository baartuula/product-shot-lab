# Product shot QA service

Submit a product description and a shot brief. A worker generates one image, sends it to a vision model, and records the decision and cost of each attempt.

## Quickstart

From this directory run `docker compose up --build`. The default mock returns a synthetic artifact URI and passes on the first attempt. It needs no credentials and makes no model calls.

```sh
curl -sS http://localhost:8000/jobs -H 'Content-Type: application/json' \
  -d '{"product":"Black steel desk lamp","prompt":"Side view on white","max_cost_usd":"0.06"}'
# Copy the id from the 202 response
curl -sS http://localhost:8000/jobs/REPLACE_WITH_ID
curl -sS http://localhost:8000/metrics
```

Poll until status leaves `queued` or `running`. The last entry in `attempts` contains the artifact location and assessment. API docs are at http://localhost:8000/docs.

## Architecture

- FastAPI writes the job and enqueues its ID in one Redis transaction. Compose runs Valkey, a BSD-licensed Redis-compatible server with append-only persistence. Set REDIS_URL to use a dedicated Redis instance instead.
- One worker moves an ID from the FIFO queue to an active list. It records the reservation before generation. On restart it resumes queued work and sends interrupted attempts to review to avoid duplicate charges. Run exactly one consumer per queue.
- A pass releases the result. Review stops for human inspection. Reject feeds the reason into the next generation. Three consecutive rejects end the job. A provider exception stops with review and keeps the reservation.
- Completion atomically saves the result, removes the claim and updates lifetime counters. Metrics cover completed jobs including reviews. Pass rate is a fraction. Average retries excludes the initial attempt. Average latency includes queue time and requires synchronized clocks.
- Without REDIS_URL, a single API process uses an in-memory queue and background tasks. Restarting clears all state. Redis failures never silently switch storage.

## Providers and budget

The Provider protocol separates generation from assessment. Mock charges USD 0.02 per pair. For OpenAI, inject OPENAI_API_KEY and ATTEMPT_COST_USD through the worker environment and set PROVIDER=openai. Keep credentials outside version control. The worker stores PNGs in /artifacts on the images volume. Retrieve a file with `docker compose cp worker:/artifacts/FILE.png .`.

Set ATTEMPT_COST_USD to a conservative upper bound for one image plus one vision request, including input and output tokens. Review it whenever pricing or models change. The service uses decimal USD with up to six fractional digits. If the next reservation would exceed max_cost_usd, the job ends in review with budget_exhausted before either call. Costs are reserved amounts, including failed attempts. Actual vendor billing depends on usage and the accuracy of the configured bound.

Keep the API private. Add access controls, request quotas and retention policies for job data and images before exposing it to clients. Use product descriptions and assets cleared for commercial use and check applicable provider terms.

## Offline tests

Use Python 3.12 from this directory.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.txt
.venv/bin/python -m pytest -q
```

Tests use scripted verdicts, a fake Redis server and stubbed OpenAI responses. For local manual use run `.venv/bin/uvicorn service:app --factory` with REDIS_URL unset.
