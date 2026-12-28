from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, func, or_, select

from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.clients.models import Client
from backend.features.clients.service import find_or_add_client, get_client
from backend.features.jobs.access import find_job, visible_jobs
from backend.features.jobs.designs.service import list_designs
from backend.features.jobs.events.service import list_events
from backend.features.jobs.files.service import list_files
from backend.features.jobs.issues.service import list_issues
from backend.features.jobs.models import Job
from backend.features.jobs.labels.service import list_labels
from backend.features.jobs.notes.service import list_notes
from backend.features.jobs.orders.service import list_orders
from backend.features.jobs.payments.service import list_payments
from backend.features.jobs.schemas import JobCreate, JobPage, JobRead, JobRow, JobWrite
from backend.features.jobs.stages.service import list_stages, stages_by_job
from backend.features.jobs.systems.service import list_systems
from backend.features.jobs.tasks.service import list_tasks
from backend.features.jobs.team.service import list_team
from backend.features.users.schemas import UserRead


def list_jobs(session: Session, user: UserRead, search: str, page: int, size: int) -> JobPage:
    query = visible_jobs(user).join(Client)
    for word in search.split():
        fields = (Job.deal, Job.name, Job.city, Client.name)
        query = query.where(or_(*(col(f).icontains(word, autoescape=True) for f in fields)))
    total = session.exec(select(func.count()).select_from(query.subquery())).one()
    newest_first = query.order_by(col(Job.created_at).desc(), Job.id)
    jobs = session.exec(newest_first.offset((page - 1) * size).limit(size)).all()
    return JobPage(items=_rows(session, jobs), total=total)


def _rows(session: Session, jobs) -> list[JobRow]:
    names = dict(session.exec(select(Client.id, Client.name)).all())
    stages = stages_by_job(session, [job.id for job in jobs])
    return [_row(job, names[job.client_id], stages[job.id]) for job in jobs]


def _row(job: Job, client: str, stages) -> JobRow:
    current = next((s for s in stages if s.state == "current"), None)
    return JobRow(
        **job.model_dump(include={"id", "deal", "name", "city"}),
        client=client,
        current_stage=current.name if current else "",
        stages_done=sum(s.state == "done" for s in stages),
        stages=len(stages),
        late=any(s.late for s in stages),
    )


def read_job(session: Session, user: UserRead, job_id: str) -> JobRead:
    job = find_job(session, user, job_id)
    return JobRead(
        **job.model_dump(exclude={"client_id", "crm_id", "created_at"}),
        from_zoho=job.crm_id is not None,
        client=get_client(session, job.client_id).model_dump(),
        stages=list_stages(session, job_id),
        systems=list_systems(session, job_id),
        designs=list_designs(session, user.id, job_id),
        team=list_team(session, job_id),
        tasks=list_tasks(session, job_id),
        files=list_files(session, job_id),
        notes=list_notes(session, [job_id]),
        labels=list_labels(session, job_id),
        issues=list_issues(session, [job_id]),
        payments=list_payments(session, [job_id]),
        events=list_events(session, [job_id]),
        orders=list_orders(session, [job_id]),
    )


@transactional
def create_job(session: Session, payload: JobCreate) -> str:
    job = Job(**_columns(session, payload))
    _save(session, job)
    return job.id


@transactional
def update_job(session: Session, job_id: str, payload: JobWrite) -> None:
    columns = _columns(session, payload)
    job = session.get(Job, job_id)
    job.sqlmodel_update(columns)
    _save(session, job)


def _columns(session: Session, payload: JobWrite) -> dict:
    if payload.new_client:
        client = find_or_add_client(session, payload.new_client)
    else:
        client = get_client(session, payload.client_id)
    return payload.model_dump(exclude={"new_client"}) | {"client_id": client.id}


def _save(session: Session, job: Job) -> None:
    deal = job.deal  # not readable any more once the save has failed
    session.add(job)
    try:
        session.flush()
    except IntegrityError as error:
        raise ServiceError(409, f"The deal {deal} already has a project.") from error
