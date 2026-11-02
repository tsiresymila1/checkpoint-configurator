"""Per-user tool access, preserving existing access."""
from alembic import op
import sqlalchemy as sa
revision = "0003_tool_access"
down_revision = "0002_workspaces"
branch_labels = depends_on = None

def upgrade():
    op.add_column("users", sa.Column("tools", sa.JSON, nullable=False, server_default='["configurator","pallet"]'))

def downgrade():
    op.drop_column("users", "tools")
