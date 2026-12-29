"""Warehouse Wizard Lite: the studies of each account, the prices behind its ranges, the company of an agent."""

import sqlalchemy as sa
from alembic import op

revision = "0030_wizard_lite"
down_revision = "0029_delivered_jobs"
branch_labels = depends_on = None


def text(name: str, **options):
    return sa.Column(name, sa.String(), nullable=False, **options)


def moment(name: str, nullable: bool = False, **options):
    return sa.Column(name, sa.Float(), nullable=nullable, **options)


def upgrade():
    op.add_column("users", text("company", server_default=""))
    op.create_table(
        "lite_projects",
        text("id", primary_key=True),
        sa.Column("owner_id", sa.String(), sa.ForeignKey("users.id"), nullable=False, index=True),
        text("name"),
        text("customer"),
        text("location"),
        sa.Column("state", sa.JSON(), nullable=False),
        sa.Column("summary", sa.JSON(), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        moment("created_at"),
        moment("updated_at"),
        moment("sent_at", nullable=True, index=True),
        sa.Column("sent", sa.JSON(), nullable=True),
    )
    op.create_table(
        "lite_rates",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("values", sa.JSON(), nullable=False),
        moment("updated_at"),
        text("updated_by"),
    )


def downgrade():
    raise RuntimeError("Restore a backup to downgrade Warehouse Wizard Lite.")
