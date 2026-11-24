import asyncio
import base64
import io

import pytest
from PIL import Image

from backend.core.errors import ServiceError
from backend.features.chat.mcp_client import McpGateway
from backend.features.projects import geoview_photos as photos
from backend.features.projects import images
from backend.features.projects.zoho import ZohoReader

TEAM = {
    "type": "object",
    "properties": {
        "path_variables": {
            "type": "object",
            "properties": {"team_id": {"type": "string"}},
            "required": ["team_id"],
        },
        "query_params": {"type": "object", "properties": {"page[limit]": {"type": "string"}}},
    },
    "required": ["path_variables"],
}
FILES = {
    "type": "object",
    "properties": {
        "path_variables": {
            "type": "object",
            "properties": {"folder_id": {"type": "string"}},
            "required": ["folder_id"],
        },
        "query_params": {
            "type": "object",
            "properties": {
                "page[limit]": {"type": "string"},
                "page[offset]": {"type": "string"},
                "fields[files]": {"type": "string"},
                "filter[type]": {"type": "string"},
            },
        },
    },
    "required": ["path_variables"],
}
DOWNLOAD = {
    "type": "object",
    "properties": {
        "path_variables": {
            "type": "object",
            "properties": {"resource_id": {"type": "string"}},
            "required": ["resource_id"],
        }
    },
    "required": ["path_variables"],
}


def entry(id, name):
    return {"id": id, "attributes": {"name": name}}


TREE = {
    "PHOTOS": [entry("PROJECTS0001", "Projects Photos")],
    "PROJECTS0001": [entry("PIPELINE001", "Storage Solutions"), entry("PIPELINE002", "Consulting")],
    "PIPELINE001": [
        entry("FOLDERFARMS", "Northen Farms - D-0591"),
        entry("FOLDERDURA0", "Dura-Pak- Lachine ,QC- D0487"),
        entry("FOLDERYAYA1", "YAYA Belleville"),
        entry("FOLDERYAYA2", "Yaya - Bay 4"),
        entry("FOLDERYAYA3", "Yaya - Old line - D-0100"),
    ],
    "PIPELINE002": [],
}
IMAGES = {
    "FOLDERFARMS": [entry("IMGFARMS001", "IMG_1.jpeg"), entry("IMGFARMS002", "IMG_2.heic"), entry("VIDEO000001", "walk.mp4")]
}


def jpeg(width=2000, height=1000):
    out = io.BytesIO()
    Image.new("RGB", (width, height), (200, 30, 30)).save(out, "JPEG")
    return out.getvalue()


class PhotoGateway:
    read_only = staticmethod(McpGateway.read_only)

    def __init__(self):
        self.downloads = 0

    async def tools(self, server, fresh=False):
        flags = {"readOnlyHint": True, "destructiveHint": False}
        return [
            {"name": "ZohoWorkdrive_Get_All_Team_Folders", "annotations": flags, "inputSchema": TEAM},
            {"name": "ZohoWorkdrive_Get_File_List", "annotations": flags, "inputSchema": FILES},
            {"name": "ZohoWorkdrive_Download_Server_File", "annotations": flags, "inputSchema": DOWNLOAD},
        ]

    async def call(self, user_id, server, name, arguments, **kwargs):
        assert kwargs["read_only_required"] is True
        if name.endswith("Get_All_Team_Folders"):
            data = [entry("OTHER", "Rack Ex"), entry("PHOTOS", "Photos - Raw footage")]
        elif name.endswith("Get_File_List"):
            folder = arguments["path_variables"]["folder_id"]
            if arguments["query_params"]["filter[type]"] == "images":
                data = IMAGES.get(folder, [])
            else:
                data = TREE.get(folder, [])
        else:
            self.downloads += 1
            body = {"content": base64.b64encode(jpeg()).decode()}
            return {"isError": False, "content": {"structuredContent": body}}, False
        return {"isError": False, "content": {"structuredContent": {"data": data}}}, False


@pytest.fixture(autouse=True)
def fresh_index():
    photos._index.update(at=0.0, team="", data=None)
    photos._listed.clear()
    photos._lock = images._gate = None
    images._failed.clear()
    images._running.clear()


def run(gateway, coroutine):
    async def go():
        return await coroutine(await ZohoReader.load(gateway, "user-1"))

    return asyncio.run(go())


def test_folders_are_named_by_hand_so_numbers_and_the_start_of_an_account_name_find_them():
    assert photos.numbers_of("Dura-Pak- Lachine ,QC- D0487") == {487}
    assert photos.numbers_of("Artopex - Deauville Phase 2 - D-0542") == {542}
    assert photos.numbers_of("Northen Farms - D-0591") == {591}
    assert photos.numbers_of("Vista D123456") == set() and photos.numbers_of("YAYA Belleville") == set()
    assert photos.account_prefix("Ya Ya Foods Corp.") == "yaya"
    assert photos.account_prefix("Burnbrae Farms Limited") == "burnbrae"
    assert photos.account_prefix("A1 Cash & Carry Inc.") == "a1cash"
    assert photos.account_prefix("JFE") == ""  # too short to tell folders apart


def test_a_deal_finds_its_folder_by_number_and_lists_its_photos():
    result = run(
        PhotoGateway(),
        lambda r: photos.find(r, "TEAM", ["D-0591"], "Northen Farms", "Storage Solutions", own_deal=True),
    )
    assert [(f["name"], f["match"]) for f in result["folders"]] == [("Northen Farms - D-0591", "number")]
    folder = result["folders"][0]
    assert folder["pipeline"] == "Storage Solutions"
    assert folder["url"] == "https://workdrive.zoho.com/folder/FOLDERFARMS"
    assert folder["count"] == 2
    assert [p["name"] for p in folder["photos"]] == ["IMG_1.jpeg", "IMG_2.heic"]


def test_a_deal_without_a_folder_takes_the_numberless_folders_of_its_account_not_other_deals():
    result = run(
        PhotoGateway(),
        lambda r: photos.find(r, "TEAM", ["D-0999"], "Ya Ya Foods Corp.", "Storage Solutions", own_deal=True),
    )
    assert {f["name"] for f in result["folders"]} == {"YAYA Belleville", "Yaya - Bay 4"}
    assert {f["match"] for f in result["folders"]} == {"account"}


def test_an_account_gets_the_folders_of_its_deals_and_of_its_name():
    result = run(
        PhotoGateway(),
        lambda r: photos.find(r, "TEAM", ["D-0100"], "Ya Ya Foods Corp.", "", own_deal=False),
    )
    names = [(f["name"], f["match"]) for f in result["folders"]]
    assert names[0] == ("Yaya - Old line - D-0100", "number")
    assert {n for n, _ in names[1:]} == {"YAYA Belleville", "Yaya - Bay 4"}


def test_a_record_with_nothing_matching_has_no_folders():
    result = run(PhotoGateway(), lambda r: photos.find(r, "TEAM", ["D-0001"], "Nobody Ltd", "", own_deal=True))
    assert result == {"folders": []}


def test_a_photo_is_shrunk_cached_and_only_a_listed_one_is_served(tmp_path):
    gateway = PhotoGateway()
    run(gateway, lambda r: photos.find(r, "TEAM", ["D-0591"], "Northen Farms", "", own_deal=True))

    async def both(reader):
        small = await photos.photo(reader, tmp_path, "IMGFARMS001", "thumb")
        again = await photos.photo(reader, tmp_path, "IMGFARMS001", "thumb")
        big = await photos.photo(reader, tmp_path, "IMGFARMS001", "large")
        return small, again, big

    small, again, big = run(gateway, both)
    assert small == again
    assert max(Image.open(io.BytesIO(small)).size) == 360
    assert Image.open(io.BytesIO(big)).size == (1600, 800)
    assert gateway.downloads == 1  # one read gave both sizes
    for bad in ("IMGOTHER001", "IMGFARMS001"):
        with pytest.raises(ServiceError) as caught:
            run(gateway, lambda r, bad=bad: photos.photo(r, tmp_path, bad, "huge" if bad == "IMGFARMS001" else "thumb"))
        assert caught.value.status_code in (404, 422)


def test_an_iphone_photo_in_heic_is_shown_as_a_jpeg():
    from pillow_heif import from_pillow

    out = io.BytesIO()
    from_pillow(Image.new("RGB", (900, 600), (20, 90, 200))).save(out)
    made = images.shrink(out.getvalue())
    assert Image.open(io.BytesIO(made["thumb"])).format == "JPEG"
    assert max(Image.open(io.BytesIO(made["thumb"])).size) == 360
    assert Image.open(io.BytesIO(made["large"])).size == (900, 600)
