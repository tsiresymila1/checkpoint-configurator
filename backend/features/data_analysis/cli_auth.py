"""Coding-agent CLI connections on a server: the imported login file and the folder it lives in.

A developer logs in to the CLI on their own machine (`codex login`, `claude auth login`) and
imports the login file here once. It is stored encrypted, like an API key, and never returned.
Each connection gets its own home folder holding that file, because the CLI renews its tokens by
rewriting it; the renewed file is saved back after every run.
"""

import json
import os
from pathlib import Path

from backend.core.errors import ServiceError

PROVIDERS = {"cli_claude": "claude", "cli_codex": "codex"}
LABELS = {"claude": "Claude Code", "codex": "Codex"}
AUTH_FILE = {"claude": ".credentials.json", "codex": "auth.json"}
HOME_VARIABLE = {"claude": "CLAUDE_CONFIG_DIR", "codex": "CODEX_HOME"}
SOURCE = {"claude": "~/.claude/.credentials.json", "codex": "~/.codex/auth.json"}
MAX_AUTH_BYTES = 64 * 1024

# Seen by the admin as suggestions; any model name the CLI accepts can be typed.
SUGGESTED_MODELS = {
    "claude": ["sonnet", "opus", "haiku"],
    "codex": ["gpt-6-luna", "gpt-5.6-terra", "gpt-5.6-luna"],
}

# What a CLI child process may inherit: nothing from the server's own secrets (API keys, cookies
# secret, database URL...), only what it needs to start and reach the network.
PASS_THROUGH = (
    "PATH",
    "LANG",
    "LC_ALL",
    "TZ",
    "TMPDIR",
    "TEMP",
    "TMP",
    "SYSTEMROOT",
    "COMSPEC",
    "PATHEXT",
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "NO_PROXY",
    "SSL_CERT_FILE",
    "SSL_CERT_DIR",
    "NODE_EXTRA_CA_CERTS",
)


def provider_of(kind: str) -> str:
    return PROVIDERS[kind]


def check_auth_file(provider: str, text: str) -> str:
    """The login file as compact JSON, or a 422 saying which file is expected. Nothing from the
    file is ever put in the message."""
    wrong = ServiceError(
        422,
        f"This is not a {LABELS[provider]} login file. Import {SOURCE[provider]} "
        "from a machine where you are signed in.",
    )
    if len(text.encode()) > MAX_AUTH_BYTES:
        raise wrong
    try:
        data = json.loads(text)
    except ValueError:
        raise wrong from None
    if not isinstance(data, dict):
        raise wrong

    def filled(value) -> bool:
        return isinstance(value, str) and bool(value.strip())

    if provider == "claude":
        login = data.get("claudeAiOauth")
        shaped = (
            isinstance(login, dict)
            and isinstance(login.get("accessToken"), str)
            and isinstance(login.get("refreshToken"), str)
        )
        ok = shaped and filled(login["accessToken"]) and filled(login["refreshToken"])
    else:
        tokens = data.get("tokens")
        key = data.get("OPENAI_API_KEY")
        shaped = (
            isinstance(tokens, dict)
            and isinstance(tokens.get("access_token"), str)
            and isinstance(tokens.get("refresh_token"), str)
        ) or filled(key)
        ok = (
            isinstance(tokens, dict)
            and filled(tokens.get("access_token"))
            and filled(tokens.get("refresh_token"))
        ) or filled(key)
    if not shaped:
        raise wrong
    if not ok:
        # A CLI that cannot renew its login rewrites the file with empty tokens.
        raise ServiceError(
            422,
            f"This {LABELS[provider]} login file has no tokens: its login expired or was "
            f"signed out. Sign in again on the machine and import the new file.",
        )
    return json.dumps(data, separators=(",", ":"))


EXPIRED = (
    "The login of this connection has expired or was signed out. "
    "An administrator must import a new login file."
)


def usable(provider: str, text: str) -> bool:
    """Whether a stored login still has its tokens."""
    try:
        check_auth_file(provider, text)
    except ServiceError:
        return False
    return True


def home_of(data_dir: Path, connection_id: str) -> Path:
    return data_dir / "cli-homes" / connection_id


def write_auth(home: Path, provider: str, text: str) -> None:
    home.mkdir(parents=True, exist_ok=True, mode=0o700)
    path = home / AUTH_FILE[provider]
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8") as file:
        file.write(text)


def read_auth(home: Path, provider: str) -> str | None:
    path = home / AUTH_FILE[provider]
    try:
        return path.read_text(encoding="utf-8")
    except OSError:
        return None


def cli_env(provider: str, home: Path) -> dict[str, str]:
    env = {k: os.environ[k] for k in PASS_THROUGH if k in os.environ}
    env.update(
        HOME=str(home),
        USERPROFILE=str(home),
        APPDATA=str(home),
        LOCALAPPDATA=str(home),
        XDG_CONFIG_HOME=str(home),
        XDG_CACHE_HOME=str(home / "cache"),
        **{HOME_VARIABLE[provider]: str(home)},
    )
    return env
