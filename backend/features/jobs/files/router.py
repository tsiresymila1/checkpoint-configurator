from pathlib import PurePath
from typing import Annotated

from fastapi import APIRouter, Body, Depends, Query
from fastapi.responses import FileResponse

from backend.core.database import SessionDep, SettingsDep
from backend.features.auth.dependencies import UserDep
from backend.features.jobs.access import JobId
from backend.features.jobs.files import service
from backend.features.jobs.files.schemas import FileCreate, FileRead, FileWrite, UploadId, UploadRead
from backend.features.jobs.files.storage import SHOWN, FileStore

router = APIRouter(prefix="/{job_id}/files")


def file_store(settings: SettingsDep) -> FileStore:
    return FileStore(settings.data_dir)


Store = Annotated[FileStore, Depends(file_store)]
Piece = Annotated[bytes, Body(media_type="application/octet-stream")]


@router.put("/uploads/{upload_id}", response_model=UploadRead)
def add_piece(
    upload_id: UploadId,
    offset: Annotated[int, Query(ge=0)],
    piece: Piece,
    job_id: JobId,
    user: UserDep,
    store: Store,
):
    return UploadRead(received=store.add_piece(user.id, upload_id, offset, piece))


@router.post("", response_model=list[FileRead], status_code=201)
def add_file(payload: FileCreate, job_id: JobId, user: UserDep, session: SessionDep, store: Store):
    service.add_file(session, store, user, job_id, payload)
    return service.list_files(session, job_id)


@router.get("/{file_id}/content")
def open_file(file_id: str, job_id: JobId, session: SessionDep, store: Store):
    file = service.get_file(session, job_id, file_id)
    shown_as = SHOWN.get(PurePath(file.name).suffix.lower())
    return FileResponse(
        store.path(file.id),
        media_type=shown_as or "application/octet-stream",
        filename=file.name,
        content_disposition_type="inline" if shown_as else "attachment",
    )


@router.put("/{file_id}", response_model=list[FileRead])
def update_file(file_id: str, payload: FileWrite, job_id: JobId, session: SessionDep):
    service.update_file(session, job_id, file_id, payload)
    return service.list_files(session, job_id)


@router.delete("/{file_id}", response_model=list[FileRead])
def delete_file(file_id: str, job_id: JobId, session: SessionDep, store: Store):
    service.delete_file(session, store, job_id, file_id)
    return service.list_files(session, job_id)
