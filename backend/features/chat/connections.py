import os
import shutil
from urllib.parse import urlsplit

from cryptography.fernet import Fernet, InvalidToken
from sqlmodel import select

from backend.core.errors import ServiceError
from backend.features.chat.models import ChatProvider


def cipher(settings):
    path = settings.data_dir / "chat-encryption.key"
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(descriptor, "wb") as file:
            file.write(Fernet.generate_key())
    except FileExistsError:
        pass
    return Fernet(path.read_bytes())


def public_connection(connection):
    return {
        **connection.model_dump(exclude={"secret"}),
        "has_key": bool(connection.secret),
    }


CLI_KINDS = {"cli_claude": "claude", "cli_codex": "codex"}


def enabled_models(session, user, include_cli=True):
    """Models this account can pick. A coding-agent CLI connection (Claude Code, Codex) serves the
    chat and the data analysis; `include_cli=False` leaves it out where only an API model works."""
    default = (
        os.getenv("CHAT_DEFAULT_MODEL") or os.getenv("OPENAI_MODEL") or ""
    ).strip()
    env_models = list(
        dict.fromkeys(
            [
                *([default] if default else []),
                *[
                    m.strip()
                    for m in os.getenv("CHAT_MODELS", "").split(",")
                    if m.strip()
                ],
            ]
        )
    )
    options = [
        {
            "value": m,
            "label": "OpenAI · " + m,
            "ready": bool(os.getenv("OPENAI_API_KEY")),
            "kind": "openai_responses",
            "default": m == default,
            "connection_id": "environment",
            "connection_name": "OpenAI",
            "model_name": m,
            "connection_default": m == default,
        }
        for m in env_models
        if os.getenv("OPENAI_API_KEY", "").strip()
    ]
    providers = session.exec(
        select(ChatProvider).where(ChatProvider.enabled == True)
    ).all()
    for value in providers:
        if value.kind in CLI_KINDS and not include_cli:
            continue
        if (
            user.role != "admin"
            and not value.shared
            and user.id not in value.allowed_users
        ):
            continue
        for model in value.models:
            options.append(
                {
                    "value": value.id + "::" + model,
                    "label": value.name + " · " + model,
                    "ready": bool(value.secret) or value.kind == "openai_chat",
                    "kind": value.kind,
                    "default": value.is_default and model == value.default_model,
                    "connection_id": value.id,
                    "connection_name": value.name,
                    "model_name": model,
                    "connection_default": model == value.default_model,
                }
            )
    if not options:
        return "", []
    ready = [m for m in options if m["ready"]]
    preferred = next(
        (m for m in reversed(ready) if m["default"]), ready[0] if ready else options[0]
    )
    return preferred["value"], options


def usable_model(session, user, asked=""):
    """The model asked for, or else the default of this account: an API model or a command line of the server."""
    default, options = enabled_models(session, user)
    ready = [m["value"] for m in options if m["ready"]]
    if not ready:
        raise ServiceError(503, "No AI model connection is available to your account.")
    model = asked or (default if default in ready else ready[0])
    if model not in ready:
        raise ServiceError(403, "This model connection is not available to your account.")
    return model


def one_shot_model(session, settings, user, asked=""):
    """The model of a single question (a plan, a typed request) and how to reach it. On a developer's own machine
    (ANALYSIS_DEV_CLI, never on a shared server) the Claude Code signed in there answers when nothing else can."""
    if local_cli() and not any(m["ready"] for m in enabled_models(session, user)[1]):
        return LOCAL_CLI, {"kind": "cli_claude", "model": "sonnet", "local": True}
    model = usable_model(session, user, asked)
    return model, resolve(session, settings, user, model)


LOCAL_CLI = "cli:claude"


def local_cli() -> bool:
    return os.getenv("ANALYSIS_DEV_CLI", "").lower() == "true" and bool(shutil.which("claude"))


def resolve(session, settings, user, model):
    _, options = enabled_models(session, user)
    if model not in {v["value"] for v in options}:
        raise ServiceError(
            403, "This model connection is not available to your account."
        )
    if "::" not in model:
        key = os.getenv("OPENAI_API_KEY", "")
        if not key:
            raise ServiceError(
                503,
                "Configure a model connection in Chat settings or add OPENAI_API_KEY on the server.",
            )
        return {
            "kind": "openai_responses",
            "model": model,
            "base_url": os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1"),
            "key": key,
        }
    identifier, name = model.split("::", 1)
    value = session.get(ChatProvider, identifier)
    if value.kind in CLI_KINDS:
        # The login file stays on the server: the CLI run reads it from its own home folder.
        if not value.secret:
            raise ServiceError(
                503, "This CLI connection has no login file. Import one in Connections."
            )
        return {
            "kind": value.kind,
            "model": name,
            "base_url": value.base_url,
            "key": "",
            "connection_id": value.id,
        }
    try:
        key = (
            cipher(settings).decrypt(value.secret.encode()).decode()
            if value.secret
            else ""
        )
    except (InvalidToken, ValueError):
        raise ServiceError(
            503, "The model key cannot be decrypted. An administrator must re-enter it."
        ) from None
    if not key and value.kind != "openai_chat":
        raise ServiceError(503, "This model connection needs an API key.")
    return {
        "kind": value.kind,
        "model": name,
        "base_url": value.base_url,
        "key": key or "local-no-key",
    }


def validate_url(value):
    url = urlsplit(value)
    if (
        url.scheme not in {"https", "http"}
        or not url.hostname
        or url.username
        or url.password
        or url.query
        or url.fragment
    ):
        raise ServiceError(
            422,
            "Use an HTTP(S) API base URL without embedded credentials, query or fragment.",
        )
    return value.rstrip("/")
