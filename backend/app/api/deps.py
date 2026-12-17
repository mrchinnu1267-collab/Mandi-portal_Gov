from __future__ import annotations

from collections.abc import Callable

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import decode_access_token
from app.models import User
from app.models.entities import ADMIN_ROLES, FULL_ADMIN_ROLES


bearer = HTTPBearer(auto_error=False)


def _user_from_credentials(
    credentials: HTTPAuthorizationCredentials | None, db: Session
) -> User | None:
    if credentials is None or credentials.scheme.lower() != "bearer":
        return None
    payload = decode_access_token(credentials.credentials)
    if not payload:
        return None
    try:
        import uuid

        user_id = uuid.UUID(str(payload["sub"]))
    except (ValueError, KeyError):
        return None
    user = db.scalar(select(User).where(User.id == user_id, User.is_active.is_(True)))
    return user


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    user = _user_from_credentials(credentials, db)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Please sign in to continue.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User | None:
    return _user_from_credentials(credentials, db)


def require_roles(*allowed: str) -> Callable:
    allowed_set = set(allowed)

    def dependency(user: User = Depends(get_current_user)) -> User:
        if not user.role or user.role.name not in allowed_set:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to perform this action.",
            )
        return user

    return dependency


require_admin = require_roles(*ADMIN_ROLES)
require_full_admin = require_roles(*FULL_ADMIN_ROLES)
require_report_admin = require_roles("state_admin", "central_admin", "super_admin")
require_authenticated = get_current_user


def scope_for(user: User) -> dict[str, int | None]:
    """Return the enforced data scope for an administrative role.

    Central and super administrators are unscoped. Every other officer is
    constrained by the state/district/mandi assigned to their profile.
    """

    role_name = user.role.name if user.role else ""
    profile = user.profile
    if role_name in FULL_ADMIN_ROLES:
        return {"state_id": None, "district_id": None, "mandi_id": None}
    if not profile:
        raise HTTPException(status_code=403, detail="Your administrative scope is not configured.")
    if role_name == "state_admin":
        if not profile.state_id:
            raise HTTPException(status_code=403, detail="Your state assignment is not configured.")
        return {"state_id": profile.state_id, "district_id": None, "mandi_id": None}
    if role_name == "district_officer":
        if not profile.state_id or not profile.district_id:
            raise HTTPException(status_code=403, detail="Your district assignment is not configured.")
        return {
            "state_id": profile.state_id,
            "district_id": profile.district_id,
            "mandi_id": None,
        }
    if role_name == "mandi_officer":
        if not profile.mandi_id or not profile.district_id or not profile.state_id:
            raise HTTPException(status_code=403, detail="Your mandi assignment is not configured.")
        return {
            "state_id": profile.state_id,
            "district_id": profile.district_id,
            "mandi_id": profile.mandi_id,
        }
    raise HTTPException(status_code=403, detail="Administrative access is required.")


def enforce_scope(scope: dict[str, int | None], **requested: int | None) -> None:
    for field in ("state_id", "district_id", "mandi_id"):
        limit = scope.get(field)
        wanted = requested.get(field)
        if limit is not None and wanted is not None and wanted != limit:
            raise HTTPException(
                status_code=403,
                detail="This record is outside your assigned administrative scope.",
            )

