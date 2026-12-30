# Product Shot Lab: the service

Shop photo in, checked advertising picture out. A small FastAPI service with a Redis queue, workers that survive a crash, and a quality gate: a vision model compares every generated picture with the shop photo, and a rejected picture is made again with a new seed.

**It runs in dry run by default: saved pictures, recorded verdicts, no keys, no network, no cost.** The paid clients exist in the code but have not been run from this service. [What has and has not been checked](#what-has-and-has-not-been-checked) says exactly what that means.

## A picture the gate has to stop

![Shop photo of a red dutch oven, the generated picture, and the logo on the knob in both](docs/dutch-oven-reject.jpg)

Left: the shop photo. Middle: a real result from FLUX 3 Image Klein (seed 4101). It looks fine at this size. Right: the knob enlarged, shop photo above, result below. The logo is garbled. A shop cannot publish that, and nobody notices it in a thumbnail. That is why the gate looks at enlarged quarters.

`GET /jobs/{id}/report` for this product, shortened to its first attempt:

```json
{
  "attempt": 1, "seed": 4101, "qa_status": "reject",
  "model": "FLUX 3 Image Klein", "license": "FLUX Kommunity License v1.0",
  "estimated_cost_credits": 4.91, "spent_credits": 0.0,
  "qa_model": "mock: recorded verdict",
  "verdict": {
    "status": "reject",
    "defects": [{"kind": "print", "severity": "major", "where": "top_right",
                 "description": "The logo \"amazonbasics\" on the knob reads \"oruasonbaslce\"."}],
    "reason": "Pot shape and colour are right, but the logo on the knob is garbled."
  }
}
```

The picture is real and so is the defect. It was first caught in December 2026 by a separate script that reads print with OCR, then confirmed by an AI assistant looking at both pictures. The dry run replays that verdict; the vision model of this service has not judged it.

A retry that helped, with two real seeds of the same job:

![Shop photo of two pitchers, the result with seed 4101 and the result with seed 4102](docs/pitchers-retry.jpg)

Shop photo, seed 4101 (rejected: dark artificial shadow edge around the bases), seed 4102 (softer shadow; reviewers disagreed, so it goes to a person as `review`).

## Architecture

```mermaid
flowchart LR
    C[Client] -->|photo, scene, dry_run| A[FastAPI]
    A -->|job + queue entry, one transaction| R[(Redis stream)]
    R -->|lease + heartbeat| W[Workers]
    W --> G{dry_run?}
    G -->|yes| S[Saved pictures]
    G -->|no, behind a flag| K[Comfy Cloud: FLUX 3 Image Klein]
    S --> Q[QA gate: shop photo + 4 enlarged quarters]
    K --> Q
    Q -->|reject, at most 2 retries, new seed| G
    Q -->|pass / review / last reject| D[Report + log]
```

| File | What it does |
|---|---|
| `app/main.py` | HTTP API |
| `app/store.py` | queue, leases, attempts, credit limit, all in Redis |
| `app/pipeline.py` | one job: generate, check, retry |
| `app/generators.py` | saved pictures (dry run) or Comfy Cloud (live) |
| `app/comfy.py`, `app/workflow.json` | Comfy Cloud client and the ComfyUI graph |
| `app/qa.py` | recorded verdicts (dry run) or Claude with vision (live) |

## Run it

```bash
cd service
docker compose up --build --wait

curl -F photo=@fixtures/pictures/pitchers-input.jpg \
     -F scene="Warm home kitchen, light oak countertop, daylight from the left" \
     http://localhost:8000/jobs
# {"id": "...", "status": "queued", "dry_run": true, ...}

curl http://localhost:8000/jobs/<id>
curl http://localhost:8000/jobs/<id>/report
curl http://localhost:8000/jobs/<id>/result --output result.jpg

docker compose down        # add -v to delete the jobs too
```

API docs: http://localhost:8000/docs. More workers: `WORKERS=4 docker compose up --wait`.

| Endpoint | |
|---|---|
| `POST /jobs` | `photo` (JPEG, PNG, WebP, up to 15 MB), `scene`, `dry_run` (default `true`) |
| `GET /jobs/{id}` | `queued`, `running`, `done` or `failed`, with the verdict and the number of attempts |
| `GET /jobs/{id}/result` | the picture, if the verdict is `pass` or `review` (also in the `X-QA-Status` header); 409 after a final `reject` |
| `GET /jobs/{id}/report` | every attempt with its verdict, defects, seed, model, licence and cost |
| `GET /jobs/{id}/attempts/{n}/picture` | any checked attempt, also a rejected one |
| `GET /log.json`, `GET /log.csv` | one row per attempt over all jobs: time, model and version, licence, seed, verdict, attempt, estimated cost |

Three photos in `fixtures/pictures/` have saved results: `tea-box` (pass), `pitchers` (reject, then review), `dutch-oven` (reject three times). In a dry run the scene text is stored but does not change the picture. The dutch oven has only one saved picture, so attempts 2 and 3 show it again; the report says so and gives both the requested seed and the recorded one. Any other photo gets a placeholder that can never be more than `review`.

## The queue

Delivery is at least once, the effect is once.

- **Nothing is lost.** A job leaves the Redis stream only in the transaction that writes its final state. If a worker dies, its lease runs out (30 s without a heartbeat) and another worker takes the job. Redis writes each change to disk before it answers.
- **Nothing is done twice.** Every step is saved per attempt, so the next worker continues after the last saved step. Every write checks the lease, so a worker that was only stalled cannot overwrite its replacement.
- **Nothing loops forever.** A job that fails its worker five times is marked `failed`.
- **Live generation is paid at most once per attempt.** The request is recorded before it is sent and always carries the same idempotency key. After a lost answer the worker looks for the job before it sends anything again, and never resends after 23 hours, because Comfy forgets the key after 24. The full reserve of 12 credits counts against the limit until the real GPU time is known.
- One exception: if a worker dies during a live QA call, that call is made again and paid again.

## The quality gate

Each check sends five pictures: the shop photo and the four quarters of the result, enlarged to 1536 px and overlapping by 10%, because the product stands in the middle. The answer has a fixed JSON schema: `status` (`pass`, `review`, `reject`), a list of defects (kind, severity, where, description) and a reason.

The code does not trust the status blindly. `pass` with any listed defect becomes `review`. `reject` without a major defect becomes `review`. A refusal, a cut-off answer or invalid JSON becomes `review`. No answer is never a pass.

## Models

Numbers come from a small benchmark of this project (29 December 2026): 4 products, **one picture per model and product, one seed**. Scores are 1-5, averages of 4 products, given blind by two AI judges (shown as judge A / judge B), with no human rating. Treat them as observations, not statistics.

| Generator | Realism | Product fidelity | Layout | Credits per picture |
|---|---|---|---|---|
| FLUX 3 Image Klein (16 steps) | 5.0 / 4.25 | 4.5 / 5.0 | 4.25 / 4.0 | 4.65, measured once |
| FLUX.2 [klein] 4B | 4.25 / 4.5 | 3.5 / 3.75 | 3.5 / 3.5 | 1.8-2.6 |
| Qwen-Image-Edit-2511 with a 4-step LoRA | 2.25 / 2.25 | 3.75 / 3.0 | 3.25 / 3.25 | 2.8-5.3 |

- The service uses **FLUX 3 Image Klein**: best on realism and fidelity of these three. It costs the most and has the strictest licence.
- **FLUX.2 [klein] 4B** is the choice when Apache 2.0 is required. Small text and proportions drift more.
- **Qwen-Image-Edit-2511** often looked rendered in this setup. More steps were not tested.
- The prompts were tuned on FLUX 3 earlier, which favours it.
- That benchmark gave every model a second input, a 3D layout render. This service sends only the shop photo and the scene text, so its live results can differ.

**BiRefNet v1 is not in this table because it does not make pictures.** It is a segmentation model: it cuts the product out of its background. In the batch series of this project it made the product masks for a script that measures shape and colour. This service does not use it.

### Licences

Checked at the publishers on 31 December 2026. This is not legal advice.

| Model | Role | Licence | Commercial use | Source |
|---|---|---|---|---|
| FLUX 3 Image Klein | generator | FLUX Kommunity License v1.0 | **Conditions not confirmed**, see below | [model card](https://huggingface.co/black-forest-labs/flux-3-image-klein), [publisher's repository](https://github.com/black-forest-labs/flux-3-image-klein#license) |
| FLUX.2 [klein] 4B | generator | Apache 2.0 | Yes, the card says so | [model card](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B) |
| Qwen-Image-Edit-2511 | generator | Apache 2.0 | Yes, under Apache 2.0 | [model card](https://huggingface.co/Qwen/Qwen-Image-Edit-2511) |
| Qwen-Image-Edit-2511-Lightning | 4-step LoRA from the benchmark | Apache 2.0 | Yes, under Apache 2.0 | [model card](https://huggingface.co/lightx2v/Qwen-Image-Edit-2511-Lightning) |
| BiRefNet v1 | segmentation | MIT | Yes, under MIT | [licence](https://github.com/ZhengPeng7/BiRefNet/blob/main/LICENSE), [weights](https://huggingface.co/ZhengPeng7/BiRefNet) |

**FLUX 3 Image Klein:** the publisher confirms the licence name, but the licence text is behind a login, so its conditions could not be checked again for this README. Earlier notes of this project say: commercial use of pictures is allowed below USD 5 million of yearly revenue, building the model into a product needs a separate licence, and pictures have to be reviewed before publication. Separately, the publisher's [licensing page](https://bfl.ai/licensing) says that creating assets for clients needs a commercial licence. Read the licence before you use live mode for a client.

The licences of training data were not checked for any model.

## What has and has not been checked

| | |
|---|---|
| API, retries, report, log | tested in dry run |
| Crash recovery | tested at every save point with a simulated Redis, and with a real Redis and a real `kill -9` |
| Vision model (Claude) | **only against a fake server.** No real verdict has ever been made by this service, so its accuracy is unknown |
| Recorded verdicts | written from reviews by AI assistants and an OCR script, not by this gate |
| Comfy Cloud client | ported from the batch script that made the saved pictures; here **only against a fake server** |
| `app/workflow.json` | **never run.** It is the graph of that script without the 3D layout input |
| Docker | the compose file matches the Compose schema. **Containers have not been run yet**; `scripts/smoke.py` does that |

Limits: the API has no login and compose opens it only on this computer. Jobs and pictures are kept until you delete the volumes. The credit limit covers Comfy, not the vision model.

## Tests

```bash
python3.12 -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
pytest                            # no network; the kill -9 test needs redis-server on PATH, otherwise it is skipped
python3 scripts/smoke.py          # needs Docker: up, jobs, report, killed worker, Redis restart, down
```

## Live mode

Real calls that cost money. All four settings are needed, see `.env.example`: `LIVE_ENABLED=true`, `LIVE_CREDIT_LIMIT` (Comfy credits for the whole service), `COMFY_CLOUD_API_KEY`, `ANTHROPIC_API_KEY`. Then send `dry_run=false`. The default vision model is Claude Opus 5.6, which needs 30-day data retention at Anthropic.

## Picture credits

Product photos: [Amazon Berkeley Objects](https://amazon-berkeley-objects.s3.amazonaws.com/index.html), (c) Amazon.com, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), changed. The list for every file is in [`fixtures/ATTRIBUTION.md`](fixtures/ATTRIBUTION.md). The brands belong to their owners; this is a portfolio project, not advertising for them.
