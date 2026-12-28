from datetime import date
from typing import Literal

from pydantic import BaseModel

from backend.core.schemas import Name, Paragraph, Payload
from backend.features.jobs.team.schemas import Person

TaskStatus = Literal["todo", "doing", "done"]


class TaskWrite(Payload):
    title: Name
    note: Paragraph = ""
    status: TaskStatus = "todo"
    shared: bool = False
    due_on: date | None = None
    stage_id: str | None = None
    assignee_id: str | None = None


class TaskRead(BaseModel):
    id: str
    title: str
    note: str
    status: TaskStatus
    shared: bool
    due_on: date | None
    stage_id: str | None
    assignee: Person | None
    late: bool
