"""A UI action succeeds only after the active tool acknowledges it."""

import asyncio
import json
import time

from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import update
from sqlmodel import Session

from backend.core.errors import ServiceError
from backend.features.chat.models import ChatCall

UI_TIMEOUT_SECONDS = 15

UI_TOOL = {
    "name": "interact_active_tool",
    "description": "Control the open tool interface, without changing saved data. First use inspect to learn available steps, cameras, product IDs, current UI state and selectable settings. Supported actions depend on the active tool. Step/view/camera/visibility/product focus and opening an existing report are immediate. calculate displays the live calculation results. Saved choices (MHE, storage, packaging, pallet type, pattern) must use update_active_tool and approval. The connected interface must acknowledge execution; never claim success when it is closed or rejects an action.",
    "inputSchema": {
        "oneOf": [
            {
                "type": "object",
                "properties": {
                    "action": {
                        "enum": ["inspect", "reset_camera", "open_report", "calculate"]
                    }
                },
                "required": ["action"],
                "additionalProperties": False,
            },
            {
                "type": "object",
                "properties": {
                    "action": {
                        "enum": ["set_step", "set_view", "set_camera", "select_product"]
                    },
                    "value": {"type": "string", "minLength": 1, "maxLength": 100},
                },
                "required": ["action", "value"],
                "additionalProperties": False,
            },
            {
                "type": "object",
                "properties": {
                    "action": {"const": "set_visibility"},
                    "target": {"enum": ["pallets", "columns", "clearances", "motion"]},
                    "visible": {"type": "boolean"},
                },
                "required": ["action", "target", "visible"],
                "additionalProperties": False,
            },
        ],
    },
    "annotations": {"readOnlyHint": True},
}


class UiResult(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ok: bool
    message: str = Field(default="", max_length=500)
    data: dict = Field(default_factory=dict)

    @field_validator("data")
    @classmethod
    def bounded(cls, value):
        if len(json.dumps(value, allow_nan=False)) > 20000:
            raise ValueError("UI result exceeds the allowed size.")
        return value


def acknowledge(session, owner, thread_id, call_id, payload):
    from backend.features.chat.service import require_thread

    thread = require_thread(session, thread_id, owner)
    call = session.get(ChatCall, call_id)
    if (
        not thread.workspace_id
        or thread.state != "running"
        or not call
        or call.thread_id != thread_id
        or call.server != "workspace"
        or call.tool != UI_TOOL["name"]
    ):
        raise ServiceError(409, "This UI action is not awaiting a result.")
    result = {
        "isError": not payload.ok,
        "message": payload.message,
        "ui_state": payload.data,
    }
    updated = session.execute(
        update(ChatCall)
        .where(
            ChatCall.id == call_id, ChatCall.status == "running", ChatCall.result == ""
        )
        .values(result=json.dumps(result))
        .execution_options(synchronize_session=False)
    )
    if updated.rowcount != 1:
        raise ServiceError(409, "This UI action already completed or expired.")
    session.commit()
    return {"ok": True}


async def wait_for_ui(request, engine, owner, thread_id, run_id, call_id):
    from backend.features.chat.service import require_run

    deadline = time.monotonic() + UI_TIMEOUT_SECONDS
    while time.monotonic() < deadline:
        if await request.is_disconnected():
            raise ServiceError(
                409, "The active tool disconnected before acknowledging the action."
            )
        with Session(engine) as session:
            require_run(session, thread_id, owner, run_id)
            call = session.get(ChatCall, call_id)
            if call and call.result:
                return json.loads(call.result)
        await asyncio.sleep(0.1)
    raise ServiceError(
        408,
        "The active tool did not acknowledge the action. Its execution is unconfirmed.",
    )
