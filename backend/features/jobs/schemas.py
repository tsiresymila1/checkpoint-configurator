from datetime import date

from pydantic import BaseModel

from backend.core.schemas import Line, Name, Paragraph, Payload
from backend.features.clients.schemas import ClientRead
from backend.features.jobs.designs.schemas import DesignRead
from backend.features.jobs.files.schemas import FileRead
from backend.features.jobs.stages.schemas import StageRead
from backend.features.jobs.systems.schemas import SystemRead
from backend.features.jobs.tasks.schemas import TaskRead
from backend.features.jobs.team.schemas import Person


class JobWrite(Payload):
    """The client is an existing one, or the name of a new one."""

    client_id: str = ""
    new_client: Line = ""
    deal: Name
    name: Name
    description: Paragraph = ""
    city: Line = ""
    delivered_on: date | None = None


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
    delivered_on: date | None
    client: ClientRead
    stages: list[StageRead]
    systems: list[SystemRead]
    designs: list[DesignRead]
    team: list[Person]
    tasks: list[TaskRead]
    files: list[FileRead]
