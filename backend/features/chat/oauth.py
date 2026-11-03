"""Private OAuth token storage for an administrator-provisioned MCP connection."""

import json
import os
import tempfile
import time
from pathlib import Path

from mcp.shared.auth import OAuthClientInformationFull, OAuthToken


class TokenDataStorage:
    def expiry(self):
        value = self.read().get("tokens", {}).get("expires_at")
        return value / 1000 if value and value > 1e11 else value

    async def get_tokens(self):
        data = self.read().get("tokens")
        if not data:
            return None
        if self.expiry():
            data["expires_in"] = max(0, int(self.expiry() - time.time()))
        return OAuthToken.model_validate(data)

    async def set_tokens(self, tokens):
        data = tokens.model_dump(mode="json", exclude_none=True)
        # OAuth refresh responses can omit an unchanged refresh token.
        if not data.get("refresh_token"):
            previous = self.read().get("tokens", {}).get("refresh_token")
            if previous:
                data["refresh_token"] = previous
        if tokens.expires_in is not None:
            data["expires_at"] = time.time() + tokens.expires_in
        self.write("tokens", data)

    async def get_client_info(self):
        data = self.read().get("client")
        return OAuthClientInformationFull.model_validate(data) if data else None

    async def set_client_info(self, client_info):
        self.write("client", client_info.model_dump(mode="json", exclude_none=True))


class FileTokenStorage(TokenDataStorage):
    def __init__(self, path):
        self.path = Path(path)

    def read(self):
        return (
            json.loads(self.path.read_text(encoding="utf-8"))
            if self.path.exists()
            else {}
        )

    def write(self, key, value):
        data = {**self.read(), key: value}
        self.path.parent.mkdir(parents=True, exist_ok=True)
        descriptor, temporary = tempfile.mkstemp(
            dir=self.path.parent, prefix=self.path.name, suffix=".tmp"
        )
        try:
            with os.fdopen(descriptor, "w", encoding="utf-8") as file:
                file.write(json.dumps(data))
            os.replace(temporary, self.path)
        finally:
            Path(temporary).unlink(missing_ok=True)


class MemoryTokenStorage(TokenDataStorage):
    def __init__(self, data=None):
        self.data = data or {}

    def read(self):
        return json.loads(json.dumps(self.data))

    def write(self, key, value):
        self.data = {**self.data, key: value}


class DatabaseTokenStorage(TokenDataStorage):
    def __init__(self, engine, settings, connection_id, url):
        self.engine, self.settings, self.connection_id, self.url = (
            engine,
            settings,
            connection_id,
            url,
        )
        self.snapshot = None

    def read(self):
        from sqlmodel import Session

        from backend.core.errors import ServiceError
        from backend.features.chat.connections import cipher
        from backend.features.chat.models import McpConnection

        with Session(self.engine) as session:
            value = session.get(McpConnection, self.connection_id)
            if not value or value.url != self.url or not value.oauth_data:
                raise ServiceError(503, "OAuth connection changed. Reconnect this MCP.")
            if self.snapshot is not None and self.snapshot != value.oauth_data:
                raise ServiceError(
                    409,
                    "OAuth credentials changed. Retry using the updated connection.",
                )
            self.snapshot = value.oauth_data
            return json.loads(
                cipher(self.settings).decrypt(value.oauth_data.encode()).decode()
            )

    def write(self, key, value):
        from sqlalchemy import update
        from sqlmodel import Session

        from backend.core.errors import ServiceError
        from backend.features.chat.connections import cipher
        from backend.features.chat.models import McpConnection

        with Session(self.engine) as session:
            stored = session.get(McpConnection, self.connection_id)
            if not stored or stored.url != self.url or not stored.oauth_data:
                raise ServiceError(503, "OAuth connection changed. Reconnect this MCP.")
            if self.snapshot is not None and self.snapshot != stored.oauth_data:
                raise ServiceError(
                    409,
                    "OAuth credentials changed. Retry using the updated connection.",
                )
            previous = stored.oauth_data
            data = json.loads(
                cipher(self.settings).decrypt(stored.oauth_data.encode()).decode()
            )
            encrypted = (
                cipher(self.settings)
                .encrypt(json.dumps({**data, key: value}).encode())
                .decode()
            )
            result = session.execute(
                update(McpConnection)
                .where(
                    McpConnection.id == self.connection_id,
                    McpConnection.oauth_data == previous,
                    McpConnection.url == self.url,
                )
                .values(oauth_data=encrypted)
                .execution_options(synchronize_session=False)
            )
            if result.rowcount != 1:
                session.rollback()
                raise ServiceError(
                    409,
                    "OAuth credentials changed. Retry using the updated connection.",
                )
            session.commit()
            self.snapshot = encrypted
