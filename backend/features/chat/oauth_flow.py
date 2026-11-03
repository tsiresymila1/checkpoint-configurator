"""Interactive MCP OAuth through the SDK; only the authorization URL reaches the browser."""

import asyncio
import hashlib
import json
import time
from urllib.parse import parse_qs, urlencode, urlsplit, urlunsplit

import httpx
from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse
from mcp.client.auth import OAuthClientProvider
from mcp.shared.auth import OAuthClientInformationFull, OAuthClientMetadata
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, update
from sqlmodel import Session, select

from backend.core.database import SessionDep, SettingsDep
from backend.core.errors import ServiceError
from backend.features.auth.dependencies import AdminDep
from backend.features.auth.models import AuthSession
from backend.features.chat.connections import cipher
from backend.features.chat.mcp_client import servers
from backend.features.chat.models import ChatCall, McpConnection, McpOAuthFlow
from backend.features.chat.oauth import (
    DatabaseTokenStorage,
    FileTokenStorage,
    MemoryTokenStorage,
)
from backend.features.users.models import User

router = APIRouter(prefix="/chat", tags=["chat"])
ACTIVE = {"starting", "authorizing", "exchanging"}


def unpack(settings, value):
    return (
        json.loads(cipher(settings).decrypt(value.encode()).decode()) if value else {}
    )


def pack(settings, value):
    return cipher(settings).encrypt(json.dumps(value).encode()).decode()


def expire(flow):
    if flow.status in ACTIVE and (
        flow.expires_at < time.time() or flow.updated_at < time.time() - 45
    ):
        flow.status, flow.secret, flow.message = (
            "error",
            "",
            "Authorization expired or the server restarted. Connect again.",
        )


def public(flow, settings):
    return {
        "id": flow.id,
        "status": flow.status,
        "message": flow.message,
        "authorization_url": unpack(settings, flow.secret).get("authorization_url")
        if flow.status == "authorizing"
        else None,
    }


def require_idle(session, connection_id):
    if session.exec(
        select(ChatCall.id).where(
            ChatCall.server == connection_id,
            ChatCall.status.in_(["pending", "running"]),
        )
    ).first():
        raise ServiceError(
            409, "Resolve this MCP's pending actions before reconnecting it."
        )


async def heartbeat(engine, flow_id):
    while True:
        with Session(engine) as session:
            flow = session.get(McpOAuthFlow, flow_id)
            if not flow or flow.status not in ACTIVE or flow.expires_at < time.time():
                return
            flow.updated_at = time.time()
            session.add(flow)
            session.commit()
        await asyncio.sleep(2)


async def authorize(engine, settings, flow_id, config, options, gateway):
    pulse = asyncio.create_task(heartbeat(engine, flow_id))
    try:
        async with asyncio.timeout(600):
            with Session(engine) as session:
                flow = session.get(McpOAuthFlow, flow_id)
                redirect_uri = flow.redirect_uri
            storage = MemoryTokenStorage()
            if options.client_id:
                await storage.set_client_info(
                    OAuthClientInformationFull(
                        client_id=options.client_id,
                        client_secret=options.client_secret or None,
                        redirect_uris=[redirect_uri],
                        token_endpoint_auth_method="client_secret_post"
                        if options.client_secret
                        else "none",
                    )
                )
            else:
                previous = (
                    DatabaseTokenStorage(
                        engine, settings, config["oauth_connection"], config["url"]
                    ).read()
                    if config.get("oauth_connection")
                    else FileTokenStorage(config["oauth_file"]).read()
                    if config.get("oauth_file")
                    else {}
                )
                info = previous.get("client", {})
                if redirect_uri in info.get("redirect_uris", []):
                    await storage.set_client_info(
                        OAuthClientInformationFull.model_validate(info)
                    )

            async def redirect(url):
                parsed = urlsplit(url)
                if (
                    parsed.scheme != "https"
                    or parsed.username
                    or parsed.password
                    or parsed.fragment
                ):
                    raise ServiceError(
                        502,
                        "The OAuth service must provide an HTTPS authorization URL.",
                    )
                state = parse_qs(urlsplit(url).query).get("state", [""])[0]
                if not state:
                    raise ServiceError(
                        502, "The OAuth provider did not supply an authorization state."
                    )
                issuer = (
                    str(auth.context.oauth_metadata.issuer)
                    if auth.context.oauth_metadata
                    else None
                )
                if auth.context.client_info and issuer:
                    auth.context.client_info.issuer = issuer
                    if options.client_secret:
                        methods = (
                            auth.context.oauth_metadata.token_endpoint_auth_methods_supported
                            or ["client_secret_basic"]
                        )
                        auth.context.client_info.token_endpoint_auth_method = (
                            "client_secret_post"
                            if "client_secret_post" in methods
                            else "client_secret_basic"
                        )
                    await storage.set_client_info(auth.context.client_info)
                if options.scope:
                    parts = urlsplit(url)
                    query = parse_qs(parts.query)
                    query["scope"] = [options.scope]
                    url = urlunsplit(parts._replace(query=urlencode(query, doseq=True)))
                    auth.context.client_metadata.scope = options.scope
                    if auth.context.client_info:
                        auth.context.client_info.scope = options.scope
                        await storage.set_client_info(auth.context.client_info)
                with Session(engine) as session:
                    current = session.get(McpOAuthFlow, flow_id)
                    if not current or current.status != "starting":
                        raise ServiceError(409, "Authorization was cancelled.")
                    current.state_hash = hashlib.sha256(state.encode()).hexdigest()
                    current.secret = pack(
                        settings, {"authorization_url": url, "issuer": issuer}
                    )
                    current.status, current.updated_at = "authorizing", time.time()
                    session.add(current)
                    session.commit()

            async def callback():
                while True:
                    with Session(engine) as session:
                        current = session.get(McpOAuthFlow, flow_id)
                        if (
                            not current
                            or current.status not in ACTIVE
                            or current.expires_at < time.time()
                        ):
                            raise ServiceError(
                                409, "Authorization was cancelled or expired."
                            )
                        if current.status == "exchanging":
                            data = unpack(settings, current.secret)
                            current.secret = ""
                            session.add(current)
                            session.commit()
                            return data["code"], data["state"]
                    await asyncio.sleep(0.5)

            auth = OAuthClientProvider(
                config["url"],
                client_metadata=OAuthClientMetadata(
                    client_name="CPG Studio",
                    redirect_uris=[redirect_uri],
                    grant_types=["authorization_code", "refresh_token"],
                    response_types=["code"],
                    token_endpoint_auth_method="none",
                    scope=options.scope or None,
                ),
                storage=storage,
                redirect_handler=redirect,
                callback_handler=callback,
            )
            auth.context.protocol_version = "2025-06-18"

            async def secure_request(request):
                if (
                    request.url.scheme != "https"
                    or request.url.username
                    or request.url.password
                ):
                    raise ServiceError(
                        502, "OAuth discovery and token endpoints must use HTTPS."
                    )

            async with httpx.AsyncClient(
                auth=auth,
                timeout=30,
                follow_redirects=False,
                event_hooks={"request": [secure_request]},
            ) as client:
                method = "GET" if config.get("transport") == "sse" else "POST"
                payload = (
                    {}
                    if method == "GET"
                    else {
                        "json": {
                            "jsonrpc": "2.0",
                            "id": 1,
                            "method": "initialize",
                            "params": {
                                "protocolVersion": "2025-06-18",
                                "capabilities": {},
                                "clientInfo": {"name": "CPG Studio", "version": "1"},
                            },
                        }
                    }
                )
                async with client.stream(
                    method,
                    config["url"],
                    headers={
                        "Accept": "application/json, text/event-stream",
                        "MCP-Protocol-Version": "2025-06-18",
                    },
                    **payload,
                ) as response:
                    if response.status_code >= 400:
                        raise ServiceError(
                            502,
                            "The MCP rejected the authorized connection. Check its OAuth permissions.",
                        )
            if not (await storage.get_tokens()):
                raise ServiceError(
                    422,
                    "This server did not request OAuth. It may be public or require a Bearer token.",
                )
            if auth.context.protected_resource_metadata:
                storage.write(
                    "resource_metadata",
                    auth.context.protected_resource_metadata.model_dump(
                        mode="json", exclude_none=True
                    ),
                )
            with Session(engine) as session:
                current = session.get(McpOAuthFlow, flow_id)
                if (
                    not current
                    or current.status != "exchanging"
                    or current.expires_at < time.time()
                ):
                    raise ServiceError(409, "Authorization was cancelled or expired.")
                user = session.get(User, current.owner_id)
                login = session.get(AuthSession, current.session_digest)
                if (
                    not user
                    or not user.is_active
                    or user.role != "admin"
                    or not login
                    or login.expires_at < time.time()
                ):
                    raise ServiceError(
                        403,
                        "The administrator session expired. Sign in and connect again.",
                    )
                require_idle(session, current.connection_id)
                value = session.get(McpConnection, current.connection_id)
                if value and (value.url != current.server_url or not value.enabled):
                    raise ServiceError(
                        409, "The MCP configuration changed. Connect again."
                    )
                value = value or McpConnection(
                    id=current.connection_id,
                    label=config["label"],
                    url=current.server_url,
                    transport=config.get("transport", "http"),
                )
                value.oauth_data = pack(settings, storage.data)
                value.secret, value.inherit_auth = "", False
                current.status, current.secret, current.message = (
                    "connected",
                    "",
                    "MCP connected.",
                )
                current.updated_at = time.time()
                session.add(value)
                session.add(current)
                session.commit()
            gateway.catalog.clear()
            gateway.reads.clear()
            gateway.epoch += 1
    except (Exception, asyncio.CancelledError) as exc:
        with Session(engine) as session:
            current = session.get(McpOAuthFlow, flow_id)
            if current and current.status in ACTIVE:
                current.status, current.secret = "error", ""
                current.message = (
                    exc.detail
                    if isinstance(exc, ServiceError)
                    else "OAuth connection failed or timed out. Retry; this service may require a registered OAuth client."
                )
                current.updated_at = time.time()
                session.add(current)
                session.commit()
        if isinstance(exc, asyncio.CancelledError):
            raise
    finally:
        pulse.cancel()
        await asyncio.gather(pulse, return_exceptions=True)


class OAuthOptions(BaseModel):
    model_config = ConfigDict(extra="forbid")
    client_id: str = Field(default="", max_length=500)
    client_secret: str = Field(default="", max_length=8000)
    scope: str = Field(default="", max_length=2000)


@router.post("/mcp-connections/{connection_id}/oauth")
async def start(
    connection_id: str,
    payload: OAuthOptions,
    request: Request,
    user: AdminDep,
    session: SessionDep,
    settings: SettingsDep,
):
    payload.client_id, payload.scope = payload.client_id.strip(), payload.scope.strip()
    if payload.client_secret and not payload.client_id:
        raise ServiceError(
            422, "Provide the registered OAuth client ID with its secret."
        )
    session.exec(
        delete(McpOAuthFlow).where(McpOAuthFlow.expires_at < time.time() - 86400)
    )
    config = servers(session.bind, settings).get(connection_id)
    if not config:
        raise ServiceError(404, "Save and enable this MCP before connecting it.")
    require_idle(session, connection_id)
    origin = request.headers.get("origin", "").rstrip("/") or str(
        request.base_url
    ).rstrip("/")
    parsed = urlsplit(origin)
    if (
        origin not in settings.allowed_origins
        or parsed.scheme != "https"
        and not (
            parsed.scheme == "http"
            and parsed.hostname in {"localhost", "127.0.0.1", "::1"}
        )
    ):
        raise ServiceError(
            422,
            "Configure the application's exact public HTTPS origin in ALLOWED_ORIGINS (HTTP is allowed on localhost).",
        )
    redirect_uri = origin + "/api/chat/mcp-oauth/callback"
    for old in session.exec(
        select(McpOAuthFlow).where(
            McpOAuthFlow.connection_id == connection_id, McpOAuthFlow.status.in_(ACTIVE)
        )
    ).all():
        expire(old)
        session.add(old)
        if old.status in ACTIVE:
            if (
                old.owner_id == user.id
                and old.session_digest == session.info["session_digest"]
            ):
                session.commit()
                return public(old, settings)
            raise ServiceError(
                409, "Another administrator is already connecting this MCP."
            )
    flow = McpOAuthFlow(
        connection_id=connection_id,
        owner_id=user.id,
        session_digest=session.info["session_digest"],
        server_url=config["url"],
        redirect_uri=redirect_uri,
        expires_at=time.time() + 600,
    )
    session.add(flow)
    session.commit()
    session.refresh(flow)
    task = asyncio.create_task(
        authorize(
            request.app.state.engine,
            settings,
            flow.id,
            config,
            payload,
            request.app.state.chat_mcp,
        )
    )
    request.app.state.mcp_oauth_tasks.add(task)
    task.add_done_callback(request.app.state.mcp_oauth_tasks.discard)
    return public(flow, settings)


@router.get("/mcp-oauth/flows/{flow_id}")
def status(flow_id: str, user: AdminDep, session: SessionDep, settings: SettingsDep):
    flow = session.get(McpOAuthFlow, flow_id)
    if (
        not flow
        or flow.owner_id != user.id
        or flow.session_digest != session.info["session_digest"]
    ):
        raise ServiceError(
            404, "Authorization not found in this administrator session."
        )
    expire(flow)
    session.add(flow)
    session.commit()
    return public(flow, settings)


@router.post("/mcp-oauth/flows/{flow_id}/cancel", status_code=204)
def cancel(flow_id: str, user: AdminDep, session: SessionDep):
    flow = session.get(McpOAuthFlow, flow_id)
    if (
        not flow
        or flow.owner_id != user.id
        or flow.session_digest != session.info["session_digest"]
    ):
        raise ServiceError(
            404, "Authorization not found in this administrator session."
        )
    if flow.status in ACTIVE:
        flow.status, flow.secret, flow.message = (
            "cancelled",
            "",
            "Authorization cancelled.",
        )
        session.add(flow)
        session.commit()


@router.get("/mcp-oauth/callback", name="mcp_oauth_callback")
def callback(
    state: str,
    request: Request,
    user: AdminDep,
    session: SessionDep,
    settings: SettingsDep,
    code: str = "",
    error: str = "",
    iss: str = "",
):
    flow = session.exec(
        select(McpOAuthFlow).where(
            McpOAuthFlow.state_hash == hashlib.sha256(state.encode()).hexdigest()
        )
    ).first()
    if (
        not flow
        or flow.owner_id != user.id
        or flow.session_digest != session.info["session_digest"]
    ):
        raise ServiceError(
            400,
            "Invalid OAuth state or administrator session. Return to Chat and connect again.",
        )
    expire(flow)
    if flow.status != "authorizing":
        session.add(flow)
        session.commit()
        raise ServiceError(
            409, "This authorization expired or was already used. Return to Chat."
        )
    data = unpack(settings, flow.secret)
    if iss and iss.rstrip("/") != (data.get("issuer") or "").rstrip("/"):
        raise ServiceError(
            400, "The OAuth issuer did not match the requested connection."
        )
    denied = bool(error) or not code
    result = session.execute(
        update(McpOAuthFlow)
        .where(McpOAuthFlow.id == flow.id, McpOAuthFlow.status == "authorizing")
        .values(
            status="error" if denied else "exchanging",
            secret="" if denied else pack(settings, {"code": code, "state": state}),
            message="Authorization was declined. Connect again when ready."
            if denied
            else "Completing authorization.",
            updated_at=time.time(),
        )
        .execution_options(synchronize_session=False)
    )
    if result.rowcount != 1:
        session.rollback()
        raise ServiceError(409, "This authorization was already used.")
    session.commit()
    # Remove one-time codes from the request scope before access logging where supported.
    request.scope["query_string"] = b""
    return HTMLResponse(
        "<!doctype html><html><head><meta name='referrer' content='no-referrer'><title>CPG Studio authorization</title><style>:root{color-scheme:light dark}body{font:16px system-ui;max-width:36rem;margin:15vh auto;padding:24px;line-height:1.6}a{color:inherit}</style></head><body><h1>CPG Studio</h1><p>"
        + (
            "Authorization was declined."
            if denied
            else "Authorization received. The connection is being verified."
        )
        + "</p><p>You can close this window and return to Chat.</p><a href='/chat'>Return to Chat</a></body></html>",
        headers={
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        },
    )
