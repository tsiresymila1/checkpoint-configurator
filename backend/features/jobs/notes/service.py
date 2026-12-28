from sqlmodel import Session, col, select

from backend.core.clock import today
from backend.core.transactions import transactional
from backend.features.jobs.notes.models import JobNote
from backend.features.jobs.notes.schemas import NoteRead, NoteWrite
from backend.features.jobs.parts import find_part


def list_notes(session: Session, job_ids: list[str], published: bool = False) -> list[NoteRead]:
    """The important ones first, then the newest."""
    query = select(JobNote).where(col(JobNote.job_id).in_(job_ids))
    if published:
        query = query.where(col(JobNote.published_on).is_not(None))
    ordered = query.order_by(col(JobNote.important).desc(), col(JobNote.published_on).desc(), JobNote.title)
    return [NoteRead.model_validate(note) for note in session.exec(ordered)]


@transactional
def save_note(session: Session, job_id: str, note_id: str | None, payload: NoteWrite) -> None:
    note = find_part(session, JobNote, job_id, note_id, "Instruction") if note_id else JobNote(job_id=job_id)
    note.sqlmodel_update(payload.model_dump(exclude={"published"}))
    note.published_on = (note.published_on or today()) if payload.published else None
    session.add(note)


@transactional
def delete_note(session: Session, job_id: str, note_id: str) -> None:
    session.delete(find_part(session, JobNote, job_id, note_id, "Instruction"))
