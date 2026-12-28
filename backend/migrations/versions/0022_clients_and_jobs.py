"""Clients and their jobs, with stages and systems. People and designs can be attached to them."""

import sqlalchemy as sa
from alembic import op

revision = "0022_clients_and_jobs"
down_revision = "0021_catalog_feet_inches"
branch_labels = depends_on = None


def text(name: str, **options):
    return sa.Column(name, sa.String(), nullable=False, **options)


def job_id(**options):
    return sa.Column("job_id", sa.String(), sa.ForeignKey("jobs.id"), nullable=False, **options)


def upgrade():
    op.create_table(
        "clients",
        text("id", primary_key=True),
        text("name", index=True),
        text("city"),
        sa.Column("crm_id", sa.String(), nullable=True, unique=True, index=True),
    )
    op.create_table(
        "jobs",
        text("id", primary_key=True),
        sa.Column("client_id", sa.String(), sa.ForeignKey("clients.id"), nullable=False, index=True),
        text("deal", unique=True, index=True),
        text("name"),
        text("description"),
        text("city"),
        sa.Column("delivered_on", sa.Date(), nullable=True),
        sa.Column("crm_id", sa.String(), nullable=True, unique=True, index=True),
        sa.Column("created_at", sa.Float(), nullable=False),
    )
    op.create_table(
        "job_access",
        job_id(primary_key=True),
        sa.Column("user_id", sa.String(), sa.ForeignKey("users.id"), primary_key=True, index=True),
    )
    op.create_table(
        "job_stages",
        text("id", primary_key=True),
        job_id(index=True),
        sa.Column("position", sa.Integer(), nullable=False),
        text("name"),
        text("detail"),
        sa.Column("planned_on", sa.Date(), nullable=True),
        sa.Column("done_on", sa.Date(), nullable=True),
    )
    op.create_table(
        "job_systems",
        text("id", primary_key=True),
        job_id(index=True),
        text("name"),
        text("quantity"),
        text("detail"),
    )
    # SQLite cannot add a foreign key to an existing table: these two links are checked by the services.
    for table, column in (("users", "client_id"), ("projects", "job_id")):
        op.add_column(table, sa.Column(column, sa.String(), nullable=True))
        op.create_index(f"ix_{table}_{column}", table, [column])


def downgrade():
    raise RuntimeError("Restore a backup to downgrade clients and jobs.")
