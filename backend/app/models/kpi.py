import uuid
from datetime import datetime, date
from sqlalchemy import String, DateTime, ForeignKey, Integer, Float, Date, Boolean, UniqueConstraint, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base


class KPICategory(Base):
    """Top-level category grouping (S, Q, D, P). Used for visual grouping."""
    __tablename__ = "kpi_categories"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    short_code: Mapped[str] = mapped_column(String(10), nullable=False)
    color: Mapped[str] = mapped_column(String(20), nullable=False, default="#2563eb")
    direction: Mapped[str] = mapped_column(String(20), nullable=False, default="higher_is_better")
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class MetricDefinition(Base):
    """A specific metric that can exist at one or more hierarchy levels."""
    __tablename__ = "metric_definitions"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    short_code: Mapped[str] = mapped_column(String(30), nullable=False, unique=True)
    category_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("kpi_categories.id"), nullable=False)
    direction: Mapped[str] = mapped_column(String(20), nullable=False, default="higher_is_better")
    unit: Mapped[str] = mapped_column(String(20), nullable=False, default="%")

    # Which levels this metric applies to
    applies_to_cell: Mapped[bool] = mapped_column(Boolean, default=True)
    applies_to_department: Mapped[bool] = mapped_column(Boolean, default=False)
    applies_to_facility: Mapped[bool] = mapped_column(Boolean, default=False)
    applies_to_region: Mapped[bool] = mapped_column(Boolean, default=False)
    applies_to_organization: Mapped[bool] = mapped_column(Boolean, default=False)

    # Operational definition — describes how this metric is measured
    operational_definition: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Formula (null = direct entry at cell level, with rollup to higher levels)
    # Non-null = computed from other metrics at the same level
    # Example: "quality_rate * delivery_rate * productivity_rate / 10000"
    formula: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Per-entry weight configuration (for rollup weighting)
    weight_label: Mapped[str | None] = mapped_column(String(50), nullable=True)  # e.g., "Lines Shipped"
    weight_unit: Mapped[str | None] = mapped_column(String(20), nullable=True)   # e.g., "lines"

    # Primary metric flag — one primary per category, shown by default on board
    is_primary: Mapped[bool] = mapped_column(Boolean, default=False)

    # Rollup method for non-formula metrics
    rollup_method: Mapped[str] = mapped_column(String(20), nullable=False, default="weighted_avg")

    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    category = relationship("KPICategory")


class MetricTarget(Base):
    """Target/threshold for a metric at any hierarchy level."""
    __tablename__ = "metric_targets"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    metric_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("metric_definitions.id"), nullable=False)
    scope_type: Mapped[str] = mapped_column(String(50), nullable=False)  # cell, department, facility, region, organization
    scope_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    target_value: Mapped[float] = mapped_column(Float, nullable=False)
    threshold_yellow: Mapped[float] = mapped_column(Float, nullable=False)
    threshold_red: Mapped[float] = mapped_column(Float, nullable=False)
    effective_from: Mapped[date] = mapped_column(Date, nullable=False)
    effective_to: Mapped[date | None] = mapped_column(Date, nullable=True)

    metric = relationship("MetricDefinition")

    __table_args__ = (
        UniqueConstraint("metric_id", "scope_type", "scope_id", "effective_from", name="uq_metric_target"),
    )


class MetricEntry(Base):
    """Actual metric value entry (usually at cell level)."""
    __tablename__ = "metric_entries"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    metric_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("metric_definitions.id"), nullable=False)
    scope_type: Mapped[str] = mapped_column(String(50), nullable=False, default="cell")
    scope_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    entry_date: Mapped[date] = mapped_column(Date, nullable=False)
    actual_value: Mapped[float] = mapped_column(Float, nullable=False)
    weight_value: Mapped[float | None] = mapped_column(Float, nullable=True)  # per-entry weight for rollup
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="green")
    notes: Mapped[str | None] = mapped_column(String(500), nullable=True)
    entered_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    metric = relationship("MetricDefinition")

    __table_args__ = (
        UniqueConstraint("metric_id", "scope_type", "scope_id", "entry_date", name="uq_metric_entry"),
    )


class MetricRollupOverride(Base):
    """Override where a scope's metrics roll up to, instead of the natural hierarchy parent."""
    __tablename__ = "metric_rollup_overrides"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    source_scope_type: Mapped[str] = mapped_column(String(50), nullable=False)
    source_scope_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    target_scope_type: Mapped[str] = mapped_column(String(50), nullable=False)
    target_scope_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    created_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint("source_scope_type", "source_scope_id", name="uq_rollup_override_source"),
    )


class MetricRollupCache(Base):
    """Cache for computed rollup values at non-cell levels."""
    __tablename__ = "metric_rollup_cache"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    metric_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("metric_definitions.id"), nullable=False)
    scope_type: Mapped[str] = mapped_column(String(50), nullable=False)
    scope_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    entry_date: Mapped[date] = mapped_column(Date, nullable=False)
    rolled_up_value: Mapped[float] = mapped_column(Float, nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="green")
    computed_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint("metric_id", "scope_type", "scope_id", "entry_date", name="uq_metric_rollup_cache"),
    )


# Keep legacy KPI models for backward compatibility during transition
class KPITarget(Base):
    __tablename__ = "kpi_targets"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    category_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("kpi_categories.id"), nullable=False)
    cell_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("cells.id"), nullable=False)
    target_value: Mapped[float] = mapped_column(Float, nullable=False)
    threshold_yellow: Mapped[float] = mapped_column(Float, nullable=False)
    threshold_red: Mapped[float] = mapped_column(Float, nullable=False)
    effective_from: Mapped[date] = mapped_column(Date, nullable=False)
    effective_to: Mapped[date | None] = mapped_column(Date, nullable=True)

    category = relationship("KPICategory")
    cell = relationship("Cell")


class KPIEntry(Base):
    __tablename__ = "kpi_entries"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    category_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("kpi_categories.id"), nullable=False)
    cell_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("cells.id"), nullable=False)
    entry_date: Mapped[date] = mapped_column(Date, nullable=False)
    actual_value: Mapped[float] = mapped_column(Float, nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="green")
    notes: Mapped[str | None] = mapped_column(String(500), nullable=True)
    entered_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    category = relationship("KPICategory")
    cell = relationship("Cell")

    __table_args__ = (
        UniqueConstraint("cell_id", "category_id", "entry_date", name="uq_kpi_entry_cell_cat_date"),
    )
