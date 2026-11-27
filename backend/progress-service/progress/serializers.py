from zoneinfo import ZoneInfo

from rest_framework import serializers

from . import rules

EVENT_TYPES = [
    "quiz_completed",
    "flashcard_reviewed",
    "plan_task_completed",
    "document_uploaded",
    "summary_generated",
    "explanation_generated",
    "quiz_generated",
    "deck_generated",
    "plan_created",
]


class EventSerializer(serializers.Serializer):
    user_id = serializers.CharField(max_length=64)
    type = serializers.ChoiceField(choices=EVENT_TYPES)
    meta = serializers.DictField(default=dict)


class GoalsSerializer(serializers.Serializer):
    questions = serializers.IntegerField(min_value=0, max_value=rules.GOAL_LIMITS["questions"])
    flashcards = serializers.IntegerField(min_value=0, max_value=rules.GOAL_LIMITS["flashcards"])
    minutes = serializers.IntegerField(min_value=0, max_value=rules.GOAL_LIMITS["minutes"])

    def validate(self, attrs):
        if not any(attrs.values()):
            raise serializers.ValidationError("Keep at least one daily goal above zero.")
        return attrs


class SettingsSerializer(serializers.Serializer):
    timezone = serializers.CharField(max_length=64)

    def validate_timezone(self, value):
        try:
            ZoneInfo(value)
        except Exception as exc:  # noqa: BLE001 - zoneinfo raises several error types for bad keys
            raise serializers.ValidationError("Unknown time zone.") from exc
        return value
