import io

import fakeredis
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.config import SERVICE, Settings
from app.main import create_app
from app.store import Store
from app.worker import Worker

PICTURES = SERVICE / "fixtures/pictures"


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    """No test may leave this computer. Localhost stays open for the Redis test."""
    import socket
    real = socket.socket.connect

    def connect(self, address):
        if isinstance(address, tuple) and address[0] not in ("127.0.0.1", "::1", "localhost"):
            raise AssertionError(f"a test tried to reach {address}")
        return real(self, address)
    monkeypatch.setattr(socket.socket, "connect", connect)
    for name in ("COMFY_CLOUD_API_KEY", "ANTHROPIC_API_KEY", "LIVE_ENABLED"):
        monkeypatch.delenv(name, raising=False)


@pytest.fixture
def settings(tmp_path):
    return Settings(data_dir=tmp_path)


@pytest.fixture
def store(settings):
    s = Store(fakeredis.FakeRedis(decode_responses=True), settings.lease_seconds, settings.max_deliveries)
    s.setup()
    return s


@pytest.fixture
def worker(store, settings):
    return Worker(store, settings, "w1")


@pytest.fixture
def api(store, settings):
    with TestClient(create_app(settings, store)) as c:
        yield c


@pytest.fixture
def add(api):
    def add(photo="tea-box", **data):
        body = photo if isinstance(photo, bytes) else (PICTURES / f"{photo}-input.jpg").read_bytes()
        return api.post("/jobs", files={"photo": ("p.jpg", body)}, data={"scene": "Stone worktop.", **data})
    return add


def png(size=(300, 200), colour="red", mode="RGB"):
    out = io.BytesIO()
    Image.new(mode, size, colour).save(out, "PNG")
    return out.getvalue()
