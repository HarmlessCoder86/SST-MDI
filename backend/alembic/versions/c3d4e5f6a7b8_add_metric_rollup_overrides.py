"""add metric_rollup_overrides table

Revision ID: c3d4e5f6a7b8
Revises: b2c3d4e5f6a7
Create Date: 2026-03-21 23:45:00.000000
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = 'c3d4e5f6a7b8'
down_revision: str = 'b2c3d4e5f6a7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'metric_rollup_overrides',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text('gen_random_uuid()')),
        sa.Column('source_scope_type', sa.String(50), nullable=False),
        sa.Column('source_scope_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('target_scope_type', sa.String(50), nullable=False),
        sa.Column('target_scope_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('created_by', postgresql.UUID(as_uuid=True), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('now()')),
        sa.UniqueConstraint('source_scope_type', 'source_scope_id', name='uq_rollup_override_source'),
    )


def downgrade() -> None:
    op.drop_table('metric_rollup_overrides')
