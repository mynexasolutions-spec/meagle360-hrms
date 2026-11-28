"""Auth routes — login, register, token refresh, current user."""

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user, require_permissions, get_login_tenant
from app.models.user_account import UserAccount
import logging
from app.config import get_settings
from app.repositories.user_account_repo import UserAccountRepository
from app.schemas.auth import (
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserResponse,
)
from app.schemas.platform import SetPasswordRequest
from app.services.auth_service import (
    authenticate_user,
    create_access_token,
    create_password_reset_token,
    register_user,
    reset_password_from_token,
    set_password_from_invite,
)
from app.services.email_service import resolve_base_url, try_send_password_reset_email

logger = logging.getLogger(__name__)
settings = get_settings()

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/login", response_model=TokenResponse)
def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
    tenant: "Company | None" = Depends(get_login_tenant),
):
    """Authenticate with email + password, receive JWT.

    The authenticated user's company must match the company the host belongs
    to (abc-corp.meagle360.com -> abc-corp, hrms.meagle360.com -> Meagle360
    Corp) — this is what prevents a Company A account from logging in through
    Company B's login page. tenant is None only on localhost (local dev).
    """
    user = authenticate_user(db, form_data.username, form_data.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if tenant is not None and user.company_id != tenant.id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if user.employee is not None and user.employee.employment_status != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been deactivated. Please contact HR.",
        )
    # Login is deliberately allowed even if the plan has expired — see
    # PlanExpiryMiddleware for how post-login access is then restricted.
    token = create_access_token(user.id, user.company_id, user.role_id)
    return TokenResponse(access_token=token)


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def register(
    data: RegisterRequest,
    db: Session = Depends(get_db),
    current_user: UserAccount = Depends(require_permissions("employees:write")),
):
    """Register a new employee + user account with a caller-supplied password.

    Restricted to Admins/HR (employees:write) and always scoped to the
    caller's own company — the client-supplied company_id is ignored so an
    Admin can never provision an account into another tenant. Prefer
    POST /api/employees/invite for the normal flow (invite link, no shared
    plaintext password); this endpoint remains for callers that need to set
    the password directly.
    """
    try:
        user = register_user(
            db=db,
            email=data.email,
            password=data.password,
            full_name=data.full_name,
            employee_code=data.employee_code,
            company_id=current_user.company_id,
            role_id=data.role_id,
        )
        return UserResponse(
            id=user.id,
            email=user.email,
            employee_id=user.employee_id,
            company_id=user.company_id,
            role_id=user.role_id,
            mfa_enabled=user.mfa_enabled,
            full_name=data.full_name,
        )
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post("/set-password", status_code=status.HTTP_200_OK)
def set_password(data: SetPasswordRequest, db: Session = Depends(get_db)):
    """Redeem an invite token (sent when a company admin is created by Nexa
    Solutions) to set a real password. Activates the company on first use."""
    try:
        set_password_from_invite(db, data.token, data.new_password)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    return {"message": "Password set successfully. You can now log in."}


@router.post("/forgot-password", status_code=status.HTTP_200_OK)
def forgot_password(
    data: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """Request a password reset link for any role: Org Admin, Manager, or Employee."""
    user = UserAccountRepository.get_by_email_global(db, data.email)
    dev_reset_url = None

    if user:
        token = create_password_reset_token(user.id)
        full_name = user.employee.full_name if user.employee else "User"

        base_url = resolve_base_url(token)
        sent = try_send_password_reset_email(user.email, full_name, token, base_url=base_url)

        reset_link = f"{base_url}/reset-password?token={token}"

        if not sent or settings.DEBUG or not settings.BREVO_API_KEY:
            logger.info("Password reset requested for %s. Reset link: %s", user.email, reset_link)
            if not settings.BREVO_API_KEY:
                dev_reset_url = reset_link

    return {
        "message": "If that email is registered with us, a password reset link has been sent.",
        "dev_reset_url": dev_reset_url,
    }


@router.post("/reset-password", status_code=status.HTTP_200_OK)
def reset_password(data: ResetPasswordRequest, db: Session = Depends(get_db)):
    """Reset password using a valid reset token."""
    try:
        reset_password_from_token(db, data.token, data.new_password)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    return {"message": "Password reset successfully. You can now log in with your new password."}


@router.get("/me", response_model=UserResponse)
def get_me(current_user: UserAccount = Depends(get_current_user)):
    """Get the currently authenticated user's profile."""
    return UserResponse(
        id=current_user.id,
        email=current_user.email,
        employee_id=current_user.employee_id,
        company_id=current_user.company_id,
        role_id=current_user.role_id,
        mfa_enabled=current_user.mfa_enabled,
        full_name=current_user.employee.full_name if current_user.employee else None,
        role_name=current_user.role.name if current_user.role else None,
        permissions=current_user.merged_permissions,
    )
