"""unify metrics: add weight fields + migrate KPI data to MetricEntry/MetricTarget

Revision ID: d4e5f6a7b8c9
Revises: c3d4e5f6a7b8
Create Date: 2026-03-21 23:55:00.000000
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = 'd4e5f6a7b8c9'
down_revision: str = 'c3d4e5f6a7b8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Add weight fields to metric_definitions
    op.add_column('metric_definitions', sa.Column('weight_label', sa.String(50), nullable=True))
    op.add_column('metric_definitions', sa.Column('weight_unit', sa.String(20), nullable=True))

    # 2. Add weight_value to metric_entries
    op.add_column('metric_entries', sa.Column('weight_value', sa.Float(), nullable=True))

    # 3. Migrate KPIEntry -> MetricEntry (for each category -> base metric mapping)
    # The mapping: each KPICategory has exactly one base MetricDefinition (no formula)
    op.execute("""
        INSERT INTO metric_entries (id, metric_id, scope_type, scope_id, entry_date, actual_value, status, notes, entered_by, created_at)
        SELECT
            gen_random_uuid(),
            md.id,
            'cell',
            ke.cell_id,
            ke.entry_date,
            ke.actual_value,
            ke.status,
            ke.notes,
            ke.entered_by,
            ke.created_at
        FROM kpi_entries ke
        JOIN kpi_categories kc ON ke.category_id = kc.id
        JOIN metric_definitions md ON md.category_id = kc.id AND md.formula IS NULL
        ON CONFLICT ON CONSTRAINT uq_metric_entry DO NOTHING
    """)

    # 4. Migrate KPITarget -> MetricTarget
    op.execute("""
        INSERT INTO metric_targets (id, metric_id, scope_type, scope_id, target_value, threshold_yellow, threshold_red, effective_from, effective_to)
        SELECT
            gen_random_uuid(),
            md.id,
            'cell',
            kt.cell_id,
            kt.target_value,
            kt.threshold_yellow,
            kt.threshold_red,
            kt.effective_from,
            kt.effective_to
        FROM kpi_targets kt
        JOIN kpi_categories kc ON kt.category_id = kc.id
        JOIN metric_definitions md ON md.category_id = kc.id AND md.formula IS NULL
        ON CONFLICT ON CONSTRAINT uq_metric_target DO NOTHING
    """)


def downgrade() -> None:
    op.drop_column('metric_entries', 'weight_value')
    op.drop_column('metric_definitions', 'weight_unit')
    op.drop_column('metric_definitions', 'weight_label')
    # Note: migrated data in metric_entries/metric_targets is NOT removed on downgrade
