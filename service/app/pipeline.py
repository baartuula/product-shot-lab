"""One job from start to end: make a picture, check it, and on a reject try again with a new seed."""
import logging
import time
from pathlib import Path

from . import images
from .config import Settings
from .generators import GenerationFailed, Task
from .models import Attempt, AttemptReport, Job, Report, Verdict
from .qa import NotCharged, unsure
from .store import Lease, Store, failed, now

log = logging.getLogger(__name__)


def folder(settings: Settings, job_id) -> Path:
    return settings.data_dir / "jobs" / job_id


def report(store: Store, job_id) -> Report:
    attempts = [AttemptReport(**row) for row in store.rows(job_id)]

    def total(field):
        return round(sum(getattr(a, field) or 0 for a in attempts), 5)  # an unknown cost is left out here and shown by cost_incomplete
    return Report(job=Job(**store.job(job_id)), attempts=attempts, cost_incomplete=any(a.cost_incomplete for a in attempts),
                  **{f: total(f) for f in ("estimated_cost_credits", "spent_credits", "qa_cost_usd", "reserved_credits", "qa_reserved_usd")})


class Pipeline:
    def __init__(self, store: Store, settings: Settings, generator, qa):
        self.store, self.s, self.generator, self.qa = store, settings, generator, qa

    def run(self, lease: Lease):
        job = self.store.job(lease.job_id)
        try:
            original = (folder(self.s, lease.job_id) / job["input_file"]).read_bytes()
        except FileNotFoundError:  # the API lost Redis while adding the job, removed the photo and told the client that it failed
            self.store.finish(lease, "failed", error="the photo is missing: this job was not accepted")
            return
        verdict = None
        try:
            for n in range(1, self.s.max_attempts + 1):
                verdict = self._attempt(lease, job, original, n)
                if verdict.status != "reject":
                    break
        except GenerationFailed as e:
            row = self.store.attempts(lease.job_id)[n]["row"]
            self.store.finish(lease, "failed", qa_status=row["qa_status"], error=str(e))
        else:
            self.store.finish(lease, "done", qa_status=verdict.status)
        # A copy for people who look into the folder. It can be missing after a crash: the API always builds the report from Redis.
        try:
            images.write(folder(self.s, lease.job_id) / "report.json", report(self.store, lease.job_id).model_dump_json(indent=1).encode())
        except OSError as e:
            log.warning("no report.json for job %s: %s", lease.job_id, type(e).__name__)

    def _attempt(self, lease, job, original, n) -> Verdict:
        """Each step is saved. A second worker picks up after the last saved one."""
        saved = self.store.attempts(job["id"]).get(n)
        if not saved:
            seed = self.s.seed_first + n - 1
            row = Attempt(time=now(), job_id=job["id"], attempt=n, state="started", dry_run=job["dry_run"], seed=seed, **self.generator.about)
            saved = {"state": "started", "progress": {}, "row": row.model_dump(exclude={"state", "cost_incomplete"})}
        if saved["state"] == "checked":
            return Verdict.model_validate(saved["verdict"])
        if saved["state"] == "failed":
            raise GenerationFailed(saved["row"]["error"])
        if saved["state"] == "started":
            try:
                saved = self._generate(lease, job, original, n, saved)
            except GenerationFailed as e:
                self.store.save_attempt(lease, n, failed(self.store.attempts(job["id"])[n], str(e)))
                raise
        time.sleep(self.s.dry_run_step_seconds if job["dry_run"] else 0)
        return self._check(lease, job, original, n, saved)

    def _check(self, lease, job, original, n, saved) -> Verdict:
        def save(state, **changes):
            saved["state"], saved["row"] = state, {**saved["row"], "time": now(), **changes}
            self.store.save_attempt(lease, n, saved)

        def done(verdict, **changes):
            saved["verdict"] = verdict.model_dump()
            save("checked", qa_status=verdict.status, **changes)
            return verdict

        row, paid = saved["row"], not job["dry_run"]
        if saved["state"] == "checking":  # only a paid check has this state
            return done(unsure("The paid check was interrupted. It may have been charged, so it was not repeated. A person has to look."))
        if paid:
            used = sum((r["qa_cost_usd"] or 0) + r["qa_reserved_usd"] for r in self.store.rows(job["id"]))
            if used + self.s.qa_reserve_usd > self.s.job_qa_usd_limit:
                return done(unsure(f"Not checked, QA limit of the job: {used:.2f} USD used + {self.s.qa_reserve_usd:.2f} reserve "
                                   f"is over {self.s.job_qa_usd_limit:.2f}."))
            # written before the call: after a crash we know that something may have been paid for
            save("checking", qa_model=self.qa.model, qa_calls=row["qa_calls"] + 1, qa_cost_usd=None, qa_reserved_usd=self.s.qa_reserve_usd)
        result = (folder(self.s, job["id"]) / saved["picture"]).read_bytes()
        try:
            checked = self.qa.check(original, result, job["scene"])
        except NotCharged:
            save("generated", qa_cost_usd=0.0, qa_reserved_usd=0.0)
            raise  # delivered again after the lease
        cost = {} if checked.cost_usd is None else {"qa_cost_usd": checked.cost_usd, "qa_reserved_usd": 0.0}
        return done(checked.verdict, qa_model=checked.model, **({} if paid else {"qa_calls": 1}), **cost)

    def _generate(self, lease, job, original, n, saved):
        def save(progress):
            reserved = progress.get("reserved", 0.0)
            credits = progress.get("credits", None if reserved else 0.0)
            saved["progress"] = progress
            saved["row"].update(reserved_credits=reserved, estimated_cost_credits=credits, spent_credits=credits)
            self.store.save_attempt(lease, n, saved)
        save(saved["progress"])
        p = self.generator.generate(Task(job["id"], n, saved["row"]["seed"], job["scene"], original, job["input_sha256"], saved["progress"], save))
        try:
            extension = images.FORMATS[images.open_image(p.data)[1]][0]
        except images.BadImage:
            raise GenerationFailed("the generator returned a file that is not a picture") from None
        file = f"attempt-{n}.{extension}"
        self.store.heartbeat(lease)  # still ours? a replaced worker must not touch the files
        images.write(folder(self.s, job["id"]) / file, p.data)
        saved = {**saved, "state": "generated", "picture": file, "row": {
            **saved["row"], "time": now(), "model": p.model, "model_version": p.model_version, "license": p.license, "recorded_seed": p.recorded_seed,
            "estimated_cost_credits": p.estimated_credits, "spent_credits": p.spent_credits, "note": p.note}}
        self.store.save_attempt(lease, n, saved)
        return saved
