"""Settings. Everything comes from the environment; the defaults are a dry run that cannot spend money."""
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(extra="ignore")

    redis_url: str = "redis://localhost:6379/0"
    data_dir: Path = SERVICE / "data"
    fixtures_dir: Path = SERVICE / "fixtures"

    max_upload_mb: int = 15
    max_retries: int = Field(2, ge=0, le=2)  # new seeds after a reject
    seed_first: int = 4101

    lease_seconds: float = Field(30, gt=0)  # a worker silent for this long loses its job
    max_deliveries: int = Field(5, ge=1)  # a job that keeps killing workers is failed, not looped forever
    dry_run_step_seconds: float = Field(0, ge=0)  # slows a dry run down so a crash can be tested

    # Live mode: real, paid calls. All of these are needed at once.
    live_enabled: bool = False
    live_credit_limit: float = Field(0, ge=0)  # total for the whole service, not per job
    comfy_base_url: str = "https://cloud.comfy.org"
    comfy_cloud_api_key: SecretStr = SecretStr("")
    anthropic_api_key: SecretStr = SecretStr("")
    qa_model: str = "claude-opus-5-6"

    # Measured in the batch series: credits = GPU seconds x rate, plus a margin until the bill is known
    credits_per_gpu_second: float = 0.274
    cost_margin: float = 1.1
    reserve_credits: float = 12.0
    max_running_seconds: float = 36
    max_queue_seconds: float = 900

    @property
    def max_attempts(self) -> int:
        return 1 + self.max_retries
