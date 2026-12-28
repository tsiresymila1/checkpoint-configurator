"""What leaves CPG Studio. A field is written here on purpose: internal work, the team and lateness never are."""

from datetime import date

from pydantic import BaseModel

from backend.core.schemas import Record
from backend.features.jobs.files.schemas import Category
from backend.features.jobs.stages.progress import StageState
from backend.features.jobs.systems.schemas import SystemRead


class MyStage(Record):
    id: str
    name: str
    detail: str
    planned_on: date | None
    done_on: date | None
    state: StageState


class MyFile(BaseModel):
    id: str
    name: str
    category: Category
    bytes: int
    published_on: date | None
    job_id: str
    job_name: str


class MyJobRow(BaseModel):
    """One project in a list."""

    id: str
    deal: str
    name: str
    city: str
    delivered_on: date | None
    stages: list[MyStage]


class MyJob(MyJobRow):
    """The project page."""

    description: str
    systems: list[SystemRead]
    files: list[MyFile]


class MyArea(BaseModel):
    """Everything the home page and the lists show."""

    company: str
    jobs: list[MyJobRow]
    files: list[MyFile]
