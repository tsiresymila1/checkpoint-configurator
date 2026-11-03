import time
from uuid import uuid4

from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel


class ChatThread(SQLModel, table=True):
    __tablename__ = "chat_threads"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    owner_id: str = Field(index=True, foreign_key="users.id")
    title: str = "New conversation"
    model: str
    workspace_id: str | None = None
    workspace_tool: str | None = None
    created_at: float = Field(default_factory=time.time)
    updated_at: float = Field(default_factory=time.time, index=True)
    state: str = "idle"
    run_id: str | None = None
    summary: str = ""
    summarized_count: int = 0
    context: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False))


class ChatMessage(SQLModel, table=True):
    __tablename__ = "chat_messages"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    thread_id: str = Field(index=True, foreign_key="chat_threads.id")
    role: str
    content: str = ""
    status: str = "complete"
    attachments: list = Field(
        default_factory=list, sa_column=Column(JSON, nullable=False)
    )
    events: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    usage: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    created_at: float = Field(default_factory=time.time)


class ChatAttachment(SQLModel, table=True):
    __tablename__ = "chat_attachments"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    owner_id: str = Field(index=True, foreign_key="users.id")
    name: str
    mime: str
    size: int
    text: str | None = None
    remote_id: str | None = None
    created_at: float = Field(default_factory=time.time)


class ChatCall(SQLModel, table=True):
    __tablename__ = "chat_calls"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    thread_id: str = Field(index=True, foreign_key="chat_threads.id")
    message_id: str = Field(foreign_key="chat_messages.id")
    call_id: str
    server: str
    tool: str
    arguments: dict = Field(
        default_factory=dict, sa_column=Column(JSON, nullable=False)
    )
    status: str = "pending"
    result: str = ""
    created_at: float = Field(default_factory=time.time)


class ChatProvider(SQLModel, table=True):
    __tablename__ = "chat_providers"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    name: str
    kind: str
    base_url: str
    secret: str = ""
    models: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    default_model: str
    is_default: bool = False
    enabled: bool = True
    shared: bool = False
    allowed_users: list = Field(
        default_factory=list, sa_column=Column(JSON, nullable=False)
    )


class McpConnection(SQLModel, table=True):
    __tablename__ = "chat_mcp_connections"
    id: str = Field(primary_key=True)
    label: str
    url: str
    transport: str = "http"
    secret: str = ""
    enabled: bool = True
    inherit_auth: bool = True
    oauth_data: str = ""


class McpOAuthFlow(SQLModel, table=True):
    __tablename__ = "chat_mcp_oauth_flows"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    connection_id: str = Field(index=True)
    owner_id: str = Field(foreign_key="users.id", index=True)
    session_digest: str
    server_url: str
    redirect_uri: str
    status: str = "starting"
    state_hash: str | None = Field(default=None, index=True, unique=True)
    secret: str = ""
    message: str = ""
    expires_at: float
    updated_at: float = Field(default_factory=time.time)
