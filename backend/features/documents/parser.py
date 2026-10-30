from pathlib import Path
from io import BytesIO
from pypdf import PdfReader
from backend.core.errors import ServiceError


def parse_document(filename: str, raw: bytes, max_file_bytes: int):
    name = (filename or "document").replace("\\", "/").rsplit("/", 1)[-1][:180]
    suffix = Path(name).suffix.lower()
    if suffix not in {".pdf", ".txt", ".dwg", ".dxf", ".ifc", ".step", ".stp"}:
        raise ServiceError(415, "Upload a PDF, TXT, DWG, DXF, IFC or STEP file.")
    if not raw or len(raw) > max_file_bytes:
        raise ServiceError(413, "Files must be non-empty and no larger than 10 MB.")
    extracted = ""
    if suffix == ".pdf":
        if not raw.startswith(b"%PDF-"):
            raise ServiceError(422, "This file is not a valid PDF.")
        try:
            reader = PdfReader(BytesIO(raw))
            if reader.is_encrypted:
                raise ValueError("encrypted")
            if len(reader.pages) > 60:
                raise ServiceError(413, "The prototype accepts PDFs up to 60 pages.")
            extracted = "\n".join(
                f"[Page {i + 1}]\n{p.extract_text() or ''}"
                for i, p in enumerate(reader.pages)
            )[:100000]
            status = (
                "ready" if len(extracted.strip()) > len(reader.pages) * 15 else "scan"
            )
            detail = f"{len(reader.pages)} pages · " + (
                "Text extracted"
                if status == "ready"
                else "Scanned plan · no extractable text"
            )
        except ServiceError:
            raise
        except Exception:
            raise ServiceError(
                422,
                "The PDF could not be read. Check that it is valid and not password-protected.",
            )
    elif suffix == ".txt":
        try:
            extracted = raw.decode("utf-8-sig")[:100000]
        except UnicodeDecodeError:
            raise ServiceError(422, "Text files must use UTF-8 encoding.")
        status, detail = "ready", "Text extracted"
    else:
        status, detail = (
            "cad_pending",
            "Stored · CAD reader not connected; geometry has not been extracted",
        )
    return dict(
        name=name,
        kind=suffix[1:].upper(),
        status=status,
        detail=detail,
        bytes=len(raw),
        extracted=extracted,
    )
