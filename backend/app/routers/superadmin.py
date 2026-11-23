"""Super Admin (the platform owner): organizations, their members, a platform-wide user list, the audit log and system status."""
import re
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, or_, select, text
from sqlalchemy.orm import Session

from ..config import settings
from ..database import engine, get_db
from ..deps import require_super
from ..models import Application, AuditLog, Opportunity, Organization, Resume, User
from ..schemas import OrgCreateIn, OrgUpdateIn, SuperMemberIn, UserAdminUpdate
from ..security import generate_password, hash_password
from ..serializers import iso
from ..services import llm
from ..services.audit import audit
from ..services.team_stats import member_metrics
from .team import member_out

router = APIRouter(prefix="/api/super", tags=["super admin"])
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
STARTED = datetime.now(timezone.utc)


def _email(value):
    e = (value or "").strip().lower()
    if not EMAIL_RE.match(e):
        raise HTTPException(status_code=422, detail="Enter a valid email address")
    return e


def _password(value):
    pw = (value or "").strip()
    if pw and len(pw) < 8:
        raise HTTPException(status_code=422, detail="Password must be at least 8 characters")
    return pw or generate_password()


def _org(db, oid):
    o = db.get(Organization, oid)
    if o is None or o.is_platform:
        raise HTTPException(status_code=404, detail="Organization not found")
    return o


def _counts(db, model, extra=None):
    stmt = select(model.org_id, func.count()).group_by(model.org_id)
    if extra is not None:
        stmt = stmt.where(extra)
    return dict(db.execute(stmt).all())


def _org_rows(db, orgs):
    users = {}
    for oid, role, n in db.execute(select(User.org_id, User.role, func.count()).group_by(User.org_id, User.role)).all():
        users.setdefault(oid, {})[role] = n
    admins = {}
    for u in db.scalars(select(User).where(User.role == "admin").order_by(User.id)).all():
        admins.setdefault(u.org_id, u)
    resumes, opps, apps = _counts(db, Resume, Resume.in_database.is_(True)), _counts(db, Opportunity), _counts(db, Application)
    out = []
    for o in orgs:
        c, a = users.get(o.id, {}), admins.get(o.id)
        out.append({"id": o.id, "name": o.name, "email": o.email, "phone": o.phone, "is_active": o.is_active,
                    "created_on": iso(o.created_at.date()) if o.created_at else None,
                    "admin_name": a.name if a else "—", "admin_email": a.email if a else "—",
                    "admins": c.get("admin", 0), "hr": c.get("hr", 0), "panelists": c.get("panelist", 0),
                    "resumes": resumes.get(o.id, 0), "opportunities": opps.get(o.id, 0), "candidates": apps.get(o.id, 0)})
    return out


def _client_orgs(db):
    return db.scalars(select(Organization).where(Organization.is_platform.is_(False)).order_by(Organization.created_at.desc(), Organization.id.desc())).all()


@router.get("/overview")
def overview(db: Session = Depends(get_db)):
    orgs = _client_orgs(db)
    ids = [o.id for o in orgs]
    roles = dict(db.execute(select(User.role, func.count()).where(User.org_id.in_(ids)).group_by(User.role)).all()) if ids else {}
    resumes, opps, apps = _counts(db, Resume, Resume.in_database.is_(True)), _counts(db, Opportunity), _counts(db, Application)
    months = Counter(o.created_at.strftime("%Y-%m") for o in orgs if o.created_at)
    today = datetime.now(timezone.utc)
    last6 = []
    for i in range(5, -1, -1):
        y, m = today.year, today.month - i
        while m <= 0:
            y, m = y - 1, m + 12
        last6.append({"month": f"{y}-{m:02d}", "organizations": months.get(f"{y}-{m:02d}", 0)})
    return {"organizations": len(orgs), "active_organizations": sum(1 for o in orgs if o.is_active), "admins": roles.get("admin", 0),
            "hr": roles.get("hr", 0), "panelists": roles.get("panelist", 0),
            "resumes": sum(resumes.get(i, 0) for i in ids), "opportunities": sum(opps.get(i, 0) for i in ids), "candidates": sum(apps.get(i, 0) for i in ids),
            "monthly": last6, "recent_organizations": _org_rows(db, orgs[:5])}


@router.get("/organizations")
def list_organizations(db: Session = Depends(get_db)):
    return _org_rows(db, _client_orgs(db))


@router.post("/organizations", status_code=201)
def create_organization(body: OrgCreateIn, db: Session = Depends(get_db), user: User = Depends(require_super)):
    """Create an organization together with its Admin login. The temporary password is returned once."""
    email, name = _email(body.email), body.org_name.strip()
    if not name or not body.admin_name.strip():
        raise HTTPException(status_code=422, detail="Organization name and admin name are required")
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status_code=409, detail="A user with this email already exists")
    pw = _password(body.password)
    org = Organization(name=name, email=email, phone=body.phone.strip())
    db.add(org)
    db.flush()
    db.add(User(org_id=org.id, name=body.admin_name.strip(), email=email, phone=body.phone.strip(), password_hash=hash_password(pw), role="admin", must_change_password=True))
    audit(db, user, "org_created", name, f"admin: {email}", org_id=org.id, org_name=name)
    db.commit()
    return {"organization": _org_rows(db, [org])[0], "temporary_password": pw}


@router.patch("/organizations/{oid}")
def update_organization(oid: int, body: OrgUpdateIn, db: Session = Depends(get_db), user: User = Depends(require_super)):
    o = _org(db, oid)
    changes = []
    if body.name is not None:
        if not body.name.strip():
            raise HTTPException(status_code=422, detail="Organization name is required")
        o.name = body.name.strip()
        changes.append("name")
    if body.phone is not None:
        o.phone = body.phone.strip()
    if body.is_active is not None and body.is_active != o.is_active:
        o.is_active = body.is_active
        changes.append("activated" if body.is_active else "deactivated")
    if changes:
        audit(db, user, "org_updated", o.name, ", ".join(changes), org_id=o.id, org_name=o.name)
    db.commit()
    return _org_rows(db, [o])[0]


@router.delete("/organizations/{oid}")
def delete_organization(oid: int, db: Session = Depends(get_db), user: User = Depends(require_super)):
    """Delete an organization with ALL of its data (users, opportunities, resumes, candidates, interviews). This cannot be undone."""
    o = _org(db, oid)
    for path in db.scalars(select(Resume.stored_path).where(Resume.org_id == o.id)).all():
        if path:
            Path(path).unlink(missing_ok=True)
    audit(db, user, "org_deleted", o.name, "all data removed", org_id=o.id, org_name=o.name)
    db.delete(o)  # the database removes everything that belongs to it (ON DELETE CASCADE)
    db.commit()
    return {"ok": True}


@router.get("/organizations/{oid}/members")
def organization_members(oid: int, db: Session = Depends(get_db)):
    o = _org(db, oid)
    users = db.scalars(select(User).where(User.org_id == o.id).order_by(User.role, User.name)).all()
    stats = member_metrics(db, o.id)
    return [member_out(u, stats[u.id]) for u in users]


@router.post("/organizations/{oid}/members", status_code=201)
def add_member(oid: int, body: SuperMemberIn, db: Session = Depends(get_db), user: User = Depends(require_super)):
    """Add an Admin, HR or Panelist to an organization."""
    o = _org(db, oid)
    email = _email(body.email)
    if not body.name.strip():
        raise HTTPException(status_code=422, detail="Name is required")
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status_code=409, detail="A user with this email already exists")
    pw = _password(body.password)
    u = User(org_id=o.id, name=body.name.strip(), email=email, phone=body.phone.strip(), password_hash=hash_password(pw), role=body.role, must_change_password=True)
    db.add(u)
    audit(db, user, "member_added", email, f"{body.role} in {o.name}", org_id=o.id, org_name=o.name)
    db.commit()
    db.refresh(u)
    return {"member": member_out(u), "temporary_password": pw}


@router.get("/users")
def all_users(q: str = "", role: str = "", org_id: int = 0, active: str = "", db: Session = Depends(get_db)):
    """Every user of every client organization (the Super Admin's own account is not listed)."""
    stmt = select(User, Organization).join(Organization, Organization.id == User.org_id).where(User.role != "super_admin")
    if q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(User.name.ilike(like), User.email.ilike(like), Organization.name.ilike(like)))
    if role:
        stmt = stmt.where(User.role == role)
    if org_id:
        stmt = stmt.where(User.org_id == org_id)
    if active in ("true", "false"):
        stmt = stmt.where(User.is_active.is_(active == "true"))
    rows = db.execute(stmt.order_by(Organization.name, User.role, User.name).limit(500)).all()
    return [{**member_out(u), "org_id": o.id, "org_name": o.name, "org_active": o.is_active} for u, o in rows]


def _target(db, uid):
    u = db.get(User, uid)
    if u is None or u.role == "super_admin":
        raise HTTPException(status_code=404, detail="User not found")
    return u


@router.patch("/users/{uid}")
def update_user(uid: int, body: UserAdminUpdate, db: Session = Depends(get_db), user: User = Depends(require_super)):
    u = _target(db, uid)
    changes = []
    if body.name is not None:
        if not body.name.strip():
            raise HTTPException(status_code=422, detail="Name is required")
        u.name = body.name.strip()
        changes.append("name")
    if body.phone is not None:
        u.phone = body.phone.strip()
    if body.email is not None:
        email = _email(body.email)
        if email != u.email:
            if db.scalar(select(User.id).where(User.email == email)):
                raise HTTPException(status_code=409, detail="A user with this email already exists")
            u.email = email
            changes.append("email")
    if body.is_active is not None and body.is_active != u.is_active:
        u.is_active = body.is_active
        changes.append("activated" if body.is_active else "deactivated")
    temp = None
    if body.reset_password or (body.password or "").strip():
        temp = _password(body.password)
        u.password_hash = hash_password(temp)
        u.must_change_password = True
        changes.append("password reset")
    if changes:
        audit(db, user, "user_updated", u.email, ", ".join(changes), org_id=u.org_id)
    db.commit()
    db.refresh(u)
    return {"member": member_out(u), "temporary_password": temp}


@router.delete("/users/{uid}")
def delete_user(uid: int, db: Session = Depends(get_db), user: User = Depends(require_super)):
    u = _target(db, uid)
    audit(db, user, "user_deleted", u.email, u.role, org_id=u.org_id)
    db.delete(u)
    db.commit()
    return {"ok": True}


@router.get("/audit")
def audit_log(limit: int = 200, action: str = "", org_id: int = 0, q: str = "", db: Session = Depends(get_db)):
    limit = max(1, min(limit, 500))
    stmt = select(AuditLog)
    if action:
        stmt = stmt.where(AuditLog.action == action)
    if org_id:
        stmt = stmt.where(AuditLog.org_id == org_id)
    if q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(AuditLog.actor_name.ilike(like), AuditLog.target.ilike(like), AuditLog.detail.ilike(like), AuditLog.org_name.ilike(like)))
    rows = db.scalars(stmt.order_by(AuditLog.id.desc()).limit(limit)).all()
    actions = [a for (a,) in db.execute(select(AuditLog.action).distinct().order_by(AuditLog.action)).all()]
    return {"actions": actions, "rows": [{"id": r.id, "at": r.created_at.isoformat() if r.created_at else None, "actor": r.actor_name or "—", "role": r.actor_role,
                                          "org": r.org_name, "org_id": r.org_id, "action": r.action, "target": r.target, "detail": r.detail} for r in rows]}


@router.get("/system")
def system_status(db: Session = Depends(get_db)):
    """Read-only health of the platform (what is running and how it is configured)."""
    try:
        started = time.perf_counter()
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        db_ok, db_ms = True, round((time.perf_counter() - started) * 1000)
    except Exception:  # noqa: BLE001
        db_ok, db_ms = False, None
    return {
        "database": {"ok": db_ok, "ms": db_ms},
        "ai": {"provider": llm.provider(), "model": llm.model_name() if llm.is_enabled() else None, "configured": llm.is_enabled(), "ready": llm.check_ready()},
        "otp_mode": settings.otp_mode, "email_configured": bool(settings.smtp_host), "signup_open": settings.allow_signup,
        "max_upload_mb": settings.max_upload_mb, "max_match_batch": settings.max_match_batch,
        "started_at": STARTED.isoformat(), "version": "1.0.0",
        "totals": {"users": db.scalar(select(func.count()).select_from(User).where(User.role != "super_admin")) or 0,
                   "audit_rows": db.scalar(select(func.count()).select_from(AuditLog)) or 0},
    }
