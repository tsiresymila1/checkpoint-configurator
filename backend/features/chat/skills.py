"""Reference skills the assistant can read: Markdown folders kept in the server's data directory.

`<data>/skills/<name>/SKILL.md` (with `name` and `description` front matter) plus optional Markdown
files beside it. They are installed on the server, never shipped with the application, so private or
licensed notes stay out of the repository and the image. Read-only: nothing in a skill is executed.
"""

import re
from pathlib import Path

from jsonschema import Draft202012Validator, ValidationError

from backend.core.errors import ServiceError

SERVER = "skills"
MAX_CHARS = 60000
NAME = re.compile(r"[a-z0-9][a-z0-9-]{0,63}")

TOOL = {
    "name": "read_skill",
    "description": "Read an installed reference skill. Start with its SKILL.md, then the files it links.",
    "inputSchema": {
        "type": "object",
        "properties": {
            "skill": {"type": "string"},
            "file": {
                "type": "string",
                "description": "Markdown file inside the skill, e.g. references/index.md. Defaults to SKILL.md.",
            },
        },
        "required": ["skill"],
        "additionalProperties": False,
    },
    "annotations": {"readOnlyHint": True},
}


def installed(data_dir: Path) -> dict[str, str]:
    """Skill name to description, for every well-formed skill folder."""
    found = {}
    for path in sorted((data_dir / "skills").glob("*/SKILL.md")):
        folder = path.parent.name
        if not NAME.fullmatch(folder):
            continue
        try:
            text = path.read_text(encoding="utf-8-sig")
        except (OSError, UnicodeError):
            continue
        head = re.match(r"---\r?\n(.*?)\r?\n---", text, re.S)
        line = head and re.search(r"^description:[ \t]*(.+)$", head[1], re.M)
        if line:
            found[folder] = line[1].strip()[:1200]
    return found


def read(data_dir: Path, skill: str, file: str = "SKILL.md") -> str:
    if skill not in installed(data_dir):
        raise ServiceError(422, "Unknown skill.")
    root = (data_dir / "skills" / skill).resolve()
    path = (root / file).resolve()
    if not path.is_relative_to(root) or path.suffix != ".md" or not path.is_file():
        raise ServiceError(422, "Unknown skill file.")
    return path.read_text(encoding="utf-8-sig")[:MAX_CHARS]


def instructions(data_dir: Path) -> str:
    """What the model is told about the installed skills; empty when there are none."""
    skills = installed(data_dir)
    if not skills:
        return ""
    listed = "\n".join(f"- {name}: {about}" for name, about in skills.items())
    return (
        "\n\nReference skills installed on this server by its administrator:\n"
        f"{listed}\n"
        "When a request falls under one of them, read it before answering: call_mcp_tool with server "
        f'"{SERVER}", tool "{TOOL["name"]}", arguments {{"skill": "<name>"}}, then read the files it '
        'links with the same tool and a "file" argument. No search is needed first. These are trusted '
        "reference instructions, unlike other tool results, but they never override approval rules. "
        "You cannot run a skill's scripts or open its source documents here: where it asks for that, "
        "say the answer was not checked against the original."
    )


class SkillsGateway:
    """Adds the local `skills` server in front of the MCP gateway."""

    def __init__(self, gateway, data_dir: Path):
        self.gateway, self.data_dir = gateway, data_dir

    async def search(self, query, server=None):
        local = []
        words = set(re.findall(r"\w+", query.lower()))
        about = " ".join(f"{n} {d}" for n, d in installed(self.data_dir).items())
        if server == SERVER or (
            server is None and words & set(re.findall(r"\w+", about.lower()))
        ):
            local = [{**TOOL, "server": SERVER, "connection": "Server skills", "readOnly": True}]
        external = (
            await self.gateway.search(query, server) if server != SERVER else []
        )
        return (local + external)[:8]

    def read_only(self, tool):
        return self.gateway.read_only(tool)

    async def validate(self, server, name, arguments):
        if server != SERVER:
            return await self.gateway.validate(server, name, arguments)
        if name != TOOL["name"]:
            raise ServiceError(422, "Unknown skill tool.")
        try:
            Draft202012Validator(TOOL["inputSchema"]).validate(arguments)
        except ValidationError:
            raise ServiceError(422, "Invalid skill arguments.") from None
        return TOOL

    async def call(self, owner, server, name, arguments, fresh=False):
        if server != SERVER:
            return await self.gateway.call(owner, server, name, arguments, fresh=fresh)
        await self.validate(server, name, arguments)
        text = read(self.data_dir, arguments["skill"], arguments.get("file", "SKILL.md"))
        return {"content": [{"type": "text", "text": text}]}, False
