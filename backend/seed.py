"""Seed script: run with `python seed.py` after migrations are applied."""
import asyncio
import hashlib
from datetime import date, timedelta
from sqlalchemy import select
from app.database import async_session
from app.models.user import User, UserRole
from app.models.org import Organization, Region, Facility, Department, Cell
from app.models.kpi import KPICategory, KPITarget, KPIEntry, MetricDefinition, MetricTarget, MetricEntry
from app.services.auth_service import hash_password

ORG_NAME = "Simpson Strong-Tie"


def det_hash(s: str) -> float:
    """Deterministic hash returning float 0-1."""
    h = hashlib.md5(s.encode()).hexdigest()
    return int(h[:8], 16) / 0xFFFFFFFF


def compute_entry(cat_code: str, target_val: float, direction: str,
                  thresh_y: float, thresh_r: float, seed_str: str):
    """Generate a deterministic entry value and status."""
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


async def seed():
    async with async_session() as db:
        # Only seed into a completely empty database — NEVER delete existing data
        result = await db.execute(select(Organization).limit(1))
        existing_org = result.scalar_one_or_none()
        if existing_org:
            print(f"Database already has data ({existing_org.name}). Skipping seed.")
            return

        # --- Organization hierarchy ---
        org = Organization(name=ORG_NAME)
        db.add(org)
        await db.flush()

        region = Region(name="West Coast", organization_id=org.id)
        db.add(region)
        await db.flush()

        facility = Facility(name="Stockton Plant", region_id=region.id)
        db.add(facility)
        await db.flush()

        dept_configs = ["Connector Assembly", "Fastener Production", "Anchor Systems"]
        departments = []
        for name in dept_configs:
            dept = Department(name=name, facility_id=facility.id)
            db.add(dept)
            departments.append(dept)
        await db.flush()

        cells = []
        cell_labels = {
            "Connector Assembly": [("CA-1", 120.0), ("CA-2", 90.0)],
            "Fastener Production": [("FP-1", 150.0), ("FP-2", 80.0)],
            "Anchor Systems": [("AS-1", 110.0), ("AS-2", 70.0)],
        }
        for dept in departments:
            for cname, vol in cell_labels[dept.name]:
                cell = Cell(name=cname, department_id=dept.id, production_volume=vol)
                db.add(cell)
                cells.append((cell, dept))
        await db.flush()

        # --- KPI Categories ---
        cat_configs = [
            ("Safety", "S", "#16a34a", "lower_is_better", 0),
            ("Quality", "Q", "#2563eb", "higher_is_better", 1),
            ("Delivery", "D", "#7c3aed", "higher_is_better", 2),
            ("Productivity", "P", "#d97706", "higher_is_better", 3),
        ]
        kpi_cats = []
        for name, code, color, direction, order in cat_configs:
            cat = KPICategory(name=name, short_code=code, color=color, direction=direction, sort_order=order)
            db.add(cat)
            kpi_cats.append(cat)
        await db.flush()

        target_configs = {
            "S": {"target": 0, "thresh_y": 1, "thresh_r": 2},
            "Q": {"target": 95, "thresh_y": 90, "thresh_r": 85},
            "D": {"target": 98, "thresh_y": 93, "thresh_r": 88},
            "P": {"target": 90, "thresh_y": 85, "thresh_r": 78},
        }

        # --- Metric Definitions (new system) ---
        metric_configs = [
            ("Safety Incidents", "safety_incidents", "S", "lower_is_better", "count", 0, None, None),
            ("Quality Rate", "quality_rate", "Q", "higher_is_better", "%", 1, None, None),
            ("On-Time Delivery", "delivery_rate", "D", "higher_is_better", "%", 2, "Lines Shipped", "lines"),
            ("Productivity Rate", "productivity_rate", "P", "higher_is_better", "%", 3, None, None),
        ]
        cat_by_code = {c.short_code: c for c in kpi_cats}
        metrics_by_cat_code: dict[str, MetricDefinition] = {}
        for mname, mcode, cat_code, direction, unit, order, wlabel, wunit in metric_configs:
            md = MetricDefinition(
                name=mname, short_code=mcode,
                category_id=cat_by_code[cat_code].id,
                direction=direction, unit=unit,
                applies_to_cell=True,
                applies_to_department=True,
                applies_to_facility=True,
                applies_to_region=True,
                applies_to_organization=True,
                rollup_method="weighted_avg",
                sort_order=order,
                is_primary=True,
                weight_label=wlabel,
                weight_unit=wunit,
            )
            db.add(md)
            metrics_by_cat_code[cat_code] = md
        await db.flush()

        # OEE formula metric (facility-level and above)
        oee = MetricDefinition(
            name="OEE", short_code="oee",
            category_id=cat_by_code["P"].id,
            direction="higher_is_better", unit="%",
            applies_to_cell=False,
            applies_to_department=False,
            applies_to_facility=True,
            applies_to_region=True,
            applies_to_organization=True,
            formula="quality_rate * delivery_rate * productivity_rate / 10000",
            rollup_method="weighted_avg",
            sort_order=10,
        )
        db.add(oee)
        await db.flush()

        # --- Users ---
        admin = User(
            username="admin",
            hashed_password=hash_password("starcraft"),
            first_name="System", last_name="Admin",
            role=UserRole.ADMIN,
        )
        db.add(admin)

        vp = User(
            username="vp.mfg",
            hashed_password=hash_password("changeme123"),
            first_name="Karen", last_name="Mitchell",
            role=UserRole.VP,
            scope_type="organization", scope_id=org.id,
        )
        db.add(vp)

        director = User(
            username="dir.west",
            hashed_password=hash_password("changeme123"),
            first_name="Marcus", last_name="Rivera",
            role=UserRole.DIRECTOR,
            scope_type="region", scope_id=region.id,
        )
        db.add(director)

        supt = User(
            username="supt.stockton",
            hashed_password=hash_password("changeme123"),
            first_name="Linda", last_name="Chen",
            role=UserRole.SUPERINTENDENT,
            scope_type="facility", scope_id=facility.id,
        )
        db.add(supt)

        # Managers (department scope)
        mgr_configs = [
            ("Brian", "Foster", "mgr.connectors"),
            ("Rachel", "Kim", "mgr.fasteners"),
            ("David", "Patel", "mgr.anchors"),
        ]
        for i, (first, last, uname) in enumerate(mgr_configs):
            db.add(User(
                username=uname,
                hashed_password=hash_password("changeme123"),
                first_name=first, last_name=last,
                role=UserRole.MANAGER,
                scope_type="department", scope_id=departments[i].id,
            ))

        # Supervisors (cell scope — first cell per department)
        sup_configs = [
            ("Tony", "Russo", "sup.ca1"),
            ("Maria", "Gonzalez", "sup.fp1"),
            ("Steve", "Park", "sup.as1"),
        ]
        for i, (first, last, uname) in enumerate(sup_configs):
            cell_idx = i * 2
            db.add(User(
                username=uname,
                hashed_password=hash_password("changeme123"),
                first_name=first, last_name=last,
                role=UserRole.SUPERVISOR,
                scope_type="cell", scope_id=cells[cell_idx][0].id,
            ))

        # Operators (cell scope — second cell per department)
        op_configs = [
            ("Jenny", "Liu", "op.ca2"),
            ("Carlos", "Mendez", "op.fp2"),
            ("Aisha", "Williams", "op.as2"),
        ]
        for i, (first, last, uname) in enumerate(op_configs):
            cell_idx = i * 2 + 1
            db.add(User(
                username=uname,
                hashed_password=hash_password("changeme123"),
                first_name=first, last_name=last,
                role=UserRole.OPERATOR,
                scope_type="cell", scope_id=cells[cell_idx][0].id,
            ))

        await db.flush()
        entered_by_id = admin.id

        # --- KPI Targets/entries + MetricTargets/MetricEntries (current month weekdays) ---
        today = date.today()
        year, month = today.year, today.month
        first_of_month = date(year, month, 1)

        for cell, dept in cells:
            for cat in kpi_cats:
                tc = target_configs[cat.short_code]
                metric = metrics_by_cat_code[cat.short_code]

                # Legacy KPITarget
                db.add(KPITarget(
                    category_id=cat.id, cell_id=cell.id,
                    target_value=tc["target"],
                    threshold_yellow=tc["thresh_y"],
                    threshold_red=tc["thresh_r"],
                    effective_from=first_of_month - timedelta(days=365),
                ))

                # New MetricTarget
                db.add(MetricTarget(
                    metric_id=metric.id,
                    scope_type="cell",
                    scope_id=cell.id,
                    target_value=tc["target"],
                    threshold_yellow=tc["thresh_y"],
                    threshold_red=tc["thresh_r"],
                    effective_from=first_of_month - timedelta(days=365),
                ))

                d = first_of_month
                while d <= today:
                    if d.weekday() < 5:
                        seed_str = f"{cell.name}-{dept.name}-{cat.short_code}-{d.isoformat()}"
                        actual, entry_status = compute_entry(
                            cat.short_code, tc["target"], cat.direction,
                            tc["thresh_y"], tc["thresh_r"], seed_str,
                        )

                        # Legacy KPIEntry
                        db.add(KPIEntry(
                            category_id=cat.id, cell_id=cell.id,
                            entry_date=d, actual_value=actual,
                            status=entry_status,
                            entered_by=entered_by_id,
                        ))

                        # New MetricEntry
                        db.add(MetricEntry(
                            metric_id=metric.id,
                            scope_type="cell",
                            scope_id=cell.id,
                            entry_date=d,
                            actual_value=actual,
                            status=entry_status,
                            entered_by=entered_by_id,
                        ))
                    d += timedelta(days=1)

        await db.commit()
        print("Seed data created successfully!")
        print(f"  Organization: {ORG_NAME}")
        print("  Admin:          admin / starcraft")
        print("  VP:             vp.mfg / changeme123")
        print("  Director:       dir.west / changeme123")
        print("  Superintendent: supt.stockton / changeme123")
        print("  Manager:        mgr.connectors / changeme123")
        print("  Supervisor:     sup.ca1 / changeme123")
        print("  Operator:       op.ca2 / changeme123")


if __name__ == "__main__":
    asyncio.run(seed())
