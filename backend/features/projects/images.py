"""WorkDrive images for the pages: read through the MCP download tool, shrunk, kept on disk.

The browser cannot open a WorkDrive file (it asks for a Zoho sign-in), so the server reads the image, makes a
small and a large JPEG of it (HEIC from an iPhone included) and keeps both. WorkDrive answers in seconds, so a page
can ask for an image that is not kept yet: `start` reads it in the background and the page asks again.
"""

import asyncio
import io
import logging
import re
import time
from pathlib import Path

from backend.core.errors import ServiceError
from backend.features.projects.zoho import ZohoReader

logger = logging.getLogger("checkpoint.zoho")

SIZES = {"thumb": 360, "large": 1600}
CACHE_FILES = 3000
MAX_DOWNLOAD = 12 * 1024 * 1024
FAILED_SECONDS = 600
ID = re.compile(r"[A-Za-z0-9]{10,80}")

_gate: asyncio.Semaphore | None = None
_running: dict[str, asyncio.Task] = {}
# A file that cannot be shown is not asked for again at once: {file id: (when, message)}.
_failed: dict[str, tuple[float, str]] = {}


def shrink(data: bytes) -> dict[str, bytes]:
    from PIL import Image, ImageOps

    try:
        from pillow_heif import register_heif_opener

        register_heif_opener()
    except ImportError:  # without it a HEIC photo is shown as a link to WorkDrive
        pass
    Image.MAX_IMAGE_PIXELS = 120_000_000
    image = ImageOps.exif_transpose(Image.open(io.BytesIO(data)))
    image = image.convert("RGB")
    result = {}
    for size, edge in SIZES.items():
        copy = image.copy()
        copy.thumbnail((edge, edge))
        out = io.BytesIO()
        copy.save(out, "JPEG", quality=80 if size == "thumb" else 84, optimize=True)
        result[size] = out.getvalue()
    return result


def _prune(directory: Path):
    files = sorted(directory.glob("*.jpg"), key=lambda p: p.stat().st_mtime)
    for path in files[: max(0, len(files) - CACHE_FILES)]:
        path.unlink(missing_ok=True)


def check(file_id: str, size: str):
    if size not in SIZES or not ID.fullmatch(file_id):
        raise ServiceError(422, "Unknown photo size.")


def kept(directory: Path, file_id: str, size: str) -> bytes | None:
    """The image as kept on disk, or None."""
    check(file_id, size)
    path = directory / f"{file_id}-{size}.jpg"
    if not path.exists():
        return None
    path.touch()
    return path.read_bytes()


def failure(file_id: str) -> str:
    """Why the image cannot be shown ('' when nothing is known against it)."""
    found = _failed.get(file_id)
    if found and time.monotonic() - found[0] < FAILED_SECONDS:
        return found[1]
    _failed.pop(file_id, None)
    return ""


async def _read(reader: ZohoReader, directory: Path, file_id: str):
    global _gate
    _gate = _gate or asyncio.Semaphore(2)  # WorkDrive gains nothing from more at once
    async with _gate:
        if kept(directory, file_id, "thumb") is not None:
            return
        try:
            raw = await reader.download(file_id, max_bytes=MAX_DOWNLOAD)
        except ServiceError as exc:
            _failed[file_id] = (time.monotonic(), exc.detail)
            raise
        try:
            made = await asyncio.to_thread(shrink, raw)
        except Exception as exc:  # noqa: BLE001  not an image Pillow reads (damaged file, too large)
            logger.info("Image %s cannot be shown: %s", file_id, type(exc).__name__)
            message = "This image cannot be shown here: open it in WorkDrive."
            _failed[file_id] = (time.monotonic(), message)
            raise ServiceError(415, message) from None
        directory.mkdir(parents=True, exist_ok=True)
        for name, data in made.items():
            (directory / f"{file_id}-{name}.jpg").write_bytes(data)
        await asyncio.to_thread(_prune, directory)


async def fetch(reader: ZohoReader, directory: Path, file_id: str, size: str) -> bytes:
    """The image of the asked size ('thumb' or 'large'), read from WorkDrive first if it is not kept yet."""
    found = kept(directory, file_id, size)
    if found is not None:
        return found
    task = _running.get(file_id) or asyncio.ensure_future(_read(reader, directory, file_id))
    _running[file_id] = task
    try:
        await asyncio.shield(task)
    finally:
        if task.done() and _running.get(file_id) is task:
            del _running[file_id]
    found = kept(directory, file_id, size)
    if found is None:
        raise ServiceError(502, "The image could not be read from WorkDrive.")
    return found


def start(reader: ZohoReader, directory: Path, file_id: str) -> str:
    """Read an image in the background when it is not kept: 'ready', 'pending' or 'failed'."""
    check(file_id, "thumb")
    if kept(directory, file_id, "thumb") is not None:
        return "ready"
    if failure(file_id):
        return "failed"
    if file_id not in _running or _running[file_id].done():
        task = asyncio.ensure_future(_read(reader, directory, file_id))

        def done(finished: asyncio.Task):
            if _running.get(file_id) is finished:
                del _running[file_id]
            if not finished.cancelled():
                finished.exception()  # read: the reason is kept in _failed, nothing else to say

        task.add_done_callback(done)
        _running[file_id] = task
    return "pending"
