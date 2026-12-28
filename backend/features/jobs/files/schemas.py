from datetime import date
from typing import Annotated, Literal

from pydantic import StringConstraints

from backend.core.schemas import Name, Payload, Record

Category = Literal[
    "As-built drawings",
    "Capacity signs",
    "Operation and maintenance manuals",
    "Spare parts lists",
    "Handover documentation",
    "Certifications",
    "3D models",
    "Videos",
    "Sketches",
    "Invoices",
    "Purchase orders",
    "Other documents",
]

# hidden: only the team. pending: sent by a client, the team has to accept it. published: the client sees it.
FileStatus = Literal["hidden", "pending", "published"]
UploadId = Annotated[str, StringConstraints(pattern="^[0-9a-f]{32}$")]


class FileWrite(Payload):
    name: Name
    category: Category
    published: bool = False


class FileCreate(FileWrite):
    """`upload_id` names the pieces already received."""

    upload_id: UploadId


class FileRead(Record):
    id: str
    name: str
    category: Category
    bytes: int
    status: FileStatus
    added_by: str
    published_on: date | None


class Upload(Payload):
    """A file already received in pieces, and its name."""

    name: Name
    upload_id: UploadId


class UploadRead(Payload):
    received: int
