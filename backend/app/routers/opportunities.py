"""Opportunity creation: CRUD, system-generated IDs, AI job-description generation / extraction.
An HR sees and manages only the opportunities they own. The Admin sees everyone's and can assign an opportunity to an HR."""
import os
import random
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..access import get_opportunity, opp_condition
from ..database import get_db
from ..deps import get_current_user
from ..models import Opportunity, User
from ..schemas import JdGenerateIn, OpportunityIn
from ..serializers import opp_out
from ..services.content_service import generate_jd
from ..services.matching_logic import years_range_from_label
from ..services.skills import canon, dedupe
from ..services.text_extract import extract_text

router = APIRouter(prefix="/api/opportunities", tags=["opportunities"])


def _new_code(db, org_id):
    year = date.today().year
    for _ in range(50):
        code = f"OPP-{year}-{random.randint(1000, 9999)}"
        if not db.scalar(select(Opportunity.id).where(Opportunity.org_id == org_id, Opportunity.code == code)):
            return code
    raise HTTPException(status_code=500, detail="Could not generate an opportunity ID")


def _owner(db, user, owner_id):
    """An HR always owns what they create. An Admin can pick the HR (or keep it for himself)."""
    if user.role == "hr" or not owner_id:
        return user
    u = db.get(User, owner_id)
    if u is None or u.org_id != user.org_id or u.role != "hr" or not u.is_active:
        raise HTTPException(status_code=422, detail="Choose an active HR from your team")
    return u


def _apply(o, body):
    role = body.role.strip()
    must = dedupe(body.must_skills)
    if not role:
        raise HTTPException(status_code=422, detail="Required role is missing")
    if not must:
        raise HTTPException(status_code=422, detail="Add at least one must-have skill")
    lo, hi = years_range_from_label(body.experience)
    must_keys = {s.lower() for s in must}
    o.role, o.experience = role, body.experience.strip()
    o.min_years, o.max_years = lo, hi
    o.ctc, o.location, o.mode = body.ctc.strip(), body.location.strip(), body.mode.strip()
    o.positions, o.status = body.positions, body.status
    o.must_skills = must
    o.nice_skills = [s for s in dedupe(body.nice_skills) if canon(s).lower() not in must_keys]
    o.jd_text = body.jd_text.strip()


@router.get("/new-code")
def new_code(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """A free opportunity ID to show on the 'Create opportunity' page."""
    return {"code": _new_code(db, user.org_id)}


@router.get("")
def list_opportunities(status: Optional[str] = None, q: Optional[str] = None, db: Session = Depends(get_db),
                       user: User = Depends(get_current_user)):
    stmt = select(Opportunity).where(Opportunity.org_id == user.org_id, opp_condition(user)).order_by(Opportunity.created_at.desc(), Opportunity.id.desc())
    if status:
        stmt = stmt.where(Opportunity.status == status)
    rows = db.scalars(stmt).all()
    if q:
        ql = q.lower()
        rows = [o for o in rows if ql in f"{o.code} {o.role} {o.recruiter} {o.location}".lower()]
    return [opp_out(o) for o in rows]


@router.post("", status_code=201)
def create_opportunity(body: OpportunityIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    code = (body.code or "").strip().upper()
    if not code or db.scalar(select(Opportunity.id).where(Opportunity.org_id == user.org_id, Opportunity.code == code)):
        code = _new_code(db, user.org_id)
    owner = _owner(db, user, body.owner_id)
    o = Opportunity(org_id=user.org_id, code=code, created_by_id=user.id, owner_id=owner.id, recruiter=owner.name)
    _apply(o, body)
    db.add(o)
    db.commit()
    db.refresh(o)
    return opp_out(o)


@router.get("/{opp_id}")
def get_one(opp_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return opp_out(get_opportunity(db, user, opp_id))


@router.put("/{opp_id}")
def update_opportunity(opp_id: int, body: OpportunityIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    o = get_opportunity(db, user, opp_id)
    _apply(o, body)
    if user.role == "admin" and body.owner_id and body.owner_id != o.owner_id:  # only an Admin can hand it to another HR
        owner = _owner(db, user, body.owner_id)
        o.owner_id, o.recruiter = owner.id, owner.name
    db.commit()
    db.refresh(o)
    return opp_out(o)


@router.delete("/{opp_id}")
def delete_opportunity(opp_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    db.delete(get_opportunity(db, user, opp_id))
    db.commit()
    return {"ok": True}


@router.post("/generate-jd")
def generate_job_description(body: JdGenerateIn, user: User = Depends(get_current_user)):
    text, ai = generate_jd(body.role, body.experience, body.must_skills, body.nice_skills, body.location, body.mode)
    return {"jd": text, "ai_used": ai}


@router.post("/extract-jd")
def extract_job_description(file: UploadFile = File(...), user: User = Depends(get_current_user)):
    """Upload a JD file (.pdf / .docx / .txt) and get its text back to show in the editor."""
    ext = os.path.splitext(file.filename or "")[1].lower()
    try:
        text = extract_text(file.file.read(), ext)
    except (ValueError, RuntimeError) as e:
        raise HTTPException(status_code=422, detail=str(e))
    return {"text": text}
