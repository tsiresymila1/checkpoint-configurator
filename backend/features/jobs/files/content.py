"""Sends the content of a file. The project page and the client area answer the same way."""

from pathlib import PurePath
from typing import Annotated

from fastapi import Depends
from fastapi.responses import FileResponse

from backend.core.database import SettingsDep
from backend.features.jobs.files.storage import SHOWN, FileStore


def file_store(settings: SettingsDep) -> FileStore:
    return FileStore(settings.data_dir)


Store = Annotated[FileStore, Depends(file_store)]


def send_content(store: FileStore, file_id: str, name: str, download: bool = False) -> FileResponse:
    shown_as = SHOWN.get(PurePath(name).suffix.lower())
    return FileResponse(
        store.path(file_id),
        media_type=shown_as or "application/octet-stream",
        filename=name,
        content_disposition_type="inline" if shown_as and not download else "attachment",
    )
