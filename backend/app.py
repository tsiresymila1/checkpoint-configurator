from contextlib import asynccontextmanager

from fastapi import FastAPI

from backend.core.config import ROOT, Settings
from backend.core.database import build_engine, initialize
from backend.core.errors import ServiceError, service_error_handler
from backend.core.web import SPAFiles, protect_mutations
from backend.features.analysis.router import router as analysis
from backend.features.auth.router import router as auth
from backend.features.chat.mcp_client import McpGateway
from backend.features.chat.mcp_settings import router as mcp_settings
from backend.features.chat.router import router as chat
from backend.features.documents.router import router as documents
from backend.features.health.router import router as health
from backend.features.layout.router import router as layout
from backend.features.projects.router import router as projects
from backend.features.users.router import router as users


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    engine = build_engine(settings)

    @asynccontextmanager
    async def lifespan(app):
        settings.data_dir.mkdir(parents=True, exist_ok=True)
        initialize(engine)
        try:
            yield
        finally:
            engine.dispose()

    app = FastAPI(
        title="Checkpoint Configuration Studio", version="0.2.0", lifespan=lifespan
    )
    app.state.settings, app.state.engine = settings, engine
    app.state.chat_mcp = McpGateway(engine, settings)
    app.add_exception_handler(ServiceError, service_error_handler)
    app.middleware("http")(protect_mutations)
    for router in (
        auth,
        users,
        health,
        projects,
        documents,
        analysis,
        layout,
        chat,
        mcp_settings,
    ):
        app.include_router(router, prefix="/api")
    if (ROOT / "dist").exists():
        app.mount("/", SPAFiles(directory=ROOT / "dist", html=True), name="web")
    return app
