"""Workspace-bound tools use the same durable approval boundary as MCP writes."""

from copy import deepcopy

from jsonschema import Draft202012Validator, ValidationError
from sqlalchemy import update
from sqlmodel import Session

from backend.core.errors import ServiceError
from backend.features.chat.ui_actions import UI_TOOL
from backend.features.projects.models import Project
from backend.features.projects.permissions import require_project
from backend.features.projects.schemas import ToolSettingsUpdate
from backend.features.projects.service import validate_tool_settings
from backend.features.projects.zoho import assistant_references
from backend.features.users.models import User

TOOLS = [
    UI_TOOL,
    {
        "name": "get_active_tool",
        "description": "Read the active project tool settings and revision before changing anything. Warehouse dimensions are feet, product/pallet dimensions inches; pallet calculator dimensions are mm and weights kg. SKU Wizard uses a version 2 catalogue: products have stable id, name, sku and settings; activeProductId selects the editor. Each products[].settings contains its own pallet inputs and packaging box/tote/bag. WH products may link via sourceSkuId; keep those identifiers. Also returns verified zoho_link project, CRM deal and WorkDrive folder IDs when this project is linked; use these instead of guessing relationships. Includes current building, products, MHE, storage or pallet inputs as appropriate.",
        "inputSchema": {
            "type": "object",
            "properties": {},
            "additionalProperties": False,
        },
        "annotations": {"readOnlyHint": True},
    },
    {
        "name": "update_active_tool",
        "description": "Modify the active tool using a partial JSON patch and the revision returned by get_active_tool. Objects merge recursively; arrays replace in full, so preserve existing product/shift IDs. Never modify unrelated fields. Requires user approval. Conflicts require reading again and a new approval, never blind retries.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "revision": {"type": "integer", "minimum": 0},
                "patch": {"type": "object", "minProperties": 1},
            },
            "required": ["revision", "patch"],
            "additionalProperties": False,
        },
        "annotations": {"readOnlyHint": False},
    },
]


PERMISSIONS = {
    "pallet": "pallet",
    "warehouse": "configurator",
    "configurator": "configurator",
    "analysis": "analysis",
}


def tools_for(tool):
    """Data & Operation Analysis only reads: the assistant never edits project settings there."""
    return [t for t in TOOLS if tool != "analysis" or t["annotations"]["readOnlyHint"]]


def authorize(session, owner, workspace_id, tool):
    user = session.get(User, owner)
    permission = PERMISSIONS.get(tool)
    if not permission or not user or not user.is_active:
        raise ServiceError(403, "This project tool is not available.")
    if user.role != "admin" and (
        permission not in user.tools or "chat" not in user.tools
    ):
        raise ServiceError(403, "Chat and tool access are required.")
    session.info["principal"] = user
    return require_project(session, workspace_id)


def merge(current, patch):
    result = deepcopy(current)
    for key, value in patch.items():
        result[key] = (
            merge(result[key], value)
            if isinstance(value, dict) and isinstance(result.get(key), dict)
            else deepcopy(value)
        )
    return result


class WorkspaceGateway:
    def __init__(self, gateway, engine, owner, workspace_id, tool):
        self.gateway, self.engine, self.owner = gateway, engine, owner
        self.workspace_id, self.tool = workspace_id, tool

    async def search(self, query, server=None):
        local = []
        if server in (None, "workspace"):
            with Session(self.engine) as session:
                authorize(session, self.owner, self.workspace_id, self.tool)
            local = [
                {
                    **t,
                    "server": "workspace",
                    "connection": "Active project",
                    "readOnly": t["annotations"]["readOnlyHint"],
                }
                for t in tools_for(self.tool)
            ]
        external = (
            await self.gateway.search(query, server) if server != "workspace" else []
        )
        return (local + external)[:8]

    def read_only(self, tool):
        return self.gateway.read_only(tool)

    async def validate(self, server, name, arguments):
        if server != "workspace":
            return await self.gateway.validate(server, name, arguments)
        tool = next((t for t in tools_for(self.tool) if t["name"] == name), None)
        if not tool:
            raise ServiceError(422, "Unknown project tool.")
        try:
            Draft202012Validator(tool["inputSchema"]).validate(arguments)
        except ValidationError:
            raise ServiceError(422, "Invalid project tool arguments.") from None
        with Session(self.engine) as session:
            authorize(session, self.owner, self.workspace_id, self.tool)
        return tool

    async def call(self, owner, server, name, arguments, fresh=False):
        if server != "workspace":
            return await self.gateway.call(owner, server, name, arguments, fresh=fresh)
        await self.validate(server, name, arguments)
        if name == UI_TOOL["name"]:
            raise ServiceError(409, "UI actions require an active tool chat stream.")
        with Session(self.engine) as session:
            if name == "update_active_tool" and self.engine.dialect.name == "sqlite":
                session.connection().exec_driver_sql("BEGIN IMMEDIATE")
            project = authorize(session, self.owner, self.workspace_id, self.tool)
            settings = project.tool_settings.get(self.tool, {})
            revision = project.revision
            if name == "update_active_tool":
                try:
                    payload = ToolSettingsUpdate(
                        revision=arguments["revision"],
                        settings=merge(settings, arguments["patch"]),
                    )
                except ValueError:
                    raise ServiceError(
                        422, "Invalid or oversized project changes."
                    ) from None
                validate_tool_settings(self.tool, payload.settings)
                changed = session.execute(
                    update(Project)
                    .where(
                        Project.id == project.id, Project.revision == payload.revision
                    )
                    .values(
                        tool_settings={
                            **project.tool_settings,
                            self.tool: payload.settings,
                        },
                        revision=Project.revision + 1,
                    )
                    .execution_options(synchronize_session=False)
                )
                if changed.rowcount != 1:
                    raise ServiceError(
                        409,
                        "The project changed. Read it again and propose a new change.",
                    )
                session.commit()
                settings, revision = payload.settings, revision + 1
            return {
                "workspace_id": project.id,
                "workspace_name": project.name,
                "zoho_link": assistant_references(project.zoho_link),
                "tool": self.tool,
                "revision": revision,
                "settings": settings,
            }, False
