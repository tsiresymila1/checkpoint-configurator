"""What a job shares with its client: instructions, problems, payments, history, orders and invitations."""

import sqlalchemy as sa
from alembic import op

revision = "0025_client_follow_up"
down_revision = "0024_job_files"
branch_labels = depends_on = None


def text(name: str, **options):
    return sa.Column(name, sa.String(), nullable=False, **options)


def yes_no(name: str):
    return sa.Column(name, sa.Boolean(), nullable=False, server_default=sa.false())


def day(name: str, nullable: bool = False):
    return sa.Column(name, sa.Date(), nullable=nullable)


def link(name: str, table: str, nullable: bool = False, primary_key: bool = False):
    key = sa.ForeignKey(f"{table}.id")
    return sa.Column(name, sa.String(), key, nullable=nullable, primary_key=primary_key, index=True)


def upgrade():
    op.add_column("jobs", text("picture", server_default="racking"))
    op.add_column("job_tasks", yes_no("shared"))
    part = lambda: (text("id", primary_key=True), link("job_id", "jobs"))  # noqa: E731
    op.create_table(
        "job_notes", *part(), text("title"), text("text"), yes_no("important"), day("published_on", nullable=True)
    )
    op.create_table(
        "job_issues",
        *part(),
        text("author_id", index=True),
        text("author"),
        text("zone"),
        text("text"),
        text("photo"),
        link("file_id", "job_files", nullable=True),
        sa.Column("x", sa.Float(), nullable=True),
        sa.Column("y", sa.Float(), nullable=True),
        yes_no("resolved"),
        day("reported_on"),
    )
    op.create_table(
        "job_issue_messages",
        text("id", primary_key=True),
        link("issue_id", "job_issues"),
        sa.Column("position", sa.Integer(), nullable=False),
        text("author"),
        yes_no("by_team"),
        text("text"),
        day("written_on"),
    )
    op.create_table(
        "job_payments",
        *part(),
        link("stage_id", "job_stages", nullable=True),
        text("label"),
        text("number"),
        sa.Column("cents", sa.BigInteger(), nullable=False),
        day("due_on"),
        day("paid_on", nullable=True),
    )
    op.create_table(
        "job_events",
        *part(),
        day("happened_on"),
        text("kind"),
        text("title"),
        text("text"),
        text("photo"),
        yes_no("published"),
    )
    op.create_table(
        "job_orders",
        *part(),
        link("supplier_id", "users"),
        text("number"),
        text("title"),
        text("status"),
        day("ordered_on"),
    )
    op.create_table(
        "job_order_files",
        link("order_id", "job_orders", primary_key=True),
        link("file_id", "job_files", primary_key=True),
    )
    op.create_table(
        "job_memos", link("job_id", "jobs", primary_key=True), link("user_id", "users", primary_key=True), text("text")
    )
    op.create_table(
        "account_links",
        link("user_id", "users", primary_key=True),
        text("digest", unique=True),
        sa.Column("expires_at", sa.Float(), nullable=False),
        yes_no("first"),
    )


def downgrade():
    raise RuntimeError("Restore a backup to downgrade the client follow-up.")
