"""Read-only access to a Zoho project's Client Data files in WorkDrive, through MCP tools.

Layout (free-form, folders appear when files do):
    <All project> / <CRM deal pipeline> / <Zoho project name> / Client Data / ...
"""

import asyncio
import csv
import hashlib
import io
import re
import time
import zipfile
from xml.etree import ElementTree

from sqlmodel import Session

from backend.core.errors import ServiceError
from backend.features.projects.models import IntegrationSetting
from backend.features.projects.zoho import ZohoReader, normalize, rows

SETTING_KEY = "zoho_workdrive"
PAGE = 50
MAX_PAGES = 20
PARALLEL_PAGES = 4
MAX_DEPTH = 4
MAX_FOLDERS = 80
MAX_FILES = 400
CLIENT_DATA = "clientdata"
CACHE_SECONDS = 300
_listing_cache: dict[str, tuple[float, list[dict]]] = {}

LINK = re.compile(
    r"https://workdrive\.zoho\.[a-z.]+/([a-z0-9]{10,80})/teams/([a-z0-9]{10,80})/ws/([a-z0-9]{10,80})",
    re.IGNORECASE,
)


def parse_root(value: str) -> dict:
    match = LINK.search((value or "").strip())
    if not match:
        raise ServiceError(
            422,
            "Paste the WorkDrive link of the 'All project' folder "
            "(https://workdrive.zoho.com/<team>/teams/<team>/ws/<folder>/folders/files).",
        )
    return {"team_id": match.group(2), "root_id": match.group(3)}


def get_config(session: Session) -> dict | None:
    row = session.get(IntegrationSetting, SETTING_KEY)
    return row.value if row and row.value.get("root_id") else None


def save_config(session: Session, value: dict) -> dict:
    row = session.get(IntegrationSetting, SETTING_KEY) or IntegrationSetting(
        key=SETTING_KEY
    )
    row.value, row.updated_at = value, time.time()
    session.add(row)
    session.commit()
    return value


class Scanner:
    def __init__(self, reader: ZohoReader, root_id: str, fresh=False):
        self.reader, self.root_id, self.fresh = reader, root_id, fresh
        self.gate = asyncio.Semaphore(PARALLEL_PAGES)

    async def _page(self, folder_id, kind, offset):
        async with self.gate:
            body = await self.reader.read(
                "files",
                {
                    "folder_id": folder_id,
                    "resource_id": folder_id,
                    "page[limit]": PAGE,
                    "page[offset]": offset,
                    # One attribute only: a full WorkDrive item is ~15 KB.
                    "fields[files]": "name",
                    "filter[type]": kind,
                },
                fresh=True,
            )
        return [
            {
                "id": str(row["id"])[:100],
                "name": str((row.get("attributes") or row).get("name") or "")[:300],
            }
            for row in rows(body, ("files",))
            if row.get("id")
        ]

    async def first_page(self, folder_id, kind):
        """The first PAGE items of a folder ('images', 'folder', ...), without reading the rest."""
        return await self._page(folder_id, kind, 0)

    async def children(self, folder_id, kind):
        """All folders ('folder') or files ('allfiles') directly inside a folder."""
        key = f"{folder_id}:{kind}"
        cached = _listing_cache.get(key)
        if cached and not self.fresh and time.monotonic() - cached[0] < CACHE_SECONDS:
            return cached[1]
        found = await self._page(folder_id, kind, 0)
        offset, last = PAGE, len(found)
        while last == PAGE and offset < PAGE * MAX_PAGES:
            batch = await asyncio.gather(
                *(
                    self._page(folder_id, kind, o)
                    for o in range(offset, offset + PAGE * PARALLEL_PAGES, PAGE)
                )
            )
            for page in batch:
                found += page
            last = min(len(page) for page in batch)
            offset += PAGE * PARALLEL_PAGES
        unique = list({item["id"]: item for item in found}.values())
        if len(_listing_cache) > 200:
            _listing_cache.clear()
        _listing_cache[key] = (time.monotonic(), unique)
        return unique

    async def pipelines(self):
        return await self.children(self.root_id, "folder")

    async def tree(self, folder_id):
        folders, files, state = [], [], {"truncated": False}

        async def walk(fid, path, depth):
            subfolders, here = await asyncio.gather(
                self.children(fid, "folder"), self.children(fid, "allfiles")
            )
            for item in here:
                if len(files) >= MAX_FILES:
                    state["truncated"] = True
                    break
                name = item["name"]
                files.append(
                    {
                        "id": item["id"],
                        "name": name,
                        "folder": "/".join(path),
                        "ext": name.rsplit(".", 1)[-1].lower() if "." in name else "",
                    }
                )
            nested = []
            for sub in subfolders:
                if len(folders) >= MAX_FOLDERS or depth >= MAX_DEPTH:
                    state["truncated"] = True
                    break
                where = [*path, sub["name"]]
                folders.append({"id": sub["id"], "path": "/".join(where)})
                nested.append(walk(sub["id"], where, depth + 1))
            await asyncio.gather(*nested)

        await walk(folder_id, [], 1)
        folders.sort(key=lambda f: f["path"].casefold())
        files.sort(key=lambda f: (f["folder"].casefold(), f["name"].casefold()))
        return folders, files, state["truncated"]

    async def scan(self, project_name, deal):
        base = {"scanned_at": time.time(), "pipeline": deal.get("pipeline")}

        def outcome(status, message, **extra):
            return {**base, "status": status, "message": message, **extra}

        pipeline_name = deal.get("pipeline")
        if not pipeline_name:
            return outcome("no_pipeline", "The CRM deal has no pipeline.")
        pipeline = next(
            (
                p
                for p in await self.pipelines()
                if normalize(p["name"]) == normalize(pipeline_name)
            ),
            None,
        )
        if not pipeline:
            return outcome(
                "pipeline_missing",
                f"No '{pipeline_name}' folder exists under the All project folder.",
            )
        projects = await self.children(pipeline["id"], "folder")
        exact = [p for p in projects if normalize(p["name"]) == normalize(project_name)]
        by_number = []
        number = deal.get("number")
        if not exact and number:
            by_number = [
                p
                for p in projects
                if re.match(
                    rf"^{re.escape(number)}(?![0-9A-Za-z])", p["name"], re.IGNORECASE
                )
            ]
        by_name = []
        if not exact and not by_number and normalize(project_name):
            # A folder named "D-0042 - Account - <deal name>": the deal's name is inside it.
            by_name = [
                p for p in projects if normalize(project_name) in normalize(p["name"])
            ]
        candidates = exact or by_number or by_name
        if not candidates:
            return outcome(
                "project_missing",
                f"No project folder named '{project_name}' in {pipeline['name']}.",
            )
        if len(candidates) > 1:
            return outcome(
                "ambiguous",
                "Several project folders match this project: "
                + ", ".join(p["name"] for p in candidates[:5]),
            )
        project = candidates[0]
        client_data = next(
            (
                f
                for f in await self.children(project["id"], "folder")
                if normalize(f["name"]) == CLIENT_DATA
            ),
            None,
        )
        path = [pipeline["name"], project["name"]]
        if not client_data:
            return outcome(
                "no_client_data",
                "The project folder has no Client Data folder yet.",
                project_folder_id=project["id"],
                path=path,
                folders=[],
                files=[],
            )
        folders, files, truncated = await self.tree(client_data["id"])
        return outcome(
            "found",
            "No files yet." if not files else f"{len(files)} file(s) found.",
            project_folder_id=project["id"],
            folder_id=client_data["id"],
            path=[*path, client_data["name"]],
            folders=folders,
            files=files,
            truncated=truncated,
        )


# --- File previews (the format of the client files is not fixed yet) -------------

PREVIEW_ROWS = 25
PREVIEW_COLUMNS = 30
MAIN = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"


def _cell(value):
    return str(value if value is not None else "")[:200]


def _decode(data: bytes) -> str:
    for encoding in ("utf-8-sig", "cp1252"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    return data.decode("latin-1")


def csv_preview(data: bytes) -> dict:
    text = _decode(data)
    try:
        dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel
    reader = csv.reader(io.StringIO(text), dialect)
    shown, total = [], 0
    for row in reader:
        total += 1
        if len(shown) < PREVIEW_ROWS:
            shown.append([_cell(v) for v in row[:PREVIEW_COLUMNS]])
    return {
        "kind": "csv",
        "delimiter": dialect.delimiter,
        "total_rows": total,
        "rows": shown,
    }


def _safe_xml(archive: zipfile.ZipFile, name: str) -> bytes:
    raw = archive.read(name)
    if b"<!DOCTYPE" in raw[:2000] or b"<!ENTITY" in raw[:2000]:
        raise ServiceError(422, "This spreadsheet contains unsupported XML.")
    return raw


def _column(ref: str) -> int:
    letters = re.match(r"[A-Z]+", ref or "")
    index = 0
    for char in letters.group(0) if letters else "A":
        index = index * 26 + ord(char) - 64
    return index - 1


def xlsx_preview(data: bytes) -> dict:
    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        raise ServiceError(422, "This file is not a valid .xlsx spreadsheet.") from None
    if sum(i.file_size for i in archive.infolist()) > 200 * 1024 * 1024:
        raise ServiceError(413, "This spreadsheet is too large to preview.")
    workbook = ElementTree.fromstring(_safe_xml(archive, "xl/workbook.xml"))
    relationships = {
        r.get("Id"): r.get("Target")
        for r in ElementTree.fromstring(
            _safe_xml(archive, "xl/_rels/workbook.xml.rels")
        )
    }
    shared = []
    if "xl/sharedStrings.xml" in archive.namelist():
        for item in ElementTree.fromstring(_safe_xml(archive, "xl/sharedStrings.xml")):
            shared.append("".join(t.text or "" for t in item.iter(MAIN + "t")))
    sheets = []
    for sheet in list(workbook.iter(MAIN + "sheet"))[:5]:
        target = relationships.get(sheet.get(REL + "id"), "")
        path = target.lstrip("/") if target.startswith("/") else "xl/" + target
        if path not in archive.namelist():
            continue
        shown, total = [], 0
        for _, element in ElementTree.iterparse(
            io.BytesIO(_safe_xml(archive, path)), events=("end",)
        ):
            if element.tag != MAIN + "row":
                continue
            total += 1
            if len(shown) < PREVIEW_ROWS:
                cells = {}
                for cell in element.iter(MAIN + "c"):
                    column = _column(cell.get("r"))
                    if column >= PREVIEW_COLUMNS:
                        continue
                    kind, value = cell.get("t"), cell.find(MAIN + "v")
                    if kind == "inlineStr":
                        text = "".join(t.text or "" for t in cell.iter(MAIN + "t"))
                    elif value is None:
                        text = ""
                    elif kind == "s":
                        index = int(value.text or 0)
                        text = shared[index] if index < len(shared) else ""
                    else:
                        text = value.text or ""
                    cells[column] = _cell(text)
                width = max(cells, default=-1) + 1
                shown.append([cells.get(i, "") for i in range(width)])
            element.clear()
        sheets.append({"name": sheet.get("name"), "total_rows": total, "rows": shown})
    return {"kind": "xlsx", "sheets": sheets}


def preview(name: str, data: bytes) -> dict:
    extension = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    base = {
        "name": name,
        "size": len(data),
        "sha256": hashlib.sha256(data).hexdigest(),
    }
    if extension in ("csv", "tsv", "txt"):
        return {**base, **csv_preview(data)}
    if extension == "xlsx":
        return {**base, **xlsx_preview(data)}
    return {
        **base,
        "kind": "other",
        "message": "Readable through Zoho; no preview for this format yet.",
    }
