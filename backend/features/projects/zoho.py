"""Read-only Zoho project adapter. Only explicitly supported MCP tools may be invoked."""

import json
import time
from urllib.parse import urlsplit

from backend.core.errors import ServiceError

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
}
PAGE_SIZE = 25
MAX_RESPONSE_CHARS = 400000
LABELS = {
    "portals": "Get portals",
    "projects": "Get projects",
    "project": "Get project details",
    "deals": "Get CRM deals associated with a project",
    "folders": "Get project team folder settings",
    "files": "WorkDrive list files in folder",
}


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
    def __init__(self, gateway, user_id, catalog):
        self.gateway, self.user_id, self.catalog = gateway, user_id, catalog

    @classmethod
    async def load(cls, gateway, user_id, fresh=False):
        return cls(gateway, user_id, await gateway.tools("zoho", fresh=fresh))

    def tool(self, operation):
        prefix = "ZohoWorkDrive_" if operation == "files" else "ZohoProjects_"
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
            "ready": all(supported[k] for k in ("portals", "projects", "project")),
            "supported": supported,
            "missing": [
                LABELS[k]
                for k in ("portals", "projects", "project")
                if not supported[k]
            ],
        }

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

    async def listing(self, operation, values=None, page=1, fresh=False):
        values = {
            **(values or {}),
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
        info = body.get("page_info", {}) if isinstance(body, dict) else {}
        flag = info.get("has_next_page", info.get("more_records"))
        more = (
            (str(flag).lower() == "true")
            if flag is not None
            else len(items) >= PAGE_SIZE
        )
        return {"items": items[:100], "page": page, "has_more": paging and more}

    async def snapshot(self, selection, fresh=False):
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
            "issues": [],
            "fetched_at": time.time(),
        }
        for operation in ("deals", "folders"):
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
        "issues": link.get("issues", []),
    }
