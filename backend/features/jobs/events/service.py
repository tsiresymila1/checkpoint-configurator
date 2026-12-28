from sqlmodel import Session, col, select

from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.jobs.events.models import JobEvent
from backend.features.jobs.events.schemas import EventRead, EventWrite
from backend.features.jobs.files.storage import FileStore
from backend.features.jobs.parts import find_part


def list_events(session: Session, job_ids: list[str], published: bool = False) -> list[EventRead]:
    query = select(JobEvent).where(col(JobEvent.job_id).in_(job_ids))
    if published:
        query = query.where(col(JobEvent.published))
    return [EventRead.model_validate(event) for event in session.exec(query.order_by(col(JobEvent.happened_on).desc()))]


def get_photo(session: Session, job_id: str, event_id: str) -> JobEvent:
    event = find_part(session, JobEvent, job_id, event_id, "Event")
    if not event.photo:
        raise ServiceError(404, "Photo not found.")
    return event


@transactional
def save_event(
    session: Session, store: FileStore, user_id: str, job_id: str, event_id: str | None, payload: EventWrite
) -> None:
    event = find_part(session, JobEvent, job_id, event_id, "Event") if event_id else JobEvent(job_id=job_id)
    event.sqlmodel_update(payload.model_dump(exclude={"photo"}))
    if payload.photo:
        store.finish_photo(user_id, payload.photo, event.id)
        event.photo = payload.photo.name
    session.add(event)


def delete_event(session: Session, store: FileStore, job_id: str, event_id: str) -> None:
    _forget(session, job_id, event_id)
    store.delete(event_id)


@transactional
def _forget(session: Session, job_id: str, event_id: str) -> None:
    session.delete(find_part(session, JobEvent, job_id, event_id, "Event"))
