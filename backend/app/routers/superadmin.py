"""Super Admin (the platform owner): manage organizations, their admins and all their members."""
import re
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Application, Opportunity, Organization, Resume, User
from ..schemas import OrgCreateIn, OrgUpdateIn, SuperMemberIn, UserAdminUpdate
from ..security import generate_password, hash_password
from ..serializers import iso
from ..services.team_stats import member_metrics
from .team import member_out

router = APIRouter(prefix="/api/super", tags=["super admin"])
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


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
    resumes, opps = _counts(db, Resume, Resume.in_database.is_(True)), _counts(db, Opportunity)
    apps = _counts(db, Application)
    out = []
    for o in orgs:
        c, a = users.get(o.id, {}), admins.get(o.id)
        out.append({"id": o.id, "name": o.name, "email": o.email, "phone": o.phone, "is_active": o.is_active, "created_on": iso(o.created_at.date()) if o.created_at else None,
                    "admin_name": a.name if a else "—", "admin_email": a.email if a else "—",
                    "admins": c.get("admin", 0), "hr": c.get("hr", 0), "panelists": c.get("panelist", 0),
                    "resumes": resumes.get(o.id, 0), "opportunities": opps.get(o.id, 0), "candidates": apps.get(o.id, 0)})
    return out


@router.get("/overview")
def overview(db: Session = Depends(get_db)):
    orgs = db.scalars(select(Organization).where(Organization.is_platform.is_(False))).all()
    ids = [o.id for o in orgs]
    roles = dict(db.execute(select(User.role, func.count()).where(User.org_id.in_(ids)).group_by(User.role)).all()) if ids else {}
    return {"organizations": len(orgs), "active_organizations": sum(1 for o in orgs if o.is_active), "admins": roles.get("admin", 0),
            "hr": roles.get("hr", 0), "panelists": roles.get("panelist", 0),
            "resumes": sum(_counts(db, Resume, Resume.in_database.is_(True)).get(i, 0) for i in ids),
            "opportunities": sum(_counts(db, Opportunity).get(i, 0) for i in ids)}


@router.get("/organizations")
def list_organizations(db: Session = Depends(get_db)):
    orgs = db.scalars(select(Organization).where(Organization.is_platform.is_(False)).order_by(Organization.created_at.desc(), Organization.id.desc())).all()
    return _org_rows(db, orgs)


@router.post("/organizations", status_code=201)
def create_organization(body: OrgCreateIn, db: Session = Depends(get_db)):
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
    db.commit()
    return {"organization": _org_rows(db, [org])[0], "temporary_password": pw}


@router.patch("/organizations/{oid}")
def update_organization(oid: int, body: OrgUpdateIn, db: Session = Depends(get_db)):
    o = _org(db, oid)
    if body.name is not None:
        if not body.name.strip():
            raise HTTPException(status_code=422, detail="Organization name is required")
        o.name = body.name.strip()
    if body.phone is not None:
        o.phone = body.phone.strip()
    if body.is_active is not None:
        o.is_active = body.is_active
    db.commit()
    return _org_rows(db, [o])[0]


@router.delete("/organizations/{oid}")
def delete_organization(oid: int, db: Session = Depends(get_db)):
    """Delete an organization with ALL of its data (users, opportunities, resumes, candidates, interviews). This cannot be undone."""
    o = _org(db, oid)
    for path in db.scalars(select(Resume.stored_path).where(Resume.org_id == o.id)).all():
        if path:
            Path(path).unlink(missing_ok=True)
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
def add_member(oid: int, body: SuperMemberIn, db: Session = Depends(get_db)):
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
    db.commit()
    db.refresh(u)
    return {"member": member_out(u), "temporary_password": pw}


def _target(db, uid):
    u = db.get(User, uid)
    if u is None or u.role == "super_admin":
        raise HTTPException(status_code=404, detail="User not found")
    return u


@router.patch("/users/{uid}")
def update_user(uid: int, body: UserAdminUpdate, db: Session = Depends(get_db)):
    u = _target(db, uid)
    if body.name is not None:
        if not body.name.strip():
            raise HTTPException(status_code=422, detail="Name is required")
        u.name = body.name.strip()
    if body.phone is not None:
        u.phone = body.phone.strip()
    if body.email is not None:
        email = _email(body.email)
        if email != u.email and db.scalar(select(User.id).where(User.email == email)):
            raise HTTPException(status_code=409, detail="A user with this email already exists")
        u.email = email
    if body.is_active is not None:
        u.is_active = body.is_active
    temp = None
    if body.reset_password or (body.password or "").strip():
        temp = _password(body.password)
        u.password_hash = hash_password(temp)
        u.must_change_password = True
    db.commit()
    db.refresh(u)
    return {"member": member_out(u), "temporary_password": temp}


@router.delete("/users/{uid}")
def delete_user(uid: int, db: Session = Depends(get_db)):
    db.delete(_target(db, uid))
    db.commit()
    return {"ok": True}
