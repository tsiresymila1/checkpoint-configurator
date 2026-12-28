"""The internal tasks of a job."""

import sqlalchemy as sa
from alembic import op

revision = "0023_job_tasks"
down_revision = "0022_clients_and_jobs"
branch_labels = depends_on = None


def link(name: str, target: str, nullable: bool = True):
    return sa.Column(name, sa.String(), sa.ForeignKey(target), nullable=nullable, index=True)


def upgrade():
    op.create_table(
        "job_tasks",
        sa.Column("id", sa.String(), primary_key=True),
        link("job_id", "jobs.id", nullable=False),
        link("stage_id", "job_stages.id"),
        link("assignee_id", "users.id"),
        sa.Column("title", sa.String(), nullable=False),
        sa.Column("note", sa.String(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("due_on", sa.Date(), nullable=True),
        sa.Column("created_at", sa.Float(), nullable=False),
    )


def downgrade():
    raise RuntimeError("Restore a backup to downgrade job tasks.")
