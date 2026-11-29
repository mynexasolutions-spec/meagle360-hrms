"""
Meagle360 HRMS — FastAPI Application Entry Point.

Registers all routers and configures CORS for frontend access.
"""

import logging

import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.services.auth_service import _get_jwt_secret
from app.services.scheduled_job_change_service import start_background
from app.services.resume.match_service import start_sweeper as start_resume_sweeper
from app.services.offboarding_service import start_background as start_offboarding_job
from app.routes import auth, company, department, designation, employee, attendance, leave, shift, platform, dashboard, announcement, overtime, audit, role, expense, site, payroll, action_tracker, helpdesk, ai, pms, pms_results, pms_monthly, geofence, face, ats, policy, required_document, employee_document, job_change, organization, bank_details, chat
from app.middleware.plan_expiry import PlanExpiryMiddleware

settings = get_settings()
_get_jwt_secret()


@asynccontextmanager
async def lifespan(_: FastAPI):
    stop = threading.Event()
    start_background(stop)
    start_resume_sweeper(stop)
    start_offboarding_job(stop)
    yield
    stop.set()


app = FastAPI(
    lifespan=lifespan,
    title=settings.APP_NAME,
    description="Phase 1 — Core HRMS: Employee Records, Attendance, Leave, Shifts",
    version="1.0.0",
    docs_url="/api/docs" if settings.DEBUG else None,
    redoc_url="/api/redoc" if settings.DEBUG else None,
    openapi_url="/api/openapi.json" if settings.DEBUG else None,
)

# ── Dynamic CORS Configuration ──────────────────────────────────────────
def get_allowed_origins() -> list[str]:
    origins = set()

    if settings.APP_BASE_URL:
        clean_url = settings.APP_BASE_URL.strip().rstrip("/")
        if clean_url:
            origins.add(clean_url)

    if settings.ALLOWED_ORIGINS:
        for item in settings.ALLOWED_ORIGINS.split(","):
            clean = item.strip().rstrip("/")
            if clean:
                origins.add(clean)

    return list(origins)

allowed_origins = get_allowed_origins()

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=r"https://.*\.meagle360\.com",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
# Registered after CORS: Starlette applies middleware in reverse order of
# registration, so this runs AFTER CORSMiddleware — meaning any 402 it
# returns still passes back out through CORSMiddleware and gets the right
# Access-Control-Allow-Origin header attached.
app.add_middleware(PlanExpiryMiddleware)

# ── Register routers ────────────────────────────────────
app.include_router(platform.router)
app.include_router(auth.router)
app.include_router(company.router)
app.include_router(department.router)
app.include_router(designation.router)
app.include_router(site.router)
app.include_router(employee.router)
app.include_router(job_change.router)
app.include_router(organization.router)
app.include_router(role.router)
app.include_router(attendance.router)
app.include_router(geofence.router)
app.include_router(face.router)
app.include_router(leave.router)
app.include_router(shift.router)
app.include_router(dashboard.router)
app.include_router(announcement.router)
app.include_router(policy.router)
app.include_router(required_document.router)
app.include_router(employee_document.router)
app.include_router(bank_details.router)
app.include_router(overtime.router)
app.include_router(expense.router)
app.include_router(payroll.router)
app.include_router(audit.router)
app.include_router(action_tracker.router)
app.include_router(helpdesk.router)
app.include_router(ai.router)
app.include_router(pms.router)
app.include_router(pms_results.router)
app.include_router(pms_monthly.router)
app.include_router(ats.router)
app.include_router(chat.router)


# Unhandled exceptions otherwise escape past CORSMiddleware entirely (FastAPI's
# default ServerErrorMiddleware sits outside it), so the browser sees a response
# with no Access-Control-Allow-Origin header and misreports it as a CORS failure
# instead of the real 500. Catching here keeps the response inside the normal
# middleware stack so CORS headers still get attached.
@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    logging.exception("Unhandled exception on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


@app.get("/api/health")
async def health_check():
    return {"status": "healthy", "app": settings.APP_NAME}
