from pathlib import PurePath

from sqlalchemy import delete, update
from sqlmodel import Session, col, select

from backend.core.clock import today
from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.activity.service import record
from backend.features.jobs.files.models import JobFile
from backend.features.jobs.files.schemas import FileCreate, FileRead, FileWrite
from backend.features.jobs.files.storage import ACCEPTED, FileStore
from backend.features.jobs.issues.models import JobIssue
from backend.features.jobs.orders.models import JobOrderFile
from backend.features.users.schemas import UserRead


def list_files(session: Session, job_id: str) -> list[FileRead]:
    query = select(JobFile).where(JobFile.job_id == job_id)
    newest_first = query.order_by(col(JobFile.category), col(JobFile.created_at).desc())
    return [FileRead.model_validate(file) for file in session.exec(newest_first)]


def get_file(session: Session, job_id: str, file_id: str) -> JobFile:
    file = session.get(JobFile, file_id)
    if file is None or file.job_id != job_id:
        raise ServiceError(404, "File not found.")
    return file


def add_file(
    session: Session, store: FileStore, person: UserRead, job_id: str, payload: FileCreate, sent_by_client: bool = False
) -> None:
    """What a client or a partner sends waits for the team."""
    if _extension(payload.name) not in ACCEPTED:
        raise ServiceError(415, f"{payload.name}: this type of file is not accepted.")
    file = JobFile(job_id=job_id, name=payload.name, category=payload.category, bytes=0, added_by=person.name)
    file.bytes = store.finish(person.id, payload.upload_id, file.id)
    try:
        _save(session, file, payload.published, sent_by_client)
    except Exception:
        store.delete(file.id)
        raise


@transactional
def _save(session: Session, file: JobFile, published: bool, pending: bool) -> None:
    _publish(session, file, published)
    if pending:
        file.status = "pending"
        record(session, f"Sent {file.name}")
    session.add(file)


@transactional
def update_file(session: Session, job_id: str, file_id: str, payload: FileWrite) -> None:
    file = get_file(session, job_id, file_id)
    extension = _extension(file.name)
    file.name = payload.name if _extension(payload.name) == extension else payload.name + extension
    file.category = payload.category
    _publish(session, file, payload.published)
    session.add(file)


def delete_file(session: Session, store: FileStore, job_id: str, file_id: str) -> None:
    _forget(session, job_id, file_id)
    store.delete(file_id)


@transactional
def _forget(session: Session, job_id: str, file_id: str) -> None:
    file = get_file(session, job_id, file_id)
    session.exec(delete(JobOrderFile).where(col(JobOrderFile.file_id) == file_id))
    session.exec(update(JobIssue).where(col(JobIssue.file_id) == file_id).values(file_id=None, x=None, y=None))
    session.delete(file)


def _publish(session: Session, file: JobFile, published: bool) -> None:
    if published and file.status != "published":
        file.published_on = today()
        record(session, f"Published {file.name}")
    if not published:
        file.published_on = None
    file.status = "published" if published else "hidden"


def _extension(name: str) -> str:
    return PurePath(name).suffix.lower()
