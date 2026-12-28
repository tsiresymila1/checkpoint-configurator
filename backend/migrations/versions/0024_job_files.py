"""The documents, videos and 3D models of a job."""

import sqlalchemy as sa
from alembic import op

revision = "0024_job_files"
down_revision = "0023_job_tasks"
branch_labels = depends_on = None


def text(name: str, **options):
    return sa.Column(name, sa.String(), nullable=False, **options)


def upgrade():
    op.create_table(
        "job_files",
        text("id", primary_key=True),
        sa.Column("job_id", sa.String(), sa.ForeignKey("jobs.id"), nullable=False, index=True),
        text("name"),
        text("category"),
        sa.Column("bytes", sa.Integer(), nullable=False),
        text("status"),
        text("added_by"),
        sa.Column("published_on", sa.Date(), nullable=True),
        sa.Column("created_at", sa.Float(), nullable=False),
    )


def downgrade():
    raise RuntimeError("Restore a backup to downgrade job files.")
