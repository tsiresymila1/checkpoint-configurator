"""Server-side MCP discovery and invocation; credentials never go to the browser/model."""

import asyncio
import hashlib
import json
import os
import re
import time
from contextlib import asynccontextmanager
from datetime import timedelta
from urllib.parse import urlsplit

import httpx
from jsonschema import Draft202012Validator, SchemaError, ValidationError
from mcp import ClientSession
from mcp.client.auth import OAuthClientProvider
from mcp.client.auth.utils import (
    build_oauth_authorization_server_metadata_discovery_urls,
)
from mcp.client.sse import sse_client
from mcp.client.streamable_http import streamable_http_client
from mcp.shared.auth import (
    OAuthClientMetadata,
    OAuthMetadata,
    ProtectedResourceMetadata,
)
from mcp.types import (
    CallToolRequest,
    CallToolRequestParams,
    CallToolResult,
    ClientRequest,
)
from sqlmodel import Session, select

from backend.core.errors import ServiceError
from backend.features.chat.connections import cipher
from backend.features.chat.models import McpConnection
from backend.features.chat.oauth import DatabaseTokenStorage, FileTokenStorage


def servers(engine=None, settings=None):
    values = json.loads(os.getenv("CHAT_MCP_SERVERS", "[]"))
    if (
        not isinstance(values, list)
        or len(values) > 10
        or any(not isinstance(v, dict) for v in values)
    ):
        raise ServiceError(503, "Invalid MCP server configuration.")
    if os.getenv("ZOHO_MCP_URL") and not any(v.get("id") == "zoho" for v in values):
        values = [
            {
                "id": "zoho",
                "label": "Zoho",
                "url": os.environ["ZOHO_MCP_URL"],
                "token_env": "ZOHO_MCP_TOKEN",
                "oauth_file": os.getenv("ZOHO_MCP_OAUTH_FILE"),
            },
            *values,
        ]
    if not isinstance(values, list) or len(values) > 10:
        raise ServiceError(503, "Invalid MCP server configuration.")
    result = {}
    for value in values:
        key = value.get("id", "")
        url = urlsplit(value.get("url", ""))
        if (
            not re.fullmatch(r"[a-z][a-z0-9_]{0,30}", key)
            or key in result
            or url.scheme != "https"
            or not url.hostname
        ):
            raise ServiceError(
                503, "MCP connections require unique IDs and HTTPS URLs."
            )
        result[key] = {**value, "label": value.get("label", key)}
    if engine is not None:
        with Session(engine) as session:
            for value in session.exec(select(McpConnection)).all():
                if not value.enabled:
                    result.pop(value.id, None)
                    continue
                original = result.get(value.id, {})
                auth = (
                    {
                        k: original[k]
                        for k in ("oauth_file", "token_env", "headers")
                        if k in original
                    }
                    if original.get("url") == value.url
                    and not value.secret
                    and value.inherit_auth
                    and not value.oauth_data
                    else {}
                )
                headers = (
                    {
                        "Authorization": "Bearer "
                        + cipher(settings).decrypt(value.secret.encode()).decode()
                    }
                    if value.secret
                    else auth.get("headers", {})
                )
                result[value.id] = {
                    "id": value.id,
                    "label": value.label,
                    "url": value.url,
                    "transport": value.transport,
                    **auth,
                    "headers": headers,
                }
                if value.oauth_data and not value.secret:
                    result[value.id]["oauth_connection"] = value.id
    return result


class McpGateway:
    def __init__(self, engine=None, settings=None):
        self.engine, self.settings = engine, settings
        self.catalog = {}
        self.reads = {}
        self.lock = asyncio.Lock()
        self.epoch = 0

    def servers(self):
        return servers(self.engine, self.settings)

    @asynccontextmanager
    async def session(self, config):
        headers = config.get("headers", {})
        auth = None
        if os.getenv(config.get("token_env", "")):
            headers = {
                **headers,
                "Authorization": "Bearer " + os.getenv(config["token_env"], ""),
            }
        elif config.get("oauth_file") or config.get("oauth_connection"):
            storage = (
                DatabaseTokenStorage(
                    self.engine,
                    self.settings,
                    config["oauth_connection"],
                    config["url"],
                )
                if config.get("oauth_connection")
                else FileTokenStorage(config["oauth_file"])
            )
            info = await storage.get_client_info()

            async def reconnect(*args):
                raise ServiceError(
                    503,
                    "The MCP OAuth connection needs to be reconnected by an administrator.",
                )

            metadata = OAuthClientMetadata.model_validate(
                info.model_dump()
                if info
                else {"redirect_uris": ["http://localhost:3334/callback"]}
            )
            auth = OAuthClientProvider(
                config["url"],
                client_metadata=metadata,
                storage=storage,
                redirect_handler=reconnect,
                callback_handler=reconnect,
            )
            resource_metadata = storage.read().get("resource_metadata")
            if resource_metadata:
                auth.context.protected_resource_metadata = (
                    ProtectedResourceMetadata.model_validate(resource_metadata)
                )
            # mcp-remote stores expiry in milliseconds; the SDK does not restore token expiry itself.
            expiry = storage.expiry()
            auth.context.token_expiry_time = expiry
            if expiry and expiry <= time.time() and info and info.issuer:
                issuer = str(info.issuer).rstrip("/")
                async with httpx.AsyncClient(
                    timeout=20, follow_redirects=False
                ) as discovery:
                    for url in build_oauth_authorization_server_metadata_discovery_urls(
                        issuer, config["url"]
                    ):
                        response = await discovery.get(url)
                        if response.status_code == 404:
                            continue
                        response.raise_for_status()
                        discovered = OAuthMetadata.model_validate(response.json())
                        break
                    else:
                        raise ServiceError(
                            503,
                            "The OAuth issuer metadata is unavailable. Reconnect this MCP.",
                        )
                if str(discovered.issuer).rstrip("/") != issuer:
                    raise ServiceError(
                        503,
                        "The OAuth issuer metadata does not match the stored connection.",
                    )
                auth.context.oauth_metadata = discovered
                auth.context.auth_server_url = issuer
        if config.get("transport") == "sse":
            async with (
                sse_client(
                    config["url"],
                    headers=headers,
                    auth=auth,
                    timeout=30,
                    sse_read_timeout=120,
                ) as streams,
                ClientSession(
                    *streams, read_timeout_seconds=timedelta(seconds=120)
                ) as session,
            ):
                await session.initialize()
                yield session
        else:
            async with (
                httpx.AsyncClient(
                    headers=headers,
                    auth=auth,
                    timeout=httpx.Timeout(120, connect=20),
                    follow_redirects=False,
                ) as client,
                streamable_http_client(
                    config["url"], http_client=client, terminate_on_close=False
                ) as streams,
                ClientSession(
                    streams[0],
                    streams[1],
                    read_timeout_seconds=timedelta(seconds=120),
                ) as session,
            ):
                await session.initialize()
                yield session

    def fingerprint(self, config):
        secret = os.getenv(config.get("token_env", ""), "")
        if config.get("oauth_connection"):
            secret += (
                DatabaseTokenStorage(
                    self.engine,
                    self.settings,
                    config["oauth_connection"],
                    config["url"],
                )
                .read()
                .get("tokens", {})
                .get("access_token", "")
            )
        if config.get("oauth_file"):
            secret += (
                FileTokenStorage(config["oauth_file"])
                .read()
                .get("tokens", {})
                .get("access_token", "")
            )
        return hashlib.sha256(
            (json.dumps(config, sort_keys=True) + secret).encode()
        ).hexdigest()

    async def tools(self, server, fresh=False):
        config = self.servers().get(server)
        if not config:
            raise ServiceError(404, "MCP connection not found.")
        key = self.fingerprint(config)
        async with self.lock:
            cached = self.catalog.get(key)
            if not fresh and cached and time.monotonic() - cached[0] < 600:
                return cached[1]
            try:
                async with self.session(config) as session:
                    tools, cursor = [], None
                    for _ in range(30):
                        result = await session.list_tools(cursor=cursor)
                        tools.extend(
                            t.model_dump(mode="json", by_alias=True, exclude_none=True)
                            for t in result.tools
                        )
                        cursor = result.nextCursor
                        if not cursor:
                            break
                    else:
                        raise ValueError("Catalog is too large")
                self.catalog = {
                    key: (time.monotonic(), tools),
                    **{
                        k: v
                        for k, v in self.catalog.items()
                        if k != key and time.monotonic() - v[0] < 600
                    },
                }
                return tools
            except Exception:  # noqa: BLE001 -- Do not expose credential-bearing transport errors.
                raise ServiceError(
                    502,
                    "MCP discovery failed. Check the server connection and credentials.",
                ) from None

    async def search(self, query, server=None):
        words = set(re.findall(r"\w+", query.lower()))
        choices = []
        for key, config in self.servers().items():
            if server and key != server:
                continue
            try:
                catalog = await self.tools(key)
            except ServiceError:
                if server:
                    raise
                continue
            for tool in catalog:
                name = tool["name"]
                text = (name + " " + tool.get("description", "")).lower()
                score = sum(4 if w in name.lower() else 1 for w in words if w in text)
                if score or not words:
                    choices.append(
                        (
                            score,
                            {
                                "server": key,
                                "connection": config["label"],
                                "name": name,
                                "description": tool.get("description", "")[:3000],
                                "inputSchema": tool.get("inputSchema", {}),
                                "readOnly": self.read_only(tool),
                            },
                        )
                    )
        return [t for _, t in sorted(choices, key=lambda v: (-v[0], v[1]["name"]))[:8]]

    @staticmethod
    def read_only(tool):
        hints = tool.get("annotations") or {}
        return (
            hints.get("readOnlyHint") is True
            and hints.get("destructiveHint") is not True
        )

    async def validate(self, server, name, arguments):
        tool = next((t for t in await self.tools(server) if t["name"] == name), None)
        if tool is None:
            raise ServiceError(422, "This tool is not exposed by the MCP server.")
        try:
            Draft202012Validator(tool.get("inputSchema", {})).validate(arguments)
        except (ValidationError, SchemaError):
            raise ServiceError(
                422,
                "Arguments do not match the MCP tool schema. Discover the tool schema first.",
            ) from None
        return tool

    async def call(
        self,
        user_id,
        server,
        name,
        arguments,
        fresh=False,
        read_only_required=False,
        max_chars=80000,
    ):
        tool = await self.validate(server, name, arguments)
        if read_only_required and not self.read_only(tool):
            raise ServiceError(
                403, "This integration only permits read-only MCP tools."
            )
        config = self.servers()[server]
        read = self.read_only(tool)
        key = (
            user_id,
            self.fingerprint(config),
            name,
            json.dumps(arguments, sort_keys=True),
        )
        now = time.monotonic()
        cached = self.reads.get(key)
        if read and not fresh and cached and now - cached[0] < 15:
            return cached[1], True
        if not read:
            self.epoch += 1
            self.reads.clear()  # The shared connection may have changed for every authorized user.
        epoch = self.epoch
        try:
            async with self.session(config) as session:
                # call_tool re-discovers output schemas per session; use our cached, validated catalog.
                response = await session.send_request(
                    ClientRequest(
                        CallToolRequest(
                            params=CallToolRequestParams(name=name, arguments=arguments)
                        )
                    ),
                    CallToolResult,
                )
            failed = (
                response.isError
                or (response.structuredContent or {}).get("status") == "failure"
            )
            result = {
                "isError": failed,
                "content": response.model_dump(
                    mode="json", by_alias=True, exclude_none=True
                ),
            }
            raw = json.dumps(result, ensure_ascii=False)
            if len(raw) > max_chars:
                result = {
                    "truncated": True,
                    "isError": failed,
                    "excerpt": raw[: max_chars - 2000],
                    "instruction": "Narrow the query or paginate to retrieve the remaining data.",
                }
            # Large payloads (file downloads) are never kept in the in-memory read cache.
            if read and not failed and epoch == self.epoch and len(raw) <= 400000:
                now = time.monotonic()
                self.reads = {k: v for k, v in self.reads.items() if now - v[0] < 15}
                if len(self.reads) >= 128:
                    self.reads.pop(next(iter(self.reads)))
                self.reads[key] = (now, result)
            return result, False
        except Exception:  # noqa: BLE001 -- A failed external write has an unknown outcome.
            raise ServiceError(
                502,
                "MCP execution failed. A write may have reached the external service; check its state before retrying.",
            ) from None
        finally:
            if not read:
                self.epoch += 1
                self.reads.clear()
