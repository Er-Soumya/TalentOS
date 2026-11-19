"""Create the Super Admin account (the platform owner) from the SUPERADMIN_* settings when the server starts."""
import logging

from sqlalchemy import select

from ..config import settings
from ..models import Organization, User
from ..security import hash_password

log = logging.getLogger("talentos.bootstrap")
PLATFORM_EMAIL = "platform@talentos.internal"


def ensure_super_admin(db):
    email = (settings.superadmin_email or "").strip().lower()
    password = settings.superadmin_password or ""
    if not email or not password:
        log.info("Super Admin not configured (set SUPERADMIN_EMAIL and SUPERADMIN_PASSWORD in .env to enable it)")
        return
    user = db.scalar(select(User).where(User.email == email))
    if user is not None:
        if user.role != "super_admin":
            log.warning("SUPERADMIN_EMAIL %s already belongs to a normal account - choose another email", email)
        return
    if len(password) < 8:
        log.warning("SUPERADMIN_PASSWORD must be at least 8 characters - Super Admin was not created")
        return
    org = db.scalar(select(Organization).where(Organization.is_platform.is_(True)))
    if org is None:
        org = Organization(name="TalentOS Platform", email=PLATFORM_EMAIL, phone="", is_platform=True)
        db.add(org)
        db.flush()
    db.add(User(org_id=org.id, name=settings.superadmin_name, email=email, phone="", password_hash=hash_password(password), role="super_admin"))
    db.commit()
    log.info("Super Admin account created for %s", email)
