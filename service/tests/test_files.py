"""Things that are easy to break without noticing."""
import json
import subprocess
import sys

import yaml

from app.config import SERVICE
from app.models import Verdict

PICTURES = SERVICE / "fixtures/pictures"


def test_every_picture_has_attribution_and_a_use():
    manifest = json.loads((SERVICE / "fixtures/manifest.json").read_text())
    used = {p["input"] for p in manifest["products"].values()} | {t["picture"] for p in manifest["products"].values() for t in p["takes"]}
    assert {f.name for f in PICTURES.iterdir()} == used
    text = (SERVICE / "fixtures/ATTRIBUTION.md").read_text()
    figures = {f.name for f in (SERVICE / "docs").iterdir()}
    assert all(f"`{name}`" in text for name in used | figures)
    for p in manifest["products"].values():
        for t in p["takes"]:
            Verdict.model_validate(t["verdict"])


def test_compose_is_safe_by_default():
    c = yaml.safe_load((SERVICE / "docker-compose.yml").read_text())["services"]
    assert set(c) == {"redis", "api", "worker"}
    assert c["api"]["ports"] == ["127.0.0.1:${PORT:-8000}:8000"] and "ports" not in c["redis"]
    assert c["worker"]["environment"]["LIVE_ENABLED"] == "${LIVE_ENABLED:-false}"
    assert not any("KEY" in name for name in c["api"]["environment"])


def test_dry_run_does_not_load_the_paid_sdk():
    code = "import sys, app.worker, app.main; sys.exit('anthropic' in sys.modules)"
    assert subprocess.run([sys.executable, "-c", code], cwd=SERVICE).returncode == 0
