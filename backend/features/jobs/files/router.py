from typing import Annotated

from fastapi import APIRouter, Body, Query

from backend.core.database import SessionDep
from backend.features.auth.dependencies import UserDep
from backend.features.jobs.access import JobId
from backend.features.jobs.files import service
from backend.features.jobs.files.content import Store, send_content
from backend.features.jobs.files.schemas import FileCreate, FileRead, FileWrite, UploadId, UploadRead

router = APIRouter(prefix="/{job_id}/files")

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
    return send_content(store, file.id, file.name)


@router.put("/{file_id}", response_model=list[FileRead])
def update_file(file_id: str, payload: FileWrite, job_id: JobId, session: SessionDep):
    service.update_file(session, job_id, file_id, payload)
    return service.list_files(session, job_id)


@router.delete("/{file_id}", response_model=list[FileRead])
def delete_file(file_id: str, job_id: JobId, session: SessionDep, store: Store):
    service.delete_file(session, store, job_id, file_id)
    return service.list_files(session, job_id)
