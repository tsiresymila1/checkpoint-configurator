"""Administrator-managed shared MCP connections. Tokens remain encrypted on the server."""

import re
from typing import Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlmodel import select

from backend.core.database import SessionDep, SettingsDep
from backend.core.errors import ServiceError
from backend.features.auth.dependencies import AdminDep
from backend.features.chat.connections import cipher
from backend.features.chat.mcp_client import servers
from backend.features.chat.models import ChatCall, McpConnection, McpOAuthFlow
from backend.features.chat.oauth_flow import ACTIVE, expire

router = APIRouter(prefix="/chat/mcp-connections", tags=["chat"])


class McpInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    label: str = Field(min_length=1, max_length=80)
    url: str = Field(min_length=1, max_length=2000)
    transport: Literal["http", "sse"] = "http"
    token: str = Field(default="", max_length=8000)
    clear_token: bool = False
    enabled: bool = True


@router.get("")
def listing(user: AdminDep, session: SessionDep, settings: SettingsDep):
    base = servers()
    stored = {v.id: v for v in session.exec(select(McpConnection)).all()}
    result = []
    for id in dict.fromkeys(["zoho", *base, *stored]):
        value = stored.get(id)
        env = base.get(id, {})
        result.append(
            {
                "id": id,
                "label": value.label if value else env.get("label", "Zoho"),
                "url": value.url if value else env.get("url", ""),
                "transport": value.transport if value else env.get("transport", "http"),
                "enabled": value.enabled if value else bool(env),
                "has_token": bool(
                    value.secret
                    or value.inherit_auth
                    and value.url == env.get("url")
                    and (env.get("token_env") or env.get("headers"))
                )
                if value
                else bool(env.get("token_env") or env.get("headers")),
                "oauth_connected": bool(value and value.oauth_data),
                "auth_managed": bool(value and value.oauth_data)
                or bool(
                    env.get("oauth_file")
                    and (
                        not value
                        or value.url == env.get("url")
                        and not value.secret
                        and value.inherit_auth
                    )
                ),
                "built_in": id in base or id == "zoho",
            }
        )
    return result


@router.put("/{connection_id}")
def save(
    connection_id: str,
    payload: McpInput,
    user: AdminDep,
    session: SessionDep,
    settings: SettingsDep,
    request: Request,
):
    if (
        not re.fullmatch(r"[a-z][a-z0-9_]{0,30}", connection_id)
        or not payload.label.strip()
    ):
        raise ServiceError(
            422,
            "Use a unique ID with lowercase letters, digits and underscores, starting with a letter.",
        )
    parsed = urlsplit(payload.url.strip())
    if (
        parsed.scheme != "https"
        or not parsed.hostname
        or parsed.username
        or parsed.password
        or parsed.fragment
    ):
        raise ServiceError(
            422, "Use an HTTPS MCP URL without embedded credentials or fragment."
        )
    if "\r" in payload.token or "\n" in payload.token:
        raise ServiceError(422, "The bearer token must be a single line.")
    if session.exec(
        select(ChatCall.id).where(
            ChatCall.server == connection_id,
            ChatCall.status.in_(["pending", "running"]),
        )
    ).first():
        raise ServiceError(
            409, "Resolve this connection's pending actions before editing it."
        )
    for flow in session.exec(
        select(McpOAuthFlow).where(
            McpOAuthFlow.connection_id == connection_id, McpOAuthFlow.status.in_(ACTIVE)
        )
    ).all():
        expire(flow)
        if flow.status in ACTIVE:
            raise ServiceError(
                409,
                "Cancel the pending OAuth authorization before editing this connection.",
            )
        session.add(flow)
    value = session.get(McpConnection, connection_id)
    if value is None and len(session.exec(select(McpConnection.id)).all()) >= 10:
        raise ServiceError(422, "At most ten saved MCP connections are supported.")
    previous = servers().get(connection_id, {})
    old_url = value.url if value else previous.get("url")
    has_credentials = (
        bool(
            value.oauth_data
            or value.secret
            or value.inherit_auth
            and value.url == previous.get("url")
            and (
                previous.get("oauth_file")
                or previous.get("token_env")
                or previous.get("headers")
            )
        )
        if value
        else bool(
            previous.get("oauth_file")
            or previous.get("token_env")
            or previous.get("headers")
        )
    )
    if (
        old_url
        and old_url != payload.url.strip()
        and has_credentials
        and not payload.token
        and not payload.clear_token
    ):
        raise ServiceError(
            422,
            "Changing the URL requires a new token or explicitly clearing the saved credentials.",
        )
    value = value or McpConnection(
        id=connection_id, label=payload.label.strip(), url=payload.url.strip()
    )
    value.label, value.url, value.transport, value.enabled = (
        payload.label.strip(),
        payload.url.strip(),
        payload.transport,
        payload.enabled,
    )
    if payload.clear_token:
        value.secret = ""
        value.oauth_data = ""
        value.inherit_auth = False
    if payload.token:
        value.secret = cipher(settings).encrypt(payload.token.encode()).decode()
        value.oauth_data = ""
        value.inherit_auth = False
    session.add(value)
    session.commit()
    gateway = request.app.state.chat_mcp
    gateway.catalog.clear()
    gateway.reads.clear()
    gateway.epoch += 1
    return {"id": value.id, "saved": True}
