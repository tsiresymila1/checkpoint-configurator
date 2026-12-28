from fastapi import APIRouter

from backend.core.database import SessionDep
from backend.features.jobs.access import JobId
from backend.features.jobs.notes import service
from backend.features.jobs.notes.schemas import NoteRead, NoteWrite

router = APIRouter(prefix="/{job_id}/notes")


@router.post("", response_model=list[NoteRead], status_code=201)
def add_note(payload: NoteWrite, job_id: JobId, session: SessionDep):
    service.save_note(session, job_id, None, payload)
    return service.list_notes(session, [job_id])


@router.put("/{note_id}", response_model=list[NoteRead])
def update_note(note_id: str, payload: NoteWrite, job_id: JobId, session: SessionDep):
    service.save_note(session, job_id, note_id, payload)
    return service.list_notes(session, [job_id])


@router.delete("/{note_id}", response_model=list[NoteRead])
def delete_note(note_id: str, job_id: JobId, session: SessionDep):
    service.delete_note(session, job_id, note_id)
    return service.list_notes(session, [job_id])
