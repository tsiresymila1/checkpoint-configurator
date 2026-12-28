"""Reads, for a client or a partner, what the team has opened to them. Nothing is written here."""

from sqlmodel import Session, col, select

from backend.core.errors import ServiceError
from backend.features.client_area.access import find_my_job, my_files, my_jobs
from backend.features.client_area.schemas import MyArea, MyFile, MyJob, MyJobRow, MyStage
from backend.features.clients.models import Client
from backend.features.jobs.files.models import JobFile
from backend.features.jobs.models import Job
from backend.features.jobs.stages.service import stages_by_job
from backend.features.jobs.systems.service import list_systems
from backend.features.users.models import User
from backend.features.users.schemas import UserRead


def read_area(session: Session, person: UserRead) -> MyArea:
    jobs = session.exec(my_jobs(person).order_by(col(Job.created_at).desc(), Job.id)).all()
    stages = stages_by_job(session, [job.id for job in jobs])
    return MyArea(
        company=_company(session, person),
        jobs=[MyJobRow(**_columns(job, stages[job.id])) for job in jobs],
        files=_files(session, my_files(person)),
    )


def read_my_job(session: Session, person: UserRead, job_id: str) -> MyJob:
    job = find_my_job(session, person, job_id)
    return MyJob(
        **_columns(job, stages_by_job(session, [job_id])[job_id]),
        description=job.description,
        systems=list_systems(session, job_id),
        files=_files(session, my_files(person).where(Job.id == job_id)),
    )


def get_my_file(session: Session, person: UserRead, file_id: str) -> JobFile:
    found = session.exec(my_files(person).where(JobFile.id == file_id)).first()
    if found is None:
        raise ServiceError(404, "File not found.")
    return found[0]


def _company(session: Session, person: UserRead) -> str:
    query = select(Client.name).join(User, col(User.client_id) == Client.id).where(User.id == person.id)
    return session.exec(query).first() or ""


def _columns(job: Job, stages) -> dict:
    shown = job.model_dump(include={"id", "deal", "name", "city", "delivered_on"})
    return shown | {"stages": [MyStage.model_validate(stage) for stage in stages]}


def _files(session: Session, query) -> list[MyFile]:
    newest_first = query.order_by(col(JobFile.published_on).desc(), col(JobFile.created_at).desc())
    return [
        MyFile(**file.model_dump(), job_name=job.name)
        for file, job in session.exec(newest_first)
    ]
