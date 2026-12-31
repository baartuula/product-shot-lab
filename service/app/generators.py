"""Where a picture comes from: a saved file in a dry run, Comfy Cloud in live mode."""
import copy
import json
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

from PIL import Image

from . import images
from .comfy import ApiError, Client, DuplicateKey
from .config import Settings
from .store import BudgetExceeded, Store

DONE = ("succeeded", "failed", "canceled", "expired")
KEY_LIFETIME = 23 * 3600  # Comfy forgets an Idempotency-Key after 24 h; a later resend could pay twice
PATIENCE = 600  # seconds without an answer, or since the first attempt to cancel
MODEL = {"model": "FLUX 3 Image Klein", "model_version": "flux3-image-klein-int8-convrot.safetensors, 16 steps, cfg 1, euler/simple",
         "license": "FLUX Kommunity License v1.0"}


class GenerationFailed(Exception):
    """There will be no picture, and asking again would not help."""


@dataclass
class Task:
    job_id: str
    attempt: int
    seed: int
    scene: str
    original: bytes
    original_sha256: str  # of the uploaded bytes
    progress: dict  # what an earlier worker already did for this attempt; "reserved" and "credits" hold its cost
    save: Callable[[dict], None]  # stores progress; raises LeaseLost when the job has another owner


@dataclass
class Picture:
    data: bytes
    model: str
    model_version: str
    license: str
    estimated_credits: float | None
    spent_credits: float | None
    recorded_seed: int | None = None
    note: str = ""


class SavedPictures:
    """Dry run. A known shop photo gets the pictures that were really made from it, any other photo gets a placeholder."""
    about = {}  # known only when the picture is chosen

    def __init__(self, folder: Path, step_seconds=0.0):
        self.folder, self.step_seconds = Path(folder) / "pictures", step_seconds
        self.manifest = json.loads((Path(folder) / "manifest.json").read_text())
        self.products = {images.sha256(self._read(p["input"])): p for p in self.manifest["products"].values()}

    def _read(self, name):
        return (self.folder / name).read_bytes()

    def verdicts(self) -> dict[str, dict]:
        return {images.sha256(self._read(t["picture"])): t["verdict"] for p in self.products.values() for t in p["takes"]}

    def generate(self, task: Task) -> Picture:
        time.sleep(self.step_seconds)
        product = self.products.get(task.original_sha256)
        if not product:
            return Picture(self._placeholder(task), "none", "placeholder drawn by the service", "not applicable", 0.0, 0.0,
                           note="Dry run: no saved picture for this photo, so this is a placeholder on a plain background.")
        takes = product["takes"]
        take = takes[min(task.attempt, len(takes)) - 1]
        note = "Dry run: saved picture, the scene text was not used."
        if task.attempt > len(takes):
            note = f"Dry run: no picture was ever made with seed {task.seed}, so the last saved one is shown again. The scene text was not used."
        m = self.manifest
        return Picture(self._read(take["picture"]), m["model"], m["model_version"], m["license"], take["credits"], 0.0, take["seed"], note)

    @staticmethod
    def _placeholder(task):
        product = images.flat(images.open_image(task.original)[0])
        product.thumbnail((700, 700), Image.LANCZOS)
        canvas = Image.new("RGB", (1024, 1024), (188 + task.seed % 20, 190, 184))
        canvas.paste(product, ((1024 - product.width) // 2, (1024 - product.height) // 2))
        return images.encode(canvas, "PNG")


def prompt(scene: str) -> str:
    return ("A real commercial advertising photograph, shot with a camera and an 85mm lens, not a 3D render. "
            "Take the product from <ref_image_0> with its exact shape, proportions, colours, materials and every printed or painted detail. "
            "Nothing covers the product. It rests flat on the surface with a soft dark contact shadow right at its base. "
            "Every prop is small and entirely inside the frame. No bright outline along the edges of the product. " + scene)


def build_graph(base: dict, asset_id, file_name, scene, seed, tag) -> dict:
    g = copy.deepcopy(base)
    g["1"]["inputs"]["image"] = {"__type": "core/ASSET", "info": {"id": asset_id, "file_path": file_name}}
    g["6"]["inputs"]["text"] = prompt(scene)
    g["9"]["inputs"]["seed"] = seed
    g["11"]["inputs"]["filename_prefix"] = tag
    return g


class ComfyCloud:
    """Live. Sends one paid job per attempt, at most once, also when the worker dies halfway."""
    about = MODEL

    def __init__(self, client: Client, store: Store, settings: Settings, now=time.time, sleep=time.sleep):
        self.client, self.store, self.s, self.now, self.sleep = client, store, settings, now, sleep
        self.base = json.loads((Path(__file__).parent / "workflow.json").read_text())

    def generate(self, task: Task) -> Picture:
        p = dict(task.progress)
        if "failed" in p:  # an earlier worker already knew the end
            raise GenerationFailed(p["failed"])
        if "graph" not in p:
            asset = self.client.upload(task.original, f"{task.job_id}.png", "image/png")
            tag = f"psl-{task.job_id}-{task.attempt}"
            p = {"graph": build_graph(self.base, asset, f"{task.job_id}.png", task.scene, task.seed, tag),
                 "tag": tag, "idem": str(uuid.uuid5(uuid.NAMESPACE_URL, tag))}
            task.save(p)
        if "comfy_job" not in p:
            p = self._submit(task, p)
        done = self._wait(task, p)
        ms = (done.get("metrics") or {}).get("execution_ms")
        credits = None
        if isinstance(ms, (int, float)) and ms > 0:  # otherwise the cost is unknown and the full reserve stays counted
            credits = round(ms / 1000 * self.s.credits_per_gpu_second * self.s.cost_margin, 3)
            self.store.settle(task.job_id, task.attempt, credits)
            p = {**p, "reserved": 0.0, "credits": credits}
            task.save(p)  # now, because the download below can still fail
        if done["status"] != "succeeded":
            self._fail(task, p, self.client.clean(f"Comfy job {p['comfy_job']} ended as {done['status']}: {done.get('error')}"))
        outputs = {o["node_id"]: o["id"] for o in done.get("outputs") or []}
        if "11" not in outputs:
            self._fail(task, p, f"Comfy job {p['comfy_job']} has no picture")
        return Picture(self.client.download(outputs["11"]), **MODEL, estimated_credits=credits, spent_credits=credits,
                       note="Cost worked out from GPU time, not from the bill." if credits else "Cost unknown, the full reserve is counted.")

    @staticmethod
    def _fail(task, p, reason, **cost):
        task.save({**p, **cost, "failed": reason})
        raise GenerationFailed(reason)

    def _submit(self, task, p):
        again = "sent" in p
        job = None
        if again:
            job = self.client.find_by_tag(p["tag"], looks=1)
            if not job and self.now() - p["sent"] > KEY_LIFETIME:
                self._fail(task, p, f"an old request ({p['tag']}) has no visible job and its key has expired, so it was not sent again")
        if not job:
            try:
                self.store.reserve(task.job_id, task.attempt, self.s.reserve_credits, self.s.live_credit_limit, self.s.job_credit_limit)
            except BudgetExceeded as e:
                self._fail(task, p, str(e))
            if not again:
                p = {**p, "sent": self.now(), "reserved": self.s.reserve_credits}
                task.save(p)  # written before the request: after a crash we know that something may have been paid for
            try:
                job = self.client.submit(p["graph"], p["idem"], unclear=again)
            except DuplicateKey:
                job = self.client.find_by_tag(p["tag"])
                if not job:
                    raise  # accepted but not visible yet: the next delivery looks again
            except ApiError as e:
                self.store.settle(task.job_id, task.attempt, 0)
                self._fail(task, p, f"Comfy refused the job, nothing was charged: {e}", reserved=0.0, credits=0.0)
        p = {**p, "comfy_job": job}
        task.save(p)
        return p

    def _wait(self, task, p) -> dict:
        """Asks until the job ends. Too long in the queue or on the GPU: cancels it, because GPU time is money."""
        job, heard, cancel_since, cancelled = p["comfy_job"], self.now(), None, False
        while True:
            try:
                j = self.client.job(job)
                heard = self.now()
            except ApiError as e:
                if not e.passing:
                    raise
                j = {"status": "no answer"}
            if j["status"] in DONE:
                return j
            t = self.now()
            if j["status"] == "running" and "running_since" not in p:
                p = {**p, "running_since": t}
                task.save(p)  # so a restart does not start the clock again
            late = "running_since" in p and t - p["running_since"] > self.s.max_running_seconds
            stuck = "running_since" not in p and t - p["sent"] > self.s.max_queue_seconds
            if cancel_since is None and (late or stuck):
                cancel_since = t
            if cancel_since is not None and not cancelled:
                try:
                    self.client.cancel(job)
                    cancelled = True
                except ApiError:
                    pass  # try again after the next look
            if t - (heard if cancel_since is None else cancel_since) > PATIENCE:
                self._fail(task, p, f"Comfy job {job} did not finish and may still be running (last status: {j['status']}). "
                                    "Its full reserve stays counted. Check it on the Comfy website.")
            self.sleep(2)
