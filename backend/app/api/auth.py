from __future__ import annotations

from datetime import datetime, timedelta, timezone
import logging

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.serializers import LANGUAGE_CODES, user_payload
from app.core.config import get_settings
from app.core.database import get_db
from app.core.rate_limit import rate_limit_auth
from app.core.security import (
    create_access_token,
    hash_password,
    hash_reset_token,
    new_reset_token,
    verify_password,
)
from app.models import PasswordResetToken, Role, User, UserProfile
from app.schemas import (
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
)


logger = logging.getLogger("bmc.auth")
router = APIRouter(prefix="/auth", tags=["Authentication"])


def _auth_response(user: User, db: Session) -> dict:
    settings = get_settings()
    token = create_access_token(str(user.id), user.role.name)
    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_in": settings.access_token_expire_minutes * 60,
        "user": user_payload(db, user),
    }


@router.post("/register", status_code=201, dependencies=[Depends(rate_limit_auth)])
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    email = payload.email.lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    if payload.preferred_language not in LANGUAGE_CODES:
        raise HTTPException(status_code=422, detail="Selected language is not supported.")
    farmer_role = db.scalar(select(Role).where(Role.name == "farmer"))
    if not farmer_role:
        raise HTTPException(status_code=503, detail="Account roles have not been configured.")
    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        role_id=farmer_role.id,
        is_active=True,
        is_verified=False,
    )
    user.profile = UserProfile(preferred_language=payload.preferred_language)
    db.add(user)
    db.commit()
    db.refresh(user)
    return _auth_response(user, db)


@router.post("/login", dependencies=[Depends(rate_limit_auth)])
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    email = payload.email.lower()
    user = db.scalar(select(User).where(User.email == email))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="This account has been disabled.")
    user.last_login_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(user)
    return _auth_response(user, db)


@router.post("/logout")
def logout(user: User = Depends(get_current_user)):
    # Access tokens are stateless. The client discards its token immediately.
    # Production deployments should add a short-lived token denylist/rotation store.
    return {"message": "Signed out. Please discard your access token."}


@router.get("/me")
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {"user": user_payload(db, user)}


@router.post("/forgot-password", dependencies=[Depends(rate_limit_auth)])
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    settings = get_settings()
    generic = {
        "message": (
            "If an active account exists for this email, password reset instructions have been created. "
            "Check your registered email, or use the reset token field if one was supplied."
        )
    }
    user = db.scalar(
        select(User).where(User.email == payload.email.lower(), User.is_active.is_(True))
    )
    if not user:
        return generic
    raw, token_hash = new_reset_token()
    now = datetime.now(timezone.utc)
    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=token_hash,
            expires_at=now + timedelta(minutes=settings.reset_token_expire_minutes),
        )
    )
    db.commit()
    if settings.expose_reset_token:
        # Local/demo delivery only. Never enable this in production.
        generic["reset_token"] = raw
        generic["expires_minutes"] = settings.reset_token_expire_minutes
        logger.warning("Development-only password reset token released for %s", user.email)
    else:
        # Email delivery is intentionally not faked. Configure an email provider
        # in production or deliver the queued token through an authenticated channel.
        logger.info("Password reset token queued for %s; email delivery is not configured", user.email)
    return generic


@router.post("/reset-password", dependencies=[Depends(rate_limit_auth)])
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    token = db.scalar(
        select(PasswordResetToken).where(
            PasswordResetToken.token_hash == hash_reset_token(payload.token),
            PasswordResetToken.used_at.is_(None),
        )
    )
    if not token:
        raise HTTPException(status_code=400, detail="This password reset link is invalid.")
    expires_at = token.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < now:
        raise HTTPException(status_code=400, detail="This password reset link has expired.")
    user = db.get(User, token.user_id)
    if not user or not user.is_active:
        raise HTTPException(status_code=400, detail="This password reset link is invalid.")
    user.password_hash = hash_password(payload.new_password)
    token.used_at = now
    db.add(token)
    db.commit()
    return {"message": "Your password has been updated. You can now sign in."}

