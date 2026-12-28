"""Zoho read straight from its API, with MCP for what the token may not read."""

import asyncio
import json

import httpx
import pytest

from backend.core.errors import ServiceError
from backend.features.projects.zoho import ZohoReader
from backend.features.zoho import gateway as zoho
from backend.features.zoho.client import ZohoClient

DEALS = "ZohoCRM.modules.deals.READ WorkDrive.files.READ"
EVERYTHING = "ZohoCRM.modules.ALL WorkDrive.files.READ WorkDrive.teamfolders.READ ZohoProjects.portals.READ ZohoProjects.projects.READ"


class Mcp:
    def __init__(self, down=False):
        self.down, self.listed, self.calls = down, 0, []

    @staticmethod
    def read_only(tool):
        return tool["annotations"]["readOnlyHint"]

    async def tools(self, server, fresh=False):
        self.listed += 1
        if self.down:
            raise ServiceError(502, "MCP discovery failed.")
        names = ("ZohoCRM_getDealsRecords", "ZohoCRM_getAccountsRecords")
        return [{"name": n, "annotations": {"readOnlyHint": True}, "inputSchema": {}} for n in names]

    async def call(self, user_id, server, name, arguments, **options):
        self.calls.append(name)
        return {"content": {"data": [{"id": "9", "Account_Name": "From MCP"}]}}, False


class Zoho:
    """Zoho's servers: `answers` are given one after the other."""

    def __init__(self, *answers, scope=DEALS, token_status=200):
        self.answers, self.scope, self.token_status = list(answers), scope, token_status
        self.requests, self.tokens = [], 0

    def __call__(self, request):
        if request.url.host.startswith("accounts."):
            self.tokens += 1
            body = {"access_token": f"t{self.tokens}", "scope": self.scope, "expires_in": 3600}
            return httpx.Response(200, json=body if self.token_status == 200 else {"error": "invalid_code"})
        self.requests.append(request)
        return self.answers.pop(0)


@pytest.fixture
def load(monkeypatch):
    def reader(server, mcp):
        client = ZohoClient("id", "secret", "refresh", transport=httpx.MockTransport(server))
        monkeypatch.setattr(zoho, "_client", client)
        return ZohoReader.load(mcp, "user")

    return reader


def deals(*items):
    return httpx.Response(200, json={"data": list(items), "info": {"more_records": False}})


DEAL = {"id": "1", "Deal_Name": "Racking", "Deal_Nb": "D-0001", "Account_Name": {"id": "2", "name": "Example"}}


def test_deals_come_from_the_api_and_accounts_from_mcp(load):
    server, mcp = Zoho(deals(DEAL)), Mcp()

    async def run():
        reader = await load(server, mcp)
        found = await reader.crm_records("Deals", search="rack", page_size=200)
        return found, await reader.crm_records("Accounts")

    found, accounts = asyncio.run(run())
    assert found["items"][0]["deal_number"] == "D-0001" and found["has_more"] is False
    sent = server.requests[0]
    assert sent.method == "GET" and sent.url.path == "/crm/v8/Deals"
    assert sent.headers["Authorization"] == "Zoho-oauthtoken t1"
    assert sent.url.params["per_page"] == "200" and "offset" not in sent.url.params
    assert json.loads(sent.url.params["filters"])["value"] == "rack"
    assert accounts["items"][0]["name"] == "From MCP" and mcp.calls == ["ZohoCRM_getAccountsRecords"]


def test_mcp_is_not_asked_when_the_token_reads_everything(load):
    mcp = Mcp()
    reader = asyncio.run(load(Zoho(scope=EVERYTHING), mcp))
    assert reader.capabilities()["ready"] and all(reader.crm_modules().values())
    assert mcp.listed == 0


def test_the_api_still_works_when_mcp_is_down(load):
    reader = asyncio.run(load(Zoho(), Mcp(down=True)))
    assert reader.crm_modules() == {"Accounts": False, "Deals": True, "Vendors": False}


def test_mcp_does_everything_when_the_token_is_refused(load):
    server, mcp = Zoho(token_status=400), Mcp()

    async def run():
        reader = await load(server, mcp)
        await ZohoReader.load(mcp, "user")
        return await reader.crm_records("Deals")

    asyncio.run(run())
    assert mcp.calls == ["ZohoCRM_getDealsRecords"]
    assert server.tokens == 1  # not asked again at once


def test_an_ended_token_is_renewed_and_a_busy_zoho_is_asked_again(load):
    busy = httpx.Response(429, headers={"Retry-After": "0"})
    server = Zoho(httpx.Response(401, json={"code": "INVALID_TOKEN"}), busy, deals(DEAL))

    async def run():
        return await (await load(server, Mcp())).crm_records("Deals")

    assert asyncio.run(run())["rows"] == 1
    assert [r.headers["Authorization"][-2:] for r in server.requests] == ["t1", "t2", "t2"]


def test_no_deal_is_an_empty_list(load):
    async def run():
        return await (await load(Zoho(httpx.Response(204)), Mcp())).crm_records("Deals")

    assert asyncio.run(run())["items"] == []


def test_a_file_is_downloaded_up_to_the_limit(load):
    server = Zoho(httpx.Response(200, content=b"pdf"), httpx.Response(200, content=b"x" * 500_000))

    async def run():
        reader = await load(server, Mcp())
        assert await reader.download("a/b") == b"pdf"
        with pytest.raises(ServiceError) as refused:
            await reader.download("big", max_bytes=1000)
        return refused.value.status_code

    assert asyncio.run(run()) == 413
    assert server.requests[0].url.raw_path == b"/workdrive/api/v1/download/a%2Fb"


@pytest.mark.parametrize(
    ("granted", "needed", "expected"),
    [
        ("ZohoCRM.modules.ALL", "ZohoCRM.modules.deals.READ", True),
        ("ZohoCRM.modules.READ", "ZohoCRM.modules.deals.READ", True),
        ("ZohoCRM.modules.deals.CREATE", "ZohoCRM.modules.deals.READ", False),
        ("ZohoCRM.modules.contacts.READ", "ZohoCRM.modules.deals.READ", False),
    ],
)
def test_what_a_scope_includes(granted, needed, expected):
    assert zoho.covers(granted, needed) is expected
