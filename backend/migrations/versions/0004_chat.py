"""Private conversation history, files and auditable MCP calls."""

import sqlalchemy as sa
from alembic import op

revision = "0004_chat"
down_revision = "0003_tool_access"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "chat_threads",
        sa.Column("id", sa.String, primary_key=True),
        sa.Column("owner_id", sa.String, sa.ForeignKey("users.id"), nullable=False),
        sa.Column("title", sa.String, nullable=False),
        sa.Column("model", sa.String, nullable=False),
        sa.Column("created_at", sa.Float, nullable=False),
        sa.Column("updated_at", sa.Float, nullable=False),
        sa.Column("state", sa.String, nullable=False),
        sa.Column("run_id", sa.String),
        sa.Column("context", sa.JSON, nullable=False),
    )
    op.create_table(
        "chat_messages",
        sa.Column("id", sa.String, primary_key=True),
        sa.Column(
            "thread_id", sa.String, sa.ForeignKey("chat_threads.id"), nullable=False
        ),
        sa.Column("role", sa.String, nullable=False),
        sa.Column("content", sa.Text, nullable=False),
        sa.Column("status", sa.String, nullable=False),
        sa.Column("attachments", sa.JSON, nullable=False),
        sa.Column("events", sa.JSON, nullable=False),
        sa.Column("usage", sa.JSON, nullable=False),
        sa.Column("created_at", sa.Float, nullable=False),
    )
    op.create_table(
        "chat_attachments",
        sa.Column("id", sa.String, primary_key=True),
        sa.Column("owner_id", sa.String, sa.ForeignKey("users.id"), nullable=False),
        sa.Column("name", sa.String, nullable=False),
        sa.Column("mime", sa.String, nullable=False),
        sa.Column("size", sa.Integer, nullable=False),
        sa.Column("text", sa.Text),
        sa.Column("remote_id", sa.String),
        sa.Column("created_at", sa.Float, nullable=False),
    )
    op.create_table(
        "chat_calls",
        sa.Column("id", sa.String, primary_key=True),
        sa.Column(
            "thread_id", sa.String, sa.ForeignKey("chat_threads.id"), nullable=False
        ),
        sa.Column(
            "message_id", sa.String, sa.ForeignKey("chat_messages.id"), nullable=False
        ),
        sa.Column("call_id", sa.String, nullable=False),
        sa.Column("server", sa.String, nullable=False),
        sa.Column("tool", sa.String, nullable=False),
        sa.Column("arguments", sa.JSON, nullable=False),
        sa.Column("status", sa.String, nullable=False),
        sa.Column("result", sa.Text, nullable=False),
        sa.Column("created_at", sa.Float, nullable=False),
    )
    for table, column in [
        ("chat_threads", "owner_id"),
        ("chat_threads", "updated_at"),
        ("chat_messages", "thread_id"),
        ("chat_attachments", "owner_id"),
        ("chat_calls", "thread_id"),
    ]:
        op.create_index(f"ix_{table}_{column}", table, [column])


def downgrade():
    raise RuntimeError("Restore a backup to downgrade chat history.")
