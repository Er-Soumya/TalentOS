"""Interview assignments: the HR assigns a round to a panelist, reads the result and decides what happens next.
The Admin can only watch (read-only). An HR sees only the assignments of their own opportunities."""
import re
from datetime import date, datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..access import get_application, opp_condition
from ..database import get_db
from ..deps import get_current_user, get_owned, require_hr
from ..models import Application, Evaluation, Interview, InterviewAssignment, Opportunity, Resume, User
from ..schemas import AssignmentDecisionIn, AssignmentIn
from ..serializers import iso
from ..services.evaluation_logic import hr_decision, rating_label, validate_assignment

router = APIRouter(prefix="/api/assignments", tags=["assignments"])
ROUND_LABEL = {"hr": "HR round", "technical": "Technical round", "managerial": "Managerial round"}
TIME_RE = re.compile(r"([01]\d|2[0-3]):[0-5]\d")


def _names(db, org_id):
    return {u.id: u.name for u in db.scalars(select(User).where(User.org_id == org_id)).all()}


def assignment_item(a, app, r, o, names):
    return {
        "id": a.id, "application_id": a.application_id, "candidate": r.name, "resume_id": r.id, "opportunity_id": o.id,
        "opportunity_code": o.code, "role": o.role, "round": a.round, "panelist_id": a.panelist_id,
        "panelist": names.get(a.panelist_id, "Removed user") if a.panelist_id else "Removed user",
        "assigned_by": names.get(a.assigned_by_id, "—") if a.assigned_by_id else "—",
        "status": a.status, "scheduled_date": iso(a.scheduled_date), "scheduled_time": a.scheduled_time, "meeting_link": a.meeting_link,
        "score": round(a.score, 1) if a.score is not None else None,
        "rating": rating_label(a.score) if a.score is not None else None,
        "recommendation": a.recommendation, "hr_decision": a.hr_decision, "stage": app.stage,
        "assigned_on": iso(a.created_at.date()) if a.created_at else None,
        "completed_on": iso(a.completed_at.date()) if a.completed_at else None,
    }


@router.get("")
def list_assignments(status: Optional[str] = None, opportunity_id: Optional[int] = None, db: Session = Depends(get_db),
                     user: User = Depends(get_current_user)):
    stmt = (select(InterviewAssignment, Application, Resume, Opportunity)
            .join(Application, Application.id == InterviewAssignment.application_id)
            .join(Resume, Resume.id == Application.resume_id)
            .join(Opportunity, Opportunity.id == Application.opportunity_id)
            .where(InterviewAssignment.org_id == user.org_id, opp_condition(user)).order_by(InterviewAssignment.updated_at.desc()))
    if status:
        stmt = stmt.where(InterviewAssignment.status == status)
    if opportunity_id:
        stmt = stmt.where(Application.opportunity_id == opportunity_id)
    names = _names(db, user.org_id)
    return [assignment_item(a, ap, r, o, names) for a, ap, r, o in db.execute(stmt).all()]


@router.get("/{aid}")
def assignment_detail(aid: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """The full result of one interview: questions, the panelist's ratings and comments."""
    a = get_owned(db, InterviewAssignment, aid, user.org_id, "Assignment")
    app = get_application(db, user, a.application_id)
    out = assignment_item(a, app, db.get(Resume, app.resume_id), db.get(Opportunity, app.opportunity_id), _names(db, user.org_id))
    out.update({"questions": a.questions or [], "ratings": a.ratings or {}, "comments": a.comments, "note": a.note})
    return out


@router.post("", status_code=201)
def assign_interview(body: AssignmentIn, db: Session = Depends(get_db), user: User = Depends(require_hr)):
    app = get_application(db, user, body.application_id)
    panelist = db.get(User, body.panelist_id)
    if panelist is None or panelist.org_id != user.org_id or panelist.role != "panelist" or not panelist.is_active:
        raise HTTPException(status_code=422, detail="Choose an active panelist from your team")
    if app.stage in ("rejected", "offered", "joined"):
        raise HTTPException(status_code=409, detail="This candidate is no longer in the interview process")
    evaluated = set(db.scalars(select(Evaluation.round).where(Evaluation.application_id == app.id)).all())
    open_rounds = set(db.scalars(select(InterviewAssignment.round).where(InterviewAssignment.application_id == app.id,
                                                                         InterviewAssignment.status != "completed")).all())
    try:
        validate_assignment(body.round, evaluated, open_rounds)
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))
    day = None
    if body.date or body.time:
        try:
            day = date.fromisoformat(body.date or "")
        except ValueError:
            raise HTTPException(status_code=422, detail="Date must be YYYY-MM-DD")
        if not TIME_RE.fullmatch(body.time or ""):
            raise HTTPException(status_code=422, detail="Time must be HH:MM (24-hour)")
    opp, r = db.get(Opportunity, app.opportunity_id), db.get(Resume, app.resume_id)
    a = InterviewAssignment(org_id=user.org_id, application_id=app.id, round=body.round, panelist_id=panelist.id, assigned_by_id=user.id,
                            status="assigned", scheduled_date=day, scheduled_time=body.time or "", meeting_link=body.meeting_link.strip(),
                            note=body.note.strip())
    db.add(a)
    if day:  # it also appears in the calendar
        db.add(Interview(org_id=user.org_id, application_id=app.id, candidate_name=r.name, role=opp.role, opportunity_code=opp.code, date=day,
                         time=body.time, round=ROUND_LABEL[body.round], meeting_link=body.meeting_link.strip(), participants=[panelist.name], created_by_id=user.id))
    db.commit()
    db.refresh(a)
    return assignment_item(a, app, r, opp, _names(db, user.org_id))


@router.post("/{aid}/decision")
def decide(aid: int, body: AssignmentDecisionIn, db: Session = Depends(get_db), user: User = Depends(require_hr)):
    """After reading the panelist's result: advance (go ahead), select (move to the offer section) or reject."""
    a = get_owned(db, InterviewAssignment, aid, user.org_id, "Assignment")
    if a.status != "completed":
        raise HTTPException(status_code=409, detail="The panelist has not finished this interview yet")
    if a.hr_decision:
        raise HTTPException(status_code=409, detail="A decision was already recorded for this interview")
    app = get_application(db, user, a.application_id)
    try:
        app.stage = hr_decision(app.stage, body.action)
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))
    a.hr_decision = body.action
    db.commit()
    return {"id": a.id, "hr_decision": a.hr_decision, "stage": app.stage}


@router.delete("/{aid}")
def cancel_assignment(aid: int, db: Session = Depends(get_db), user: User = Depends(require_hr)):
    """Cancel an interview that the panelist has not started submitting yet."""
    a = get_owned(db, InterviewAssignment, aid, user.org_id, "Assignment")
    get_application(db, user, a.application_id)  # an HR can only cancel interviews of their own opportunities
    if a.status != "assigned":
        raise HTTPException(status_code=409, detail="Only interviews that are still waiting for the panelist can be cancelled")
    db.delete(a)
    db.commit()
    return {"ok": True}
