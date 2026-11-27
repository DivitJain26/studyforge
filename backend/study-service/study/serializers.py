from rest_framework import serializers

def document_ids():
    return serializers.ListField(child=serializers.CharField(max_length=40), min_length=1, max_length=10)


class QuizGenerateSerializer(serializers.Serializer):
    document_ids = document_ids()
    count = serializers.IntegerField(min_value=3, max_value=40, default=10)
    difficulty = serializers.ChoiceField(choices=["easy", "medium", "hard", "mixed"], default="mixed")
    mode = serializers.ChoiceField(choices=["practice", "test"], default="practice")
    topic = serializers.CharField(max_length=120, allow_blank=True, default="")
    title = serializers.CharField(max_length=120, allow_blank=True, default="")
    time_limit_minutes = serializers.IntegerField(min_value=1, max_value=240, required=False, allow_null=True, default=None)


class AnswerSerializer(serializers.Serializer):
    question_id = serializers.CharField(max_length=40)
    selected_index = serializers.IntegerField(min_value=0, max_value=3, allow_null=True)


class AttemptSerializer(serializers.Serializer):
    answers = AnswerSerializer(many=True, max_length=100)
    duration_seconds = serializers.IntegerField(min_value=0, default=0)


class CheckSerializer(serializers.Serializer):
    question_id = serializers.CharField(max_length=40)
    selected_index = serializers.IntegerField(min_value=0, max_value=3)


class DeckGenerateSerializer(serializers.Serializer):
    document_ids = document_ids()
    count = serializers.IntegerField(min_value=5, max_value=50, default=15)
    topic = serializers.CharField(max_length=120, allow_blank=True, default="")
    title = serializers.CharField(max_length=120, allow_blank=True, default="")


class ReviewSerializer(serializers.Serializer):
    card_id = serializers.CharField(max_length=40)
    rating = serializers.ChoiceField(choices=["again", "hard", "good", "easy"])
    duration_seconds = serializers.IntegerField(min_value=0, default=0)
