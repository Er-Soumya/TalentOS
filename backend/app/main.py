"""TalentOS API.  Run from the backend folder:  uvicorn app.main:app --reload"""
import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from . import models  # noqa: F401  (registers the tables)
from .config import settings
from .database import Base, SessionLocal, engine
from .deps import require_hr, require_panelist, require_staff, require_super
from .routers import (applications, assignments, ats, auth, dashboard, evaluations, interviews, matching, offers, opportunities, panel,
                      resumes, screening, superadmin, team)
from .services import llm
from .services.bootstrap import ensure_super_admin
from .services.resume_store import cleanup_staged

logging.basicConfig(level=logging.INFO, format="%(levelname)s  %(name)s  %(message)s")
log = logging.getLogger("talentos")


@asynccontextmanager
async def lifespan(app):
    try:
        Base.metadata.create_all(bind=engine)  # creates the tables the first time
    except Exception as e:  # noqa: BLE001
        raise RuntimeError("Could not connect to PostgreSQL. Check that it is running and that DATABASE_URL in .env is correct "
                           f"(user, password, port, database name). Original error: {e}") from e
    with SessionLocal() as db:
        removed = cleanup_staged(db)  # remove uploads that were never saved (matching / ATS never finished)
        if removed:
            log.info("Removed %s unsaved upload(s)", removed)
        ensure_super_admin(db)
    log.info("AI: %s", f"{llm.provider()} / {llm.model_name()}" if llm.is_enabled() else "NOT configured - using built-in fallbacks")
    if llm.is_enabled() and llm.check_ready() is False:
        log.warning("The AI is not reachable (is Ollama running, and did you run: ollama pull %s ?). The app will use its built-in fallbacks until it is.", llm.model_name())
    log.info("OTP mode: %s", settings.otp_mode)
    yield


app = FastAPI(title=settings.app_name, version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_list, allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

# Who may use what:
#   HR only            = resumes, matching, ATS, screening questions, HR-round evaluation
#   Admin + HR         = opportunities, candidates, calendar, offers, assignments, dashboard (HR sees only their own, Admin sees all;
#                        the write actions inside offers / assignments / calendar check for HR again)
#   Panelist           = only their own interviews, summary, fulfilment and ATS check
#   Super Admin        = platform management
HR_ONLY = [Depends(require_hr)]
STAFF = [Depends(require_staff)]
for module in (resumes, matching, ats, screening, evaluations):
    app.include_router(module.router, dependencies=HR_ONLY)
for module in (opportunities, applications, interviews, offers, assignments, dashboard):
    app.include_router(module.router, dependencies=STAFF)
app.include_router(panel.router, dependencies=[Depends(require_panelist)])
app.include_router(superadmin.router, dependencies=[Depends(require_super)])
for module in (auth, team):  # these check the role per endpoint
    app.include_router(module.router)


@app.get("/api/health", tags=["system"])
def health():
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        db_ok = True
    except Exception:  # noqa: BLE001
        db_ok = False
    return {"status": "ok" if db_ok else "database_unreachable", "database": db_ok, "ai": llm.is_enabled(), "ai_ready": llm.check_ready(),
            "provider": llm.provider(), "model": llm.model_name() if llm.is_enabled() else None, "otp_mode": settings.otp_mode}
