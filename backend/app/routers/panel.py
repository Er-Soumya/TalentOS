"""Panelist area: only the interviews assigned to the logged-in panelist. Results are visible to HR / Admin, never to other panelists."""
import os
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import require_panelist
from ..config import settings
from ..models import Application, Evaluation, InterviewAssignment, Opportunity, Resume, User
from ..schemas import PanelRecommendIn, PanelSubmitIn
from ..serializers import iso, resume_as_parsed
from ..services.ats_service import run_ats
from ..services.evaluation_logic import ROUNDS, panel_suggestion, rating_label, score_ratings
from ..services.resume_parser import parse_resume
from ..services.text_extract import extract_text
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
        "questions": a.questions, "ratings": a.ratings or {}, "comments": a.comments, "ats": r.ats_score,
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


@router.get("/summary")
def summary(db: Session = Depends(get_db), user: User = Depends(require_panelist)):
    """Numbers for the panelist's Overview and Dashboard pages."""
    rows = _rows(db, user)
    pending = [x for x in rows if x[0].status != "completed"]
    done = [x for x in rows if x[0].status == "completed"]
    scores = [x[0].score for x in rows if x[0].score is not None]
    by_round = {}
    for rnd in ROUNDS:
        mine = [x[0] for x in rows if x[0].round == rnd]
        sc = [a.score for a in mine if a.score is not None]
        by_round[rnd] = {"assigned": len(mine), "completed": sum(1 for a in mine if a.status == "completed"),
                         "recommended": sum(1 for a in mine if a.recommendation == "recommended"), "avg_score": round(sum(sc) / len(sc), 1) if sc else None}
    far = "9999-12-31"
    upcoming = sorted(pending, key=lambda x: (iso(x[0].scheduled_date) or far, x[0].scheduled_time or "99:99"))
    return {
        "stats": {"assigned": len(rows), "pending": len(pending), "completed": len(done),
                  "recommended": sum(1 for x in done if x[0].recommendation == "recommended"),
                  "not_recommended": sum(1 for x in done if x[0].recommendation == "not_recommended"),
                  "avg_score": round(sum(scores) / len(scores), 1) if scores else None},
        "by_round": by_round,
        "upcoming": [_brief(*x) for x in upcoming[:5]],
        "recent": [_brief(*x) for x in done[:5]],
    }


@router.get("/fulfilment")
def fulfilment(db: Session = Depends(get_db), user: User = Depends(require_panelist)):
    """Where the candidates you interviewed stand now, and whether your recommendation was followed."""
    out = []
    for a, app, r, o in _rows(db, user):
        if a.status == "assigned":
            continue
        out.append({**_brief(a, app, r, o), "stage": app.stage, "hr_decision": a.hr_decision})
    return out


@router.post("/ats")
def ats_check(assignment_id: Optional[int] = Form(None), target_role: str = Form(""), file: Optional[UploadFile] = File(None),
              db: Session = Depends(get_db), user: User = Depends(require_panelist)):
    """ATS score of an assigned candidate's resume, or of any resume file you upload. Nothing is saved to the Resume Database."""
    if assignment_id is not None:
        a = _mine(db, user, assignment_id)
        app = db.get(Application, a.application_id)
        r = db.get(Resume, app.resume_id)
        text, parsed, name, role = r.text, resume_as_parsed(r), r.name, target_role.strip() or db.get(Opportunity, app.opportunity_id).role
    elif file is not None:
        ext = os.path.splitext(file.filename or "")[1].lower()
        data = file.file.read()
        if ext not in (".pdf", ".docx", ".txt"):
            raise HTTPException(status_code=422, detail="Unsupported file type. Please upload a PDF, DOCX or TXT file.")
        if len(data) > settings.max_upload_mb * 1024 * 1024:
            raise HTTPException(status_code=422, detail=f"File is larger than {settings.max_upload_mb} MB.")
        try:
            text = extract_text(data, ext)
        except (ValueError, RuntimeError) as e:
            raise HTTPException(status_code=422, detail=str(e))
        if len(text) < 40:
            raise HTTPException(status_code=422, detail="Could not read any text from this file.")
        parsed, name, role = parse_resume(text), os.path.splitext(os.path.basename(file.filename or "Resume"))[0], target_role.strip()
    else:
        raise HTTPException(status_code=422, detail="Choose a candidate you interviewed or upload a resume file")
    return {"candidate": name, "report": run_ats(text, parsed, role)}
