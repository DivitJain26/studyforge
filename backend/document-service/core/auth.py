"""Stateless authentication.

The auth service signs JWTs; every other service verifies them locally with the
shared secret, so no service has to call another one just to authenticate.
"""
import hmac

import jwt
from django.conf import settings
from rest_framework import exceptions
from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.permissions import BasePermission


class TokenUser:
    """The authenticated user, reconstructed from access-token claims."""

    is_authenticated = True

    def __init__(self, payload):
        self.id = payload["sub"]
        self.pk = self.id
        self.email = payload.get("email", "")
        self.name = payload.get("name", "")

    def __str__(self):
        return self.email or self.id


def decode_token(token, expected_type):
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
            options={"require": ["exp", "sub", "type"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise exceptions.AuthenticationFailed("Token has expired.", code="token_expired") from exc
    except jwt.InvalidTokenError as exc:
        raise exceptions.AuthenticationFailed("Invalid token.", code="token_invalid") from exc
    if payload.get("type") != expected_type:
        raise exceptions.AuthenticationFailed("Wrong token type.", code="token_invalid")
    return payload


class JWTAuthentication(BaseAuthentication):
    def authenticate(self, request):
        parts = get_authorization_header(request).split()
        if not parts or parts[0].lower() != b"bearer":
            return None
        if len(parts) != 2:
            raise exceptions.AuthenticationFailed("Malformed Authorization header.")
        try:
            token = parts[1].decode()
        except UnicodeError as exc:
            raise exceptions.AuthenticationFailed("Malformed Authorization header.") from exc
        return TokenUser(decode_token(token, "access")), token

    def authenticate_header(self, request):
        return 'Bearer realm="api"'  # makes DRF answer 401 (not 403) when unauthenticated


class IsInternalService(BasePermission):
    """Allows only calls from sibling services that present the shared internal key."""

    message = "This endpoint is for internal service-to-service calls."

    def has_permission(self, request, view):
        supplied = request.headers.get("X-Service-Key", "")
        return bool(supplied) and hmac.compare_digest(supplied, settings.INTERNAL_SERVICE_KEY)
