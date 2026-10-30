from fastapi import Depends
from backend.features.auth.dependencies import administrator
from fastapi import APIRouter
from backend.core.database import SessionDep, SettingsDep
from backend.features.analysis.schemas import AnalysisRequest
from backend.features.analysis.handler import analyze

router = APIRouter(
    prefix="/projects",
    tags=["analysis (legacy)"],
    dependencies=[Depends(administrator)],
)


@router.post("/{project_id}/analyze")
def analyze_project(
    project_id: str,
    payload: AnalysisRequest,
    session: SessionDep,
    settings: SettingsDep,
):
    return analyze(session, settings, project_id, payload)
