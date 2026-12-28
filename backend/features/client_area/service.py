"""Reads, for a client or a partner, what the team has opened to them."""

from collections import defaultdict

from sqlmodel import Session, col, select

from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.activity.service import record
from backend.features.client_area.access import company_of, is_partner, my_files, my_jobs, opened_jobs
from backend.features.client_area.schemas import MyArea, MyFile, MyJob, MyOrder, MyStage, MyTask
from backend.features.clients.models import Client
from backend.features.jobs.events.models import JobEvent
from backend.features.jobs.events.service import list_events
from backend.features.jobs.files.models import JobFile
from backend.features.jobs.issues.service import list_issues
from backend.features.jobs.models import Job
from backend.features.jobs.notes.service import list_notes
from backend.features.jobs.orders.service import list_orders
from backend.features.jobs.payments.service import list_payments
from backend.features.jobs.stages.service import stages_by_job
from backend.features.jobs.systems.models import JobSystem
from backend.features.jobs.systems.schemas import SystemRead
from backend.features.jobs.tasks.models import JobTask
from backend.features.users.schemas import UserRead


def read_area(session: Session, person: UserRead) -> MyArea:
    jobs = session.exec(my_jobs(person).order_by(col(Job.created_at).desc(), Job.id)).all()
    by_order = {job.id for job in jobs} - set(session.exec(opened_jobs(person)).all()) if is_partner(person) else set()
    ids = [job.id for job in jobs if job.id not in by_order]  # the projects opened in full
    clients_only = [] if is_partner(person) else ids
    reads_all = person.role == "client_admin"
    supplier = person.role == "supplier"
    return MyArea(
        company=_company(session, person),
        jobs=_jobs(session, jobs, ids),
        files=_files(session, person),
        notes=list_notes(session, ids, published=True),
        issues=list_issues(session, [job.id for job in jobs], None if reads_all else person.id),
        payments=list_payments(session, clients_only),
        events=list_events(session, clients_only, published=True),
        orders=[MyOrder.model_validate(order) for order in list_orders(session, [job.id for job in jobs], person.id)]
        if supplier
        else [],
    )


def _company(session: Session, person: UserRead) -> str:
    client = session.get(Client, company_of(session, person))
    return client.name if client else ""


def _jobs(session: Session, jobs, opened: list[str]) -> list[MyJob]:
    clients = dict(session.exec(select(Client.id, Client.name)).all())
    stages = stages_by_job(session, opened)
    systems = _grouped(session, select(JobSystem).where(col(JobSystem.job_id).in_(opened)))
    shown = select(JobTask).where(col(JobTask.job_id).in_(opened), col(JobTask.shared))
    tasks = _grouped(session, shown.order_by(col(JobTask.due_on).is_(None), col(JobTask.due_on), JobTask.created_at))
    return [
        MyJob(
            **job.model_dump(exclude={"client_id", "crm_id", "created_at"}),
            client=clients[job.client_id],
            by_order=job.id not in opened,
            stages=[MyStage.model_validate(stage) for stage in stages.get(job.id, [])],
            systems=[SystemRead.model_validate(system) for system in systems[job.id]],
            tasks=[MyTask.model_validate(task) for task in tasks[job.id]],
        )
        for job in jobs
    ]


def _grouped(session: Session, query) -> dict[str, list]:
    grouped = defaultdict(list)
    for row in session.exec(query):
        grouped[row.job_id].append(row)
    return grouped


def _files(session: Session, person: UserRead) -> list[MyFile]:
    newest_first = my_files(person).order_by(col(JobFile.published_on).desc(), col(JobFile.created_at).desc())
    return [MyFile.model_validate(file) for file in session.exec(newest_first)]


def get_my_file(session: Session, person: UserRead, file_id: str, job_id: str | None = None) -> JobFile:
    file = session.exec(my_files(person).where(JobFile.id == file_id)).first()
    if file is None or job_id not in (None, file.job_id):
        raise ServiceError(404, "File not found.")
    return file


@transactional
def note_download(session: Session, name: str) -> None:
    record(session, f"Downloaded {name}")


def get_my_event(session: Session, person: UserRead, event_id: str) -> JobEvent:
    event = session.get(JobEvent, event_id)
    seen = event and event.published and event.photo and not is_partner(person)
    if not seen or session.exec(my_jobs(person).where(Job.id == event.job_id)).first() is None:
        raise ServiceError(404, "Photo not found.")
    return event
