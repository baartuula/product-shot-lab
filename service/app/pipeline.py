"""One job from start to end: make a picture, check it, and on a reject try again with a new seed."""
import time
from pathlib import Path

from . import images
from .config import Settings
from .generators import GenerationFailed, Task
from .models import Attempt, AttemptReport, Job, Report, Verdict
from .store import Lease, Store, now


def folder(settings: Settings, job_id) -> Path:
    return settings.data_dir / "jobs" / job_id


def report(store: Store, job_id) -> Report:
    attempts = [AttemptReport(**a["row"], verdict=a["verdict"]) for a in store.attempts(job_id).values() if a["state"] == "checked"]
    return Report(job=Job(**store.job(job_id)), attempts=attempts,
                  estimated_cost_credits=round(sum(a.estimated_cost_credits or 0 for a in attempts), 3),
                  spent_credits=round(sum(a.spent_credits or 0 for a in attempts), 3))


class Pipeline:
    def __init__(self, store: Store, settings: Settings, generator, qa):
        self.store, self.s, self.generator, self.qa = store, settings, generator, qa

    def run(self, lease: Lease):
        job = self.store.job(lease.job_id)
        original = (folder(self.s, lease.job_id) / job["input_file"]).read_bytes()
        verdict = None
        try:
            for n in range(1, self.s.max_attempts + 1):
                verdict = self._attempt(lease, job, original, n)
                if verdict.status != "reject":
                    break
        except GenerationFailed as e:
            self.store.finish(lease, "failed", error=str(e))
        else:
            self.store.finish(lease, "done", qa_status=verdict.status)
        images.write(folder(self.s, lease.job_id) / "report.json", report(self.store, lease.job_id).model_dump_json(indent=1).encode())

    def _attempt(self, lease, job, original, n) -> Verdict:
        """Each step is saved. A second worker picks up after the last saved one."""
        saved = self.store.attempts(job["id"]).get(n, {"state": "started", "seed": self.s.seed_first + n - 1, "progress": {}})
        if saved["state"] == "checked":
            return Verdict.model_validate(saved["verdict"])
        if saved["state"] == "started":
            saved = self._generate(lease, job, original, n, saved)
        time.sleep(self.s.dry_run_step_seconds if job["dry_run"] else 0)
        picture = saved["picture"]
        result = (folder(self.s, job["id"]) / picture["file"]).read_bytes()
        checked = self.qa.check(original, result, job["scene"])
        row = Attempt(time=now(), job_id=job["id"], attempt=n, dry_run=job["dry_run"], seed=saved["seed"], qa_model=checked.model,
                      qa_status=checked.verdict.status, qa_cost_usd=checked.cost_usd, **picture["row"])
        self.store.save_attempt(lease, n, {**saved, "state": "checked", "row": row.model_dump(), "verdict": checked.verdict.model_dump()})
        return checked.verdict

    def _generate(self, lease, job, original, n, saved):
        def save(progress):
            saved["progress"] = progress
            self.store.save_attempt(lease, n, saved)
        save(saved["progress"])
        p = self.generator.generate(Task(job["id"], n, saved["seed"], job["scene"], original, job["input_sha256"], saved["progress"], save))
        try:
            extension = images.FORMATS[images.open_image(p.data)[1]][0]
        except images.BadImage:
            raise GenerationFailed("the generator returned a file that is not a picture") from None
        file = f"attempt-{n}.{extension}"
        self.store.heartbeat(lease)  # still ours? a replaced worker must not touch the files
        images.write(folder(self.s, job["id"]) / file, p.data)
        saved = {**saved, "state": "generated", "picture": {"file": file, "row": {
            "model": p.model, "model_version": p.model_version, "license": p.license, "recorded_seed": p.recorded_seed,
            "estimated_cost_credits": p.estimated_credits, "spent_credits": p.spent_credits, "note": p.note}}}
        self.store.save_attempt(lease, n, saved)
        return saved
