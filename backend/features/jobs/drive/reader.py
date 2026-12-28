"""Reads the WorkDrive folder of a deal. Nothing is ever written in Zoho."""

import json
import re
from dataclasses import dataclass
from pathlib import PurePath

from backend.core.errors import ServiceError
from backend.features.zoho.client import TooLarge, ZohoClient

# Where the files of a project are, and the category they get here.
FOLDERS = {
    "Layouts/As Built Layouts": "As-built drawings",
    "After Sales/Manuals": "Operation and maintenance manuals",
    "After Sales/Spare Parts": "Spare parts lists",
}
FOLDER_LINK = re.compile(r"/folder/([A-Za-z0-9]+)")
PAGE = 50
MAX_PAGES = 40
MAX_DEPTH = 3
MAX_LIST = 5 * 1024 * 1024
MAX_FILE = 100 * 1024 * 1024


@dataclass(frozen=True)
class DriveItem:
    id: str
    name: str
    is_folder: bool
    version: str  # changes when the content does


@dataclass(frozen=True)
class DriveFile(DriveItem):
    category: str


class DriveReader:
    def __init__(self, client: ZohoClient):
        self.client = client
        self.api = f"https://www.zohoapis.{client.dc}"

    async def folder_of_deal(self, crm_id: str) -> str:
        """The deal holds the link of its folder."""
        fields = {"ids": crm_id, "fields": "Zoho_WorkDrive"}
        deals = await self._read(f"{self.api}/crm/v8/Deals", fields)
        link = FOLDER_LINK.search((deals[0].get("Zoho_WorkDrive") if deals else "") or "")
        if link is None:
            raise ServiceError(404, "The Zoho deal of this project has no WorkDrive folder.")
        return link.group(1)

    async def project_files(self, root: str) -> tuple[list[DriveFile], set[str]]:
        """The files of the folders above, and the categories that could be read. An old deal may miss a folder."""
        files, read = [], set()
        for path, category in FOLDERS.items():
            folder = await self._find(root, path)
            if folder:
                read.add(category)
                files += [DriveFile(**vars(item), category=category) for item in await self._files_under(folder)]
        return files, read

    async def download(self, file_id: str) -> bytes | None:
        """The content, or nothing when the file is too large."""
        try:
            return await self.client.get(f"{self.api}/workdrive/api/v1/download/{file_id}", {}, MAX_FILE)
        except TooLarge:
            return None

    async def _find(self, folder: str, path: str) -> str | None:
        for name in path.split("/"):
            inside = await self._list(folder)
            folder = next((item.id for item in inside if item.is_folder and item.name.lower() == name.lower()), None)
            if folder is None:
                return None
        return folder

    async def _files_under(self, folder: str, depth: int = 0) -> list[DriveItem]:
        files = []
        for item in await self._list(folder):
            if not item.is_folder:
                files.append(item)
            elif depth < MAX_DEPTH:
                files += await self._files_under(item.id, depth + 1)
        return files

    async def _list(self, folder: str) -> list[DriveItem]:
        items = []
        for page in range(MAX_PAGES):
            query = {"page[limit]": PAGE, "page[offset]": page * PAGE}
            rows = await self._read(f"{self.api}/workdrive/api/v1/files/{folder}/files", query)
            items += [_item(row) for row in rows]
            if len(rows) < PAGE:
                break
        return items

    async def _read(self, url: str, query: dict) -> list[dict]:
        answer = await self.client.get(url, query, MAX_LIST)
        return json.loads(answer).get("data", []) if answer else []


def _item(row: dict) -> DriveItem:
    about = row.get("attributes", {})
    version = about.get("modified_time_in_millisecond") or about.get("modified_time") or ""
    is_folder = about.get("type") == "folder" or about.get("is_folder") is True
    return DriveItem(str(row["id"]), PurePath(str(about.get("name", ""))).name, is_folder, str(version))
