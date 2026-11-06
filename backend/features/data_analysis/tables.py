"""Read every row of a CSV or XLSX file into plain tables (no third-party dependency).

This is format-agnostic on purpose: the client files are not specified yet, so nothing here knows what a
"pallet" or an "order" is. Rows are capped, XML is read defensively, dates in Excel are recognised.
"""

import csv
import datetime as dt
import io
import re
import zipfile
from dataclasses import dataclass, field
from xml.etree import ElementTree

from backend.core.errors import ServiceError
from backend.features.projects.workdrive import MAIN, REL, _column, _decode, _safe_xml

MAX_ROWS = 200_000
MAX_COLS = 200
MAX_SHEETS = 12
EXCEL_EPOCH = dt.datetime(1899, 12, 30)
# Built-in Excel number formats that display a date and/or a time.
BUILTIN_DATE_FORMATS = (
    set(range(14, 23)) | set(range(27, 37)) | set(range(45, 48)) | set(range(50, 59))
)


@dataclass
class Table:
    name: str
    header: list[str]
    rows: list[list]
    truncated: bool = False
    header_row: int = 1
    notes: list[str] = field(default_factory=list)


def clean_header(cells: list) -> list[str]:
    """Readable, unique, non-empty column names."""
    names: list[str] = []
    seen: dict[str, int] = {}
    for index, cell in enumerate(cells):
        name = (
            re.sub(r"\s+", " ", str(cell if cell is not None else "")).strip()[:80]
            or f"Column {index + 1}"
        )
        count = seen.get(name.casefold(), 0) + 1
        seen[name.casefold()] = count
        names.append(name if count == 1 else f"{name} ({count})")
    return names


def build_table(name: str, raw: list[list], truncated: bool) -> Table | None:
    """First non-empty row is the header; trailing empty columns are dropped."""
    rows = [r for r in raw if any(v not in (None, "") for v in r)]
    if not rows:
        return None
    width = min(MAX_COLS, max(len(r) for r in rows))
    while width > 1 and all(len(r) < width or r[width - 1] in (None, "") for r in rows):
        width -= 1
    padded = [(r + [None] * width)[:width] for r in rows]
    notes = (
        ["Columns beyond the limit were ignored."]
        if max(len(r) for r in rows) > MAX_COLS
        else []
    )
    return Table(
        name, clean_header(padded[0]), padded[1:], truncated, header_row=1, notes=notes
    )


# --- CSV -----------------------------------------------------------------------------------------


def read_csv(name: str, data: bytes) -> list[Table]:
    text = _decode(data)
    try:
        dialect = csv.Sniffer().sniff(text[:8192], delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel
    raw: list[list] = []
    truncated = False
    for row in csv.reader(io.StringIO(text), dialect):
        if len(raw) > MAX_ROWS:
            truncated = True
            break
        raw.append([cell.strip() if cell.strip() else None for cell in row])
    table = build_table(name, raw, truncated)
    return [table] if table else []


# --- XLSX ----------------------------------------------------------------------------------------


def date_style_indexes(archive: zipfile.ZipFile) -> set[int]:
    """Indexes of cell styles whose number format shows a date or time."""
    if "xl/styles.xml" not in archive.namelist():
        return set()
    root = ElementTree.fromstring(_safe_xml(archive, "xl/styles.xml"))
    custom = {}
    for fmt in root.iter(MAIN + "numFmt"):
        code = re.sub(r'"[^"]*"|\\.|\[[^\]]*\]', "", fmt.get("formatCode", "")).lower()
        custom[int(fmt.get("numFmtId", -1))] = (
            bool(re.search(r"[ymdhs]", code)) and "general" not in code
        )
    dates = set()
    cell_xfs = root.find(MAIN + "cellXfs")
    for index, xf in enumerate(cell_xfs if cell_xfs is not None else []):
        fmt_id = int(xf.get("numFmtId", 0))
        if fmt_id in BUILTIN_DATE_FORMATS or custom.get(fmt_id):
            dates.add(index)
    return dates


def excel_date(serial: float, base: dt.datetime):
    moment = base + dt.timedelta(days=serial)
    return moment.date() if serial == int(serial) else moment.replace(microsecond=0)


def read_xlsx(name: str, data: bytes) -> list[Table]:
    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        raise ServiceError(422, "This file is not a valid .xlsx spreadsheet.") from None
    if sum(i.file_size for i in archive.infolist()) > 400 * 1024 * 1024:
        raise ServiceError(413, "This spreadsheet is too large to read.")
    workbook = ElementTree.fromstring(_safe_xml(archive, "xl/workbook.xml"))
    props = workbook.find(MAIN + "workbookPr")
    base = (
        dt.datetime(1904, 1, 1)
        if props is not None and props.get("date1904") in ("1", "true")
        else EXCEL_EPOCH
    )
    relationships = {
        r.get("Id"): r.get("Target")
        for r in ElementTree.fromstring(
            _safe_xml(archive, "xl/_rels/workbook.xml.rels")
        )
    }
    shared: list[str] = []
    if "xl/sharedStrings.xml" in archive.namelist():
        for item in ElementTree.fromstring(_safe_xml(archive, "xl/sharedStrings.xml")):
            shared.append("".join(t.text or "" for t in item.iter(MAIN + "t")))
    date_styles = date_style_indexes(archive)
    tables: list[Table] = []
    for sheet in list(workbook.iter(MAIN + "sheet"))[:MAX_SHEETS]:
        target = relationships.get(sheet.get(REL + "id"), "")
        path = target.lstrip("/") if target.startswith("/") else "xl/" + target
        if path not in archive.namelist():
            continue
        raw: list[list] = []
        truncated = False
        for _, element in ElementTree.iterparse(
            io.BytesIO(_safe_xml(archive, path)), events=("end",)
        ):
            if element.tag != MAIN + "row":
                continue
            if len(raw) > MAX_ROWS:
                truncated = True
                break
            cells: dict[int, object] = {}
            for cell in element.iter(MAIN + "c"):
                column = _column(cell.get("r"))
                if column >= MAX_COLS:
                    continue
                kind, value = cell.get("t"), cell.find(MAIN + "v")
                if kind == "inlineStr":
                    result = (
                        "".join(t.text or "" for t in cell.iter(MAIN + "t")) or None
                    )
                elif value is None or value.text is None:
                    result = None
                elif kind == "s":
                    index = int(value.text)
                    result = shared[index] if index < len(shared) else None
                elif kind in ("str", "e"):
                    result = None if kind == "e" else value.text
                elif kind == "b":
                    result = value.text == "1"
                else:
                    try:
                        number = float(value.text)
                    except ValueError:
                        result = value.text
                    else:
                        if (
                            int(cell.get("s", 0)) in date_styles
                            and 0 <= number < 2958466
                        ):
                            result = excel_date(number, base)
                        else:
                            result = (
                                int(number)
                                if number == int(number) and abs(number) < 1e15
                                else number
                            )
                cells[column] = result
            width = max(cells, default=-1) + 1
            raw.append([cells.get(i) for i in range(width)])
            element.clear()
        table = build_table(sheet.get("name") or "Sheet", raw, truncated)
        if table:
            tables.append(table)
    return tables


def read_tables(name: str, data: bytes) -> list[Table]:
    extension = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    if extension in ("csv", "tsv", "txt"):
        return read_csv(name, data)
    if extension in ("xlsx", "xlsm"):
        return read_xlsx(name, data)
    raise ServiceError(415, "Only CSV and XLSX files can be analyzed.")
