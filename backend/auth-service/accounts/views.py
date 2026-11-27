import random

from django.contrib.auth.hashers import check_password, make_password
from pymongo.errors import DuplicateKeyError
from rest_framework import status
from rest_framework.exceptions import AuthenticationFailed, NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from core.db import col
from core.utils import oid, serialize, utcnow

from . import tokens
from .serializers import (
    AVATAR_COLORS,
    ChangePasswordSerializer,
    ProfileSerializer,
    RefreshSerializer,
    SigninSerializer,
    SignupSerializer,
)

# Compared against when the email is unknown, so that sign-in takes the same
# time whether or not an account exists.
_DUMMY_HASH = make_password("studyforge-timing-equaliser")


def public_user(user):
    data = serialize({key: value for key, value in user.items() if key != "password"})
    return data


def auth_payload(user):
    return {"user": public_user(user), **tokens.issue_tokens(user)}


class PublicAuthView(APIView):
    authentication_classes = []
    permission_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def get_authenticate_header(self, request):
        # Without this DRF downgrades "bad credentials" from 401 to 403 on
        # views that have no authentication classes.
        return 'Bearer realm="api"'


class SignupView(PublicAuthView):
    def post(self, request):
        serializer = SignupSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        now = utcnow()
        user = {
            "name": data["name"],
            "email": data["email"],
            "password": make_password(data["password"]),
            "bio": "",
            "education_level": "",
            "target_exam": "",
            "avatar_color": random.choice(AVATAR_COLORS),
            "created_at": now,
            "updated_at": now,
            "last_login_at": now,
        }
        try:
            user["_id"] = col("users").insert_one(user).inserted_id
        except DuplicateKeyError as exc:
            raise ValidationError({"email": ["An account with this email already exists."]}) from exc
        return Response(auth_payload(user), status=status.HTTP_201_CREATED)


class SigninView(PublicAuthView):
    def post(self, request):
        serializer = SigninSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user = col("users").find_one({"email": data["email"]})
        if user is None:
            check_password(data["password"], _DUMMY_HASH)
            raise AuthenticationFailed("Incorrect email or password.")
        if not check_password(data["password"], user["password"]):
            raise AuthenticationFailed("Incorrect email or password.")
        col("users").update_one({"_id": user["_id"]}, {"$set": {"last_login_at": utcnow()}})
        return Response(auth_payload(user))


class RefreshView(PublicAuthView):
    def post(self, request):
        serializer = RefreshSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user_id = tokens.consume_refresh_token(serializer.validated_data["refresh"])
        user = col("users").find_one({"_id": user_id})
        if user is None:
            raise AuthenticationFailed("This account no longer exists.")
        return Response(tokens.issue_tokens(user))


class LogoutView(PublicAuthView):
    """Revokes the refresh token. Works even if the access token already expired."""

    def post(self, request):
        serializer = RefreshSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        tokens.revoke_refresh_token(serializer.validated_data["refresh"])
        return Response(status=status.HTTP_204_NO_CONTENT)


def _current_user(request):
    user = col("users").find_one({"_id": oid(request.user.id)})
    if user is None:
        raise NotFound("This account no longer exists.")
    return user


class MeView(APIView):
    def get(self, request):
        return Response(public_user(_current_user(request)))

    def patch(self, request):
        user = _current_user(request)
        serializer = ProfileSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        changes = dict(serializer.validated_data)
        if changes:
            changes["updated_at"] = utcnow()
            col("users").update_one({"_id": user["_id"]}, {"$set": changes})
            user.update(changes)
        return Response(public_user(user))


class ChangePasswordView(APIView):
    def post(self, request):
        user = _current_user(request)
        serializer = ChangePasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if not check_password(data["current_password"], user["password"]):
            raise ValidationError({"current_password": ["Your current password is incorrect."]})
        col("users").update_one(
            {"_id": user["_id"]},
            {"$set": {"password": make_password(data["new_password"]), "updated_at": utcnow()}},
        )
        # Sign out every other session, then hand this one a fresh token pair.
        tokens.revoke_all(user["_id"])
        return Response(tokens.issue_tokens(user))
