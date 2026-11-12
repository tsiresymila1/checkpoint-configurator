"""The two assistant tools every chat model gets: discover MCP tools, then call one."""

# The name a coding-agent CLI sees for the MCP server that lists these tools.
CLI_SERVER = "cpg_chat"

TOOLS = [
    {
        "type": "function",
        "name": "search_mcp_tools",
        "description": "Discover available MCP tools and their exact argument schemas. Search by action/module keywords; returns up to eight matches. Use the returned server ID and tool name when calling.",
        "parameters": {
            "type": "object",
            "properties": {"query": {"type": "string"}, "server": {"type": "string"}},
            "required": ["query"],
            "additionalProperties": False,
        },
        "strict": False,
    },
    {
        "type": "function",
        "name": "call_mcp_tool",
        "description": "Call a discovered MCP tool using its exact schema. Read-only calls run directly; other calls require the user's confirmation. Results may be truncated: paginate or narrow the query. Never repeat an uncertain write.",
        "parameters": {
            "type": "object",
            "properties": {
                "server": {"type": "string"},
                "tool": {"type": "string"},
                "arguments": {"type": "object", "additionalProperties": True},
            },
            "required": ["server", "tool", "arguments"],
            "additionalProperties": False,
        },
        "strict": False,
    },
]
