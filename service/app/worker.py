"""Queue worker: python -m app.worker. One process does one job at a time; run more processes for more."""
import logging
import os
import signal
import socket
import threading
import time

import redis

from .comfy import Client
from .config import Settings
from .generators import ComfyCloud, SavedPictures
from .pipeline import Pipeline
from .qa import ClaudeQa, RecordedQa
from .store import Lease, LeaseLost, Store

log = logging.getLogger("worker")


def dry_pipeline(store, s: Settings) -> Pipeline:
    saved = SavedPictures(s.fixtures_dir, s.dry_run_step_seconds)
    return Pipeline(store, s, saved, RecordedQa(saved.verdicts()))


def live_pipeline(store, s: Settings) -> Pipeline | None:
    """Paid calls. None unless the flag, both keys and a credit limit are set."""
    comfy, claude = s.comfy_cloud_api_key.get_secret_value(), s.anthropic_api_key.get_secret_value()
    if not (s.live_enabled and comfy and claude and s.live_credit_limit > 0):
        return None
    import anthropic  # large and slow to load, and a dry run never needs it
    return Pipeline(store, s, ComfyCloud(Client(s.comfy_base_url, comfy), store, s), ClaudeQa(anthropic.Anthropic(api_key=claude), s.qa_model))


class Heartbeat(threading.Thread):
    def __init__(self, store: Store, lease: Lease):
        super().__init__(daemon=True)
        self.store, self.lease, self.stopped = store, lease, threading.Event()

    def run(self):
        while not self.stopped.wait(self.store.lease_ms / 3000):
            try:
                self.store.heartbeat(self.lease)
            except LeaseLost:
                return  # the next save in the pipeline stops the work
            except redis.RedisError as e:
                log.warning("heartbeat failed: %s", type(e).__name__)

    def __enter__(self):
        self.start()

    def __exit__(self, *_):
        self.stopped.set()
        self.join()


class Worker:
    def __init__(self, store: Store, settings: Settings, name=None):
        self.store, self.name = store, name or f"{socket.gethostname()}-{os.getpid()}"
        self.dry, self.live = dry_pipeline(store, settings), live_pipeline(store, settings)
        self.stopping = False

    def once(self, block_ms=2000) -> bool:
        lease = self.store.claim(self.name, block_ms)
        if not lease:
            return False
        dry = self.store.job(lease.job_id)["dry_run"]
        pipeline = self.dry if dry else self.live
        log.info("job %s started, dry_run=%s", lease.job_id, dry)
        try:
            with Heartbeat(self.store, lease):
                if pipeline:
                    pipeline.run(lease)
                else:
                    self.store.finish(lease, "failed", error="live mode is not set up on this worker")
            log.info("job %s finished", lease.job_id)
        except LeaseLost:
            log.warning("job %s now belongs to another worker", lease.job_id)
        except Exception:  # stays in the queue: delivered again after the lease, at most max_deliveries times
            log.exception("job %s failed, it will be delivered again", lease.job_id)
        return True

    def forever(self):
        while not self.stopping:
            try:
                self.once()
            except redis.RedisError as e:
                log.warning("Redis is not answering: %s", type(e).__name__)
                time.sleep(1)


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    s = Settings()
    store = Store(redis.Redis.from_url(s.redis_url, decode_responses=True), s.lease_seconds, s.max_deliveries)
    store.setup()
    worker = Worker(store, s)

    def stop(*_):
        worker.stopping = True  # finish the current job; if there is no time for that, another worker continues it
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    log.info("worker %s ready, live mode %s", worker.name, "ON, calls cost money" if worker.live else "off")
    worker.forever()


if __name__ == "__main__":
    main()
