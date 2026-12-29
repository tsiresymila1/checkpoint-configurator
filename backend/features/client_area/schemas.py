"""What leaves CPG Studio. A field is written here on purpose: internal work, the team and lateness never are."""

from datetime import date
from typing import Literal

from pydantic import BaseModel

from backend.core.schemas import Record
from backend.features.jobs.events.schemas import EventRead
from backend.features.jobs.files.schemas import Category, Upload
from backend.features.jobs.issues.schemas import IssueRead
from backend.features.jobs.notes.schemas import NoteRead
from backend.features.jobs.orders.schemas import OrderStatus
from backend.features.jobs.payments.schemas import PaymentRead
from backend.features.jobs.stages.progress import StageState
from backend.features.jobs.systems.schemas import SystemRead
from backend.features.jobs.tasks.schemas import TaskStatus


class MyStage(Record):
    id: str
    name: str
    detail: str
    planned_on: date | None
    done_on: date | None
    state: StageState


class MyTask(Record):
    """A task the team chose to show. Its notes and who does it stay inside."""

    id: str
    title: str
    status: TaskStatus
    due_on: date | None
    stage_id: str | None


class MyFile(Record):
    id: str
    job_id: str
    name: str
    category: Category
    bytes: int
    published_on: date | None


class MyOrder(Record):
    id: str
    job_id: str
    number: str
    title: str
    status: OrderStatus
    ordered_on: date
    file_ids: list[str]


class MyJob(BaseModel):
    """`by_order`: a supplier who only has an order on this project sees its files, not its progress."""

    id: str
    deal: str
    name: str
    client: str
    city: str
    description: str
    picture: str
    delivered: bool
    delivered_on: date | None
    by_order: bool
    stages: list[MyStage]
    systems: list[SystemRead]
    tasks: list[MyTask]


class MyArea(BaseModel):
    """Everything the client area shows, read at once."""

    company: str
    jobs: list[MyJob]
    files: list[MyFile]
    notes: list[NoteRead]
    issues: list[IssueRead]
    payments: list[PaymentRead]
    events: list[EventRead]
    orders: list[MyOrder]


class SentFile(Upload):
    category: Literal["Other documents", "Sketches"] = "Other documents"
