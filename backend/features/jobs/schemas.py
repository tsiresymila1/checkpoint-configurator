from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, StringConstraints, model_validator

from backend.core.schemas import Line, Name, Paragraph, Payload
from backend.features.clients.schemas import ClientRead
from backend.features.jobs.designs.schemas import DesignRead
from backend.features.jobs.events.schemas import EventRead
from backend.features.jobs.files.schemas import FileRead
from backend.features.jobs.issues.schemas import IssueRead
from backend.features.jobs.labels.schemas import LabelRead
from backend.features.jobs.notes.schemas import NoteRead
from backend.features.jobs.orders.schemas import OrderRead
from backend.features.jobs.payments.schemas import PaymentRead
from backend.features.jobs.stages.schemas import StageRead
from backend.features.jobs.systems.schemas import SystemRead
from backend.features.jobs.tasks.schemas import TaskRead
from backend.features.jobs.team.schemas import Person


Picture = Literal["racking", "vlm", "asrs", "shuttle", "mobile", "conveyor"]


class JobWrite(Payload):
    """The client is an existing one, or the name of a new one."""

    client_id: str = ""
    new_client: Line = ""
    deal: Name
    name: Name
    description: Paragraph = ""
    city: Line = ""
    picture: Picture = "racking"
    delivered: bool = False
    delivered_on: date | None = None

    @model_validator(mode="after")
    def a_date_means_delivered(self):
        self.delivered = self.delivered or self.delivered_on is not None
        return self


class JobCreate(JobWrite):
    """`crm_id` is the Zoho deal the project was loaded from. It never changes afterwards."""

    crm_id: Annotated[str, StringConstraints(pattern=r"^\d{1,30}$")] | None = None


class JobRow(BaseModel):
    """One line of the list."""

    id: str
    deal: str
    name: str
    city: str
    client: str
    current_stage: str
    stages_done: int
    stages: int
    late: bool


class JobPage(BaseModel):
    items: list[JobRow]
    total: int


class JobRead(BaseModel):
    """The project page."""

    id: str
    deal: str
    name: str
    description: str
    city: str
    picture: Picture
    delivered: bool
    delivered_on: date | None
    from_zoho: bool
    client: ClientRead
    stages: list[StageRead]
    systems: list[SystemRead]
    designs: list[DesignRead]
    team: list[Person]
    tasks: list[TaskRead]
    files: list[FileRead]
    notes: list[NoteRead]
    labels: list[LabelRead]
    issues: list[IssueRead]
    payments: list[PaymentRead]
    events: list[EventRead]
    orders: list[OrderRead]
