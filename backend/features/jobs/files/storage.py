"""The files on the disk. A large file arrives in pieces, because the servers refuse a large request."""

import shutil
import time
from pathlib import Path

from backend.core.errors import ServiceError
from backend.features.jobs.files.schemas import Upload

MEGABYTE = 1024 * 1024
MAX_PIECE = 10 * MEGABYTE
MAX_FILE = 1024 * MEGABYTE
KEEP_FREE = 5 * 1024 * MEGABYTE
ABANDONED_AFTER = 24 * 3600

# What the browser can show by itself. Everything else is downloaded, never opened in the page.
SHOWN = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
}
DOWNLOADED = {".xlsx", ".xls", ".docx", ".pptx", ".csv", ".zip", ".dwg", ".dxf", ".ifc", ".step", ".stp", ".mov"}
MODELS = {".glb", ".gltf", ".obj", ".stl", ".fbx"}
PICTURES = {".png", ".jpg", ".jpeg", ".webp"}
MAX_PHOTO = 25 * MEGABYTE
ACCEPTED = set(SHOWN) | DOWNLOADED | MODELS


class FileStore:
    def __init__(self, data_dir: Path):
        self.folder = data_dir / "job-files"
        self.pieces = self.folder / "pieces"

    def path(self, file_id: str) -> Path:
        return self.folder / file_id

    def add_piece(self, user_id: str, upload_id: str, offset: int, data: bytes, limit: int = MAX_FILE) -> int:
        """Adds the piece that starts at `offset`, and answers how much is received so far."""
        self.pieces.mkdir(parents=True, exist_ok=True)
        if offset == 0:
            self._forget_abandoned()
        path = self._piece(user_id, upload_id)
        received = path.stat().st_size if path.exists() else 0
        if offset != received:
            raise ServiceError(409, "The upload was interrupted. Please send the file again.")
        self._check_room(received, len(data), limit)
        with path.open("ab") as file:
            file.write(data)
        return received + len(data)

    def finish(self, user_id: str, upload_id: str, file_id: str) -> int:
        """Turns the received pieces into the file, and answers its size."""
        piece = self._piece(user_id, upload_id)
        if not piece.exists() or not piece.stat().st_size:
            raise ServiceError(409, "The file is empty or was not received. Please send it again.")
        return piece.rename(self.path(file_id)).stat().st_size

    def finish_photo(self, user_id: str, photo: Upload, photo_id: str) -> None:
        if Path(photo.name).suffix.lower() not in PICTURES:
            raise ServiceError(415, "A photo is a JPG, PNG or WebP picture.")
        if self.finish(user_id, photo.upload_id, photo_id) > MAX_PHOTO:
            self.delete(photo_id)
            raise ServiceError(413, "The photo is too large.")

    def write(self, file_id: str, content: bytes) -> None:
        """Replaces the content at once: nobody opens half a file."""
        self.pieces.mkdir(parents=True, exist_ok=True)
        if shutil.disk_usage(self.pieces).free - len(content) < KEEP_FREE:
            raise ServiceError(507, "The server is almost full. Ask an administrator to make room.")
        piece = self.pieces / f"new-{file_id}"
        piece.write_bytes(content)
        piece.replace(self.path(file_id))

    def delete(self, file_id: str) -> None:
        self.path(file_id).unlink(missing_ok=True)

    def _piece(self, user_id: str, upload_id: str) -> Path:
        return self.pieces / f"{user_id}-{upload_id}"

    def _check_room(self, received: int, size: int, limit: int) -> None:
        if size > MAX_PIECE or received + size > limit:
            raise ServiceError(413, "This file is too large.")
        if shutil.disk_usage(self.pieces).free - size < KEEP_FREE:
            raise ServiceError(507, "The server is almost full. Ask an administrator to make room.")

    def _forget_abandoned(self) -> None:
        limit = time.time() - ABANDONED_AFTER
        for path in self.pieces.iterdir():
            if path.stat().st_mtime < limit:
                path.unlink(missing_ok=True)
