"""Add is_primary to metric_definitions

Revision ID: e5f6a7b8c9d0
Revises: d4e5f6a7b8c9
Create Date: 2026-03-21 00:00:00.000000
"""
from alembic import op
import sqlalchemy as sa

revision = "e5f6a7b8c9d0"
down_revision = "d4e5f6a7b8c9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "metric_definitions",
        sa.Column("is_primary", sa.Boolean(), server_default="false", nullable=False),
    )

    # Set is_primary=true for the first non-formula metric per category (by sort_order)
    op.execute("""
        UPDATE metric_definitions
        SET is_primary = true
        WHERE id IN (
            SELECT DISTINCT ON (category_id) id
            FROM metric_definitions
            WHERE formula IS NULL AND is_active = true
            ORDER BY category_id, sort_order, created_at
        )
    """)


def downgrade() -> None:
    op.drop_column("metric_definitions", "is_primary")
