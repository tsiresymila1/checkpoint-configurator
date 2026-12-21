import json

import pytest

from backend.core.errors import ServiceError
from backend.features.chat import provider, skills
from tests.test_chat import chat, events, thread, usage  # noqa: F401 -- chat is a fixture.


def install(data_dir, name="demo-guide"):
    folder = data_dir / "skills" / name
    (folder / "references").mkdir(parents=True)
    (folder / "SKILL.md").write_text(
        f"---\nname: {name}\ndescription: Demo widget guide.\n---\n\n# Demo\nSee references/a.md\n",
        encoding="utf-8",
    )
    (folder / "references" / "a.md").write_text("Widgets are blue.", encoding="utf-8")


def test_nothing_installed_leaves_the_assistant_unchanged(tmp_path):
    assert skills.installed(tmp_path) == {}
    assert skills.instructions(tmp_path) == ""


def test_reads_only_markdown_inside_an_installed_skill(tmp_path):
    install(tmp_path)
    (tmp_path / "secret.md").write_text("private", encoding="utf-8")
    assert skills.installed(tmp_path) == {"demo-guide": "Demo widget guide."}
    assert skills.read(tmp_path, "demo-guide", "references/a.md") == "Widgets are blue."
    for skill, file in [
        ("demo-guide", "../../secret.md"),
        ("demo-guide", str(tmp_path / "secret.md")),
        ("demo-guide", "references/missing.md"),
        ("..", "secret.md"),
        ("other", "SKILL.md"),
    ]:
        with pytest.raises(ServiceError):
            skills.read(tmp_path, skill, file)


def test_chat_reads_a_skill_without_approval(chat, monkeypatch):  # noqa: F811
    app, client = chat
    install(app.state.settings.data_dir)
    seen = []

    async def model(config, context, *args):
        seen.append((config.get("workspace_context", ""), list(context)))
        if len(seen) == 1:
            arguments = {
                "server": "skills",
                "tool": "read_skill",
                "arguments": {"skill": "demo-guide", "file": "references/a.md"},
            }
            items = [
                {
                    "type": "function_call",
                    "call_id": "call-1",
                    "name": "call_mcp_tool",
                    "arguments": json.dumps(arguments),
                }
            ]
        else:
            yield {"type": "delta", "text": "Blue."}
            items = [
                {
                    "type": "message",
                    "role": "assistant",
                    "content": [{"type": "output_text", "text": "Blue."}],
                }
            ]
        yield {"type": "done", "items": items, "usage": usage()}

    monkeypatch.setattr(provider, "stream", model)
    identifier = thread(client)
    result = events(
        client.post(f"/api/chat/threads/{identifier}/messages", json={"text": "Widgets?"})
    )
    kinds = [e["type"] for e in result]
    assert "approval" not in kinds and kinds[-1] == "done", result
    assert "demo-guide: Demo widget guide." in seen[0][0]
    output = [v for v in seen[1][1] if v.get("type") == "function_call_output"]
    assert "Widgets are blue." in output[0]["output"]
