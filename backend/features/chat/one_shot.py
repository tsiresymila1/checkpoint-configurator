"""One question to a model, one checked answer: no conversation, no tool.

An API connection answers through pydantic_ai. A command line connection (Claude Code or Codex on the server)
answers in text, read as JSON and checked against the same fields. A command line answers one person at a time
per connection, so the time given covers the wait for the others too."""

import asyncio
import json

from pydantic import BaseModel, ValidationError
from pydantic_ai import Agent
from pydantic_ai.messages import BinaryContent

from backend.core.errors import ServiceError
from backend.features.chat import cli_chat
from backend.features.chat.connections import CLI_KINDS
from backend.features.chat.provider import make_model

JSON_ONLY = """

Reply with one JSON object and nothing else: no explanation and no code fence. It must match this JSON schema:
"""


def read_json[Output: BaseModel](text: str, output: type[Output]) -> Output:
    start, end = text.find("{"), text.rfind("}")
    try:
        return output.model_validate_json(text[start : end + 1])
    except ValidationError:
        raise ServiceError(502, "The model did not answer in the expected form.") from None


async def answer[Output: BaseModel](
    config: dict, settings, engine, output: type[Output], instructions: str, text: str, picture: bytes | None = None,
    *, seconds: int = 120, max_tokens: int = 4000,
) -> Output:  # fmt: skip
    try:
        async with asyncio.timeout(seconds):
            if config["kind"] in CLI_KINDS:
                system = instructions + JSON_ONLY + json.dumps(output.model_json_schema())
                said = ""
                async for event in cli_chat.run(config, settings, engine, system, text, False, picture):
                    said += event["text"] if event["type"] == "delta" else ""
                return read_json(said, output)
            agent = Agent(make_model(config), output_type=output, instructions=instructions)
            limits = {"max_tokens": max_tokens, "timeout": seconds}
            if config["kind"] == "openai_responses":
                limits["openai_store"] = False
            asked = [text, BinaryContent(data=picture, media_type="image/jpeg")] if picture else text
            return (await agent.run(asked, model_settings=limits)).output
    except TimeoutError:
        raise ServiceError(504, "The AI is busy. Try again in a minute.") from None
