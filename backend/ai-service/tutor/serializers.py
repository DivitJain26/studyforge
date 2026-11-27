from rest_framework import serializers


def document_ids(required=True):
    child = serializers.CharField(max_length=40)
    if required:
        return serializers.ListField(child=child, min_length=1, max_length=10)
    return serializers.ListField(child=child, max_length=10, default=list)


class McqRequestSerializer(serializers.Serializer):
    document_ids = document_ids()
    count = serializers.IntegerField(min_value=3, max_value=40, default=10)
    difficulty = serializers.ChoiceField(choices=["easy", "medium", "hard", "mixed"], default="mixed")
    mode = serializers.ChoiceField(choices=["practice", "test"], default="practice")
    topic = serializers.CharField(max_length=120, allow_blank=True, default="")


class FlashcardRequestSerializer(serializers.Serializer):
    document_ids = document_ids()
    count = serializers.IntegerField(min_value=5, max_value=50, default=15)
    topic = serializers.CharField(max_length=120, allow_blank=True, default="")


class SummaryRequestSerializer(serializers.Serializer):
    document_ids = document_ids()
    length = serializers.ChoiceField(choices=["brief", "standard", "detailed"], default="standard")
    focus = serializers.CharField(max_length=200, allow_blank=True, default="")


class ExplanationRequestSerializer(serializers.Serializer):
    topic = serializers.CharField(min_length=2, max_length=200)
    level = serializers.ChoiceField(choices=["simple", "standard", "advanced"], default="standard")
    document_ids = document_ids(required=False)


class StudyPlanRequestSerializer(serializers.Serializer):
    goal = serializers.CharField(min_length=3, max_length=300)
    days = serializers.IntegerField(min_value=3, max_value=30, default=7)
    minutes_per_day = serializers.IntegerField(min_value=15, max_value=480, default=60)
    start_date = serializers.DateField(required=False, allow_null=True, default=None)
    exam_date = serializers.DateField(required=False, allow_null=True, default=None)
    focus = serializers.CharField(max_length=300, allow_blank=True, default="")
    document_ids = document_ids(required=False)

    def validate(self, attrs):
        if attrs["exam_date"] and attrs["start_date"] and attrs["exam_date"] < attrs["start_date"]:
            raise serializers.ValidationError({"exam_date": ["The exam date is before the start date."]})
        return attrs


class TaskToggleSerializer(serializers.Serializer):
    done = serializers.BooleanField()


class RecommendationStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=["open", "done", "dismissed"])
