"""Someone scans a QR code on the site. It opens the project only for who can already open it."""

from fastapi import APIRouter
from sqlmodel import Session

from backend.core.database import SessionDep
from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.activity.service import record
from backend.features.auth.dependencies import PersonDep
from backend.features.client_area.access import my_jobs
from backend.features.jobs.access import visible_jobs
from backend.features.jobs.labels.models import JobLabel
from backend.features.jobs.labels.schemas import Scanned
from backend.features.jobs.models import Job
from backend.features.users.roles import is_staff
from backend.features.users.schemas import UserRead

router = APIRouter(prefix="/scans", tags=["client area"])


@router.post("/{code}", response_model=Scanned)
def scan(code: str, person: PersonDep, session: SessionDep):
    return read_scan(session, person, code)


@transactional(immediate=True)
def read_scan(session: Session, person: UserRead, code: str) -> Scanned:
    """Only the scans of the clients and the partners are counted, not the tries of the team."""
    label = session.get(JobLabel, code)
    jobs = visible_jobs(person) if is_staff(person.role) else my_jobs(person)
    if label is None or session.exec(jobs.where(Job.id == label.job_id)).first() is None:
        raise ServiceError(404, "This QR code does not open a project of your account.")
    if not is_staff(person.role):
        label.scans += 1
        session.add(label)
        record(session, f"Scanned the QR code {label.place}")
    return Scanned.model_validate(label)
