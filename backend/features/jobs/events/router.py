from fastapi import APIRouter

from backend.core.database import SessionDep
from backend.features.auth.dependencies import UserDep
from backend.features.jobs.access import JobId
from backend.features.jobs.events import service
from backend.features.jobs.events.schemas import EventRead, EventWrite
from backend.features.jobs.files.content import Store, send_content

router = APIRouter(prefix="/{job_id}/events")


@router.post("", response_model=list[EventRead], status_code=201)
def add_event(payload: EventWrite, job_id: JobId, user: UserDep, session: SessionDep, store: Store):
    service.save_event(session, store, user.id, job_id, None, payload)
    return service.list_events(session, [job_id])


@router.get("/{event_id}/photo")
def open_photo(event_id: str, job_id: JobId, session: SessionDep, store: Store):
    event = service.get_photo(session, job_id, event_id)
    return send_content(store, event.id, event.photo)


@router.put("/{event_id}", response_model=list[EventRead])
def update_event(event_id: str, payload: EventWrite, job_id: JobId, user: UserDep, session: SessionDep, store: Store):
    service.save_event(session, store, user.id, job_id, event_id, payload)
    return service.list_events(session, [job_id])


@router.delete("/{event_id}", response_model=list[EventRead])
def delete_event(event_id: str, job_id: JobId, session: SessionDep, store: Store):
    service.delete_event(session, store, job_id, event_id)
    return service.list_events(session, [job_id])
