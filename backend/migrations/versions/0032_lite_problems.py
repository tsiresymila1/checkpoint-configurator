"""Keep the problems reported from Warehouse Wizard Lite."""

import sqlalchemy as sa
from alembic import op

revision = "0032_lite_problems"
down_revision = "0031_platform_access"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "lite_problems",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("at", sa.Float(), nullable=False, index=True),
        sa.Column("person", sa.String(), nullable=False),
        sa.Column("email", sa.String(), nullable=False),
        sa.Column("project_id", sa.String(), nullable=False),
        sa.Column("project", sa.String(), nullable=False),
        sa.Column("text", sa.String(), nullable=False),
    )


def downgrade():
    op.drop_table("lite_problems")
