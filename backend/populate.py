"""Populate test data for all cells that are missing MetricTargets/MetricEntries.
Non-destructive: only creates missing data, never overwrites existing.

Run: docker compose exec backend python populate.py
"""
import asyncio
import hashlib
from datetime import date, timedelta
from uuid import UUID
from sqlalchemy import select, and_
from sqlalchemy.orm import joinedload
from app.database import async_session
from app.models.org import Cell, Department
from app.models.kpi import MetricDefinition, MetricTarget, MetricEntry


def det_hash(s: str) -> float:
    """Deterministic hash returning float 0-1."""
    h = hashlib.md5(s.encode()).hexdigest()
    return int(h[:8], 16) / 0xFFFFFFFF


# Target defaults per category short_code
TARGET_CONFIGS = {
    "safety_incidents": {"target": 0, "thresh_y": 1, "thresh_r": 2, "direction": "lower_is_better"},
    "quality_rate": {"target": 95, "thresh_y": 90, "thresh_r": 85, "direction": "higher_is_better"},
    "delivery_rate": {"target": 98, "thresh_y": 93, "thresh_r": 88, "direction": "higher_is_better"},
    "productivity_rate": {"target": 90, "thresh_y": 85, "thresh_r": 78, "direction": "higher_is_better"},
    "NCR": {"target": 0, "thresh_y": 1, "thresh_r": 2, "direction": "lower_is_better"},
}


def compute_entry(short_code: str, target_val: float, direction: str,
                  thresh_y: float, thresh_r: float, seed_str: str):
    """Generate a deterministic entry value and green/red status."""
    r = det_hash(seed_str)

    if direction == "lower_is_better":
        if r < 0.85:
            actual = 0.0
        elif r < 0.92:
            actual = 1.0
        else:
            actual = float(round(1 + r * 3))
        status = "green" if actual <= target_val else "red"
    else:
        if r < 0.85:
            actual = round(target_val + r * 5, 1)
        elif r < 0.95:
            actual = round(thresh_y - 2 + r * 5, 1)
        else:
            actual = round(thresh_r - 5 + r * 8, 1)
        status = "green" if actual >= target_val else "red"

    return actual, status


ADMIN_ID = UUID("0f91935d-fed8-4d7f-b07a-bc8075e17bb0")


async def populate():
    async with async_session() as db:
        # 1. Load all cells with department names
        result = await db.execute(
            select(Cell).options(joinedload(Cell.department))
        )
        cells = result.unique().scalars().all()
        print(f"Found {len(cells)} cells")

        # 2. Load non-formula metric definitions
        result = await db.execute(
            select(MetricDefinition).where(
                and_(
                    MetricDefinition.is_active == True,
                    MetricDefinition.formula.is_(None),
                )
            )
        )
        metrics = result.scalars().all()
        print(f"Found {len(metrics)} metrics: {[m.short_code for m in metrics]}")

        # 3. Load existing targets to avoid duplicates
        result = await db.execute(
            select(MetricTarget.metric_id, MetricTarget.scope_id).where(
                MetricTarget.scope_type == "cell"
            )
        )
        existing_targets = {(row[0], row[1]) for row in result.all()}
        print(f"Existing targets: {len(existing_targets)}")

        # 4. Load existing entries to avoid duplicates
        result = await db.execute(
            select(MetricEntry.metric_id, MetricEntry.scope_id, MetricEntry.entry_date).where(
                MetricEntry.scope_type == "cell"
            )
        )
        existing_entries = {(row[0], row[1], row[2]) for row in result.all()}
        print(f"Existing entries: {len(existing_entries)}")

        # 5. Date range: all weekdays of current month up to today
        today = date.today()
        first_of_month = date(today.year, today.month, 1)

        targets_created = 0
        entries_created = 0

        for cell in cells:
            dept_name = cell.department.name if cell.department else "Unknown"

            for metric in metrics:
                tc = TARGET_CONFIGS.get(metric.short_code)
                if not tc:
                    continue

                # Create target if missing
                if (metric.id, cell.id) not in existing_targets:
                    db.add(MetricTarget(
                        metric_id=metric.id,
                        scope_type="cell",
                        scope_id=cell.id,
                        target_value=tc["target"],
                        threshold_yellow=tc["thresh_y"],
                        threshold_red=tc["thresh_r"],
                        effective_from=first_of_month - timedelta(days=365),
                    ))
                    targets_created += 1

                # Create entries for each weekday
                d = first_of_month
                while d <= today:
                    if d.weekday() < 5 and (metric.id, cell.id, d) not in existing_entries:
                        seed_str = f"{cell.name}-{dept_name}-{metric.short_code[0].upper()}-{d.isoformat()}"
                        actual, status = compute_entry(
                            metric.short_code, tc["target"], tc["direction"],
                            tc["thresh_y"], tc["thresh_r"], seed_str,
                        )

                        # Add weight_value for delivery metric
                        weight_value = None
                        if metric.short_code == "delivery_rate" and cell.production_volume:
                            weight_hash = det_hash(f"weight-{cell.name}-{d.isoformat()}")
                            weight_value = round(cell.production_volume * (0.8 + weight_hash * 0.4), 1)

                        db.add(MetricEntry(
                            metric_id=metric.id,
                            scope_type="cell",
                            scope_id=cell.id,
                            entry_date=d,
                            actual_value=actual,
                            weight_value=weight_value,
                            status=status,
                            entered_by=ADMIN_ID,
                        ))
                        entries_created += 1
                    d += timedelta(days=1)

        await db.commit()

        print(f"\nPopulation complete!")
        print(f"  Targets created: {targets_created}")
        print(f"  Entries created: {entries_created}")
        print(f"  Total targets now: {len(existing_targets) + targets_created}")
        print(f"  Total entries now: {len(existing_entries) + entries_created}")


if __name__ == "__main__":
    asyncio.run(populate())
