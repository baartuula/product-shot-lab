"""The shapes that cross a boundary: the QA verdict, the job and the report."""
from typing import Literal

from pydantic import BaseModel, ConfigDict

QaStatus = Literal["pass", "review", "reject"]
Where = Literal["full", "top_left", "top_right", "bottom_left", "bottom_right"]


class Defect(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["shape", "colour", "print", "texture", "scene", "artifact"]
    severity: Literal["minor", "major"]
    where: Where
    description: str


class Verdict(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: QaStatus
    defects: list[Defect]
    reason: str


class Job(BaseModel):
    id: str
    status: Literal["queued", "running", "done", "failed"]
    dry_run: bool
    scene: str
    created_at: str
    finished_at: str | None = None
    qa_status: QaStatus | None = None  # verdict on the last attempt
    attempts: int = 0
    deliveries: int = 0  # more than 1 means a worker died and another one took over
    error: str | None = None


class Attempt(BaseModel):
    """One picture and its verdict. This is also one row of the log."""
    time: str
    job_id: str
    attempt: int
    dry_run: bool
    model: str
    model_version: str
    license: str
    seed: int  # the seed this attempt asked for
    recorded_seed: int | None  # dry run: the seed the saved picture was really made with
    qa_model: str
    qa_status: QaStatus
    estimated_cost_credits: float | None  # what the picture costs to generate, also in a dry run
    spent_credits: float | None  # 0 in a dry run
    qa_cost_usd: float | None
    note: str


class AttemptReport(Attempt):
    verdict: Verdict


class Report(BaseModel):
    job: Job
    attempts: list[AttemptReport]
    estimated_cost_credits: float
    spent_credits: float
