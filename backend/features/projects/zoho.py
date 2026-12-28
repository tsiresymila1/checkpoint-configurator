"""Read-only Zoho project adapter. Only explicitly supported MCP tools may be invoked."""

import asyncio
import base64
import html
import json
import logging
import re
import time
from typing import ClassVar
from urllib.parse import urlsplit

from backend.core.errors import ServiceError
from backend.features.zoho.gateway import zoho_gateway

logger = logging.getLogger("checkpoint.zoho")

OPERATIONS = {
    "portals": ("get_portals", "get_all_portals", "get_all_portals_with_details"),
    "projects": (
        "get_projects",
        "get_all_projects",
        "list_projects",
        "get_projects_list",
    ),
    "project": (
        "get_project",
        "get_project_details",
        "get_project_details_by_id",
        "get_project_detail",
    ),
    "deals": (
        "get_crm_deals_associated_with_a_project",
        "get_crm_deals_associated_with_project",
        "get_project_crm_deals",
    ),
    "folders": (
        "get_project_team_folder_settings",
        "get_project_team_folder_details",
        "get_project_folder_settings",
    ),
    "files": (
        "list_files_in_folder",
        "get_files_in_folder",
        "get_a_list_of_files",
        "list_files",
        "get_files",
        "get_files_and_folders",
        "get_folder_files",
        "get_file_list",
    ),
    "download": ("download_server_file",),
    "team_folders": ("get_all_team_folders",),
    "deal_search": ("getdealsrecords",),
    "crm_records": (
        "getrecords",
        "getallrecords",
        "getrecordsformodule",
        "searchrecords",
    ),
    "crm_accounts": (
        "getaccounts",
        "getallaccounts",
        "getaccountrecords",
        "getaccountsrecords",
        "listaccounts",
        "searchaccounts",
    ),
    "crm_deals": (
        "getdeals",
        "getalldeals",
        "listdeals",
        "searchdeals",
    ),
    "crm_vendors": (
        "getvendors",
        "getallvendors",
        "getvendorrecords",
        "getvendorsrecords",
        "listvendors",
        "searchvendors",
    ),
}
# Every operation uses the Zoho Projects prefix unless listed here.
PREFIXES = {
    "files": "ZohoWorkDrive_",
    "download": "ZohoWorkDrive_",
    "team_folders": "ZohoWorkDrive_",
    "deal_search": "ZohoCRM_",
    "crm_records": "ZohoCRM_",
    "crm_accounts": "ZohoCRM_",
    "crm_deals": "ZohoCRM_",
    "crm_vendors": "ZohoCRM_",
}
PAGE_SIZE = 25
NUMBERS_SECONDS = 1800
MAX_PROJECT_PAGES = 80
PROJECT_WAVE = 4  # project pages asked at once
NUMBERED = re.compile(r"^\s*(D-\d+)\b", re.IGNORECASE)
MAX_DOWNLOAD_BYTES = 8 * 1024 * 1024
DEAL_LOOKUP = "CRM deal lookup"
MAX_RESPONSE_CHARS = 400000
LABELS = {
    "portals": "Get portals",
    "projects": "Get projects",
    "project": "Get project details",
    "deals": "Get CRM deals associated with a project",
    "folders": "Get project team folder settings",
    "files": "WorkDrive list files in folder",
    "download": "WorkDrive download file",
    "team_folders": "WorkDrive get all team folders",
    "deal_search": "CRM get deals records",
    "crm_records": "CRM get records",
    "crm_accounts": "CRM get accounts",
    "crm_deals": "CRM get deals",
    "crm_vendors": "CRM get vendors",
}
CRM_MODULE_OPERATIONS = {
    "Accounts": "crm_accounts",
    "Deals": "crm_deals",
    "Vendors": "crm_vendors",
}
CRM_NAME_FIELDS = {
    "Accounts": "Account_Name",
    "Deals": "Deal_Name",
    "Vendors": "Vendor_Name",
}
# Deals carry no address or industry of their own: those filters apply to Accounts and Vendors.
CRM_LOCATION_FIELDS = {
    "Accounts": ("Billing_City", "Billing_State", "Billing_Country"),
    "Deals": (),
    "Vendors": ("City", "State", "Country"),
}
CRM_INDUSTRY_FIELDS = {"Accounts": "Industry"}
CRM_MODULE_FIELDS = {
    "Accounts": "Account_Name,Billing_Street,Billing_City,Billing_State,Billing_Code,Billing_Country,Industry,Account_Type",
    "Deals": "Deal_Name,Account_Name,Stage,Pipeline,Owner",
    "Vendors": "Vendor_Name,Street,City,State,Zip_Code,Country",
}
CRM_OPTIONAL_FIELDS = {
    "Accounts": "Storage_Type,Phone,Website",
    "Deals": "Deal_Nb,Deal_Number,Storage_Type,Zoho_Projects_ID,Amount,Closing_Date",
    "Vendors": "Storage_Type,Phone,Website",
}
# What the panel of one record shows besides the list's fields: (label, field, kind), in this order.
# A field the org does not have is left out by Zoho, so the lists can be generous.
DETAIL_FIELDS = {
    "Accounts": (
        ("Phone", "Phone", ""),
        ("Website", "Website", "link"),
        ("Rating", "Rating", ""),
        ("Ownership", "Ownership", ""),
        ("Employees", "Employees", "number"),
        ("Annual revenue", "Annual_Revenue", "money"),
        ("Parent account", "Parent_Account", ""),
        ("Created", "Created_Time", "date"),
        ("Last change", "Modified_Time", "date"),
        ("Description", "Description", "long"),
    ),
    "Deals": (
        ("Amount", "Amount", "money"),
        ("Grand total", "Grand_Total", "money"),
        ("Total cost", "Total_Cost", "money"),
        ("Currency", "Currency", ""),
        ("Payment terms", "Payment_Terms", ""),
        ("Priority", "Priority", ""),
        ("Solution layout", "Layout", ""),
        ("Closing date", "Closing_Date", "date"),
        ("Completion date", "Completion_Date", "date"),
        ("Probability", "Probability", "percent"),
        ("Type", "Type", ""),
        ("Contact", "Contact_Name", ""),
        ("Project manager", "Project_Manager", ""),
        ("PO number", "PO_Number", ""),
        ("Start date", "Start_Date", "date"),
        ("Delivery date", "Delivery_Date", "date"),
        ("Lead source", "Lead_Source", ""),
        ("Next step", "Next_Step", ""),
        ("Reason for loss", "Reason_For_Loss__s", ""),
        ("Days in sales", "Overall_Sales_Duration", "number"),
        ("Sales cycle (days)", "Sales_Cycle_Duration", "number"),
        ("Created", "Created_Time", "date"),
        ("Created by", "Created_By", ""),
        ("Last activity", "Last_Activity_Time", "date"),
        ("Last change", "Modified_Time", "date"),
        ("Changed by", "Modified_By", ""),
        ("Description", "Description", "long"),
    ),
    "Vendors": (
        ("Phone", "Phone", ""),
        ("Email", "Email", ""),
        ("Website", "Website", "link"),
        ("Category", "Category", ""),
        ("Created", "Created_Time", "date"),
        ("Description", "Description", "long"),
    ),
}


def plain_text(value):
    text = re.sub(
        r"<\s*br\s*/?\s*>|</\s*(?:div|p|li|tr)\s*>",
        "\n",
        str(value or ""),
        flags=re.IGNORECASE,
    )
    return html.unescape(re.sub(r"<[^>]+>", "", text)).replace("\xa0", " ")


def normalize(value):
    return re.sub(r"[^a-z0-9]+", "", str(value or "").casefold())


DESCRIPTION_LABELS = (
    "Deal Name",
    "Deal Number",
    "Account Name",
    "Contact Name",
    "Start Date",
    "End Date",
    "Project Manager",
)
DEAL_FIELDS = "Deal_Name,Pipeline,Stage,Account_Name,Owner"


def deal_hints(name, description):
    """Deal name/number/account from the project description, or from 'D-0001 - Account - Deal'."""
    text = plain_text(description)
    stop = "|".join(re.escape(label) for label in DESCRIPTION_LABELS)
    found = {}
    for label, key in (
        ("Deal Name", "deal_name"),
        ("Deal Number", "number"),
        ("Account Name", "account"),
    ):
        match = re.search(
            rf"{re.escape(label)}\s*:\s*(.*?)\s*(?=(?:{stop})\s*:|\n|$)", text
        )
        if match and match.group(1).strip():
            found[key] = match.group(1).strip()[:200]
    named = re.match(r"^\s*(D-\d+)\s+-\s+(.+?)\s+-\s+(.+?)\s*$", str(name or ""))
    if named:
        found.setdefault("number", named.group(1))
        found.setdefault("account", named.group(2))
        found.setdefault("deal_name", named.group(3))
    return found


def safe_url(value):
    if not isinstance(value, str):
        return None
    try:
        parsed = urlsplit(value)
    except ValueError:
        return None
    domains = (
        "zoho.com",
        "zoho.eu",
        "zoho.in",
        "zoho.com.au",
        "zoho.jp",
        "zohocloud.ca",
        "zoho.sa",
        "zoho.com.cn",
    )
    if (
        parsed.scheme == "https"
        and not parsed.username
        and not parsed.password
        and parsed.hostname
        and any(
            parsed.hostname == d or parsed.hostname.endswith("." + d) for d in domains
        )
    ):
        return value[:2000]
    return None


def unpack(result):
    if result.get("isError") and "INVALID_OAUTHSCOPE" in json.dumps(
        result.get("content", ""), default=str
    ):
        raise ServiceError(
            502,
            "Zoho refused this request: the saved Zoho authorization does not include the "
            "permission needed to read this data (INVALID_OAUTHSCOPE). An administrator must "
            "reconnect Zoho with OAuth in Connections to grant the current permissions.",
        )
    if result.get("isError") or result.get("truncated"):
        raise ServiceError(
            502,
            "Zoho returned an error or an oversized response. Narrow the request or check the MCP connection.",
        )
    body = result.get("content", result)
    if isinstance(body, dict) and "structuredContent" in body:
        body = body["structuredContent"]
    elif isinstance(body, dict) and isinstance(body.get("content"), list):
        texts = [v.get("text", "") for v in body["content"] if v.get("type") == "text"]
        try:
            body = json.loads("".join(texts))
        except (ValueError, TypeError):
            raise ServiceError(
                502, "Zoho did not return structured project data."
            ) from None
    if isinstance(body, dict) and body.get("status") == "failure":
        raise ServiceError(502, "Zoho could not read the requested data.")
    if isinstance(body, dict) and "status" in body and "data" in body:
        body = body["data"]
    if isinstance(body, dict) and (body.get("error") or body.get("errors")):
        raise ServiceError(502, "Zoho could not read the requested data.")
    return body


def rows(body, keys):
    if isinstance(body, list):
        return [v for v in body if isinstance(v, dict)]
    if not isinstance(body, dict):
        return []
    for key in (*keys, "data", "result"):
        if isinstance(body.get(key), list):
            return [v for v in body[key] if isinstance(v, dict)]
    return []


def record(item, id_keys=("id",), name_keys=("name",)):
    attrs = item.get("attributes", item)
    id = next((str(item[k]) for k in id_keys if item.get(k) is not None), "")
    name = next((str(attrs[k]) for k in name_keys if attrs.get(k)), id)
    if not id or len(id) > 100:
        return None
    return {
        "id": id,
        "name": name[:200],
        "url": safe_url(
            attrs.get("permalink") or attrs.get("web_url") or attrs.get("url")
        ),
    }


def arguments(schema, values):
    result = {}
    for key, node in schema.get("properties", {}).items():
        if key in values:
            value = values[key]
            result[key] = str(value) if node.get("type") == "string" else value
        elif node.get("type") == "object" or "properties" in node:
            value = arguments(node, values)
            if value or key in schema.get("required", []):
                result[key] = value
        elif key in schema.get("required", []):
            if "default" in node:
                result[key] = node["default"]
            else:
                raise ServiceError(
                    503, "The Zoho MCP tool requires an unsupported parameter: " + key
                )
    return result


class ZohoReader:
    # Shared by everybody (the projects of Zoho are the same for all): see project_numbers.
    numbers: ClassVar[dict] = {"items": {}, "at": 0.0}

    def __init__(self, gateway, user_id, catalog):
        self.gateway, self.user_id, self.catalog = gateway, user_id, catalog

    @classmethod
    async def load(cls, gateway, user_id, fresh=False):
        gateway = zoho_gateway(gateway)
        return cls(gateway, user_id, await gateway.tools("zoho", fresh=fresh))

    def tool(self, operation):
        prefix = PREFIXES.get(operation, "ZohoProjects_")
        names = {
            "".join((prefix + n).lower().split("_")) for n in OPERATIONS[operation]
        }
        return next(
            (
                t
                for t in self.catalog
                if "".join(t["name"].lower().split("_")) in names
                and self.gateway.read_only(t)
            ),
            None,
        )

    def capabilities(self):
        supported = {key: self.tool(key) is not None for key in OPERATIONS}
        return {
            "configured": True,
            # A project is made from a CRM deal: that is what the dialog needs.
            "deals": self.crm_modules()["Deals"],
            # The Zoho Projects tools only serve the projects linked before that.
            "ready": all(supported[k] for k in ("portals", "projects", "project")),
            "supported": supported,
            "missing": [
                LABELS[k]
                for k in ("portals", "projects", "project")
                if not supported[k]
            ],
        }

    def crm_modules(self):
        generic = self.tool("crm_records") is not None
        return {
            module: generic
            or self.tool(CRM_MODULE_OPERATIONS[module]) is not None
            or (module == "Deals" and self.tool("deal_search") is not None)
            for module in CRM_MODULE_FIELDS
        }

    @staticmethod
    def crm_filter(module, search="", location="", industry="", storage_type=""):
        """The `filters` argument of a CRM get-records tool: comparators on field API names, joined
        by AND/OR groups. Raises a 422 for a filter the module has no field for."""

        def simple(field, comparator, value):
            return {"comparator": comparator, "field": {"api_name": field}, "value": value}

        def group(operator, items):
            return items[0] if len(items) == 1 else {"group_operator": operator, "group": items}

        parts, unavailable = [], []
        if search:
            parts.append(simple(CRM_NAME_FIELDS[module], "contains", search))
        if location:
            fields = CRM_LOCATION_FIELDS[module]
            if not fields:
                unavailable.append("Location")
            elif search or industry or storage_type:
                # The tool refuses a group inside a group: next to other filters, the city only.
                parts.append(simple(fields[0], "contains", location))
            else:
                parts.append(group("OR", [simple(f, "contains", location) for f in fields]))
        if industry:
            if module in CRM_INDUSTRY_FIELDS:
                parts.append(simple(CRM_INDUSTRY_FIELDS[module], "equal", industry))
            else:
                unavailable.append("Industry")
        if storage_type:
            parts.append(simple("Storage_Type", "equal", storage_type))
        if unavailable:
            raise ServiceError(
                422,
                f"{' and '.join(unavailable)} cannot filter {module}: use Accounts or Vendors.",
            )
        return group("AND", parts) if parts else None

    def _crm_filter_values(self, operation, module, search, location, industry, storage_type):
        """The tool arguments that filter on the server: a `filters` object when the tool takes one,
        else plain search/city/industry arguments; a 422 when it takes neither."""
        active = {
            key: value
            for key, value in {
                "search": search,
                "location": location,
                "industry": industry,
                "storage_type": storage_type,
            }.items()
            if value
        }
        if not active:
            return {}
        tool = self.tool(operation)
        names = []

        def visit(node):
            for name, child in (node.get("properties") or {}).items():
                names.append(name)
                visit(child)

        visit(tool.get("inputSchema", {}) if tool else {})
        by_key = {normalize(name): name for name in names}
        if "filters" in by_key:
            return {
                by_key["filters"]: self.crm_filter(module, search, location, industry, storage_type)
            }
        aliases = {
            "search": {"search", "query", "q", "searchterm", "searchquery"},
            "location": {"location", "city"},
            "industry": {"industry"},
            "storage_type": {"storagetype"},
        }
        values, missing = {}, []
        for category, value in active.items():
            hits = [n for n in names if normalize(n) in aliases[category]]
            if not hits:
                missing.append(category)
            for name in hits:
                values[name] = value
        if missing:
            raise ServiceError(
                422,
                "The Zoho MCP records tool does not accept server-side filters for "
                + ", ".join(sorted(missing))
                + ".",
            )
        return values

    async def crm_records(
        self,
        module,
        page=1,
        fresh=False,
        search="",
        location="",
        industry="",
        storage_type="",
        page_size=PAGE_SIZE,
        sort_order="",
        id_between=None,
        ids=None,
        filters=None,
    ):
        """Read a bounded, allowlisted CRM page for GeoView; never expose raw CRM rows."""
        if module not in CRM_MODULE_FIELDS:
            raise ServiceError(422, "Choose Accounts, Deals, or Vendors.")
        if not self.crm_modules()[module]:
            raise ServiceError(
                503,
                f"Zoho MCP does not expose a read-only records tool for {module}. Enable the CRM get records tool.",
            )
        page = max(1, min(500, int(page)))
        search, location, industry, storage_type = (
            " ".join(str(value or "").split())[:100]
            for value in (search, location, industry, storage_type)
        )
        operation = "crm_records"
        if module == "Deals" and not self.tool(operation):
            operation = "crm_deals" if self.tool("crm_deals") else "deal_search"
        elif not self.tool(operation):
            operation = CRM_MODULE_OPERATIONS[module]
        values = {
            "module": module,
            "module_api_name": module,
            "fields": ",".join((CRM_MODULE_FIELDS[module], CRM_OPTIONAL_FIELDS[module])),
            "page": page,
            "per_page": page_size,
            "limit": page_size,
            "offset": (page - 1) * page_size,
            "page[offset]": (page - 1) * page_size,
            "page[limit]": page_size,
        }
        if sort_order:
            values["sort_by"], values["sort_order"] = "id", sort_order
        values.update(
            self._crm_filter_values(
                operation, module, search, location, industry, storage_type
            )
        )
        if filters:
            values["filters"] = filters
        if ids:
            values["ids"] = ",".join(str(i) for i in ids)  # ignored by a tool that has no such argument
        if id_between and "filters" not in values:
            # Records whose id is in a range: how a list longer than 2,000 records is read in pieces.
            values["filters"] = {
                "comparator": "between",
                "field": {"api_name": "id"},
                "value": [str(id_between[0]), str(id_between[1])],
            }
        try:
            body = await self.read(operation, values, fresh=fresh)
        except ServiceError as exc:
            # Custom fields vary by Zoho org; retry with standard fields if an optional field is absent.
            values["fields"] = CRM_MODULE_FIELDS[module]
            try:
                body = await self.read(operation, values, fresh=fresh)
            except ServiceError:
                raise exc
        source_rows = rows(body, ("data", "records", module.lower()))

        def text(*values):
            for value in values:
                if isinstance(value, dict):
                    value = value.get("name") or value.get("value")
                if value is not None and str(value).strip():
                    return str(value).strip()[:300]
            return ""

        items = []
        for row in source_rows[:page_size]:
            if module == "Accounts":
                name = text(row.get("Account_Name"), row.get("name"))
                street, city, state = (text(row.get(key)) for key in ("Billing_Street", "Billing_City", "Billing_State"))
                postal, country = text(row.get("Billing_Code")), text(row.get("Billing_Country"))
            elif module == "Vendors":
                name = text(row.get("Vendor_Name"), row.get("name"))
                street, city, state = (text(row.get(key)) for key in ("Street", "City", "State"))
                postal, country = text(row.get("Zip_Code")), text(row.get("Country"))
            else:
                name = text(row.get("Deal_Name"), row.get("name"))
                street, city, state = (text(row.get(key)) for key in ("Billing_Street", "Billing_City", "Billing_State"))
                postal, country = text(row.get("Billing_Code")), text(row.get("Billing_Country"))
            address = ", ".join(v for v in (street, city, state, postal, country) if v)
            rid = text(row.get("id"), row.get("record_id"))
            if not rid or not name:
                continue
            account = (row.get("Account_Name") or row.get("Account") or {}) if module == "Deals" else {}
            items.append({
                "id": rid[:100],
                "module": module,
                "name": name,
                "address": address,
                "city": city,
                "state": state,
                "country": country,
                "industry": text(row.get("Industry")),
                "storage_type": text(row.get("Storage_Type"), row.get("Storage_Type1"), row.get("Storage_Type__c")),
                "account_id": text(account.get("id")) if isinstance(account, dict) else "",
                "account_name": text(account) if isinstance(account, str) else text(account.get("name")) if isinstance(account, dict) else "",
                "deal_number": text(row.get("Deal_Nb"), row.get("Deal_Number"), row.get("Deal_Number1"), row.get("Deal_Number__c"), row.get("D_Number")),
                "stage": text(row.get("Stage")),
                # The Zoho Projects project of a deal: its name ("D-0021 - Account - Deal") has the deal number.
                "project_id": text(row.get("Zoho_Projects_ID")),
                "owner": text(row.get("Owner")),
                "pipeline": text(row.get("Pipeline")),
                "account_type": text(row.get("Account_Type")),
                "phone": text(row.get("Phone")),
                "website": text(row.get("Website")),
                "amount": text(row.get("Amount")),
                "closing_date": text(row.get("Closing_Date")),
            })
        page_info = body.get("info", body.get("page_info", {})) if isinstance(body, dict) else {}
        more = page_info.get("more_records", page_info.get("has_next_page")) if isinstance(page_info, dict) else None
        if more is None:
            more = len(source_rows) >= page_size
        # `rows` is what the tool returned (before rows without an id or a name are dropped): a caller
        # reading everything uses it to see whether the tool honoured the page size it asked for.
        return {
            "items": items,
            "page": page,
            "has_more": str(more).lower() == "true",
            "rows": len(source_rows),
        }

    async def record_detail(self, module, record_id, fresh=False):
        """The panel of one CRM record: {facts: [{label, value, kind}], project: {number, name} | None}.
        Only the allowlisted fields, as text; the page formats them (money, dates, links)."""
        if module not in DETAIL_FIELDS:
            raise ServiceError(422, "Choose Accounts, Deals, or Vendors.")
        if not self.crm_modules()[module]:
            raise ServiceError(503, f"Zoho MCP does not expose a read-only records tool for {module}.")
        operation = "crm_records"
        if module == "Deals" and not self.tool(operation):
            operation = "crm_deals" if self.tool("crm_deals") else "deal_search"
        elif not self.tool(operation):
            operation = CRM_MODULE_OPERATIONS[module]
        wanted = [field for _, field, _ in DETAIL_FIELDS[module]]
        values = {
            "module": module,
            "module_api_name": module,
            "fields": ",".join([*wanted, "Zoho_Projects_ID"] if module == "Deals" else wanted),
            "ids": str(record_id),
            "page": 1,
            "per_page": 1,
            "limit": 1,
            "page[limit]": 1,
        }
        found = rows(await self.read(operation, values, fresh=fresh), ("data", "records", module.lower()))
        row = next((r for r in found if str(r.get("id") or r.get("record_id")) == str(record_id)), None)
        if row is None:
            raise ServiceError(404, "This record was not found in Zoho.")

        def text(value):
            if isinstance(value, dict):
                value = value.get("name") or value.get("value")
            return "" if value is None else str(value).strip()[:600]

        facts = []
        for label, field, kind in DETAIL_FIELDS[module]:
            value = text(row.get(field))
            if value and value.lower() != "null":
                facts.append({"label": label, "value": value, "kind": kind})
        project = None
        if module == "Deals":
            try:
                project = (await self.project_numbers()).get(text(row.get("Zoho_Projects_ID")))
            except ServiceError:
                project = None
        return {"facts": facts, "project": project}

    async def read(self, operation, values=None, fresh=False):
        tool = self.tool(operation)
        if not tool:
            raise ServiceError(
                503,
                "Enable the read-only tool '" + LABELS[operation] + "' in Zoho MCP.",
            )
        args = arguments(tool.get("inputSchema", {}), values or {})
        result, _ = await self.gateway.call(
            self.user_id,
            "zoho",
            tool["name"],
            args,
            fresh=fresh,
            read_only_required=True,
            # Parsed server-side, never sent to a model: a Zoho project row is ~7 KB
            # (returned twice by MCP), so the 80 KB chat limit would cut a page of 50.
            max_chars=MAX_RESPONSE_CHARS,
        )
        return unpack(result)

    async def download(self, resource_id, max_bytes=MAX_DOWNLOAD_BYTES):
        """Read one WorkDrive file through MCP; the response carries it base64-encoded, twice."""
        tool = self.tool("download")
        if not tool:
            raise ServiceError(
                503,
                "Enable the read-only tool '" + LABELS["download"] + "' in Zoho MCP.",
            )
        result, _ = await self.gateway.call(
            self.user_id,
            "zoho",
            tool["name"],
            arguments(tool.get("inputSchema", {}), {"resource_id": resource_id}),
            fresh=True,
            read_only_required=True,
            max_chars=int(max_bytes * 2.7) + 100000,
        )
        if result.get("truncated"):
            raise ServiceError(
                413, f"This file is larger than the {max_bytes // 1048576} MB limit."
            )
        body = unpack(result)
        content = body.get("content") if isinstance(body, dict) else None
        try:
            data = base64.b64decode(content or "", validate=True)
        except (ValueError, TypeError):
            raise ServiceError(502, "Zoho did not return the file content.") from None
        if not data:
            raise ServiceError(502, "Zoho returned an empty file.")
        if len(data) > max_bytes:
            raise ServiceError(
                413, f"This file is larger than the {max_bytes // 1048576} MB limit."
            )
        return data

    def can_filter(self, operation):
        tool = self.tool(operation)
        return bool(tool) and '"filter"' in json.dumps(tool.get("inputSchema", {}))

    async def listing(self, operation, values=None, page=1, fresh=False, search=""):
        search = " ".join(str(search or "").split())[:100]
        remote = bool(search) and operation == "projects" and self.can_filter(operation)
        values = {
            **(values or {}),
            **(
                {
                    "filter": json.dumps(
                        {
                            "criteria": [
                                {
                                    "field_name": "name",
                                    "criteria_condition": "contains",
                                    "value": [search],
                                }
                            ],
                            "pattern": "1",
                        }
                    )
                }
                if remote
                else {}
            ),
            "page": page,
            "per_page": PAGE_SIZE,
            "range": PAGE_SIZE,
            "index": (page - 1) * PAGE_SIZE,
            "limit": PAGE_SIZE,
            "offset": (page - 1) * PAGE_SIZE,
            "page[limit]": PAGE_SIZE,
            "page[offset]": (page - 1) * PAGE_SIZE,
        }
        body = await self.read(operation, values, fresh=fresh)
        keys = {
            "portals": ("portals",),
            "projects": ("projects",),
            "files": ("files",),
        }[operation]
        items = []
        for row in rows(body, keys):
            item = record(row, name_keys=("name", "display_name", "portal_name"))
            if item:
                if operation == "files":
                    attrs = row.get("attributes", row)
                    item["is_folder"] = (
                        attrs.get("is_folder") is True or attrs.get("type") == "folder"
                    )
                items.append(item)
        schema = json.dumps(self.tool(operation).get("inputSchema", {}))
        paging = any(
            '"' + key + '"' in schema
            for key in ("page", "index", "offset", "page[offset]")
        )
        if search and not remote:
            # The Zoho tool cannot filter: narrow what this page returned.
            items = [i for i in items if search.casefold() in i["name"].casefold()]
        info = body.get("page_info", {}) if isinstance(body, dict) else {}
        flag = info.get("has_next_page", info.get("more_records"))
        more = (
            (str(flag).lower() == "true")
            if flag is not None
            else len(items) >= PAGE_SIZE
        )
        return {"items": items[:100], "page": page, "has_more": paging and more}

    async def find_deal(self, hints, fresh=False):
        """Return (deal, problem). Never guesses between several matching deals."""
        if not self.tool("deal_search"):
            return None, ""
        if not hints.get("deal_name"):
            return None, "The project has no Deal Name to look up."
        body = await self.read(
            "deal_search",
            {
                "fields": DEAL_FIELDS,
                "per_page": 50,
                "filters": {
                    "field": {"api_name": "Deal_Name"},
                    "comparator": "equal",
                    "value": hints["deal_name"],
                },
            },
            fresh=fresh,
        )
        matches = [
            r
            for r in rows(body, ())
            if normalize(r.get("Deal_Name")) == normalize(hints["deal_name"])
        ]
        if hints.get("account"):
            matches = [
                r
                for r in matches
                if normalize((r.get("Account_Name") or {}).get("name"))
                == normalize(hints["account"])
            ]
        if not matches:
            return None, "No CRM deal matches this project's deal name and account."
        if len(matches) > 1:
            return None, "Several CRM deals match this project; none was linked."
        row = matches[0]
        text = lambda v: str(v)[:200] if v else None
        return {
            "id": str(row.get("id"))[:100],
            "name": text(row.get("Deal_Name")),
            "number": text(hints.get("number")),
            "pipeline": text(row.get("Pipeline")),
            "stage": text(row.get("Stage")),
            "account": text((row.get("Account_Name") or {}).get("name")),
            "owner": text((row.get("Owner") or {}).get("name")),
        }, ""

    async def project_numbers(self, fresh=False):
        """{Zoho Projects project id: {number, name}} for the projects named "D-0021 - Account - Deal".
        The CRM deal has no number of its own: it is in the name of its project (and of its WorkDrive
        folder). Every project is read once (a minute or so at most) and kept for a while, for everybody."""
        cache = ZohoReader.numbers
        if (
            not fresh
            and cache["items"]
            and time.time() - cache["at"] < NUMBERS_SECONDS
        ):
            return cache["items"]
        task = cache.get("task")
        if task is None or task.done() or task.get_loop() is not asyncio.get_running_loop():
            task = cache["task"] = asyncio.ensure_future(self._read_numbers())
        return await asyncio.shield(task)

    async def _read_numbers(self):
        cache, found = ZohoReader.numbers, {}
        complete = False
        try:
            for portal in (await self.listing("portals"))["items"][:3]:
                page = 1
                while page <= MAX_PROJECT_PAGES:
                    wave = range(page, page + PROJECT_WAVE)
                    answers = await asyncio.gather(
                        *(
                            self.listing("projects", {"portal_id": portal["id"]}, n)
                            for n in wave
                        )
                    )
                    last = False
                    for answer in answers:
                        for item in answer["items"]:
                            match = NUMBERED.match(item["name"])
                            if match:
                                found[item["id"]] = {
                                    "number": match.group(1).upper(),
                                    "name": item["name"],
                                }
                        if not answer["items"] or not answer["has_more"]:
                            last = True
                            break
                    if last:
                        break
                    page += PROJECT_WAVE
            complete = True
        except ServiceError:
            pass  # the Zoho Projects tools are off or busy: deals are shown without a number
        except Exception:  # never a failed deal list because of the numbers
            logger.exception("Reading the Zoho Projects names failed")
        # A partial read is used, but read again soon.
        cache["items"] = found
        cache["at"] = time.time() - (0 if complete else NUMBERS_SECONDS - 60)
        return found

    async def deal_choices(self, page=1, search="", fresh=False):
        """A page of CRM deals to make a project from, each with its number and its project's name. The
        search looks in the deal names and in the names of their projects (number, account, deal)."""
        search = " ".join(str(search or "").split())[:100]
        numbers = await self.project_numbers(fresh)
        filters = None
        if search:
            ids = [
                id
                for id, project in numbers.items()
                if search.casefold() in project["name"].casefold()
            ][:40]
            by_name = {
                "comparator": "contains",
                "field": {"api_name": "Deal_Name"},
                "value": search,
            }
            filters = (
                {
                    "group_operator": "OR",
                    "group": [
                        by_name,
                        {
                            "comparator": "in",
                            "field": {"api_name": "Zoho_Projects_ID"},
                            "value": ids,
                        },
                    ],
                }
                if ids
                else by_name
            )
        result = await self.crm_records("Deals", page=page, fresh=fresh, filters=filters)
        for deal in result["items"]:
            project = numbers.get(deal["project_id"])
            deal["project_name"] = project["name"] if project else ""
            if project:
                deal["deal_number"] = project["number"]
        return result

    async def deal_snapshot(self, deal_id, fresh=False):
        """The link of a project made from a CRM deal: the deal itself, read in Zoho."""
        deal = None
        for kind in ("ids", "range"):
            page = await self.crm_records(
                "Deals",
                fresh=fresh,
                page_size=5,
                **({"ids": [deal_id]} if kind == "ids" else {"id_between": (deal_id, deal_id)}),
            )
            deal = next((d for d in page["items"] if d["id"] == deal_id), None)
            if deal:
                break
        if not deal:
            raise ServiceError(
                502, "Zoho returned no such CRM deal. Nothing was linked."
            )
        # Named like its Zoho Projects project ("D-0021 - Account - Deal") when it has one: the WorkDrive
        # folder of the project has that name.
        project = (await self.project_numbers()).get(deal["project_id"])
        name = (project["name"] if project else deal["name"])[:120]
        number = project["number"] if project else deal["deal_number"]
        text = lambda v: str(v)[:200] if v else None
        return {
            "connection_id": "zoho",
            "portal_id": "",
            "project_id": "",
            "deal_id": deal_id,
            "name": name,
            "url": None,
            "crm_deals": [{"id": deal_id, "name": name, "url": None}],
            "workdrive_folders": [],
            "deal": {
                "id": deal_id,
                "name": text(deal["name"]),
                "number": text(number),
                "pipeline": text(deal["pipeline"]),
                "stage": text(deal["stage"]),
                "account": text(deal["account_name"]),
                "owner": text(deal["owner"]),
            },
            "issues": [],
            "fetched_at": time.time(),
        }

    async def snapshot(self, selection, fresh=False):
        if selection.deal_id:
            return await self.deal_snapshot(selection.deal_id, fresh)
        values = {"portal_id": selection.portal_id, "project_id": selection.project_id}
        body = await self.read("project", values, fresh=fresh)
        candidates = rows(body, ("projects",))
        detail = (
            candidates[0]
            if candidates
            else (body.get("project", body) if isinstance(body, dict) else {})
        )
        if (
            not isinstance(detail, dict)
            or str(detail.get("id", detail.get("id_string", "")))
            != selection.project_id
        ):
            raise ServiceError(
                502, "Zoho returned a different or invalid project. Nothing was linked."
            )
        result = {
            "connection_id": "zoho",
            **values,
            "name": str(detail.get("name", selection.project_id))[:120],
            "url": safe_url(detail.get("web_url") or detail.get("url")),
            "crm_deals": [],
            "workdrive_folders": [],
            "deal": None,
            "issues": [],
            "fetched_at": time.time(),
        }
        for operation in ("deals", "folders"):
            if not self.tool(operation):
                continue  # Superseded by the CRM deal lookup and Client Data scan.
            try:
                data = await self.read(
                    operation, {**values, "page": 1, "per_page": 50}, fresh=fresh
                )
                if operation == "deals":
                    result["crm_deals"] = [
                        v
                        for row in rows(data, ("deals", "crm_deals"))
                        if (
                            v := record(
                                row,
                                ("id", "deal_id", "crm_deal_id"),
                                ("name", "deal_name", "Deal_Name"),
                            )
                        )
                    ][:50]
                else:
                    data = (
                        data.get("documents", data) if isinstance(data, dict) else data
                    )
                    folders = rows(data, ("folders",)) + rows(data, ("team_folders",))
                    unique = {}
                    for row in folders:
                        id = row.get("workdrive_folder_id")
                        if id and len(str(id)) <= 100:
                            unique[str(id)] = {
                                "id": str(id),
                                "name": str(row.get("name", id))[:200],
                                "url": safe_url(
                                    row.get("permalink") or row.get("web_url")
                                ),
                            }
                    result["workdrive_folders"] = list(unique.values())[:20]
            except ServiceError as exc:
                result["issues"].append(LABELS[operation] + ": " + exc.detail)
        try:
            deal, problem = await self.find_deal(
                deal_hints(result["name"], detail.get("description")), fresh=fresh
            )
            if problem:
                result["issues"].append(DEAL_LOOKUP + ": " + problem)
            if deal:
                result["deal"] = deal
                if not result["crm_deals"]:
                    result["crm_deals"] = [
                        {
                            "id": deal["id"],
                            "name": deal["name"] or deal["id"],
                            "url": None,
                        }
                    ]
        except ServiceError as exc:
            result["issues"].append(DEAL_LOOKUP + ": " + exc.detail)
        return result


def assistant_references(link):
    if not link:
        return None
    return {
        **{
            key: link[key]
            for key in ("connection_id", "portal_id", "project_id", "name")
        },
        **{
            key: [{"id": v["id"], "name": v["name"][:80]} for v in link.get(key, [])]
            for key in ("crm_deals", "workdrive_folders")
        },
        "deal": link.get("deal"),
        "client_data": client_data_summary(link.get("client_data")),
        "issues": link.get("issues", []),
    }


def client_data_summary(scan):
    if not scan:
        return None
    return {
        "status": scan.get("status"),
        "folder_id": scan.get("folder_id"),
        "path": scan.get("path"),
        "files": [
            {"id": f["id"], "name": f["name"][:80], "folder": f.get("folder", "")[:80]}
            for f in scan.get("files", [])[:60]
        ],
    }
