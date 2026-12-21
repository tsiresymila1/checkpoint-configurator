import asyncio
import json
import time
from uuid import uuid4

from sqlalchemy import update
from sqlmodel import Session

from backend.core.errors import ServiceError
from backend.features.analysis.service import record_result, reserve_attempt
from backend.features.chat import provider, skills
from backend.features.chat.connections import resolve
from backend.features.chat.files import public_attachment
from backend.features.chat.memory import model_context
from backend.features.chat.models import (
    ChatAttachment,
    ChatCall,
    ChatMessage,
    ChatThread,
)
from backend.features.users.models import User


def require_thread(session, thread_id, owner):
    thread = session.get(ChatThread, thread_id)
    if thread is None or thread.owner_id != owner:
        raise ServiceError(404, "Conversation not found.")
    if thread.workspace_id:
        from backend.features.chat.workspace_tools import authorize

        authorize(session, owner, thread.workspace_id, thread.workspace_tool)
    return thread


def public_thread(thread):
    return thread.model_dump(exclude={"owner_id", "context", "run_id", "summary"})


def public_call(call):
    return call.model_dump(exclude={"call_id"})


def require_run(session, thread_id, owner, run_id):
    thread = require_thread(session, thread_id, owner)
    user = session.get(User, owner)
    if (
        not user
        or not user.is_active
        or user.role != "admin"
        and "chat" not in user.tools
    ):
        raise ServiceError(403, "Chat access is no longer available.")
    if thread.run_id != run_id:
        raise ServiceError(409, "This generation has been superseded.")
    return thread


def prepare(
    engine, settings, owner, thread_id, text, attachment_ids, model, approval=None
):
    with Session(engine) as session:
        user = session.get(User, owner)
        resolve(session, settings, user, model)
        thread = require_thread(session, thread_id, owner)
        if thread.state not in ({"idle", "error"} if not approval else {"approval"}):
            raise ServiceError(
                409,
                "Resolve the pending action or wait for this conversation's current response.",
            )
        call = None
        if approval:
            call = session.get(ChatCall, approval[0])
            if (
                not call
                or call.thread_id != thread_id
                or call.status != "pending"
                or approval[1]
                and time.time() - call.created_at > 3600
            ):
                raise ServiceError(
                    409,
                    "This action is no longer awaiting approval. Refresh the conversation.",
                )
            message = session.get(ChatMessage, call.message_id)
        else:
            files = [session.get(ChatAttachment, fid) for fid in attachment_ids]
            if any(f is None or f.owner_id != owner for f in files):
                raise ServiceError(
                    404, "An attachment is not available to this account."
                )
            if sum(f.size for f in files) > 20 * 1024 * 1024:
                raise ServiceError(413, "Attachments exceed 20 MB for this message.")
            if not text.strip() and not files:
                raise ServiceError(422, "Write a message or attach a file.")
            incoming = ChatMessage(
                thread_id=thread_id,
                role="user",
                content=text.strip(),
                attachments=[public_attachment(f) for f in files],
            )
            message = ChatMessage(
                thread_id=thread_id, role="assistant", status="streaming"
            )
            session.add(incoming)
            session.add(message)
            if thread.title == "New conversation":
                thread.title = (text.strip() or files[0].name)[:70]
        old_state = thread.state
        run_id = str(uuid4())
        # Atomic claim prevents concurrent streams and duplicate write approvals, including across workers.
        result = session.execute(
            update(ChatThread)
            .where(
                ChatThread.id == thread.id,
                ChatThread.state == old_state,
                ChatThread.run_id == thread.run_id,
            )
            .values(
                run_id=run_id,
                state="running",
                model=model,
                title=thread.title,
                updated_at=time.time(),
            )
            .execution_options(synchronize_session=False)
        )
        if result.rowcount != 1:
            session.rollback()
            raise ServiceError(409, "Another response is already running.")
        if call:
            claimed = session.execute(
                update(ChatCall)
                .where(ChatCall.id == call.id, ChatCall.status == "pending")
                .values(status="running" if approval[1] else "denied")
                .execution_options(synchronize_session=False)
            )
            if claimed.rowcount != 1:
                session.rollback()
                raise ServiceError(409, "This action has already been handled.")
        session.commit()
        return run_id, message.id


def input_content(engine, owner, attachment_ids, text):
    content = [
        {"type": "input_text", "text": text or "Please inspect the attached files."}
    ]
    for fid in attachment_ids:
        with Session(engine) as session:
            file = session.get(ChatAttachment, fid)
            if not file or file.owner_id != owner:
                raise ServiceError(404, "Attachment not found.")
        content.append({"type": "cpg_file", "id": fid})
    return content


def checkpoint(
    engine,
    owner,
    thread_id,
    run_id,
    message_id,
    context,
    text,
    state="running",
    usage=None,
):
    with Session(engine) as session:
        thread = require_run(session, thread_id, owner, run_id)
        thread.context, thread.updated_at, thread.state = context, time.time(), state
        if state != "running":
            thread.run_id = None
        message = session.get(ChatMessage, message_id)
        message.content, message.status = (
            text,
            "streaming"
            if state == "running"
            else state
            if state != "idle"
            else "complete",
        )
        if usage:
            message.usage = usage
        session.add(thread)
        session.add(message)
        session.commit()


def save_call(engine, call, result, status):
    with Session(engine) as session:
        stored = session.get(ChatCall, call.id)
        stored.result, stored.status = json.dumps(result, ensure_ascii=False), status
        session.add(stored)
        session.commit()
        session.refresh(stored)
        return public_call(stored)


async def generate(
    request,
    owner,
    thread_id,
    run_id,
    message_id,
    text,
    attachment_ids,
    fresh=False,
    approval=None,
):
    engine, settings, gateway = (
        request.app.state.engine,
        request.app.state.settings,
        request.app.state.chat_mcp,
    )
    context, output_text, usage = (
        [],
        "",
        {"input_tokens": 0, "output_tokens": 0, "cached_tokens": 0},
    )
    inflight = None
    failure = None

    def event(kind, **data):
        return (
            "data: " + json.dumps({"type": kind, **data}, ensure_ascii=False) + "\n\n"
        )

    try:
        with Session(engine) as session:
            thread = require_run(session, thread_id, owner, run_id)
            context, model = list(thread.context), thread.model
            workspace_id, workspace_tool = thread.workspace_id, thread.workspace_tool
            stored_message = session.get(ChatMessage, message_id)
            output_text = stored_message.content
            usage = {key: stored_message.usage.get(key, 0) for key in usage}
            resolve(session, settings, session.get(User, owner), model)
        if skills.installed(settings.data_dir):
            gateway = skills.SkillsGateway(gateway, settings.data_dir)
        if workspace_id:
            from backend.features.chat.workspace_tools import WorkspaceGateway

            gateway = WorkspaceGateway(
                gateway, engine, owner, workspace_id, workspace_tool
            )
        yield event("start", message_id=message_id)
        if approval:
            with Session(engine) as session:
                inflight = session.get(ChatCall, approval[0])
            if approval[1]:
                yield event("tool", call=public_call(inflight))
                try:
                    result, cached = await gateway.call(
                        owner,
                        inflight.server,
                        inflight.tool,
                        inflight.arguments,
                        fresh=True,
                    )
                    status = "error" if result.get("isError") else "complete"
                except ServiceError as exc:
                    result, status, cached = (
                        {"error": exc.detail},
                        "error"
                        if workspace_id and inflight.server == "workspace"
                        else "unknown",
                        False,
                    )
            else:
                result, status, cached = (
                    {
                        "denied": True,
                        "message": "The user declined this action. Do not retry it.",
                    },
                    "denied",
                    False,
                )
            saved = save_call(engine, inflight, result, status)
            context.append(
                {
                    "type": "function_call_output",
                    "call_id": inflight.call_id,
                    "output": json.dumps(result),
                }
            )
            yield event("tool", call=saved, cached=cached)
            inflight = None
        else:
            content = input_content(engine, owner, attachment_ids, text)
            context.append({"role": "user", "content": content})
        checkpoint(engine, owner, thread_id, run_id, message_id, context, output_text)
        for _ in range(12):
            if await request.is_disconnected():
                raise asyncio.CancelledError()
            with Session(engine) as session:
                require_run(session, thread_id, owner, run_id)
                connection = resolve(session, settings, session.get(User, owner), model)
                connection["cache_key"] = "cpg-chat-v2-" + owner + "-" + thread_id
                if workspace_id:
                    connection["workspace_context"] = (
                        f"You are assisting with the active {workspace_tool} tool in workspace {workspace_id}. Discover server workspace tools first to read or change its actual settings. For a request about this project in Zoho, first read get_active_tool and its zoho_link references; use those verified project, CRM deal and WorkDrive folder IDs instead of guessing a relationship by name. A null zoho_link means this is an independent project. Use MCP services such as Zoho as needed. Never claim to modify the open tool without a successful approved workspace tool call."
                    )
                    if workspace_tool == "analysis":
                        connection["workspace_context"] += (
                            " This is the Data & Operation Analysis tool: the user analyzes the project's Client Data files (CSV, Excel, PDF) kept in Zoho WorkDrive, and the get_active_tool zoho_link has a client_data summary listing them. You can only read: use the read-only WorkDrive tools to find and read those files. The analysis engine that computes figures and draws charts is not connected yet, so state only numbers you actually read in a file, say which file and sheet they come from, and never invent or estimate figures."
                        )
            if reference := skills.instructions(settings.data_dir):
                connection["workspace_context"] = (
                    connection.get("workspace_context", "") + reference
                )
            answered = {
                v.get("call_id")
                for v in context
                if v.get("type") == "function_call_output"
            }
            calls = [
                v
                for v in context
                if v.get("type") == "function_call" and v.get("call_id") not in answered
            ]
            if not calls:
                prompt_context, memory_usage, compacted = await model_context(
                    engine,
                    settings,
                    owner,
                    thread_id,
                    run_id,
                    message_id,
                    context,
                    connection,
                    model,
                )
                usage = {k: usage[k] + memory_usage.get(k, 0) for k in usage}
                if compacted:
                    yield event(
                        "memory",
                        message="Older exchanges summarized; full conversation history is preserved.",
                    )
                with Session(engine) as session:
                    request_id = reserve_attempt(session)
                response = None
                try:
                    async for part in provider.stream(
                        connection, prompt_context, owner, settings, engine, model
                    ):
                        if await request.is_disconnected():
                            raise asyncio.CancelledError()
                        if part["type"] == "delta":
                            output_text += part["text"]
                            yield event("delta", text=part["text"])
                        elif part["type"] == "done":
                            response = part
                    if response is None:
                        raise ServiceError(
                            502, "The model stream ended before completion."
                        )
                    data = response["usage"]
                    usage = {k: usage[k] + data.get(k, 0) for k in usage}
                    with Session(engine) as session:
                        record_result(
                            session,
                            request_id,
                            "complete",
                            data["input_tokens"],
                            data["output_tokens"],
                        )
                except BaseException:
                    with Session(engine) as session:
                        record_result(session, request_id, "failed")
                    raise
                items = [{**item, "_cpg_model": model} for item in response["items"]]
                context.extend(items)
                calls = [item for item in items if item["type"] == "function_call"]
            if not calls:
                checkpoint(
                    engine,
                    owner,
                    thread_id,
                    run_id,
                    message_id,
                    context,
                    output_text,
                    "idle",
                    usage,
                )
                yield event("done", usage=usage)
                return
            for call in calls:
                try:
                    args = json.loads(call["arguments"])
                    if not isinstance(args, dict):
                        raise TypeError()
                    if call["name"] == "search_mcp_tools":
                        result = await gateway.search(
                            str(args.get("query", "")), args.get("server")
                        )
                        yield event("discovery", count=len(result))
                    elif call["name"] == "call_mcp_tool":
                        server, name, arguments = (
                            args["server"],
                            args["tool"],
                            args["arguments"],
                        )
                        tool = await gateway.validate(server, name, arguments)
                        read = gateway.read_only(tool)
                        with Session(engine) as session:
                            require_run(session, thread_id, owner, run_id)
                            inflight = ChatCall(
                                thread_id=thread_id,
                                message_id=message_id,
                                call_id=call["call_id"],
                                server=server,
                                tool=name,
                                arguments=arguments,
                                status="running" if read else "pending",
                            )
                            session.add(inflight)
                            session.commit()
                            session.refresh(inflight)
                            public = public_call(inflight)
                        if not read:
                            checkpoint(
                                engine,
                                owner,
                                thread_id,
                                run_id,
                                message_id,
                                context,
                                output_text,
                                "approval",
                                usage,
                            )
                            yield event("approval", call=public)
                            inflight = None
                            return
                        yield event("tool", call=public)
                        if (
                            workspace_id
                            and server == "workspace"
                            and name == "interact_active_tool"
                        ):
                            from backend.features.chat.ui_actions import wait_for_ui

                            yield event(
                                "ui_action",
                                call_id=inflight.id,
                                arguments=arguments,
                                workspace_id=workspace_id,
                                workspace_tool=workspace_tool,
                            )
                            result = await wait_for_ui(
                                request, engine, owner, thread_id, run_id, inflight.id
                            )
                            cached = False
                        else:
                            result, cached = await gateway.call(
                                owner, server, name, arguments, fresh=fresh
                            )
                        saved = save_call(
                            engine,
                            inflight,
                            result,
                            "error" if result.get("isError") else "complete",
                        )
                        yield event("tool", call=saved, cached=cached)
                        inflight = None
                    else:
                        raise ServiceError(422, "Unknown assistant tool.")
                except (ServiceError, ValueError, KeyError, TypeError) as exc:
                    result = {
                        "error": exc.detail
                        if isinstance(exc, ServiceError)
                        else "Invalid tool arguments. Discover the schema before calling."
                    }
                    if inflight:
                        yield event(
                            "tool", call=save_call(engine, inflight, result, "error")
                        )
                        inflight = None
                context.append(
                    {
                        "type": "function_call_output",
                        "call_id": call["call_id"],
                        "output": json.dumps(result, ensure_ascii=False),
                    }
                )
            checkpoint(
                engine,
                owner,
                thread_id,
                run_id,
                message_id,
                context,
                output_text,
                usage=usage,
            )
        raise ServiceError(
            429,
            "The tool limit for this response was reached. Narrow your request to continue.",
        )
    except asyncio.CancelledError:
        pass
    except Exception as exc:  # noqa: BLE001 -- Sanitize errors from administrator-configured providers.
        detail = (
            exc.detail
            if isinstance(exc, ServiceError)
            else "The response failed. Check the model connection or try again. Uncertain writes must be checked in Zoho before retrying."
        )
        failure = detail
        yield event("error", message=detail)
    finally:
        with Session(engine) as session:
            thread = session.get(ChatThread, thread_id)
            if inflight:
                stored = session.get(ChatCall, inflight.id)
                if stored and stored.status == "running":
                    stored.status, stored.result = (
                        "unknown",
                        json.dumps(
                            {"error": "Interrupted. Check Zoho before retrying."}
                        ),
                    )
                    session.add(stored)
            if thread and thread.run_id == run_id:
                # Resolve any unfinished function outputs before allowing the next message.
                answered = {
                    v.get("call_id")
                    for v in context
                    if v.get("type") == "function_call_output"
                }
                for item in list(context):
                    if (
                        item.get("type") == "function_call"
                        and item.get("call_id") not in answered
                    ):
                        context.append(
                            {
                                "type": "function_call_output",
                                "call_id": item["call_id"],
                                "output": "Interrupted; check the external service before retrying.",
                            }
                        )
                thread.state, thread.run_id, thread.context, thread.updated_at = (
                    "idle",
                    None,
                    context,
                    time.time(),
                )
                msg = session.get(ChatMessage, message_id)
                msg.content, msg.status = (
                    output_text,
                    "error" if failure else "interrupted",
                )
                if failure:
                    msg.events = [*msg.events, {"type": "error", "message": failure}]
                session.add(thread)
                session.add(msg)
            elif thread:
                # Stop releases the thread before the generator unwinds; retain its last visible text.
                msg = session.get(ChatMessage, message_id)
                if (
                    msg
                    and msg.status == "interrupted"
                    and len(output_text) > len(msg.content)
                ):
                    msg.content = output_text
                    session.add(msg)
            session.commit()
