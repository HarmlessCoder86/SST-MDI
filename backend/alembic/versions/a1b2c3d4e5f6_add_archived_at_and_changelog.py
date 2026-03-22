"""add archived_at and changelog

Revision ID: a1b2c3d4e5f6
Revises: 506f0c7216fd
Create Date: 2026-03-21 23:00:00.000000
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'a1b2c3d4e5f6'
down_revision: Union[str, None] = '506f0c7216fd'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Add archived_at column to users table
    op.add_column('users', sa.Column('archived_at', sa.DateTime(), nullable=True))

    # Create changelog table
    op.create_table('changelog',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('timestamp', sa.DateTime(), nullable=False),
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('action', sa.String(length=50), nullable=False),
        sa.Column('entity_type', sa.String(length=50), nullable=False),
        sa.Column('entity_id', sa.UUID(), nullable=False),
        sa.Column('entity_name', sa.String(length=255), nullable=False),
        sa.Column('details', postgresql.JSON(astext_type=sa.Text()), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_changelog_timestamp'), 'changelog', ['timestamp'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_changelog_timestamp'), table_name='changelog')
    op.drop_table('changelog')
    op.drop_column('users', 'archived_at')
