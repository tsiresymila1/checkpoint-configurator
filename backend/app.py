import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI

from backend.core.config import ROOT, Settings
from backend.core.database import build_engine, initialize
from backend.core.errors import (
    ServiceError,
    service_error_handler,
    unexpected_error_handler,
)
from backend.core.web import SPAFiles, protect_mutations
from backend.features.accounts.router import invitations, router as accounts
from backend.features.activity.router import router as activity
from backend.features.analysis.router import router as analysis
from backend.features.auth.router import router as auth
from backend.features.catalog.router import router as catalog
from backend.features.clients.router import router as clients
from backend.features.chat.mcp_client import McpGateway
from backend.features.chat.mcp_settings import router as mcp_settings
from backend.features.chat.oauth_flow import router as mcp_oauth
from backend.features.chat.router import router as chat
from backend.features.data_analysis.router import router as data_analysis
from backend.features.documents.router import router as documents
from backend.features.geo.router import router as geo
from backend.features.health.router import router as health
from backend.features.catalog.seed import seed_examples
from backend.features.client_area.router import router as client_area
from backend.features.client_area.scans import router as scans
from backend.features.jobs.router import router as jobs
from backend.features.layout.router import router as layout
from backend.features.lite.ask_ai import router as lite_ask
from backend.features.lite.keeping import every_day
from backend.features.lite.router import router as lite
from backend.features.need_reading.router import router as need_reading
from backend.features.plan_reading.router import router as plan_reading
from backend.features.projects.router import router as projects
from backend.features.projects.zoho_router import router as project_zoho
from backend.features.users.router import router as users


def create_app(settings: Settings | None = None) -> FastAPI:
    # The real server (settings from the environment) starts with the example catalog; tests give their own settings.
    seeding = settings is None
    settings = settings or Settings.from_env()
    engine = build_engine(settings)

    @asynccontextmanager
    async def lifespan(app):
        settings.data_dir.mkdir(parents=True, exist_ok=True)
        initialize(engine)
        if seeding:
            seed_examples(engine, settings)
            app.state.mcp_oauth_tasks.add(asyncio.create_task(every_day(engine, settings)))
        try:
            yield
        finally:
            pending = list(app.state.mcp_oauth_tasks)
            for task in pending:
                task.cancel()
            await asyncio.gather(*pending, return_exceptions=True)
            engine.dispose()

    app = FastAPI(
        title="Checkpoint Configuration Studio", version="0.2.0", lifespan=lifespan
    )
    app.state.settings, app.state.engine = settings, engine
    app.state.chat_mcp = McpGateway(engine, settings)
    app.state.mcp_oauth_tasks = set()
    app.add_exception_handler(ServiceError, service_error_handler)
    app.add_exception_handler(Exception, unexpected_error_handler)
    app.middleware("http")(protect_mutations)
    for router in (
        accounts,
        invitations,
        activity,
        auth,
        users,
        health,
        project_zoho,
        clients,
        jobs,
        client_area,
        scans,
        geo,
        catalog,
        data_analysis,
        projects,
        documents,
        analysis,
        plan_reading,
        lite_ask,
        need_reading,
        layout,
        lite,
        chat,
        mcp_settings,
        mcp_oauth,
    ):
        app.include_router(router, prefix="/api")
    if (ROOT / "dist").exists():
        app.mount("/", SPAFiles(directory=ROOT / "dist", html=True), name="web")
    return app
