"""Team management (Admin): add HR and Panelist members, see their progress, edit, deactivate, reset password, delete."""
import re

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import require_admin, require_staff
from ..models import User
from ..schemas import TeamMemberIn, TeamMemberUpdate
from ..security import generate_password, hash_password
from ..serializers import iso
from ..services.team_stats import member_metrics

router = APIRouter(prefix="/api/team", tags=["team"])
MEMBER_ROLES = ("hr", "panelist")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def member_out(u, metrics=None):
    return {"id": u.id, "name": u.name, "email": u.email, "phone": u.phone, "role": u.role, "is_active": u.is_active,
            "must_change_password": u.must_change_password, "created_on": iso(u.created_at.date()) if u.created_at else None,
            "metrics": metrics or {}}


def _member(db, admin, uid):
    u = db.get(User, uid)
    if u is None or u.org_id != admin.org_id or u.role not in MEMBER_ROLES:
        raise HTTPException(status_code=404, detail="Team member not found")
    return u


def _password(value):
    """(password to store, was it typed by the admin?). Empty = generate one."""
    pw = (value or "").strip()
    if pw and len(pw) < 8:
        raise HTTPException(status_code=422, detail="Password must be at least 8 characters")
    return pw or generate_password()


@router.get("/panelists")
def list_panelists(db: Session = Depends(get_db), user: User = Depends(require_staff)):
    """Active panelists of this organization (for the 'assign to panelist' dropdown)."""
    rows = db.scalars(select(User).where(User.org_id == user.org_id, User.role == "panelist", User.is_active.is_(True)).order_by(User.name)).all()
    return [{"id": u.id, "name": u.name, "email": u.email} for u in rows]


@router.get("")
def list_team(db: Session = Depends(get_db), user: User = Depends(require_admin)):
    rows = db.scalars(select(User).where(User.org_id == user.org_id, User.role.in_(MEMBER_ROLES)).order_by(User.role, User.name)).all()
    stats = member_metrics(db, user.org_id)
    return [member_out(u, stats[u.id]) for u in rows]


@router.post("", status_code=201)
def add_member(body: TeamMemberIn, db: Session = Depends(get_db), user: User = Depends(require_admin)):
    """Create a login for an HR or Panelist. The temporary password is returned once so the Admin can hand it over."""
    email = body.email.strip().lower()
    if not EMAIL_RE.match(email):
        raise HTTPException(status_code=422, detail="Enter a valid email address")
    if not body.name.strip():
        raise HTTPException(status_code=422, detail="Name is required")
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status_code=409, detail="A user with this email already exists")
    pw = _password(body.password)
    u = User(org_id=user.org_id, name=body.name.strip(), email=email, phone=body.phone.strip(), password_hash=hash_password(pw),
             role=body.role, must_change_password=True)
    db.add(u)
    db.commit()
    db.refresh(u)
    return {"member": member_out(u), "temporary_password": pw}


@router.patch("/{uid}")
def update_member(uid: int, body: TeamMemberUpdate, db: Session = Depends(get_db), user: User = Depends(require_admin)):
    u = _member(db, user, uid)
    if body.name is not None:
        if not body.name.strip():
            raise HTTPException(status_code=422, detail="Name is required")
        u.name = body.name.strip()
    if body.phone is not None:
        u.phone = body.phone.strip()
    if body.role is not None:
        u.role = body.role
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


@router.delete("/{uid}")
def delete_member(uid: int, db: Session = Depends(get_db), user: User = Depends(require_admin)):
    """Remove an HR / Panelist. Their past work stays in the organization; open interviews of a removed panelist can be cancelled and re-assigned."""
    db.delete(_member(db, user, uid))
    db.commit()
    return {"ok": True}
