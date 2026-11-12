"""Sample data sets: real deals' spreadsheets kept on the server, to try the analysis without a Zoho scan.

A set is a folder of `<data dir>/samples/<set>/` holding the spreadsheets (in sub-folders as in Client
Data) and an optional `sample.json` with the deal (`number`, `name`, `account`, `pipeline`, `stage`)
and `selected`, the relative paths of the files to preselect (an analysis takes 8 files at most).
The folder is not part of the code: the files are client data and stay out of git and of the image.
A file is only ever reached through an id found in the listing, never through a path from the user.
"""

import hashlib
import json
from pathlib import Path

from backend.core.errors import ServiceError
from backend.features.data_analysis.documents import DOCUMENT_EXT
from backend.features.data_analysis.tables import ANALYZABLE

PREFIX = "sample~"
DEAL_KEYS = ("number", "name", "account", "pipeline", "stage")


def root_of(settings) -> Path:
    return settings.data_dir / "samples"


def file_id(set_id: str, relative: str) -> str:
    return f"{PREFIX}{set_id}~{hashlib.sha1(relative.encode()).hexdigest()[:10]}"


def is_sample(file_id_: str) -> bool:
    return file_id_.startswith(PREFIX)


def read_meta(folder: Path) -> dict:
    try:
        meta = json.loads((folder / "sample.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return meta if isinstance(meta, dict) else {}


def deal_of(meta: dict, set_id: str) -> dict:
    deal = {k: str(meta[k]) for k in DEAL_KEYS if meta.get(k)}
    deal.setdefault("number", set_id)
    return deal


def listing(settings) -> list[dict]:
    """The sample sets with their analyzable files. Empty when nothing is installed."""
    root = root_of(settings)
    if not root.is_dir():
        return []
    sets = []
    for folder in sorted(
        p
        for p in root.iterdir()
        if p.is_dir() and "~" not in p.name and not p.name.startswith(".")
    ):
        meta = read_meta(folder)
        preselected = {p for p in meta.get("selected") or [] if isinstance(p, str)}
        files = []
        for path in sorted(folder.rglob("*")):
            relative = path.relative_to(folder)
            if (
                not path.is_file()
                or path.suffix.lstrip(".").lower() not in ANALYZABLE | DOCUMENT_EXT
                or path.is_symlink()
                or any(part.startswith(".") for part in relative.parts)
            ):
                continue
            files.append(
                {
                    "id": file_id(folder.name, relative.as_posix()),
                    "name": path.name,
                    "folder": ""
                    if relative.parent == Path(".")
                    else relative.parent.as_posix(),
                    "ext": path.suffix.lstrip(".").lower(),
                    "size": path.stat().st_size,
                    "selected": relative.as_posix() in preselected,
                }
            )
        if not files:
            continue
        deal = deal_of(meta, folder.name)
        sets.append(
            {
                "id": folder.name,
                "label": meta.get("label")
                or " · ".join(
                    v for v in (deal.get("number"), deal.get("account")) if v
                ),
                "deal": deal,
                "files": files,
            }
        )
    return sets


def find(settings, identifier: str) -> tuple[dict, dict, Path]:
    """(set, file, path on disk) of a sample file id, or a 404."""
    if is_sample(identifier):
        set_id = identifier[len(PREFIX) :].split("~", 1)[0]
        for item in listing(settings):
            if item["id"] != set_id:
                continue
            for file in item["files"]:
                if file["id"] == identifier:
                    folder = root_of(settings) / item["id"]
                    relative = Path(file["folder"]) / file["name"]
                    return item, file, folder / relative
    raise ServiceError(404, "This sample file does not exist on this server.")


def read(settings, identifier: str) -> tuple[dict, str, bytes]:
    """(set, file name, content) of a sample file."""
    item, file, path = find(settings, identifier)
    try:
        return item, file["name"], path.read_bytes()
    except OSError:
        raise ServiceError(404, "This sample file could not be read.") from None
