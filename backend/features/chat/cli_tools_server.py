"""MCP server (stdio) that gives a coding-agent CLI the chat's two tools, as a menu only.

The harness never lets a model run a tool by itself: a write needs the user's approval and every call
is recorded. So these tools do nothing. The chat reads the tool call from the CLI's event stream,
stops the CLI, runs the call through its own gateway, and starts the next turn with the result.
Usage: python -m backend.features.chat.cli_tools_server
"""

from mcp.server.fastmcp import FastMCP

from backend.features.chat.tool_defs import CLI_SERVER, TOOLS

LATER = "Recorded. The system runs this call after your turn ends and gives you its result in the next turn. Stop now."


def build() -> FastMCP:
    server = FastMCP(CLI_SERVER)
    described = {tool["name"]: tool["description"] for tool in TOOLS}

    @server.tool(description=described["search_mcp_tools"])
    def search_mcp_tools(query: str, server: str | None = None) -> str:
        return LATER

    @server.tool(description=described["call_mcp_tool"])
    def call_mcp_tool(server: str, tool: str, arguments: dict) -> str:
        return LATER

    return server


if __name__ == "__main__":
    build().run("stdio")
