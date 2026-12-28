from sqlmodel import Session, col, select

from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.jobs.systems.models import JobSystem
from backend.features.jobs.systems.schemas import SystemRead, SystemWrite


def list_systems(session: Session, job_id: str) -> list[SystemRead]:
    query = select(JobSystem).where(JobSystem.job_id == job_id)
    rows = session.exec(query.order_by(col(JobSystem.name))).all()
    return [SystemRead.model_validate(row) for row in rows]


@transactional
def add_system(session: Session, job_id: str, payload: SystemWrite) -> None:
    session.add(JobSystem(job_id=job_id, **payload.model_dump()))


@transactional
def update_system(session: Session, job_id: str, system_id: str, payload: SystemWrite) -> None:
    system = _get(session, job_id, system_id)
    system.sqlmodel_update(payload.model_dump())
    session.add(system)


@transactional
def delete_system(session: Session, job_id: str, system_id: str) -> None:
    session.delete(_get(session, job_id, system_id))


def _get(session: Session, job_id: str, system_id: str) -> JobSystem:
    system = session.get(JobSystem, system_id)
    if system is None or system.job_id != job_id:
        raise ServiceError(404, "System not found.")
    return system
