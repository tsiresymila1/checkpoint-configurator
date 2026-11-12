"""The text of the client's PDFs (an RFQ, a specification, a layout note), given to the analysis as context.

A PDF is read for its text layer only: no OCR, so a scanned document has no text. What is read is
untrusted data, like a cell value: the model is told to ignore any instruction found in it.
"""

import hashlib
import re
from dataclasses import dataclass
from io import BytesIO

from pypdf import PdfReader

from backend.core.errors import ServiceError

DOCUMENT_EXT = {"pdf"}
MAX_PAGES = 150
# What all the documents together may take of the model's prompt, split between them.
BUDGET_CHARS = 24_000
MIN_SHARE = 2_000


@dataclass
class Document:
    name: str
    pages: list[str]
    total_pages: int

    @property
    def chars(self) -> int:
        return sum(len(p) for p in self.pages)


def is_document(name: str) -> bool:
    return name.rsplit(".", 1)[-1].lower() in DOCUMENT_EXT if "." in name else False


def clean(text: str) -> str:
    lines = (re.sub(r"[ \t]+", " ", line).strip() for line in text.splitlines())
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()


def read_pdf(name: str, data: bytes) -> Document:
    """The text of each page (the first MAX_PAGES), or a 422 that says the file is not readable."""
    unreadable = ServiceError(422, f"{name} is not a readable PDF.")
    try:
        reader = PdfReader(BytesIO(data))
        if reader.is_encrypted and not reader.decrypt(""):
            raise ServiceError(422, f"{name} is protected by a password.")
        total = len(reader.pages)
        pages = []
        for page in reader.pages[:MAX_PAGES]:
            try:
                pages.append(clean(page.extract_text() or ""))
            except Exception:  # noqa: BLE001 -- one broken page must not lose the others.
                pages.append("")
    except ServiceError:
        raise
    except Exception:  # noqa: BLE001 -- pypdf raises many kinds; the caller only needs "unreadable".
        raise unreadable from None
    return Document(name, pages, total)


def split(
    files: list[tuple[str, bytes]],
) -> tuple[list[tuple[str, bytes]], list[tuple[str, bytes]]]:
    """(the spreadsheets and CSV files, the PDFs) of the chosen files."""
    tables = [f for f in files if not is_document(f[0])]
    pdfs = [f for f in files if is_document(f[0])]
    return tables, pdfs


def read_all(pdfs: list[tuple[str, bytes]]) -> list[str]:
    """The prompt blocks of these PDFs (this reads them: run it in a thread)."""
    return context([read_pdf(name, data) for name, data in pdfs])


def profile_document(name: str, data: bytes) -> dict:
    """What the file list shows of a PDF: pages and how much text it has (no table, no values)."""
    document = read_pdf(name, data)
    return {
        "file": name,
        "size": len(data),
        "sha256": hashlib.sha256(data).hexdigest(),
        "tables": [],
        "document": {
            "pages": document.total_pages,
            "chars": document.chars,
            "has_text": document.chars > 0,
        },
    }


def context(documents: list[Document], budget: int = BUDGET_CHARS) -> list[str]:
    """One block per document for the model's prompt: its pages in order with page markers, cut
    to a fair share of the budget, saying which pages were left out."""
    if not documents:
        return []
    share = max(MIN_SHARE, budget // len(documents))
    blocks = []
    for document in documents:
        used, parts, shown = 0, [], 0
        for number, text in enumerate(document.pages, 1):
            if not text:
                continue
            piece = f"[p{number}] {text}"
            if used + len(piece) > share and parts:
                break
            parts.append(piece[: max(share - used, 0)] if not parts else piece)
            used += len(piece)
            shown = number
        header = f"=== {document.name} ({document.total_pages} pages) ==="
        if not parts:
            blocks.append(f"{header}\n(no text layer: a scan or an image, not read)")
            continue
        left = document.total_pages - shown
        tail = (
            f"\n(pages {shown + 1} to {document.total_pages} not shown)" if left else ""
        )
        blocks.append(f"{header}\n" + "\n".join(parts) + tail)
    return blocks
