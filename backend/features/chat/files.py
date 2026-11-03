import io
import zipfile
from pathlib import Path
from xml.etree import ElementTree

from backend.core.errors import ServiceError

MAX_FILE = 10 * 1024 * 1024


def inspect_file(name, data):
    if data.startswith(b"%PDF-"):
        return "application/pdf", None
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", None
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", None
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif", None
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp", None
    extension = Path(name).suffix.lower()
    if extension in {
        ".txt",
        ".md",
        ".csv",
        ".tsv",
        ".json",
        ".xml",
        ".html",
        ".log",
        ".py",
        ".js",
        ".ts",
        ".css",
        ".yaml",
        ".yml",
    }:
        try:
            return "text/plain", data.decode("utf-8-sig")[:60000]
        except UnicodeDecodeError:
            raise ServiceError(422, "Text files must use UTF-8 encoding.") from None
    if extension in {".docx", ".xlsx"}:
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                if (
                    len(archive.infolist()) > 2000
                    or sum(f.file_size for f in archive.infolist()) > 20 * 1024 * 1024
                ):
                    raise ValueError("Expanded file is too large")
                names = (
                    ["word/document.xml"]
                    if extension == ".docx"
                    else sorted(
                        [
                            n
                            for n in archive.namelist()
                            if n == "xl/sharedStrings.xml"
                            or n.startswith("xl/worksheets/sheet")
                            and n.endswith(".xml")
                        ],
                        key=lambda n: n != "xl/sharedStrings.xml",
                    )[:11]
                )
                chunks, strings = [], []
                # Resolve shared-string references before reading worksheet cells.
                if extension == ".xlsx":
                    names.sort(key=lambda n: n != "xl/sharedStrings.xml")
                for entry in names:
                    content = archive.read(entry)
                    if b"<!DOCTYPE" in content.upper():
                        raise ValueError("DTD is not supported")
                    root = ElementTree.fromstring(content)
                    if entry == "xl/sharedStrings.xml":
                        strings = ["".join(node.itertext()) for node in root]
                    elif extension == ".xlsx":
                        ns = {
                            "s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
                        }
                        rows = []
                        for row in root.findall(".//s:row", ns):
                            cells = []
                            for cell in row.findall("s:c", ns):
                                value = cell.findtext("s:v", default="", namespaces=ns)
                                if cell.get("t") == "s":
                                    value = strings[int(value)]
                                elif cell.get("t") == "inlineStr":
                                    value = "".join(cell.find("s:is", ns).itertext())
                                cells.append(cell.get("r", "?") + "=" + value)
                            rows.append("\t".join(cells))
                        chunks.append(entry + "\n" + "\n".join(rows))
                    else:
                        chunks.append(entry + "\n" + " ".join(root.itertext()))
                return "application/octet-stream", "\n".join(chunks)[:60000]
        except (
            ValueError,
            KeyError,
            IndexError,
            AttributeError,
            zipfile.BadZipFile,
            ElementTree.ParseError,
        ):
            raise ServiceError(
                422, "The Office document could not be read safely."
            ) from None
    return "application/octet-stream", None


def public_attachment(file):
    return {
        "id": file.id,
        "name": file.name,
        "mime": file.mime,
        "size": file.size,
        "readable": file.text is not None
        or file.mime == "application/pdf"
        or file.mime.startswith("image/"),
        "note": "Text excerpt limited to 60,000 characters."
        if file.text is not None and len(file.text) == 60000
        else None,
    }
