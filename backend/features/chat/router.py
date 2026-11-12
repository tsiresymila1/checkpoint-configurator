import re
import shutil
import time
from datetime import UTC, datetime
from typing import Annotated, Literal

from cryptography.fernet import InvalidToken
from fastapi import APIRouter, Depends, Request, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete
from sqlmodel import select

from backend.core.database import SessionDep, SettingsDep
from backend.core.errors import ServiceError
from backend.features.auth.dependencies import AdminDep, UserDep
from backend.features.chat import service
from backend.features.chat.connections import (
    CLI_KINDS,
    cipher,
    enabled_models,
    public_connection,
    validate_url,
)
from backend.features.chat.files import MAX_FILE, inspect_file, public_attachment
from backend.features.chat.mcp_client import servers
from backend.features.chat.model_list import api_models
from backend.features.chat.models import (
    ChatAttachment,
    ChatCall,
    ChatMessage,
    ChatProvider,
    ChatThread,
)
from backend.features.chat.ui_actions import UiResult, acknowledge
from backend.features.data_analysis import cli_auth
from backend.features.data_analysis.cli_connection import cli_limits, list_cli_models
from backend.features.data_analysis.cli_usage import unavailable
from backend.features.users.models import User
from backend.features.users.schemas import UserRead


def chat_access(user: UserDep):
    if user.role != "admin" and "chat" not in user.tools:
        raise ServiceError(403, "Chat access is not assigned to this account.")
    return user


ChatUser = Annotated[UserRead, Depends(chat_access)]
router = APIRouter(prefix="/chat", tags=["chat"])


class NewThread(BaseModel):
    model: str | None = None
    workspace_id: str | None = None
    workspace_tool: (
        Literal["pallet", "warehouse", "configurator", "analysis"] | None
    ) = None


class RenameThread(BaseModel):
    title: str = Field(min_length=1, max_length=100)


class Turn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(default="", max_length=32000)
    attachments: list[str] = Field(default_factory=list, max_length=6)
    model: str | None = None
    fresh: bool = False


class Approval(BaseModel):
    model_config = ConfigDict(extra="forbid")
    call_id: str
    approved: bool


@router.post("/threads/{thread_id}/ui-actions/{call_id}")
def ui_result(
    thread_id: str, call_id: str, payload: UiResult, user: ChatUser, session: SessionDep
):
    return acknowledge(session, user.id, thread_id, call_id, payload)


@router.get("/config")
def config(user: ChatUser, session: SessionDep, settings: SettingsDep):
    default, options = enabled_models(session, user)
    return {
        "default_model": default,
        "models": [v["value"] for v in options],
        "model_options": options,
        "ai_ready": any(v["ready"] for v in options),
        "connections": [
            {"id": key, "label": v["label"]}
            for key, v in servers(session.bind, settings).items()
        ],
        "max_file_bytes": MAX_FILE,
        "read_cache_seconds": 15,
        "catalog_cache_seconds": 600,
    }


@router.get("/tools")
async def tools(
    request: Request, user: ChatUser, query: str = "", refresh: bool = False
):
    gateway = request.app.state.chat_mcp
    result = []
    for key, value in gateway.servers().items():
        try:
            catalog = await gateway.tools(key, fresh=refresh)
            filtered = [
                t
                for t in catalog
                if query.lower() in (t["name"] + " " + t.get("description", "")).lower()
            ]
            result.append(
                {
                    "id": key,
                    "label": value["label"],
                    "connected": True,
                    "count": len(catalog),
                    "tools": [
                        {
                            "name": t["name"],
                            "description": t.get("description", ""),
                            "readOnly": gateway.read_only(t),
                            "inputSchema": t.get("inputSchema", {}),
                        }
                        for t in filtered
                    ],
                }
            )
        except ServiceError as exc:
            result.append(
                {
                    "id": key,
                    "label": value["label"],
                    "connected": False,
                    "error": exc.detail,
                    "tools": [],
                    "count": 0,
                }
            )
    return result


@router.get("/threads")
def threads(
    user: ChatUser,
    session: SessionDep,
    before: float | None = None,
    q: str = "",
    workspace_id: str | None = None,
    workspace_tool: Literal["pallet", "warehouse", "configurator", "analysis"]
    | None = None,
):
    query = select(ChatThread).where(ChatThread.owner_id == user.id)
    if workspace_id:
        from backend.features.chat.workspace_tools import authorize

        authorize(session, user.id, workspace_id, workspace_tool)
        query = query.where(
            ChatThread.workspace_id == workspace_id,
            ChatThread.workspace_tool == workspace_tool,
        )
    else:
        query = query.where(ChatThread.workspace_id == None)
    if before is not None:
        query = query.where(ChatThread.updated_at < before)
    if q:
        query = query.where(ChatThread.title.contains(q[:100], autoescape=True))
    values = session.exec(query.order_by(ChatThread.updated_at.desc()).limit(51)).all()
    return {
        "items": [service.public_thread(t) for t in values[:50]],
        "next": values[49].updated_at if len(values) > 50 else None,
    }


@router.post("/threads", status_code=201)
def create_thread(payload: NewThread, user: ChatUser, session: SessionDep):
    if bool(payload.workspace_id) != bool(payload.workspace_tool):
        raise ServiceError(422, "A project and tool must be specified together.")
    if payload.workspace_id:
        from backend.features.chat.workspace_tools import authorize

        authorize(session, user.id, payload.workspace_id, payload.workspace_tool)
    default, options = enabled_models(session, user)
    if not options:
        raise ServiceError(503, "No model connection is configured for your account.")
    if payload.model and payload.model not in {v["value"] for v in options}:
        raise ServiceError(403, "This model is not available to your account.")
    thread = ChatThread(
        owner_id=user.id,
        model=payload.model or default,
        workspace_id=payload.workspace_id,
        workspace_tool=payload.workspace_tool,
    )
    session.add(thread)
    session.commit()
    session.refresh(thread)
    return service.public_thread(thread)


@router.get("/threads/{thread_id}")
def get_thread(thread_id: str, user: ChatUser, session: SessionDep):
    thread = service.require_thread(session, thread_id, user.id)
    messages = session.exec(
        select(ChatMessage)
        .where(ChatMessage.thread_id == thread_id)
        .order_by(ChatMessage.created_at)
    ).all()
    calls = session.exec(
        select(ChatCall)
        .where(ChatCall.thread_id == thread_id)
        .order_by(ChatCall.created_at)
    ).all()
    return {
        "thread": service.public_thread(thread),
        "messages": [m.model_dump() for m in messages],
        "calls": [service.public_call(c) for c in calls],
    }


@router.patch("/threads/{thread_id}")
def rename(thread_id: str, payload: RenameThread, user: ChatUser, session: SessionDep):
    thread = service.require_thread(session, thread_id, user.id)
    if not payload.title.strip():
        raise ServiceError(422, "A title is required.")
    thread.title = payload.title.strip()
    session.add(thread)
    session.commit()
    session.refresh(thread)
    return service.public_thread(thread)


@router.delete("/threads/{thread_id}", status_code=204)
async def remove_thread(
    thread_id: str, user: ChatUser, session: SessionDep, settings: SettingsDep
):
    thread = service.require_thread(session, thread_id, user.id)
    if thread.state == "running":
        raise ServiceError(409, "Stop the response before deleting the conversation.")
    messages = session.exec(
        select(ChatMessage).where(ChatMessage.thread_id == thread_id)
    ).all()
    ids = {f["id"] for m in messages for f in m.attachments}
    others = session.exec(
        select(ChatMessage)
        .join(ChatThread)
        .where(ChatThread.owner_id == user.id, ChatThread.id != thread_id)
    ).all()
    used = {f["id"] for m in others for f in m.attachments}
    orphans = [session.get(ChatAttachment, fid) for fid in ids - used]
    session.exec(delete(ChatCall).where(ChatCall.thread_id == thread_id))
    session.exec(delete(ChatMessage).where(ChatMessage.thread_id == thread_id))
    session.delete(thread)
    for file in orphans:
        if file:
            (settings.data_dir / "chat-files" / file.id).unlink(missing_ok=True)
            session.delete(file)
    session.commit()


@router.post("/attachments", status_code=201)
async def upload(
    file: UploadFile, user: ChatUser, session: SessionDep, settings: SettingsDep
):
    data = await file.read(MAX_FILE + 1)
    await file.close()
    if not data or len(data) > MAX_FILE:
        raise ServiceError(
            413, "Each file must contain data and be no larger than 10 MB."
        )
    session.rollback()
    if session.bind.dialect.name == "sqlite":
        session.connection().exec_driver_sql("BEGIN IMMEDIATE")
    total = session.exec(
        select(ChatAttachment.size).where(ChatAttachment.owner_id == user.id)
    ).all()
    if len(total) >= 500 or sum(total) + len(data) > 250 * 1024 * 1024:
        raise ServiceError(
            413,
            "Your chat attachments exceed 250 MB. Delete old conversations or files first.",
        )
    name = (
        re.sub(
            r"[\x00-\x1f]",
            "",
            (file.filename or "attachment").replace("\\", "/").split("/")[-1],
        )[:160]
        or "attachment"
    )
    mime, text = inspect_file(name, data)
    stored = ChatAttachment(
        owner_id=user.id, name=name, mime=mime, size=len(data), text=text
    )
    directory = settings.data_dir / "chat-files"
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / stored.id
    path.write_bytes(data)
    try:
        session.add(stored)
        session.commit()
        session.refresh(stored)
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    return public_attachment(stored)


@router.get("/attachments/{file_id}")
def download(
    file_id: str,
    user: ChatUser,
    session: SessionDep,
    settings: SettingsDep,
    inline: bool = False,
):
    file = session.get(ChatAttachment, file_id)
    if file is None or file.owner_id != user.id:
        raise ServiceError(404, "Attachment not found.")
    return FileResponse(
        settings.data_dir / "chat-files" / file.id,
        media_type=file.mime,
        filename=file.name,
        content_disposition_type="inline"
        if inline and file.mime.startswith("image/")
        else "attachment",
    )


@router.delete("/attachments/{file_id}", status_code=204)
def remove_attachment(
    file_id: str, user: ChatUser, session: SessionDep, settings: SettingsDep
):
    file = session.get(ChatAttachment, file_id)
    if not file or file.owner_id != user.id:
        raise ServiceError(404, "Attachment not found.")
    messages = session.exec(
        select(ChatMessage).join(ChatThread).where(ChatThread.owner_id == user.id)
    ).all()
    if any(any(f["id"] == file_id for f in m.attachments) for m in messages):
        raise ServiceError(
            409,
            "This file is used by a conversation. Delete that conversation instead.",
        )
    (settings.data_dir / "chat-files" / file.id).unlink(missing_ok=True)
    session.delete(file)
    session.commit()


@router.post("/threads/{thread_id}/messages")
def message(
    thread_id: str, payload: Turn, request: Request, user: ChatUser, session: SessionDep
):
    thread = service.require_thread(session, thread_id, user.id)
    model = payload.model or thread.model
    session.rollback()
    run_id, message_id = service.prepare(
        request.app.state.engine,
        request.app.state.settings,
        user.id,
        thread_id,
        payload.text,
        list(dict.fromkeys(payload.attachments)),
        model,
    )
    return StreamingResponse(
        service.generate(
            request,
            user.id,
            thread_id,
            run_id,
            message_id,
            payload.text,
            payload.attachments,
            payload.fresh,
        ),
        media_type="text/event-stream",
        headers={"X-Accel-Buffering": "no", "Cache-Control": "no-store"},
    )


@router.post("/threads/{thread_id}/stop", status_code=204)
def stop(thread_id: str, user: ChatUser, session: SessionDep):
    thread = service.require_thread(session, thread_id, user.id)
    if thread.state != "running":
        return
    thread.state, thread.run_id = "idle", None
    context = list(thread.context)
    answered = {
        v.get("call_id") for v in context if v.get("type") == "function_call_output"
    }
    for item in list(context):
        if item.get("type") == "function_call" and item.get("call_id") not in answered:
            context.append(
                {
                    "type": "function_call_output",
                    "call_id": item["call_id"],
                    "output": "Stopped by the user. Check Zoho before retrying a write.",
                }
            )
    thread.context = context
    for msg in session.exec(
        select(ChatMessage).where(
            ChatMessage.thread_id == thread_id, ChatMessage.status == "streaming"
        )
    ).all():
        msg.status = "interrupted"
        session.add(msg)
    for call in session.exec(
        select(ChatCall).where(
            ChatCall.thread_id == thread_id, ChatCall.status == "running"
        )
    ).all():
        call.status = "unknown"
        session.add(call)
    session.add(thread)
    session.commit()


@router.post("/threads/{thread_id}/approval")
def approve(
    thread_id: str,
    payload: Approval,
    request: Request,
    user: ChatUser,
    session: SessionDep,
):
    thread = service.require_thread(session, thread_id, user.id)
    model = thread.model
    session.rollback()
    approval = (payload.call_id, payload.approved)
    run_id, message_id = service.prepare(
        request.app.state.engine,
        request.app.state.settings,
        user.id,
        thread_id,
        "",
        [],
        model,
        approval,
    )
    return StreamingResponse(
        service.generate(
            request, user.id, thread_id, run_id, message_id, "", [], True, approval
        ),
        media_type="text/event-stream",
        headers={"X-Accel-Buffering": "no", "Cache-Control": "no-store"},
    )


class ProviderInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=80)
    kind: Literal[
        "openai_responses", "openai_chat", "anthropic", "cli_claude", "cli_codex"
    ]
    base_url: str = Field(default="", max_length=500)
    api_key: str = Field(default="", max_length=1000)
    # The content of a Claude Code / Codex login file, for the CLI kinds (instead of a URL and key).
    auth_file: str = Field(default="", max_length=cli_auth.MAX_AUTH_BYTES)
    clear_key: bool = False
    models: list[str] = Field(min_length=1, max_length=30)
    default_model: str
    is_default: bool = False
    enabled: bool = True
    shared: bool = False
    allowed_users: list[str] = Field(default_factory=list, max_length=500)


@router.get("/providers")
def list_providers(user: AdminDep, session: SessionDep):
    return [public_connection(c) for c in session.exec(select(ChatProvider)).all()]


def save_provider(payload, session, settings, existing=None):
    if not payload.name.strip() or any(
        not m.strip() or len(m) > 150 or "::" in m for m in payload.models
    ):
        raise ServiceError(422, "Provide a connection name and valid model names.")
    model_names = list(dict.fromkeys(m.strip() for m in payload.models))
    if payload.default_model not in model_names:
        raise ServiceError(
            422, "The default model must be in this connection's model list."
        )
    users = session.exec(
        select(User.id).where(User.id.in_(payload.allowed_users))
    ).all()
    if len(set(users)) != len(set(payload.allowed_users)):
        raise ServiceError(422, "An allowed account was not found.")
    cli = payload.kind in CLI_KINDS
    login = ""
    if cli:
        if payload.api_key.strip():
            raise ServiceError(
                422, "A CLI connection uses a login file, not an API key."
            )
        # A CLI has no endpoint: the placeholder keeps the column filled.
        url = "cli"
        if payload.auth_file.strip():
            login = cli_auth.check_auth_file(
                cli_auth.provider_of(payload.kind), payload.auth_file
            )
    else:
        if payload.auth_file.strip():
            raise ServiceError(422, "A login file only applies to a CLI connection.")
        url = validate_url(payload.base_url.strip())
    value = existing or ChatProvider(
        name=payload.name.strip(),
        kind=payload.kind,
        base_url=url,
        default_model=payload.default_model,
    )
    if (
        existing
        and (existing.base_url != url or (cli and existing.kind != payload.kind))
        and existing.secret
        and not payload.api_key
        and not login
        and not payload.clear_key
    ):
        raise ServiceError(
            422,
            "Import the login file again when changing the CLI; existing credentials cannot be forwarded to another one."
            if cli
            else "Re-enter the API key when changing the URL; existing credentials cannot be forwarded to another endpoint.",
        )
    if payload.is_default:
        for other in session.exec(
            select(ChatProvider).where(ChatProvider.is_default == True)
        ).all():
            other.is_default = False
            session.add(other)
    value.name, value.kind, value.base_url, value.models = (
        payload.name.strip(),
        payload.kind,
        url,
        model_names,
    )
    (
        value.default_model,
        value.is_default,
        value.enabled,
        value.shared,
        value.allowed_users,
    ) = (
        payload.default_model,
        payload.is_default,
        payload.enabled,
        payload.shared,
        list(set(payload.allowed_users)),
    )
    if payload.clear_key:
        value.secret = ""
    if payload.api_key:
        value.secret = cipher(settings).encrypt(payload.api_key.encode()).decode()
    if login:
        value.secret = cipher(settings).encrypt(login.encode()).decode()
    session.add(value)
    session.commit()
    session.refresh(value)
    usage_cache.pop(value.id, None)
    home = cli_auth.home_of(settings.data_dir, value.id)
    if login:
        cli_auth.write_auth(home, cli_auth.provider_of(payload.kind), login)
    elif not value.secret:
        shutil.rmtree(home, ignore_errors=True)
    return public_connection(value)


class ModelListInput(BaseModel):
    """What the connection form has so far; the saved connection fills in a key or login left empty."""

    model_config = ConfigDict(extra="forbid")
    kind: Literal[
        "openai_responses", "openai_chat", "anthropic", "cli_claude", "cli_codex"
    ]
    base_url: str = Field(default="", max_length=500)
    api_key: str = Field(default="", max_length=1000)
    auth_file: str = Field(default="", max_length=cli_auth.MAX_AUTH_BYTES)
    connection_id: str = Field(default="", max_length=64)


@router.post("/providers/models")
async def provider_models(
    payload: ModelListInput, user: AdminDep, session: SessionDep, settings: SettingsDep
):
    """The models an endpoint or a CLI login offers, so the admin picks instead of typing."""
    saved = (
        session.get(ChatProvider, payload.connection_id)
        if payload.connection_id
        else None
    )
    if payload.kind in CLI_KINDS:
        login = (
            cli_auth.check_auth_file(
                cli_auth.provider_of(payload.kind), payload.auth_file
            )
            if payload.auth_file.strip()
            else None
        )
        try:
            models, renewed = await list_cli_models(
                session, settings, payload.kind, login, saved
            )
        except ServiceError as problem:
            if problem.status_code != 502:
                raise
            suggested = cli_auth.SUGGESTED_MODELS[cli_auth.provider_of(payload.kind)]
            return {
                "models": [
                    {"value": m, "label": m, "default": i == 0}
                    for i, m in enumerate(suggested)
                ],
                "source": "suggested",
                "message": f"{problem.detail} Showing common names instead.",
                "auth_file": "",
            }
        return {
            "models": models,
            "source": "cli",
            "message": "",
            "auth_file": renewed or "",
        }
    url = validate_url(payload.base_url.strip())
    key = payload.api_key.strip()
    if not key and saved and saved.secret and saved.kind == payload.kind:
        if saved.base_url != url:
            raise ServiceError(
                422,
                "Re-enter the API key to list models from another URL; the saved key is not forwarded.",
            )
        try:
            key = cipher(settings).decrypt(saved.secret.encode()).decode()
        except (InvalidToken, ValueError):
            key = ""
    models = await api_models(payload.kind, url, key)
    return {"models": models, "source": "api", "message": "", "auth_file": ""}


# One CLI start per connection per minute at most: the numbers move slowly.
USAGE_SECONDS = 60
usage_cache: dict[str, tuple[float, dict]] = {}


@router.get("/providers/{provider_id}/usage")
async def provider_usage(
    provider_id: str,
    user: UserDep,
    session: SessionDep,
    settings: SettingsDep,
    refresh: bool = False,
):
    """The plan limits (5 hours, week, month) of a CLI connection, for accounts that may use it."""
    _, options = enabled_models(session, user)
    if not any(
        o["connection_id"] == provider_id and o["kind"] in CLI_KINDS for o in options
    ):
        raise ServiceError(404, "CLI connection not found.")
    connection = session.get(ChatProvider, provider_id)
    cached = usage_cache.get(provider_id)
    if cached and not refresh and time.time() - cached[0] < USAGE_SECONDS:
        return cached[1]
    try:
        value = await cli_limits(session, settings, connection)
    except ServiceError as problem:
        if problem.status_code == 409:
            # A response is running: show the last known numbers rather than queueing behind it.
            return (
                {**cached[1], "stale": True}
                if cached
                else {**unavailable("busy"), "checked_at": None, "stale": False}
            )
        if problem.status_code in (502, 503):
            return {
                **unavailable("error"),
                "message": problem.detail,
                "checked_at": None,
                "stale": False,
            }
        raise
    value = {
        **value,
        "checked_at": datetime.now(UTC).isoformat(),
        "stale": False,
    }
    usage_cache[provider_id] = (time.time(), value)
    return value


@router.post("/providers", status_code=201)
def create_provider(
    payload: ProviderInput, user: AdminDep, session: SessionDep, settings: SettingsDep
):
    return save_provider(payload, session, settings)


@router.put("/providers/{provider_id}")
def update_provider(
    provider_id: str,
    payload: ProviderInput,
    user: AdminDep,
    session: SessionDep,
    settings: SettingsDep,
):
    value = session.get(ChatProvider, provider_id)
    if value is None:
        raise ServiceError(404, "Model connection not found.")
    return save_provider(payload, session, settings, value)
