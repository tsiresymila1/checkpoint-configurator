import asyncio

from fastapi import APIRouter, Request

from backend.core.database import SessionDep
from backend.features.data_analysis.profile import profile_file
from backend.features.projects.zoho import ZohoReader
from backend.features.projects.zoho_router import AnalysisUser, listed_file

router = APIRouter(prefix="/projects", tags=["data analysis"])


@router.get("/{project_id}/analysis/files/{file_id}/profile")
async def file_profile(
    project_id: str,
    file_id: str,
    request: Request,
    session: SessionDep,
    user: AnalysisUser,
    samples: bool = False,
):
    """Sheets, columns, types and statistics of one scanned Client Data file.

    Cell values are left out unless `samples=true`; only files of the project's scan can be read.
    """
    item = listed_file(session, project_id, file_id)
    reader = await ZohoReader.load(request.app.state.chat_mcp, user.id)
    data = await reader.download(item["id"])
    return await asyncio.to_thread(profile_file, item["name"], data, samples)
