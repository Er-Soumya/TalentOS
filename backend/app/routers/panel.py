"""Panelist area: only the interviews assigned to the logged-in panelist. Results are visible to HR / Admin, never to other panelists."""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import require_panelist
from ..models import Application, Evaluation, InterviewAssignment, Opportunity, Resume, User
from ..schemas import PanelRecommendIn, PanelSubmitIn
from ..serializers import iso
from ..services.evaluation_logic import panel_suggestion, rating_label, score_ratings
from .evaluations import round_questions

router = APIRouter(prefix="/api/panel", tags=["panelist"])


def _mine(db, user, aid):
    a = db.get(InterviewAssignment, aid)
    if a is None or a.panelist_id != user.id:
        raise HTTPException(status_code=404, detail="Interview not found")
    return a


def _brief(a, app, r, o):
    return {
        "id": a.id, "candidate": r.name, "title": r.title, "role": o.role, "opportunity_code": o.code, "round": a.round, "status": a.status,
        "scheduled_date": iso(a.scheduled_date), "scheduled_time": a.scheduled_time, "meeting_link": a.meeting_link, "note": a.note,
        "score": round(a.score, 1) if a.score is not None else None, "rating": rating_label(a.score) if a.score is not None else None,
        "recommendation": a.recommendation, "assigned_on": iso(a.created_at.date()) if a.created_at else None,
        "completed_on": iso(a.completed_at.date()) if a.completed_at else None,
    }


def _rows(db, user, aid=None):
    stmt = (select(InterviewAssignment, Application, Resume, Opportunity)
            .join(Application, Application.id == InterviewAssignment.application_id)
            .join(Resume, Resume.id == Application.resume_id)
            .join(Opportunity, Opportunity.id == Application.opportunity_id)
            .where(InterviewAssignment.panelist_id == user.id))
    if aid is not None:
        stmt = stmt.where(InterviewAssignment.id == aid)
    return db.execute(stmt.order_by(InterviewAssignment.created_at.desc())).all()


@router.get("/assignments")
def my_assignments(db: Session = Depends(get_db), user: User = Depends(require_panelist)):
    return [_brief(a, ap, r, o) for a, ap, r, o in _rows(db, user)]


@router.get("/assignments/{aid}")
def my_assignment(aid: int, db: Session = Depends(get_db), user: User = Depends(require_panelist)):
    """One interview: the candidate's professional profile (no contact details), the job, and the questions."""
    _mine(db, user, aid)
    a, app, r, o = _rows(db, user, aid)[0]
    if not a.questions:  # generate once, so the questions do not change between opening and submitting
        a.questions, _ = round_questions(a.round, o)
        db.commit()
    out = _brief(a, app, r, o)
    out.update({
        "questions": a.questions, "ratings": a.ratings or {}, "comments": a.comments,
        "opportunity": {"role": o.role, "must_skills": o.must_skills or [], "nice_skills": o.nice_skills or [], "experience": o.experience, "jd": o.jd_text},
        "profile": {"name": r.name, "title": r.title, "years": r.total_years, "location": r.location, "skills": r.skills or [],
                    "education": r.education or [], "summary": r.summary, "experience": r.experience or []},
    })
    return out


@router.post("/assignments/{aid}/submit")
def submit_ratings(aid: int, body: PanelSubmitIn, db: Session = Depends(get_db), user: User = Depends(require_panelist)):
    """Save the ratings and comments. The panelist then sees the result and decides: recommend or not."""
    a = _mine(db, user, aid)
    if a.status != "assigned":
        raise HTTPException(status_code=409, detail="This interview was already submitted")
    if not a.questions:
        raise HTTPException(status_code=409, detail="Open the interview first so the questions can be prepared")
    try:
        score = score_ratings(body.ratings, len(a.questions))
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    a.ratings, a.comments, a.score, a.status = body.ratings, body.comments.strip(), score, "submitted"
    ev = db.scalar(select(Evaluation).where(Evaluation.application_id == a.application_id, Evaluation.round == a.round))
    if ev is None:
        ev = Evaluation(org_id=a.org_id, application_id=a.application_id, round=a.round)
        db.add(ev)
    ev.ratings, ev.score, ev.comments, ev.evaluator_id = body.ratings, score, body.comments.strip(), user.id
    db.commit()
    return {"score": round(score, 1), "rating": rating_label(score), "suggestion": "recommended" if panel_suggestion(score) else "not_recommended"}


@router.post("/assignments/{aid}/recommend")
def recommend(aid: int, body: PanelRecommendIn, db: Session = Depends(get_db), user: User = Depends(require_panelist)):
    """The panelist's final call after reading the result. The HR is then able to see it."""
    a = _mine(db, user, aid)
    if a.status == "completed":
        raise HTTPException(status_code=409, detail="You already recorded your recommendation")
    if a.status != "submitted":
        raise HTTPException(status_code=409, detail="Submit the ratings first")
    a.recommendation = "recommended" if body.recommend else "not_recommended"
    a.status, a.completed_at = "completed", datetime.now(timezone.utc)
    db.commit()
    return {"id": a.id, "status": a.status, "recommendation": a.recommendation}
