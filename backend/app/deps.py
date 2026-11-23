"""Shared request helpers: who is logged in, which role may call an endpoint, and org-scoped record lookup."""
from typing import Optional

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .database import get_db
from .models import Organization, User
from .security import decode_token

bearer = HTTPBearer(auto_error=False)
ROLE_LABELS = {"super_admin": "Super Admin", "admin": "Admin", "hr": "HR", "panelist": "Panelist"}


def get_current_user(creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer), db: Session = Depends(get_db)) -> User:
    if creds is None:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = decode_token(creds.credentials)
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    user = db.get(User, int(payload["sub"]))
    if user is None:
        raise HTTPException(status_code=401, detail="This account no longer exists")
    if not user.is_active:
        raise HTTPException(status_code=401, detail="This account has been deactivated. Please contact your administrator.")
    if user.role != "super_admin":
        org = db.get(Organization, user.org_id)
        if org is None or not org.is_active:
            raise HTTPException(status_code=401, detail="This organization has been deactivated. Please contact TalentOS support.")
    return user


def _require(*roles):
    def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=403, detail="You do not have access to this feature")
        return user
    return dependency


require_staff = _require("admin", "hr")      # the day-to-day recruitment pages
require_admin = _require("admin")            # team management
require_hr = _require("hr")                # day-to-day work: resumes, matching, evaluation, offers
require_panelist = _require("panelist")      # the panelist's own interviews
require_super = _require("super_admin")      # platform owner


def get_owned(db, model, obj_id, org_id, label="Record"):
    """Load a row that belongs to the user's organization, or answer 404."""
    obj = db.get(model, obj_id)
    if obj is None or getattr(obj, "org_id", None) != org_id:
        raise HTTPException(status_code=404, detail=f"{label} not found")
    return obj
