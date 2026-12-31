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
    qa_status: QaStatus | None = None  # of the last attempt; "review" on a failed job: a person has to check what was paid or made
    attempts: int = 0  # finished ones, checked or failed
    deliveries: int = 0  # more than 1 means a worker died and another one took over
    error: str | None = None


class Attempt(BaseModel):
    """One attempt, from its first step on, whatever its end. This is also one row of the log.
    A cost is null when it is unknown. Then the full reserve stays locked and cost_incomplete is true."""
    time: str  # of the last change of state
    job_id: str
    attempt: int
    state: Literal["started", "generated", "checking", "checked", "failed"]
    dry_run: bool
    model: str | None = None
    model_version: str | None = None
    license: str | None = None
    seed: int  # the seed this attempt asked for
    recorded_seed: int | None = None  # dry run: the seed the saved picture was really made with
    qa_model: str | None = None
    qa_status: QaStatus | None = None
    qa_calls: int = 0  # more than 1: an earlier call was turned away without a charge and made again
    estimated_cost_credits: float | None = 0.0  # what the picture costs to generate, also in a dry run
    spent_credits: float | None = 0.0  # 0 in a dry run
    reserved_credits: float = 0.0  # locked, because the real cost is not known
    qa_cost_usd: float | None = 0.0
    qa_reserved_usd: float = 0.0
    cost_incomplete: bool = False
    error: str | None = None
    note: str = ""


class AttemptReport(Attempt):
    verdict: Verdict | None = None


class Report(BaseModel):
    job: Job
    attempts: list[AttemptReport]
    # Sums of the known costs only. With cost_incomplete the real cost is higher, by at most about the reserved amounts.
    estimated_cost_credits: float
    spent_credits: float
    qa_cost_usd: float
    reserved_credits: float
    qa_reserved_usd: float
    cost_incomplete: bool
