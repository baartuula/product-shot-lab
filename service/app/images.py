"""Everything that touches pixels."""
import base64
import hashlib
import io
import os
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

FORMATS = {"JPEG": ("jpg", "image/jpeg"), "PNG": ("png", "image/png"), "WEBP": ("webp", "image/webp")}
MAX_PIXELS = 50_000_000
OVERLAP = 0.1  # the product stands in the middle, so each quarter reaches a little over the centre lines
VIEW_SIDE = 1536  # longest side of a picture sent to the vision model
WHERE = ("top_left", "top_right", "bottom_left", "bottom_right")


class BadImage(ValueError):
    pass


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def open_image(data: bytes) -> tuple[Image.Image, str]:
    """A checked picture and its format. The size is read from the header, before anything is decoded."""
    try:
        im = Image.open(io.BytesIO(data), formats=list(FORMATS))
        fmt = im.format
        if im.width * im.height > MAX_PIXELS:
            raise BadImage("the picture has too many pixels")
        im.load()
        return im, fmt
    except (UnidentifiedImageError, OSError, SyntaxError, Image.DecompressionBombError) as e:
        raise BadImage("send a JPEG, PNG or WebP picture") from e


def flat(im: Image.Image) -> Image.Image:
    """Upright RGB on white."""
    im = ImageOps.exif_transpose(im)
    if im.mode in ("RGBA", "LA", "PA") or "transparency" in im.info:
        im = im.convert("RGBA")
        im = Image.alpha_composite(Image.new("RGBA", im.size, "white"), im)
    return im.convert("RGB")


def encode(im: Image.Image, fmt="PNG", **options) -> bytes:
    out = io.BytesIO()
    im.save(out, fmt, **options)
    return out.getvalue()


def write(path: Path, data: bytes):
    """A reader sees the whole file or no file, also after a crash."""
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_name(f"{path.name}.{os.getpid()}.part")
    with open(part, "wb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    part.replace(path)


def quarters(im: Image.Image) -> dict[str, Image.Image]:
    """Four enlarged quarters, so that small print and texture are big enough to judge."""
    w, h = im.size
    qw, qh = round(w * (0.5 + OVERLAP / 2)), round(h * (0.5 + OVERLAP / 2))
    boxes = ((0, 0, qw, qh), (w - qw, 0, w, qh), (0, h - qh, qw, h), (w - qw, h - qh, w, h))
    scale = VIEW_SIDE / max(qw, qh)
    size = (max(1, round(qw * scale)), max(1, round(qh * scale)))
    return {name: im.crop(box).resize(size, Image.LANCZOS) for name, box in zip(WHERE, boxes)}


def views(original: bytes, result: bytes) -> dict[str, Image.Image]:
    """The five pictures of one check: the shop photo and the four quarters of the result."""
    shop = flat(open_image(original)[0])
    shop.thumbnail((VIEW_SIDE, VIEW_SIDE), Image.LANCZOS)
    return {"original": shop, **quarters(flat(open_image(result)[0]))}


def as_base64(im: Image.Image) -> str:
    return base64.standard_b64encode(encode(im, "JPEG", quality=92)).decode()
