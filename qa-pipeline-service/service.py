import logging
import os
from collections import Counter
from queue import Queue
from threading import Lock
from uuid import UUID

from fastapi import BackgroundTasks, FastAPI, HTTPException
from redis import Redis

from pipeline import Job, Request, run
from providers import configured_provider

PENDING = "qa:pending"
ACTIVE = "qa:active"
TOTALS = "qa:totals"


def counters(job):
    return dict(
        completed=1,
        passed=int(job.status == "pass"),
        retries=max(0, len(job.attempts) - 1),
        latency=job.latency_ms,
        micros=int(job.total_cost_usd * 1_000_000),
    )


class Memory:
    def __init__(self):
        self.jobs = {}
        self.pending = Queue()
        self.totals = Counter()
        self.lock = Lock()

    def save(self, job):
        with self.lock:
            self.jobs[job.id] = job.model_dump_json()
            if job.status == "queued":
                self.pending.put(job.id)
            elif job.latency_ms is not None:
                self.totals.update(counters(job))

    def get(self, key):
        return self.jobs.get(key)

    def metrics(self):
        with self.lock:
            return self.totals.copy()


class RedisStore:
    def __init__(self, client):
        self.client = client

    def save(self, job):
        with self.client.pipeline() as tx:
            tx.set("qa:job:" + job.id, job.model_dump_json())
            if job.status == "queued":
                tx.lpush(PENDING, job.id)
            elif job.latency_ms is not None:
                tx.lrem(ACTIVE, 1, job.id)
                for key, value in counters(job).items():
                    tx.hincrby(TOTALS, key, value)
            tx.execute()

    def get(self, key):
        return self.client.get("qa:job:" + key)

    def metrics(self):
        return Counter({k: int(v) for k, v in self.client.hgetall(TOTALS).items()})

    def work_once(self, provider):
        # Single consumer. Recover its outstanding claim before taking new work.
        key = self.client.lindex(ACTIVE, 0) or self.client.brpoplpush(PENDING, ACTIVE)
        job = Job.model_validate_json(self.get(key))
        if job.status == "running":
            job.finish("review", "worker_interrupted")
            self.save(job)
        else:
            run(job, provider, self.save)


def create_app(store, provider=None):
    api = FastAPI()

    def process_local():
        job = Job.model_validate_json(store.get(store.pending.get()))
        run(job, provider, store.save)

    @api.post("/jobs", status_code=202)
    def submit(request: Request, tasks: BackgroundTasks) -> Job:
        job = Job(request=request)
        store.save(job)
        if isinstance(store, Memory):
            tasks.add_task(process_local)
        return job

    @api.get("/jobs/{id}")
    def fetch(id: UUID) -> Job:
        data = store.get(id.hex)
        if not data:
            raise HTTPException(404, "Unknown job")
        return Job.model_validate_json(data)

    @api.get("/metrics")
    def metrics():
        stats = store.metrics()
        count = stats["completed"]
        return dict(
            completed=count,
            pass_rate=stats["passed"] / (count or 1),
            avg_retries=stats["retries"] / (count or 1),
            total_cost_usd=stats["micros"] / 1_000_000,
            avg_latency_ms=stats["latency"] / (count or 1),
        )

    return api


def redis_store():
    return RedisStore(Redis.from_url(os.environ["REDIS_URL"], decode_responses=True))


def app():
    if os.getenv("REDIS_URL"):
        return create_app(redis_store())
    return create_app(Memory(), configured_provider())


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    store = redis_store()
    provider = configured_provider()
    while True:
        store.work_once(provider)
