"""Progress numbers per team member (used by the Admin's Team page and the Super Admin page)."""
from collections import defaultdict

from sqlalchemy import func, select

from ..models import Application, InterviewAssignment, Opportunity, Resume

KEYS = ("resumes", "opportunities", "matched", "assigned_out", "offers_sent",
        "panel_assigned", "panel_pending", "panel_completed", "recommended", "not_recommended")


def member_metrics(db, org_id):
    """{user_id: {metric: number}} for one organization. Every metric defaults to 0."""
    m = defaultdict(lambda: dict.fromkeys(KEYS, 0))

    def add(key, rows):
        for uid, n in rows:
            if uid is not None:
                m[uid][key] += n

    add("resumes", db.execute(select(Resume.created_by_id, func.count()).where(Resume.org_id == org_id, Resume.in_database.is_(True)).group_by(Resume.created_by_id)).all())
    add("opportunities", db.execute(select(Opportunity.created_by_id, func.count()).where(Opportunity.org_id == org_id).group_by(Opportunity.created_by_id)).all())
    add("matched", db.execute(select(Application.created_by_id, func.count()).where(Application.org_id == org_id).group_by(Application.created_by_id)).all())
    add("offers_sent", db.execute(select(Application.offered_by_id, func.count()).where(Application.org_id == org_id).group_by(Application.offered_by_id)).all())
    add("assigned_out", db.execute(select(InterviewAssignment.assigned_by_id, func.count()).where(InterviewAssignment.org_id == org_id).group_by(InterviewAssignment.assigned_by_id)).all())
    rows = db.execute(select(InterviewAssignment.panelist_id, InterviewAssignment.status, InterviewAssignment.recommendation, func.count())
                      .where(InterviewAssignment.org_id == org_id).group_by(InterviewAssignment.panelist_id, InterviewAssignment.status, InterviewAssignment.recommendation)).all()
    for uid, status, rec, n in rows:
        if uid is None:
            continue
        m[uid]["panel_assigned"] += n
        if status == "completed":
            m[uid]["panel_completed"] += n
            if rec == "recommended":
                m[uid]["recommended"] += n
            elif rec == "not_recommended":
                m[uid]["not_recommended"] += n
        else:
            m[uid]["panel_pending"] += n
    return m
