from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from core.auth import IsInternalService
from core.db import col

from . import analytics, engine, rules
from .serializers import EventSerializer, GoalsSerializer, SettingsSerializer

ANALYTICS_RANGES = (7, 30, 90)


class EventView(APIView):
    """Service-to-service only: the other microservices report study activity here."""

    authentication_classes = []
    permission_classes = [IsInternalService]

    def post(self, request):
        serializer = EventSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        rewards = engine.process_event(data["user_id"], data["type"], data["meta"])
        return Response(rewards, status=status.HTTP_201_CREATED)


class DashboardView(APIView):
    def get(self, request):
        return Response(analytics.dashboard(request.user.id))


class AnalyticsView(APIView):
    def get(self, request):
        try:
            days = int(request.query_params.get("days", 30))
        except ValueError:
            days = 30
        if days not in ANALYTICS_RANGES:
            days = 30
        return Response(analytics.analytics(request.user.id, days))


class AchievementsView(APIView):
    def get(self, request):
        return Response(analytics.achievements(request.user.id))


class GoalsView(APIView):
    def get(self, request):
        profile = engine.get_profile(request.user.id)
        return Response({"goals": {**rules.DEFAULT_GOALS, **profile.get("goals", {})}, "limits": rules.GOAL_LIMITS})

    def put(self, request):
        serializer = GoalsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        engine.get_profile(request.user.id)
        col("profiles").update_one({"user_id": request.user.id}, {"$set": {"goals": serializer.validated_data}})
        return Response({"goals": serializer.validated_data, "limits": rules.GOAL_LIMITS})


class SettingsView(APIView):
    """The student's time zone decides when their study day (and streak) rolls over."""

    def get(self, request):
        return Response({"timezone": engine.get_profile(request.user.id).get("timezone", "UTC")})

    def put(self, request):
        serializer = SettingsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        engine.get_profile(request.user.id)
        col("profiles").update_one({"user_id": request.user.id}, {"$set": serializer.validated_data})
        return Response(serializer.validated_data)


class ActivityView(APIView):
    def get(self, request):
        try:
            limit = min(max(int(request.query_params.get("limit", 30)), 1), 100)
        except ValueError:
            limit = 30
        return Response(analytics.activity(request.user.id, limit))


class SnapshotView(APIView):
    def get(self, request):
        return Response(analytics.snapshot(request.user.id))
