import asyncio
import os

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

from backend.core.database import SessionDep, SettingsDep
from backend.core.errors import ServiceError
from backend.features.chat.connections import enabled_models, resolve
from backend.features.chat.provider import cache_settings, make_model
from backend.features.data_analysis.cli import analyze_with_cli, cli_model
from backend.features.data_analysis.engine import Dataset
from backend.features.data_analysis.planner import analyze
from backend.features.data_analysis.profile import profile_file
from backend.features.data_analysis.prompt import CACHE_KEY
from backend.features.data_analysis.tables import ANALYZABLE
from backend.features.projects.zoho import ZohoReader
from backend.features.projects.zoho_router import (
    AnalysisUser,
    linked_project,
    listed_file,
)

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


MAX_RUN_FILES = 8
MAX_RUN_BYTES = 24 * 1024 * 1024


class RunRequest(BaseModel):
    prompt: str = Field(min_length=3, max_length=1000)
    file_ids: list[str] = Field(min_length=1, max_length=MAX_RUN_FILES)
    model: str | None = Field(default=None, max_length=200)


def cache_for(config, owner):
    """Provider cache settings. The chat keys its cache per user and thread; analysis shares one
    key per prompt version, since its long instructions are the same text for everyone."""
    return cache_settings({**config, "cache_key": CACHE_KEY}, owner)


def model_for(session, settings, user, name):
    """(model object, model settings, label) of a connection this user may use."""
    default, options = enabled_models(session, user)
    chosen = name or default
    if not chosen:
        raise ServiceError(
            503,
            "No model connection is configured. Add one in Connections or set OPENAI_API_KEY.",
        )
    config = resolve(session, settings, user, chosen)
    label = next((o["label"] for o in options if o["value"] == chosen), chosen)
    return make_model(config), cache_for(config, user.id), label


@router.post("/{project_id}/analysis/run")
async def run_analysis(
    project_id: str,
    payload: RunRequest,
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
    user: AnalysisUser,
):
    """Plan, query and write a report from the chosen Client Data files.

    Off unless ANALYSIS_AI_ENABLED=true: it sends table structures and query results to the
    configured model provider, which needs the company's approval first.
    """
    if os.getenv("ANALYSIS_AI_ENABLED", "").lower() != "true":
        raise ServiceError(503, "AI analysis is not enabled on this server.")
    link = linked_project(session, project_id)
    items = [listed_file(session, project_id, file_id) for file_id in payload.file_ids]
    if any(i["name"].rsplit(".", 1)[-1].lower() not in ANALYZABLE for i in items):
        raise ServiceError(415, "Only CSV, XLSX and XLS files can be analyzed.")
    use_cli = (payload.model or "").startswith("cli:")
    if use_cli:
        # A developer's own CLI login on their machine: never available on a shared server.
        if os.getenv("ANALYSIS_DEV_CLI", "").lower() != "true":
            raise ServiceError(503, "The local CLI provider is not enabled.")
        model, model_settings, label = None, None, "Claude Code CLI (local)"
    else:
        model, model_settings, label = model_for(session, settings, user, payload.model)
    reader = await ZohoReader.load(request.app.state.chat_mcp, user.id)
    files, total = [], 0
    for item in items:
        data = await reader.download(item["id"])
        total += len(data)
        if total > MAX_RUN_BYTES:
            raise ServiceError(413, "These files are too large to analyze together.")
        files.append((item["name"], data))
    if use_cli:
        outcome = await analyze_with_cli(
            files,
            payload.prompt,
            deal=link.get("deal"),
            model=cli_model(payload.model),
        )
    else:
        dataset = await asyncio.to_thread(Dataset.from_files, files)
        try:
            outcome = await analyze(
                model,
                dataset,
                payload.prompt,
                deal=link.get("deal"),
                model_settings=model_settings,
            )
        finally:
            dataset.close()
    return {
        "report": outcome.report,
        "usage": outcome.usage,
        "steps": outcome.steps,
        "files": [name for name, _ in files],
        "model": label,
    }


@router.get("/{project_id}/analysis/status")
def analysis_status(project_id: str, session: SessionDep, user: AnalysisUser):
    """Whether AI analysis is available here and which models this user can pick."""
    linked_project(session, project_id)
    if os.getenv("ANALYSIS_AI_ENABLED", "").lower() != "true":
        return {"enabled": False, "models": []}
    _, options = enabled_models(session, user)
    models = [{"value": o["value"], "label": o["label"]} for o in options if o["ready"]]
    if os.getenv("ANALYSIS_DEV_CLI", "").lower() == "true":
        models.append({"value": "cli:claude", "label": "Claude Code CLI (local)"})
    return {"enabled": bool(models), "models": models}
