"""Zoho data for the pages of CPG Studio: straight from Zoho's API for what the server's token may
read, through MCP for the rest. It looks like the MCP gateway, so the readers do not see a difference."""

import base64
import json
import logging
from dataclasses import dataclass
from urllib.parse import quote

from backend.core.errors import ServiceError
from backend.features.zoho.client import TooLarge, ZohoClient

logger = logging.getLogger("checkpoint.zoho")

CRM_QUERY = ("fields", "ids", "filters", "page", "per_page", "sort_by", "sort_order")
PAGES = ("page[limit]", "page[offset]")
DRIVE = "https://www.zohoapis.{dc}/workdrive/api/v1"
PROJECTS = "https://projectsapi.zoho.{dc}/api/v3"


@dataclass(frozen=True)
class Read:
    scope: str
    url: str
    path: tuple = ()
    query: tuple = ()
    is_file: bool = False

    def tool(self, name):
        """Described like an MCP tool."""
        return {
            "name": name,
            "annotations": {"readOnlyHint": True},
            "inputSchema": {"properties": {key: {} for key in (*self.path, *self.query)}, "required": list(self.path)},
        }


def crm(module):
    return Read(f"ZohoCRM.modules.{module.lower()}.READ", "https://www.zohoapis.{dc}/crm/v8/" + module, query=CRM_QUERY)


READS = {
    "ZohoCRM_getDealsRecords": crm("Deals"),
    "ZohoCRM_getAccountsRecords": crm("Accounts"),
    "ZohoCRM_getVendorsRecords": crm("Vendors"),
    "ZohoWorkDrive_list_files": Read(
        "WorkDrive.files.READ", DRIVE + "/files/{folder_id}/files", ("folder_id",), (*PAGES, "fields[files]", "filter[type]")
    ),
    "ZohoWorkDrive_download_server_file": Read(
        "WorkDrive.files.READ", DRIVE + "/download/{resource_id}", ("resource_id",), is_file=True
    ),
    "ZohoWorkDrive_get_all_team_folders": Read(
        "WorkDrive.teamfolders.READ", DRIVE + "/teams/{team_id}/teamfolders", ("team_id",), PAGES
    ),
    "ZohoProjects_get_portals": Read("ZohoProjects.portals.READ", PROJECTS + "/portals"),
    "ZohoProjects_get_projects_list": Read(
        "ZohoProjects.projects.READ", PROJECTS + "/portal/{portal_id}/projects", ("portal_id",), ("page", "per_page", "filter")
    ),
    "ZohoProjects_get_project_detail": Read(
        "ZohoProjects.projects.READ", PROJECTS + "/portal/{portal_id}/projects/{project_id}", ("portal_id", "project_id")
    ),
}


def covers(granted, needed):
    """Whether a scope includes another: ZohoCRM.modules.ALL includes ZohoCRM.modules.deals.READ."""
    *have, right = granted.lower().split(".")
    *want, wanted_right = needed.lower().split(".")
    return right in ("all", wanted_right) and want[: len(have)] == have


class ZohoGateway:
    def __init__(self, mcp, client):
        self.mcp, self.client, self.allowed = mcp, client, {}

    def read_only(self, tool):
        return self.mcp.read_only(tool)

    async def tools(self, server, fresh=False):
        try:
            granted = await self.client.scopes()
        except ServiceError:
            return await self.mcp.tools(server, fresh=fresh)
        self.allowed = {
            name: read for name, read in READS.items() if any(covers(scope, read.scope) for scope in granted)
        }
        tools = [read.tool(name) for name, read in self.allowed.items()]
        if len(self.allowed) == len(READS):
            return tools
        try:
            return tools + await self.mcp.tools(server, fresh=fresh)
        except ServiceError:
            if not tools:
                raise
            logger.warning("Zoho MCP is unavailable: only the Zoho API is used")
            return tools

    async def call(self, user_id, server, name, arguments, max_chars=80000, **options):
        read = self.allowed.get(name)
        if not read:
            return await self.mcp.call(user_id, server, name, arguments, max_chars=max_chars, **options)
        path = {key: quote(str(arguments[key]), safe="") for key in read.path}
        params = {
            key: json.dumps(value) if isinstance(value, (dict, list)) else value
            for key, value in arguments.items()
            if key in read.query
        }
        try:
            data = await self.client.get(read.url.format(dc=self.client.dc, **path), params, max_chars)
        except TooLarge:
            return {"truncated": True}, False
        if read.is_file:
            return {"content": {"content": base64.b64encode(data).decode()}}, False
        try:
            return {"content": json.loads(data) if data else {"data": []}}, False
        except ValueError:
            raise ServiceError(502, "Zoho did not return structured data.") from None


_client = None


def zoho_client():
    """The connection of the server to Zoho's API, or nothing without its credentials."""
    global _client
    _client = _client or ZohoClient.from_env()
    return _client


def zoho_gateway(mcp):
    """The MCP gateway itself while the server has no Zoho API credentials."""
    client = zoho_client()
    return ZohoGateway(mcp, client) if client else mcp
