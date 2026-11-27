"""JWT issuing and refresh-token bookkeeping.

Access tokens are short-lived and verified statelessly by every service.
Refresh tokens are long-lived, single-use (rotated on every refresh) and
tracked in MongoDB so that logout really revokes them.
"""
import uuid
from datetime import timedelta

import jwt
from django.conf import settings
from pymongo import ASCENDING
from rest_framework.exceptions import AuthenticationFailed

from core.auth import decode_token
from core.db import col, register_indexes
from core.utils import utcnow


@register_indexes
def _indexes(db):
    db.users.create_index([("email", ASCENDING)], unique=True)
    db.refresh_tokens.create_index([("jti", ASCENDING)], unique=True)
    db.refresh_tokens.create_index([("user_id", ASCENDING)])
    # MongoDB removes expired refresh tokens by itself.
    db.refresh_tokens.create_index([("expires_at", ASCENDING)], expireAfterSeconds=0)


def _encode(payload):
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def issue_tokens(user):
    now = utcnow()
    user_id = str(user["_id"])
    access = _encode(
        {
            "sub": user_id,
            "email": user["email"],
            "name": user["name"],
            "type": "access",
            "iat": now,
            "exp": now + timedelta(minutes=settings.ACCESS_TOKEN_MINUTES),
        }
    )
    jti = uuid.uuid4().hex
    refresh_expires = now + timedelta(days=settings.REFRESH_TOKEN_DAYS)
    refresh = _encode({"sub": user_id, "type": "refresh", "jti": jti, "iat": now, "exp": refresh_expires})
    col("refresh_tokens").insert_one(
        {"jti": jti, "user_id": user["_id"], "created_at": now, "expires_at": refresh_expires}
    )
    return {"access": access, "refresh": refresh}


def consume_refresh_token(token):
    """Validate a refresh token and revoke it (each one can be used exactly once)."""
    payload = decode_token(token, "refresh")
    record = col("refresh_tokens").find_one_and_delete({"jti": payload.get("jti")})
    if record is None:
        raise AuthenticationFailed("This session has ended. Please sign in again.", code="token_revoked")
    return record["user_id"]


def revoke_refresh_token(token):
    try:
        payload = decode_token(token, "refresh")
    except AuthenticationFailed:
        return  # already expired or garbage: nothing to revoke
    col("refresh_tokens").delete_one({"jti": payload.get("jti")})


def revoke_all(user_id):
    col("refresh_tokens").delete_many({"user_id": user_id})
