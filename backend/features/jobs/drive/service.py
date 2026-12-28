"""Brings the documents of WorkDrive into a project. The team accepts each new one before the client sees it."""

from pathlib import PurePath

from sqlmodel import Session, col, select

from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.activity.service import record
from backend.features.jobs.drive.reader import DriveFile, DriveReader
from backend.features.jobs.drive.schemas import DriveResult
from backend.features.jobs.files.models import JobFile
from backend.features.jobs.files.storage import ACCEPTED, FileStore
from backend.features.jobs.models import Job


async def bring_files(session: Session, store: FileStore, reader: DriveReader, job_id: str) -> DriveResult:
    crm_id = session.get(Job, job_id).crm_id
    session.rollback()  # nothing stays open while Zoho answers
    if not crm_id:
        raise ServiceError(409, "This project does not come from a Zoho deal.")
    found, read = await reader.project_files(await reader.folder_of_deal(crm_id))
    known = _versions(session, job_id)
    result = DriveResult(removed=_hide_missing(session, job_id, {file.id for file in found}, read))
    for file in found:
        if known.get(file.id) == file.version:
            continue
        content = await reader.download(file.id) if PurePath(file.name).suffix.lower() in ACCEPTED else None
        if not content:
            result.skipped.append(file.name)
            continue
        _save(session, store, job_id, file, content)
        if file.id in known:
            result.updated += 1
        else:
            result.added += 1
    return result


def _versions(session: Session, job_id: str) -> dict[str, str | None]:
    query = select(JobFile.drive_id, JobFile.drive_version)
    known = dict(session.exec(query.where(JobFile.job_id == job_id, col(JobFile.drive_id).is_not(None))).all())
    session.rollback()
    return known


@transactional
def _save(session: Session, store: FileStore, job_id: str, found: DriveFile, content: bytes) -> None:
    """A new version replaces the content. What the team chose, the name included, stays."""
    query = select(JobFile).where(JobFile.job_id == job_id, JobFile.drive_id == found.id)
    file = session.exec(query).first()
    if file is None:
        file = JobFile(job_id=job_id, name=found.name, category=found.category, bytes=0, added_by="WorkDrive")
        file.status, file.drive_id = "pending", found.id
    file.bytes, file.drive_version = len(content), found.version
    store.write(file.id, content)
    session.add(file)
    record(session, f"Took {found.name} from WorkDrive")


@transactional
def _hide_missing(session: Session, job_id: str, still_there: set[str], categories: set[str]) -> int:
    """A file that left its WorkDrive folder is hidden from the client, never deleted."""
    query = select(JobFile).where(JobFile.job_id == job_id, col(JobFile.drive_id).is_not(None))
    seen = query.where(JobFile.status != "hidden", col(JobFile.category).in_(categories))
    gone = [file for file in session.exec(seen) if file.drive_id not in still_there]
    for file in gone:
        file.status, file.published_on = "hidden", None
        session.add(file)
        record(session, f"Hid {file.name}, removed from WorkDrive")
    return len(gone)
