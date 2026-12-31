"""HTTP API."""
import csv
import io
import shutil
import uuid
from contextlib import asynccontextmanager
from typing import Annotated

import redis
from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response

from . import images
from .config import Settings
from .models import Attempt, Job, Report
from .pipeline import folder, report
from .store import Store


class BodyLimit:
    """Stops a request that is too large before the form parser writes it to disk."""

    def __init__(self, app, limit):
        self.app, self.limit = app, limit

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        length = dict(scope["headers"]).get(b"content-length", b"")
        if length.isdigit() and int(length) > self.limit:
            return await JSONResponse({"detail": "the request is too large"}, 413)(scope, receive, send)
        seen = 0

        async def counted():  # a chunked request does not say its size
            nonlocal seen
            message = await receive()
            seen += len(message.get("body", b""))
            if seen > self.limit:
                raise HTTPException(413, "the request is too large")
            return message
        await self.app(scope, counted, send)


def create_app(settings: Settings | None = None, store: Store | None = None) -> FastAPI:
    s = settings or Settings()
    store = store or Store(redis.Redis.from_url(s.redis_url, decode_responses=True), s.lease_seconds, s.max_deliveries)

    @asynccontextmanager
    async def lifespan(_):
        store.setup()
        yield

    app = FastAPI(title="Product Shot Lab", version="1.0.0", lifespan=lifespan,
                  description="Shop photo in, checked advertising picture out. Dry run by default: no calls to a provider, no cost.")
    app.add_middleware(BodyLimit, limit=s.max_upload_mb * 1024 * 1024 + 64 * 1024)  # the photo and a little for the other fields

    @app.exception_handler(redis.ConnectionError)
    @app.exception_handler(redis.TimeoutError)
    def no_redis(_: Request, __):
        return JSONResponse({"detail": "the queue is not available, try again"}, 503)

    def find(job_id: uuid.UUID) -> dict:
        job = store.job(str(job_id))
        if not job:
            raise HTTPException(404, "no such job")
        return job

    def picture(job_id, n) -> FileResponse:
        a = store.attempts(job_id).get(n)
        if not a or a["state"] not in ("checked", "failed") or "picture" not in a:
            raise HTTPException(404, "no such attempt, it is not finished yet, or it has no picture")
        return FileResponse(folder(s, job_id) / a["picture"], headers={"X-QA-Status": a["row"]["qa_status"]})

    @app.post("/jobs", status_code=202, response_model=Job)
    def add_job(
        photo: Annotated[UploadFile, File(description="Shop photo of the product: JPEG, PNG or WebP")],
        scene: Annotated[str, Form(min_length=3, max_length=2000, description="Where the product should stand, and the light")],
        dry_run: Annotated[bool, Form(description="Saved pictures and recorded verdicts, no cost")] = True,
    ):
        if not dry_run and not s.live_enabled:
            raise HTTPException(403, "live mode is off on this server; send dry_run=true")
        data = photo.file.read(s.max_upload_mb * 1024 * 1024 + 1)
        if len(data) > s.max_upload_mb * 1024 * 1024:
            raise HTTPException(413, f"the photo is larger than {s.max_upload_mb} MB")
        try:
            clean = images.encode(images.flat(images.open_image(data)[0]), compress_level=1)  # re-encoded: no metadata, nothing hidden in the file
        except images.BadImage as e:
            raise HTTPException(422, str(e)) from None
        job_id = str(uuid.uuid4())
        try:
            images.write(folder(s, job_id) / "input.png", clean)
            store.create(job_id, scene, dry_run, "input.png", images.sha256(data))
        except Exception:
            # After a lost answer the job may still be in the queue. Without its photo the worker fails it before anything is paid.
            shutil.rmtree(folder(s, job_id), ignore_errors=True)
            raise
        return store.job(job_id)

    @app.get("/jobs/{job_id}", response_model=Job)
    def status(job_id: uuid.UUID):
        return find(job_id)

    @app.get("/jobs/{job_id}/result")
    def result(job_id: uuid.UUID):
        """The picture, only when the gate let it through (pass or review; see the X-QA-Status header)."""
        job = find(job_id)
        if job["status"] == "failed":
            raise HTTPException(409, f"the job failed: {job['error']}")
        if job["status"] != "done":
            raise HTTPException(409, f"the job is {job['status']}")
        if job["qa_status"] == "reject":
            raise HTTPException(409, "every attempt was rejected by QA; the report says why")
        return picture(job["id"], job["attempts"])

    @app.get("/jobs/{job_id}/attempts/{n}/picture")
    def attempt_picture(job_id: uuid.UUID, n: int):
        """Any finished attempt, also a rejected one, for a person who wants to see what the gate stopped."""
        return picture(find(job_id)["id"], n)

    @app.get("/jobs/{job_id}/report", response_model=Report)
    def job_report(job_id: uuid.UUID):
        return report(store, find(job_id)["id"])

    @app.get("/log.json", response_model=list[Attempt])
    def log_json(jobs: Annotated[int, Query(ge=1, le=1000)] = 100):
        return store.log(jobs)

    @app.get("/log.csv")
    def log_csv(jobs: Annotated[int, Query(ge=1, le=1000)] = 100):
        out = io.StringIO()
        w = csv.DictWriter(out, fieldnames=list(Attempt.model_fields), extrasaction="ignore")
        w.writeheader()
        w.writerows(store.log(jobs))
        return Response(out.getvalue(), media_type="text/csv")

    @app.get("/health")
    def health():
        store.r.ping()
        return {"status": "ok", "live_enabled": s.live_enabled}

    return app
