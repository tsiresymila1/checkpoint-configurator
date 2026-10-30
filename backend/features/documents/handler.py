from fastapi import UploadFile
from sqlmodel import Session
from backend.core.config import Settings
from starlette.concurrency import run_in_threadpool
from backend.features.documents import service


async def upload(
    session: Session, settings: Settings, project_id: str, file: UploadFile
):
    try:
        raw = await file.read(settings.max_file_bytes + 1)
    finally:
        await file.close()
    return await run_in_threadpool(
        service.upload, session, settings, project_id, file.filename or "document", raw
    )


def delete(session: Session, settings: Settings, project_id: str, doc_id: str):
    return service.delete(session, settings, project_id, doc_id)
