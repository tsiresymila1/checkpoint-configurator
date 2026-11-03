"""Private OAuth token storage for an administrator-provisioned MCP connection."""

import json
import os
import tempfile
import time
from pathlib import Path

from mcp.shared.auth import OAuthClientInformationFull, OAuthToken


class FileTokenStorage:
    def __init__(self, path):
        self.path = Path(path)

    def read(self):
        return (
            json.loads(self.path.read_text(encoding="utf-8"))
            if self.path.exists()
            else {}
        )

    def expiry(self):
        value = self.read().get("tokens", {}).get("expires_at")
        return value / 1000 if value and value > 1e11 else value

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
