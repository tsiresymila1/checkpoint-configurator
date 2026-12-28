from typing import Annotated

from fastapi import APIRouter, Depends

from backend.core.database import SessionDep
from backend.core.errors import ServiceError
from backend.features.jobs.access import JobId
from backend.features.jobs.drive.reader import DriveReader
from backend.features.jobs.drive.schemas import DriveRead
from backend.features.jobs.drive.service import bring_files
from backend.features.jobs.files.content import Store
from backend.features.jobs.files.service import list_files
from backend.features.zoho.gateway import zoho_client

router = APIRouter(prefix="/{job_id}/drive")


def drive_reader() -> DriveReader:
    client = zoho_client()
    if client is None:
        raise ServiceError(409, "Zoho is not connected on this server.")
    return DriveReader(client)


@router.post("", response_model=DriveRead)
async def bring_from_drive(
    job_id: JobId, session: SessionDep, store: Store, reader: Annotated[DriveReader, Depends(drive_reader)]
):
    result = await bring_files(session, store, reader, job_id)
    return DriveRead(**result.model_dump(), files=list_files(session, job_id))
