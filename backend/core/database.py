from collections.abc import Iterator
from typing import Annotated
from fastapi import Depends, Request
from sqlmodel import Session, create_engine
from backend.core.config import Settings


def build_engine(settings: Settings):
    options = (
        {"connect_args": {"check_same_thread": False, "timeout": 10}}
        if settings.database_url.startswith("sqlite:")
        else {}
    )
    return create_engine(settings.database_url, **options)


def initialize(engine):
    from alembic.config import Config
    from alembic import command
    from backend.core.config import ROOT

    config = Config()
    config.set_main_option("script_location", str(ROOT / "backend" / "migrations"))
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "head")


def get_session(request: Request) -> Iterator[Session]:
    with Session(request.app.state.engine) as session:
        yield session


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


SessionDep = Annotated[Session, Depends(get_session)]
SettingsDep = Annotated[Settings, Depends(get_settings)]
