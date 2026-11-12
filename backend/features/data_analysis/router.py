import asyncio
import os

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, Field

from backend.core.database import SessionDep, SettingsDep
from backend.core.errors import ServiceError
from backend.features.chat.connections import CLI_KINDS, enabled_models, resolve
from backend.features.chat.models import ChatProvider
from backend.features.chat.provider import cache_settings, make_model
from backend.features.data_analysis import documents, run_cache, samples
from backend.features.data_analysis.cli import (
    LABELS,
    analyze_with_cli,
    available_clis,
    cli_model,
    cli_provider,
)
from backend.features.data_analysis.cli_connection import analyze_with_connection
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


@router.get("/{project_id}/analysis/samples")
def sample_sets(
    project_id: str, session: SessionDep, settings: SettingsDep, user: AnalysisUser
):
    """The sample data sets installed on this server (real deals' spreadsheets), to try the analysis
    without a Zoho scan. Empty when none is installed."""
    linked_project(session, project_id)
    return samples.listing(settings)


@router.get("/{project_id}/analysis/files/{file_id}/profile")
async def file_profile(
    project_id: str,
    file_id: str,
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
    user: AnalysisUser,
    samples_: bool = Query(False, alias="samples"),
):
    """Sheets, columns, types and statistics of one scanned Client Data file (or sample file).

    Cell values are left out unless `samples=true`; only files of the project's scan can be read.
    """
    linked_project(session, project_id)
    if samples.is_sample(file_id):
        _, name, data = samples.read(settings, file_id)
    else:
        item = listed_file(session, project_id, file_id)
        reader = await ZohoReader.load(request.app.state.chat_mcp, user.id)
        name, data = item["name"], await reader.download(item["id"])
    if documents.is_document(name):
        return await asyncio.to_thread(documents.profile_document, name, data)
    return await asyncio.to_thread(profile_file, name, data, samples_)


MAX_RUN_FILES = 8
MAX_RUN_BYTES = 24 * 1024 * 1024


class RunRequest(BaseModel):
    prompt: str = Field(min_length=3, max_length=1000)
    file_ids: list[str] = Field(min_length=1, max_length=MAX_RUN_FILES)
    model: str | None = Field(default=None, max_length=200)
    # Run again even if the same request on the same files was answered before.
    refresh: bool = False


def cache_for(config, owner):
    """Provider cache settings. The chat keys its cache per user and thread; analysis shares one
    key per prompt version, since its long instructions are the same text for everyone."""
    return cache_settings({**config, "cache_key": CACHE_KEY}, owner)


def cli_connection_for(session, user, name):
    """The saved CLI connection (Claude Code or Codex login) this model value points at, if any."""
    if not name or name.startswith("cli:"):
        return None
    _, options = enabled_models(session, user, include_cli=True)
    option = next((o for o in options if o["value"] == name), None)
    if not option or option["kind"] not in CLI_KINDS:
        return None
    if not option["ready"]:
        raise ServiceError(
            503, "This CLI connection has no login file. Import one in Connections."
        )
    return option


def model_for(session, settings, user, name):
    """(model object, model settings, label) of a connection this user may use."""
    default, options = enabled_models(session, user, include_cli=False)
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
    chosen = [samples.is_sample(i) for i in payload.file_ids]
    if any(chosen) and not all(chosen):
        raise ServiceError(
            422, "Sample files cannot be mixed with the project's files."
        )
    sample_deal = None
    if all(chosen):
        # Sample files are read from this server and analyzed as the deal they come from.
        items = []
        for file_id in payload.file_ids:
            item, name, _ = samples.read(settings, file_id)
            items.append({"id": file_id, "name": name})
            sample_deal = item["deal"]
    else:
        items = [
            listed_file(session, project_id, file_id) for file_id in payload.file_ids
        ]
    deal = sample_deal or link.get("deal")
    if any(
        i["name"].rsplit(".", 1)[-1].lower() not in ANALYZABLE | documents.DOCUMENT_EXT
        for i in items
    ):
        raise ServiceError(415, "Only CSV, Excel and PDF files can be analyzed.")
    use_cli = (payload.model or "").startswith("cli:")
    saved_cli = cli_connection_for(session, user, payload.model)
    if saved_cli:
        model, model_settings, label = None, None, saved_cli["label"]
    elif use_cli:
        # A developer's own CLI login on their machine: never available on a shared server.
        if os.getenv("ANALYSIS_DEV_CLI", "").lower() != "true":
            raise ServiceError(503, "The local CLI provider is not enabled.")
        provider = cli_provider(payload.model)
        model, model_settings, label = None, None, LABELS[provider]
    else:
        model, model_settings, label = model_for(session, settings, user, payload.model)
    reader = (
        None
        if sample_deal
        else await ZohoReader.load(request.app.state.chat_mcp, user.id)
    )
    files, total = [], 0
    for item in items:
        data = (
            samples.read(settings, item["id"])[2]
            if sample_deal
            else await reader.download(item["id"])
        )
        total += len(data)
        if total > MAX_RUN_BYTES:
            raise ServiceError(413, "These files are too large to analyze together.")
        files.append((item["name"], data))
    # The same request on the same files, instructions and model is answered from the cache.
    key = run_cache.cache_key(
        CACHE_KEY, f"{payload.model or ''}|{label}", payload.prompt, files
    )
    if not payload.refresh:
        hit = run_cache.find(session, project_id, key)
        if hit:
            return run_cache.public(hit, cached=True)
    if saved_cli:
        outcome = await analyze_with_connection(
            session,
            settings,
            session.get(ChatProvider, saved_cli["connection_id"]),
            saved_cli["model_name"],
            files,
            payload.prompt,
            deal=deal,
        )
    elif use_cli:
        outcome = await analyze_with_cli(
            files,
            payload.prompt,
            deal=deal,
            model=cli_model(payload.model),
            provider=provider,
        )
    else:
        tables, pdfs = documents.split(files)
        blocks = await asyncio.to_thread(documents.read_all, pdfs)
        dataset = await asyncio.to_thread(Dataset.from_files, tables)
        try:
            outcome = await analyze(
                model,
                dataset,
                payload.prompt,
                deal=deal,
                model_settings=model_settings,
                documents=blocks,
            )
        finally:
            dataset.close()
    row = run_cache.save(
        session,
        project_id,
        key,
        payload.prompt.strip(),
        label,
        payload.file_ids,
        [name for name, _ in files],
        outcome,
    )
    return run_cache.public(row, cached=False)


@router.get("/{project_id}/analysis/runs")
def recent_runs(
    project_id: str,
    session: SessionDep,
    user: AnalysisUser,
    limit: int = Query(12, ge=1, le=40),
):
    """The latest finished analyses of this project (newest first), to show them again."""
    linked_project(session, project_id)
    return [
        run_cache.public(row, cached=True)
        for row in run_cache.recent(session, project_id, limit)
    ]


@router.get("/{project_id}/analysis/status")
def analysis_status(project_id: str, session: SessionDep, user: AnalysisUser):
    """Whether AI analysis is available here and which models this user can pick."""
    linked_project(session, project_id)
    if os.getenv("ANALYSIS_AI_ENABLED", "").lower() != "true":
        return {"enabled": False, "models": []}
    preferred, options = enabled_models(session, user, include_cli=True)
    models = [
        {
            "value": o["value"],
            "label": o["label"],
            "connection_id": o["connection_id"],
            "connection_name": o["connection_name"],
            "model_name": o["model_name"],
            "kind": o["kind"],
            "default": o["value"] == preferred,
        }
        for o in options
        if o["ready"]
    ]
    if os.getenv("ANALYSIS_DEV_CLI", "").lower() == "true":
        models.extend(
            {
                **cli,
                "connection_id": cli["value"],
                "connection_name": cli["label"],
                "model_name": cli["label"],
                "kind": "dev_cli",
                "default": False,
            }
            for cli in available_clis()
        )
    # The connection saved as the default comes first; the machine's own CLIs come last.
    models.sort(key=lambda m: not m["default"])
    return {"enabled": bool(models), "models": models}
