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
        "project_id": "",
        "owner": "",
        "pipeline": "",
        "account_type": "",
        "phone": "",
        "website": "",
        "amount": "",
        "closing_date": "",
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


FILTER_TOOL = {
    "type": "object",
    "properties": {
        "query_params": {
            "type": "object",
            "properties": {
                "fields": {"type": "string"},
                "page": {"type": "integer"},
                "per_page": {"type": "integer"},
                "filters": {
                    "description": "The filters of the real CRM tool: a criterion or a group."
                },
            },
            "required": ["fields"],
        }
    },
    "required": ["query_params"],
}


def simple(field, comparator, value):
    return {"comparator": comparator, "field": {"api_name": field}, "value": value}


def test_geoview_filters_use_the_comparator_format_of_the_crm_tool():
    crm_filter = ZohoReader.crm_filter
    assert crm_filter("Accounts") is None
    # One filter is one criterion: name search is a "contains" on the module's name field.
    assert crm_filter("Accounts", search="gsm") == simple(
        "Account_Name", "contains", "gsm"
    )
    assert crm_filter("Deals", search="gsm") == simple("Deal_Name", "contains", "gsm")
    assert crm_filter("Accounts", industry="Retail") == simple(
        "Industry", "equal", "Retail"
    )
    # Alone, a location searches the city, state and country.
    assert crm_filter("Accounts", location="Ontario") == {
        "group_operator": "OR",
        "group": [
            simple("Billing_City", "contains", "Ontario"),
            simple("Billing_State", "contains", "Ontario"),
            simple("Billing_Country", "contains", "Ontario"),
        ],
    }
    assert crm_filter("Vendors", location="Ontario")["group"][0]["field"] == {
        "api_name": "City"
    }
    # Next to other filters the criteria are joined by AND, and the location is the city only:
    # the tool refuses a group inside a group.
    assert crm_filter(
        "Accounts", search="gsm", location="Ontario", industry="Retail"
    ) == {
        "group_operator": "AND",
        "group": [
            simple("Account_Name", "contains", "gsm"),
            simple("Billing_City", "contains", "Ontario"),
            simple("Industry", "equal", "Retail"),
        ],
    }
    # A filter the module has no field for is a clear 422, not a silently unfiltered list.
    for module, kwargs, word in (
        ("Deals", {"location": "Ontario"}, "Location"),
        ("Deals", {"industry": "Retail"}, "Industry"),
        ("Vendors", {"industry": "Retail"}, "Industry"),
    ):
        with pytest.raises(ServiceError) as refused:
            ZohoReader.crm_filter(module, **kwargs)
        assert refused.value.status_code == 422 and word in refused.value.detail


def test_geoview_sends_the_filters_to_the_tool_not_only_to_the_loaded_page():
    class FilterGateway(GeoGateway):
        async def tools(self, server, fresh=False):
            return [
                {
                    "name": "ZohoCRM_getAccountsRecords",
                    "annotations": {"readOnlyHint": True, "destructiveHint": False},
                    "inputSchema": FILTER_TOOL,
                }
            ]

        async def call(self, user_id, server, name, arguments, **kwargs):
            self.calls.append(arguments)
            return {
                "isError": False,
                "content": {"structuredContent": {"data": self.rows}},
            }, False

    gateway = FilterGateway(
        [{"id": "a1", "Account_Name": "Gsm Depot", "Billing_City": "Laval"}]
    )
    reader = asyncio.run(ZohoReader.load(gateway, "user-1"))
    asyncio.run(reader.crm_records("Accounts", 1, search="gsm", location="Laval"))
    sent = gateway.calls[-1]["query_params"]["filters"]
    assert sent == {
        "group_operator": "AND",
        "group": [
            simple("Account_Name", "contains", "gsm"),
            simple("Billing_City", "contains", "Laval"),
        ],
    }
    # No filter, no `filters` argument.
    asyncio.run(reader.crm_records("Accounts", 1))
    assert "filters" not in gateway.calls[-1]["query_params"]


def test_the_panel_of_a_record_reads_more_fields_and_nothing_else():
    gateway = GeoGateway([{
        "id": "acc-1",
        "Account_Name": "Example Foods",
        "Phone": "514 555 0100",
        "Website": "examplefoods.test",
        "Employees": 120,
        "Annual_Revenue": 4500000,
        "Parent_Account": {"name": "Example Group", "id": "9"},
        "Rating": None,
        "Description": "Cold storage.",
        "Private_Field": "must not leave this adapter",
    }])

    async def run(record_id):
        reader = await ZohoReader.load(gateway, "user-1")
        return await reader.record_detail("Accounts", record_id)

    detail = asyncio.run(run("acc-1"))
    shown = {f["label"]: f for f in detail["facts"]}
    assert shown["Phone"]["value"] == "514 555 0100"
    assert shown["Employees"] == {"label": "Employees", "value": "120", "kind": "number"}
    assert shown["Annual revenue"]["kind"] == "money"
    assert shown["Parent account"]["value"] == "Example Group"
    assert "Rating" not in shown  # an empty field is left out
    assert "must not leave" not in str(detail)
    assert detail["project"] is None
    sent = gateway.calls[-1][3]["query_params"]["fields"].split(",")
    assert "Private_Field" not in sent and "Annual_Revenue" in sent
    with pytest.raises(ServiceError) as missing:
        asyncio.run(run("other"))
    assert missing.value.status_code == 404
