"""Jobs in Redis: a stream as the queue, one hash per job, one hash with its attempts.

Delivery is at least once, the effect is once:
- a job leaves the queue only in the same transaction that writes its final state, so a dead worker cannot lose it,
- every write checks the lease, so a worker that was only slow cannot overwrite the one that replaced it,
- finished steps are saved per attempt, so the next worker continues instead of starting again.
"""
import json
import uuid
from datetime import datetime, timezone

import redis

STREAM, GROUP, INDEX, BUDGET = "psl:queue", "workers", "psl:jobs", "psl:budget"


class LeaseLost(Exception):
    """Another worker owns this job now. Stop without writing anything."""


class BudgetExceeded(Exception):
    pass


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def job_key(job_id):
    return f"psl:job:{job_id}"


def attempts_key(job_id):
    return f"psl:job:{job_id}:attempts"


class Lease:
    """The right to work on one job."""

    def __init__(self, job_id, message_id, token, consumer):
        self.job_id, self.message_id, self.token, self.consumer = job_id, message_id, token, consumer


class Store:
    def __init__(self, client: redis.Redis, lease_seconds=30.0, max_deliveries=5):
        self.r, self.lease_ms, self.max_deliveries = client, int(lease_seconds * 1000), max_deliveries

    def setup(self):
        try:
            self.r.xgroup_create(STREAM, GROUP, id="0", mkstream=True)
        except redis.ResponseError as e:
            if "BUSYGROUP" not in str(e):
                raise

    # ----- API side -----
    def create(self, job_id, scene, dry_run, input_file, input_sha256):
        with self.r.pipeline(transaction=True) as p:
            p.hset(job_key(job_id), mapping={
                "id": job_id, "status": "queued", "scene": scene, "dry_run": int(dry_run), "created_at": now(),
                "input_file": input_file, "input_sha256": input_sha256, "deliveries": 0})
            p.zadd(INDEX, {job_id: datetime.now(timezone.utc).timestamp()})
            p.xadd(STREAM, {"job": job_id})
            p.execute()

    def job(self, job_id) -> dict | None:
        raw = self.r.hgetall(job_key(job_id))
        if not raw:
            return None
        return {**raw, "dry_run": raw["dry_run"] == "1", "deliveries": int(raw["deliveries"]),
                "attempts": len(self.checked(job_id))}

    def attempts(self, job_id) -> dict[int, dict]:
        return {int(n): json.loads(a) for n, a in sorted(self.r.hgetall(attempts_key(job_id)).items(), key=lambda x: int(x[0]))}

    def checked(self, job_id) -> list[dict]:
        return [a["row"] for a in self.attempts(job_id).values() if a["state"] == "checked"]

    def log(self, limit) -> list[dict]:
        """One row per checked attempt of the newest jobs. It is read from the jobs, so a retry cannot add a row twice."""
        rows = [row for job_id in self.r.zrevrange(INDEX, 0, limit - 1) for row in self.checked(job_id)]
        return sorted(rows, key=lambda row: row["time"])

    # ----- worker side -----
    def claim(self, consumer, block_ms=2000) -> Lease | None:
        """A job left behind by a dead worker comes first, then a new one."""
        _, stale, *_ = self.r.xautoclaim(STREAM, GROUP, consumer, min_idle_time=self.lease_ms, count=1)
        messages = stale
        if not messages:
            new = self.r.xreadgroup(GROUP, consumer, {STREAM: ">"}, count=1, block=block_ms)
            messages = new[0][1] if new else []
        if not messages:
            return None
        message_id, fields = messages[0]
        return self._begin(Lease(fields["job"], message_id, uuid.uuid4().hex, consumer))

    def _begin(self, lease) -> Lease | None:
        def step(p, job):
            deliveries = int(job.get("deliveries", 0)) + 1
            p.multi()
            if not job or job["status"] in ("done", "failed"):
                self._drop(p, lease)
                return None
            p.hset(job_key(lease.job_id), mapping={"lease": lease.token, "deliveries": deliveries, "status": "running"})
            if deliveries > self.max_deliveries:
                p.hset(job_key(lease.job_id), mapping={
                    "status": "failed", "finished_at": now(), "error": f"given up after {self.max_deliveries} deliveries"})
                self._drop(p, lease)
                return None
            return lease
        return self._transaction(lease.job_id, step)

    def _transaction(self, job_id, step):
        with self.r.pipeline(transaction=True) as p:
            while True:
                try:
                    p.watch(job_key(job_id))
                    out = step(p, p.hgetall(job_key(job_id)))
                    p.execute()
                    return out
                except redis.WatchError:
                    continue

    def _drop(self, p, lease):
        p.xack(STREAM, GROUP, lease.message_id)
        p.xdel(STREAM, lease.message_id)

    def _fenced(self, lease, write):
        def step(p, job):
            if job.get("lease") != lease.token or job.get("status") != "running":
                raise LeaseLost(lease.job_id)
            p.multi()
            write(p)
        self._transaction(lease.job_id, step)

    def heartbeat(self, lease):
        """Proves that the worker is alive: resets the idle time of its message."""
        self._fenced(lease, lambda p: p.xclaim(STREAM, GROUP, lease.consumer, min_idle_time=0, message_ids=[lease.message_id], justid=True))

    def save_attempt(self, lease, n, data):
        self._fenced(lease, lambda p: p.hset(attempts_key(lease.job_id), str(n), json.dumps(data)))

    def finish(self, lease, status, qa_status=None, error=None):
        fields = {"status": status, "finished_at": now(), "qa_status": qa_status, "error": error}

        def write(p):
            p.hset(job_key(lease.job_id), mapping={k: v for k, v in fields.items() if v is not None})
            self._drop(p, lease)
        self._fenced(lease, write)

    # ----- money, live mode only -----
    def reserve(self, slot, credits, limit):
        """Counts the full reserve before a paid job is sent. The same slot is never counted twice."""
        with self.r.pipeline(transaction=True) as p:
            while True:
                try:
                    p.watch(BUDGET)
                    used = {k: float(v) for k, v in p.hgetall(BUDGET).items()}
                    if slot in used:
                        return
                    if sum(used.values()) + credits > limit:
                        raise BudgetExceeded(f"credit limit: {sum(used.values()):.2f} used + {credits:.2f} reserve is over {limit:.2f}")
                    p.multi()
                    p.hset(BUDGET, slot, credits)
                    p.execute()
                    return
                except redis.WatchError:
                    continue

    def settle(self, slot, credits):
        self.r.hset(BUDGET, slot, credits)
