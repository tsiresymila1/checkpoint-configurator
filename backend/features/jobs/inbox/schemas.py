from pydantic import BaseModel

from backend.features.jobs.files.schemas import FileRead
from backend.features.jobs.issues.schemas import IssueRead


class InboxJob(BaseModel):
    """What waits for the team on one project."""

    id: str
    deal: str
    name: str
    client: str
    issues: list[IssueRead]
    files: list[FileRead]
