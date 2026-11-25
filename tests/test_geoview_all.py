"""GeoView reads every CRM record of a module once (the whole CRM goes on the map): in the background, past
Zoho's limit of 2,000 numbered records, with the address of a deal taken from its account."""

import asyncio

import pytest

from backend.core.errors import ServiceError
from backend.features.chat.mcp_client import McpGateway
from backend.features.projects import geoview_all
from backend.features.projects.zoho import ZohoReader

TOOL = {
    "type": "object",
    "properties": {
        "query_params": {
            "type": "object",
            "properties": {
                "fields": {"type": "string"},
                "page": {"type": "integer"},
                "per_page": {"type": "integer", "maximum": 200},
                "sort_by": {"type": "string"},
                "sort_order": {"type": "string"},
                "filters": {"description": "a criterion"},
            },
            "required": ["fields"],
        }
    },
    "required": ["query_params"],
}


class Zoho:
    """A CRM like Zoho's: pages of at most 200, numbered up to 2,000 records only, sorted by id,
    `between` filter on the id (unless `ignore_filters`)."""

    read_only = staticmethod(McpGateway.read_only)

    def __init__(self, rows, ignore_filters=False, ignore_page_size=0):
        self.rows, self.ignore_filters, self.ignore_page_size = rows, ignore_filters, ignore_page_size
        self.calls = 0

    async def tools(self, server, fresh=False):
        return [
            {
                "name": name,
                "annotations": {"readOnlyHint": True, "destructiveHint": False},
                "inputSchema": TOOL,
            }
            for name in ("ZohoCRM_getAccountsRecords", "ZohoCRM_getDealsRecords")
        ]

    async def call(self, user_id, server, name, arguments, **kwargs):
        self.calls += 1
        q = arguments["query_params"]
        module_rows = [r for r in self.rows if r["_module"] == ("Deals" if "Deals" in name else "Accounts")]
        rows = sorted(module_rows, key=lambda r: int(r["id"]), reverse=q.get("sort_order") != "asc")
        flt = q.get("filters")
        if flt and not self.ignore_filters:
            low, high = (int(v) for v in flt["value"])
            rows = [r for r in rows if low <= int(r["id"]) <= high]
        size = self.ignore_page_size or q.get("per_page", 200)
        page = q.get("page", 1)
        if page * size - size >= 2000 and not self.ignore_page_size:
            raise ServiceError(502, "Zoho returned an error")
        start = (page - 1) * size
        chunk = rows[start : start + size]
        info = {"more_records": start + size < len(rows)}
        data = [{k: v for k, v in r.items() if k != "_module"} for r in chunk]
        return {"isError": False, "content": {"structuredContent": {"data": data, "info": info}}}, False


def accounts(count, base=1000):
    return [
        {
            "_module": "Accounts",
            "id": str(base + i),
            "Account_Name": f"Account {i}",
            "Billing_Street": f"{i} Main Street",
            "Billing_City": "Laval",
            "Billing_Country": "Canada",
        }
        for i in range(count)
    ]


def read(zoho, module="Accounts"):
    geoview_all.reset()

    async def go():
        reader = await ZohoReader.load(zoho, "user-1")
        state = await geoview_all.answer(reader, module, "user-1")
        assert state["status"] == "loading"
        await geoview_all._slots[("user-1", module)].running.task
        return await geoview_all.answer(reader, module, "user-1")

    return asyncio.run(go())


def test_a_short_list_is_read_in_one_go():
    state = read(Zoho(accounts(30)))
    assert state["status"] == "ready" and state["loaded"] == 30 and not state["truncated"]
    assert state["items"][0]["address"] == "29 Main Street, Laval, Canada"


def test_a_list_past_two_thousand_records_is_read_in_pieces_without_missing_or_repeating_one():
    # 4,500 records, 2,200 of them with consecutive ids (like a bulk import) and the others spread out.
    rows = accounts(2200, 5000) + accounts(2300, 90000)
    zoho = Zoho(rows)
    state = read(zoho)
    ids = [i["id"] for i in state["items"]]
    assert state["status"] == "ready" and not state["truncated"] and state["error"] == ""
    assert len(ids) == 4500 and len(set(ids)) == 4500


def test_a_tool_that_ignores_the_page_size_is_read_with_the_size_it_uses():
    state = read(Zoho(accounts(120), ignore_page_size=25))
    assert state["loaded"] == 120 and len({i["id"] for i in state["items"]}) == 120


def test_a_tool_that_cannot_filter_keeps_what_the_first_pages_gave_and_says_so():
    state = read(Zoho(accounts(2600), ignore_filters=True))
    assert state["status"] == "ready" and state["truncated"] and state["loaded"] == 2000


def test_a_deal_takes_the_address_of_its_account():
    people = accounts(3)
    deals = [
        {"_module": "Deals", "id": "7", "Deal_Name": "D1", "Account_Name": {"id": "1001", "name": "Account 1"}},
        {"_module": "Deals", "id": "8", "Deal_Name": "D2", "Account_Name": {"id": "", "name": "account 2"}},
        {"_module": "Deals", "id": "9", "Deal_Name": "D3", "Account_Name": {"id": "", "name": "Nobody"}},
    ]
    state = read(Zoho(people + deals), "Deals")
    by_name = {i["name"]: i for i in state["items"]}
    assert by_name["D1"]["address"] == "1 Main Street, Laval, Canada"  # by account id
    assert by_name["D2"]["address"] == "2 Main Street, Laval, Canada"  # by account name
    assert by_name["D3"]["address"] == ""


def test_a_failed_read_says_why_and_is_tried_again_soon(monkeypatch):
    class Broken(Zoho):
        async def call(self, *args, **kwargs):
            raise ServiceError(403, "Not allowed")

    state = read(Broken([]))
    assert state["status"] == "error" and "Not allowed" in state["error"]
    # Not kept for a quarter of an hour: the next request starts a new read.
    monkeypatch.setattr(geoview_all, "RETRY_SECONDS", -1)

    async def again():
        reader = await ZohoReader.load(Zoho(accounts(2)), "user-1")
        await geoview_all.answer(reader, "Accounts", "user-1")
        await geoview_all._slots[("user-1", "Accounts")].running.task
        return await geoview_all.answer(reader, "Accounts", "user-1")

    assert asyncio.run(again())["status"] == "ready"


def test_a_good_read_is_kept_and_a_stale_one_is_served_while_it_is_read_again(monkeypatch):
    zoho = Zoho(accounts(5))
    first = read(zoho)
    calls = zoho.calls

    async def go():
        reader = await ZohoReader.load(zoho, "user-1")
        assert (await geoview_all.answer(reader, "Accounts", "user-1"))["loaded"] == 5
        assert zoho.calls == calls  # kept: Zoho is not asked again
        monkeypatch.setattr(geoview_all, "TTL_SECONDS", -1)
        stale = await geoview_all.answer(reader, "Accounts", "user-1")
        assert stale["status"] == "ready" and stale["refreshing"] and stale["loaded"] == 5
        await geoview_all._slots[("user-1", "Accounts")].running.task
        return await geoview_all.answer(reader, "Accounts", "user-1")

    assert first["status"] == "ready"
    assert asyncio.run(go())["status"] == "ready"


@pytest.fixture(autouse=True)
def clean():
    geoview_all.reset()
    yield
    geoview_all.reset()


def test_while_a_read_goes_on_the_browser_gets_the_records_read_so_far_and_only_the_new_ones():
    load = geoview_all.Load("Deals")
    geoview_all.keep(load, [{"id": "1"}, {"id": "2"}, {"id": "3"}])
    geoview_all.keep(load, [{"id": "3"}, {"id": "4"}])  # a record read twice is kept once
    first = geoview_all.describe(load, load)
    assert first["status"] == "loading" and [i["id"] for i in first["items"]] == ["1", "2", "3", "4"]
    later = geoview_all.describe(load, load, since=3)
    assert later["offset"] == 3 and [i["id"] for i in later["items"]] == ["4"]


def test_a_finished_read_has_streamed_every_record():
    geoview_all.reset()
    zoho = Zoho(accounts(450))

    async def go():
        reader = await ZohoReader.load(zoho, "user-1")
        await geoview_all.answer(reader, "Accounts", "user-1")
        running = geoview_all._slots[("user-1", "Accounts")].running
        await running.task
        return running

    load = asyncio.run(go())
    assert len(load.partial) == len(load.items) == 450
