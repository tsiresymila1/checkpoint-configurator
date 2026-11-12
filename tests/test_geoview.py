import asyncio

import pytest
from jsonschema import Draft202012Validator

from backend.core.errors import ServiceError
from backend.features.chat.mcp_client import McpGateway
from backend.features.projects.zoho import ZohoReader


RECORDS_TOOL = {
    "type": "object",
    "properties": {
        "query_params": {
            "type": "object",
            "properties": {
                "module": {"type": "string"},
                "fields": {"type": "string"},
                "page": {"type": "integer"},
                "per_page": {"type": "integer"},
            },
            "required": ["module", "fields"],
        }
    },
    "required": ["query_params"],
}


class GeoGateway:
    read_only = staticmethod(McpGateway.read_only)

    def __init__(self, rows):
        self.rows = rows
        self.calls = []

    async def tools(self, server, fresh=False):
        return [{
            "name": "ZohoCRM_getRecords",
            "annotations": {"readOnlyHint": True, "destructiveHint": False},
            "inputSchema": RECORDS_TOOL,
        }]

    async def call(self, user_id, server, name, arguments, **kwargs):
        assert kwargs["read_only_required"] is True
        Draft202012Validator(RECORDS_TOOL).validate(arguments)
        self.calls.append((user_id, server, name, arguments))
        return {"isError": False, "content": {"structuredContent": {"data": self.rows}}}, False


def test_geoview_reads_only_allowlisted_crm_fields_and_normalizes_accounts():
    gateway = GeoGateway([{
        "id": "acc-1",
        "Account_Name": "Example Foods",
        "Billing_Street": "4 Market Road",
        "Billing_City": "Nairobi",
        "Billing_State": "Nairobi County",
        "Billing_Code": "00100",
        "Billing_Country": "Kenya",
        "Industry": "Food and Beverage",
        "Storage_Type": "Pallet racking",
        "Private_Field": "must not leave this adapter",
    }])
    async def run():
        reader = await ZohoReader.load(gateway, "user-1")
        return await reader.crm_records("Accounts", page=2)

    result = asyncio.run(run())

    assert result["items"] == [{
        "id": "acc-1",
        "module": "Accounts",
        "name": "Example Foods",
        "address": "4 Market Road, Nairobi, Nairobi County, 00100, Kenya",
        "city": "Nairobi",
        "state": "Nairobi County",
        "country": "Kenya",
        "industry": "Food and Beverage",
        "storage_type": "Pallet racking",
        "account_id": "",
        "account_name": "",
        "deal_number": "",
        "stage": "",
        "owner": "",
    }]
    assert gateway.calls[0][0:3] == ("user-1", "zoho", "ZohoCRM_getRecords")
    assert gateway.calls[0][3]["query_params"]["page"] == 2
    assert "Private_Field" not in str(result)


def test_geoview_refuses_modules_outside_the_allowlist():
    async def run():
        reader = await ZohoReader.load(GeoGateway([]), "user-1")
        await reader.crm_records("Contacts")

    with pytest.raises(ServiceError) as error:
        asyncio.run(run())
    assert error.value.status_code == 422
