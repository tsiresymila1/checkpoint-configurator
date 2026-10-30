from fastapi import Depends
from backend.features.auth.dependencies import current_user
from fastapi import APIRouter, File, UploadFile
from backend.core.database import SessionDep, SettingsDep
from backend.features.documents import handler
from backend.features.projects.schemas import ProjectRead

router = APIRouter(
    prefix="/projects/{project_id}/documents",
    tags=["documents"],
    dependencies=[Depends(current_user)],
)


@router.post("", response_model=ProjectRead)
async def upload(
    project_id: str,
    session: SessionDep,
    settings: SettingsDep,
    file: UploadFile = File(),
):
    return await handler.upload(session, settings, project_id, file)


@router.delete("/{doc_id}", response_model=ProjectRead)
def delete(project_id: str, doc_id: str, session: SessionDep, settings: SettingsDep):
    return handler.delete(session, settings, project_id, doc_id)
