"""Adopt the existing pilot tables and add accounts and ownership without dropping data."""

from alembic import op
import sqlalchemy as sa

revision = "0001_accounts"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    connection = op.get_bind()
    existing = set(sa.inspect(connection).get_table_names())
    tables = [
        (
            "users",
            [
                sa.Column("id", sa.String, primary_key=True),
                sa.Column("email", sa.String, nullable=False, unique=True),
                sa.Column("name", sa.String, nullable=False),
                sa.Column("password_hash", sa.String, nullable=False),
                sa.Column("role", sa.String, nullable=False),
                sa.Column("is_active", sa.Boolean, nullable=False),
                sa.Column("created_at", sa.Float, nullable=False),
            ],
        ),
        (
            "projects",
            [
                sa.Column("id", sa.String, primary_key=True),
                sa.Column("name", sa.String),
                sa.Column("brief", sa.String),
                sa.Column("requirements", sa.JSON),
            ],
        ),
        (
            "documents",
            [
                sa.Column("id", sa.String, primary_key=True),
                sa.Column("project_id", sa.String),
                sa.Column("name", sa.String),
                sa.Column("kind", sa.String),
                sa.Column("status", sa.String),
                sa.Column("detail", sa.String),
                sa.Column("bytes", sa.Integer),
                sa.Column("extracted", sa.String),
            ],
        ),
        (
            "usage",
            [
                sa.Column("id", sa.String, primary_key=True),
                sa.Column("month", sa.String),
                sa.Column("state", sa.String),
                sa.Column("input_tokens", sa.Integer, server_default="0"),
                sa.Column("output_tokens", sa.Integer, server_default="0"),
            ],
        ),
        (
            "auth_sessions",
            [
                sa.Column("digest", sa.String, primary_key=True),
                sa.Column(
                    "user_id", sa.String, sa.ForeignKey("users.id"), nullable=False
                ),
                sa.Column("expires_at", sa.Float, nullable=False),
            ],
        ),
        (
            "login_attempts",
            [
                sa.Column("id", sa.String, primary_key=True),
                sa.Column("scope", sa.String, nullable=False),
                sa.Column("created_at", sa.Float, nullable=False),
            ],
        ),
    ]
    for name, columns in tables:
        if name not in existing:
            op.create_table(name, *columns)
    if "owner_id" not in {
        c["name"] for c in sa.inspect(connection).get_columns("projects")
    }:
        op.add_column("projects", sa.Column("owner_id", sa.String, nullable=True))
    for table, column in [
        ("projects", "owner_id"),
        ("documents", "project_id"),
        ("usage", "month"),
        ("users", "email"),
        ("auth_sessions", "user_id"),
        ("auth_sessions", "expires_at"),
        ("login_attempts", "scope"),
        ("login_attempts", "created_at"),
    ]:
        name = f"ix_{table}_{column}"
        if name not in {i["name"] for i in sa.inspect(connection).get_indexes(table)}:
            op.create_index(name, table, [column])


def downgrade():
    raise RuntimeError(
        "Destructive account downgrade is disabled; restore a backup instead."
    )
