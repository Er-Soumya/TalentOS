"""Audit trail: a short record of important actions, shown to the Super Admin."""
from ..models import AuditLog


def audit(db, actor, action, target="", detail="", org_id=None, org_name=""):
    """Adds a log row. It is saved when the caller commits."""
    if org_id is None and actor is not None and actor.role != "super_admin":
        org_id = actor.org_id
    db.add(AuditLog(actor_id=actor.id if actor else None, actor_name=(actor.name if actor else "")[:200],
                    actor_role=actor.role if actor else "", org_id=org_id, org_name=org_name[:200], action=action,
                    target=(target or "")[:300], detail=(detail or "")[:2000]))
