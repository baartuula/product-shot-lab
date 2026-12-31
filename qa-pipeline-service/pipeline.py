import logging
import time
from decimal import Decimal
from typing import Annotated, Callable, Literal, Protocol
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Money = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=6)]
Text = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)
]
MAX_RETRIES = 2


class Request(BaseModel):
    model_config = ConfigDict(extra="forbid")
    product: Text
    prompt: Text
    max_cost_usd: Money


class Assessment(BaseModel):
    verdict: Literal["pass", "review", "reject"]
    reason: Text


class Provider(Protocol):
    cost_usd: Decimal

    def generate(self, request: Request, feedback: str | None) -> str: ...
    def assess(self, request: Request, image: str) -> Assessment: ...


class Attempt(BaseModel):
    cost_usd: Money
    feedback: str | None
    assessment: Assessment | None = None
    artifact: str | None = None


class Job(BaseModel):
    id: str = Field(default_factory=lambda: uuid4().hex)
    request: Request
    status: Literal["queued", "running", "pass", "review", "reject"] = "queued"
    attempts: list[Attempt] = Field(default_factory=list)
    total_cost_usd: Money = Decimal(0)
    reason: str | None = None
    created_at: float = Field(default_factory=time.time)
    latency_ms: int | None = None

    def finish(self, status, reason):
        self.status = status
        self.reason = reason
        self.latency_ms = max(0, round((time.time() - self.created_at) * 1000))


def run(job: Job, provider: Provider, save: Callable[[Job], None]):
    feedback = None
    for index in range(MAX_RETRIES + 1):
        cost = provider.cost_usd
        if job.total_cost_usd + cost > job.request.max_cost_usd:
            job.finish("review", "budget_exhausted")
            break
        attempt = Attempt(cost_usd=cost, feedback=feedback)
        job.attempts.append(attempt)
        job.total_cost_usd += cost
        job.status = "running"
        save(job)
        logging.info(
            "job=%s attempt=%d cost_usd=%s total_usd=%s",
            job.id,
            index + 1,
            cost,
            job.total_cost_usd,
        )
        try:
            attempt.artifact = provider.generate(job.request, feedback)
            result = provider.assess(job.request, attempt.artifact)
        except Exception as exc:
            logging.error("job=%s provider_error=%s", job.id, type(exc).__name__)
            job.finish("review", "provider_error")
            break
        attempt.assessment = result
        if result.verdict != "reject" or index == MAX_RETRIES:
            job.finish(result.verdict, result.reason)
            break
        feedback = result.reason
        save(job)
    save(job)
