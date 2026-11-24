"""The photos of a deal or an account on the map panel.

They live in their own WorkDrive team folder, apart from the project folders:
    Photos - Raw footage / Projects Photos / <CRM deal pipeline> / <project folder> / photos

The project folders are named by hand ("Northen Farms - D-0591", "Dura-Pak- Lachine ,QC- D0487", "YAYA Belleville"),
so a deal is found by its number first and an account by the start of its name. Read-only: the images are read
through the same MCP download tool as the Client Data, shrunk, and kept on disk.
"""

import asyncio
import io
import logging
import re
import time
from pathlib import Path

from backend.core.errors import ServiceError
from backend.features.projects.workdrive import Scanner
from backend.features.projects.zoho import ZohoReader, normalize, rows

logger = logging.getLogger("checkpoint.zoho")

TEAM_FOLDER = "photosrawfootage"
PROJECTS = ("projectsphotos", "projectphotos")
INDEX_SECONDS = 600
MAX_FOLDERS = 12  # folders returned for one record
MAX_DOWNLOAD = 12 * 1024 * 1024
SIZES = {"thumb": 360, "large": 1600}
CACHE_FILES = 1500
IMAGES = {"jpg", "jpeg", "png", "webp", "gif", "heic", "heif"}  # the phones of the team save HEIC
STOP = {
    "the", "and", "et", "of", "de", "du", "la", "le", "les", "des", "inc", "corp", "corporation",
    "ltd", "ltee", "limited", "co", "company", "llc", "canada",
}
NUMBER = re.compile(r"(?<![A-Za-z0-9])D[-\s]?0*(\d{1,5})(?!\d)", re.IGNORECASE)

_index: dict = {"at": 0.0, "team": "", "data": None}
_lock: asyncio.Lock | None = None
_gate: asyncio.Semaphore | None = None
# What may be served: the photos listed for a record (a visitor cannot ask for any other WorkDrive file).
_listed: dict[str, str] = {}


def numbers_of(name: str) -> set[int]:
    return {int(n) for n in NUMBER.findall(name or "")}


def account_prefix(name: str) -> str:
    """The start of an account's name that its folders begin with: 'Ya Ya Foods Corp.' -> 'yaya'."""
    words = [w for w in re.findall(r"[a-z0-9]+", (name or "").casefold()) if w not in STOP]
    if not words:
        return ""
    prefix = words[0] if len(words[0]) >= 5 else "".join(words[:2])
    return prefix if len(prefix) >= 4 else ""


def matching(folders, numbers, account, own_deal=False):
    """The project folders of a record: [(folder, 'number' | 'account')], the ones named by number first.
    For one deal (`own_deal`), a folder of the account that carries another deal's number is not taken."""
    wanted = set().union(*(numbers_of(value) for value in numbers)) if numbers else set()
    prefix = account_prefix(account)
    found, seen = [], set()
    for folder in folders:
        if wanted & numbers_of(folder["name"]):
            found.append((folder, "number"))
            seen.add(folder["id"])
    for folder in folders:
        if folder["id"] in seen or not prefix or not normalize(folder["name"]).startswith(prefix):
            continue
        if own_deal and numbers_of(folder["name"]):
            continue
        found.append((folder, "account"))
        seen.add(folder["id"])
    return found


async def _build_index(reader: ZohoReader, team_id: str):
    body = await reader.read("team_folders", {"team_id": team_id, "page[limit]": 50}, fresh=True)
    root = None
    for row in rows(body, ("data",)):
        attrs = row.get("attributes", row)
        if normalize(attrs.get("name") or attrs.get("display_attr_name")) == TEAM_FOLDER:
            root = str(row.get("id") or "")
            break
    if not root:
        raise ServiceError(404, "The team folder 'Photos - Raw footage' was not found in WorkDrive.")
    scanner = Scanner(reader, root, fresh=True)
    projects = next(
        (f for f in await scanner.children(root, "folder") if normalize(f["name"]) in PROJECTS), None
    )
    if not projects:
        raise ServiceError(404, "No 'Projects Photos' folder in 'Photos - Raw footage'.")
    pipelines = await scanner.children(projects["id"], "folder")
    listing = await asyncio.gather(*(scanner.children(p["id"], "folder") for p in pipelines))
    data = {
        p["name"]: {"id": p["id"], "folders": folders}
        for p, folders in zip(pipelines, listing, strict=True)
    }
    _index.update(at=time.monotonic(), team=team_id, data=data)
    return data


async def photo_index(reader: ZohoReader, team_id: str, fresh=False):
    """{pipeline name: {id, folders: [{id, name}]}} of the Projects Photos folder. Read once, then kept: after
    10 minutes the next record still gets the kept list at once while a new one is read in the background."""
    global _lock
    _lock = _lock or asyncio.Lock()
    known = _index["data"] is not None and _index["team"] == team_id
    if known and not fresh:
        if time.monotonic() - _index["at"] >= INDEX_SECONDS and not _lock.locked():
            async def refresh():
                async with _lock:
                    try:
                        await _build_index(reader, team_id)
                    except Exception:  # the kept list is still good
                        logger.exception("Reading the photo folders failed")

            asyncio.ensure_future(refresh())
        return _index["data"]
    async with _lock:
        if known and not fresh and _index["data"] is not None:  # read by another request while this one waited
            return _index["data"]
        return await _build_index(reader, team_id)


async def warm(reader: ZohoReader, team_id: str):
    """Read the photo folders ahead of the first panel (the page of the map just opened). Never fails."""
    try:
        await photo_index(reader, team_id)
    except Exception:  # noqa: BLE001  the panel will say what is wrong when it needs the photos
        logger.info("The photo folders could not be read ahead of time")


async def find(reader: ZohoReader, team_id: str, numbers, account, pipeline="", own_deal=False, fresh=False):
    """The photo folders of a deal (by number, else by account) or of an account (its deals and its name):
    {folders: [{id, name, pipeline, url, match, count, more, photos: [{id, name}]}]}."""
    index = await photo_index(reader, team_id, fresh)
    # The deal's own pipeline first: the same account may have folders in the others.
    ordered = sorted(index.items(), key=lambda item: normalize(item[0]) != normalize(pipeline))
    candidates = [({**f, "pipeline": name}) for name, entry in ordered for f in entry["folders"]]
    found = matching(candidates, numbers, account, own_deal)
    # A deal with a folder of its own does not take the folders of the account.
    chosen = ([m for m in found if m[1] == "number"] if own_deal else []) or found
    chosen = chosen[:MAX_FOLDERS]
    scanner = Scanner(reader, "", fresh=fresh)
    pages = await asyncio.gather(*(scanner.first_page(f["id"], "images") for f, _ in chosen))
    folders = []
    for (folder, how), page in zip(chosen, pages, strict=True):
        photos = [p for p in page if p["name"].rsplit(".", 1)[-1].lower() in IMAGES]
        for photo in photos:
            _listed[photo["id"]] = photo["name"]
        folders.append(
            {
                "id": folder["id"],
                "name": folder["name"],
                "pipeline": folder["pipeline"],
                "url": f"https://workdrive.zoho.com/folder/{folder['id']}",
                "match": how,
                "count": len(photos),
                "more": len(page) >= 50,
                "photos": photos,
            }
        )
    if len(_listed) > 5000:  # a long-running server: keep the most recent
        for key in list(_listed)[:2500]:
            del _listed[key]
    # By number first, then the ones with the most photos: the first folder is the one the panel unfolds.
    folders.sort(key=lambda f: (f["match"] != "number", -f["count"]))
    return {"folders": folders}


def _shrink(data: bytes) -> dict[str, bytes]:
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


async def photo(reader: ZohoReader, directory: Path, photo_id: str, size: str) -> bytes:
    """A listed photo as a JPEG of the asked size ('thumb' or 'large'): cached on disk after the first read."""
    global _gate
    if size not in SIZES or not re.fullmatch(r"[A-Za-z0-9]{10,80}", photo_id):
        raise ServiceError(422, "Unknown photo size.")
    if photo_id not in _listed:
        raise ServiceError(404, "Open the record again to see its photos.")
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / f"{photo_id}-{size}.jpg"
    if path.exists():
        path.touch()
        return path.read_bytes()
    _gate = _gate or asyncio.Semaphore(2)
    async with _gate:
        if path.exists():  # read by another request while this one waited
            return path.read_bytes()
        raw = await reader.download(photo_id, max_bytes=MAX_DOWNLOAD)
        try:
            made = await asyncio.to_thread(_shrink, raw)
        except Exception as exc:  # noqa: BLE001  not an image Pillow reads (HEIC, damaged file, too large)
            logger.info("Photo %s cannot be shown: %s", photo_id, type(exc).__name__)
            raise ServiceError(415, "This photo cannot be shown here: open it in WorkDrive.") from None
        for name, data in made.items():
            (directory / f"{photo_id}-{name}.jpg").write_bytes(data)
        await asyncio.to_thread(_prune, directory)
        return made[size]
