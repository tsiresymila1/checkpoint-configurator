from pydantic import BaseModel

from backend.features.jobs.files.schemas import FileRead


class DriveResult(BaseModel):
    """`skipped` names the files that were not taken: too large, or of a type that is not accepted."""

    added: int = 0
    updated: int = 0
    removed: int = 0
    skipped: list[str] = []


class DriveRead(DriveResult):
    files: list[FileRead]
