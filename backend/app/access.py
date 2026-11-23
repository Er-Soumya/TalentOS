"""Who may see which opportunity / candidate. An HR sees only the opportunities they own (and the candidates in them);
an Admin sees everything in the organization."""
from fastapi import HTTPException
from sqlalchemy import true

from .deps import get_owned
from .models import Application, Opportunity


def opp_condition(user):
    """SQL condition for the Opportunity table."""
    return (Opportunity.owner_id == user.id) if user.role == "hr" else true()


def get_opportunity(db, user, opp_id):
    o = get_owned(db, Opportunity, opp_id, user.org_id, "Opportunity")
    if user.role == "hr" and o.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Opportunity not found")
    return o


def get_application(db, user, app_id):
    a = get_owned(db, Application, app_id, user.org_id, "Candidate")
    if user.role == "hr":
        o = db.get(Opportunity, a.opportunity_id)
        if o is None or o.owner_id != user.id:
            raise HTTPException(status_code=404, detail="Candidate not found")
    return a
