"""Team management (Admin): add HR and Panelist members, see their progress, edit, deactivate, reset password, delete."""
import re

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import require_admin, require_staff
from ..models import InterviewAssignment, Opportunity, User
from ..schemas import TeamMemberIn, TeamMemberUpdate
from ..security import generate_password, hash_password
from ..serializers import iso
from ..services.audit import audit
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
    """The password to store. Empty = generate one."""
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
    audit(db, user, "member_added", email, f"{body.role}: {body.name.strip()}")
    db.commit()
    db.refresh(u)
    return {"member": member_out(u), "temporary_password": pw}


@router.patch("/{uid}")
def update_member(uid: int, body: TeamMemberUpdate, db: Session = Depends(get_db), user: User = Depends(require_admin)):
    u = _member(db, user, uid)
    changes = []
    if body.name is not None:
        if not body.name.strip():
            raise HTTPException(status_code=422, detail="Name is required")
        u.name = body.name.strip()
        changes.append("name")
    if body.phone is not None:
        u.phone = body.phone.strip()
    if body.role is not None and body.role != u.role:
        u.role = body.role
        changes.append(f"role={body.role}")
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
        audit(db, user, "member_updated", u.email, ", ".join(changes))
    db.commit()
    db.refresh(u)
    return {"member": member_out(u), "temporary_password": temp}


@router.delete("/{uid}")
def delete_member(uid: int, db: Session = Depends(get_db), user: User = Depends(require_admin)):
    """Remove an HR / Panelist. Work that is still open has to be handed over first, so nothing is left without an owner."""
    u = _member(db, user, uid)
    if u.role == "panelist":
        n = db.scalar(select(func.count()).select_from(InterviewAssignment).where(InterviewAssignment.panelist_id == u.id, InterviewAssignment.status != "completed")) or 0
        if n:
            raise HTTPException(status_code=409, detail=f"{u.name} still has {n} unfinished interview(s). Ask the HR to cancel or re-assign them first, or deactivate this member instead.")
    else:
        n = db.scalar(select(func.count()).select_from(Opportunity).where(Opportunity.owner_id == u.id)) or 0
        if n:
            raise HTTPException(status_code=409, detail=f"{u.name} owns {n} opportunity(ies). Re-assign them to another HR first (Opportunity Creation → Edit), or deactivate this member instead.")
    audit(db, user, "member_deleted", u.email, u.role)
    db.delete(u)
    db.commit()
    return {"ok": True}
