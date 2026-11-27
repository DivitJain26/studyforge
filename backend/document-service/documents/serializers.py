from rest_framework import serializers

KINDS = ["notes", "slides", "textbook", "question_paper", "other"]


class DocumentMetaSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=160, required=False, allow_blank=True)
    subject = serializers.CharField(max_length=60, required=False, allow_blank=True)
    kind = serializers.ChoiceField(choices=KINDS, required=False)


class NoteSerializer(DocumentMetaSerializer):
    """Notes typed or pasted straight into the app (no file)."""

    title = serializers.CharField(max_length=160)
    text = serializers.CharField(min_length=20, max_length=2_000_000, trim_whitespace=True)


class TextsRequestSerializer(serializers.Serializer):
    ids = serializers.ListField(child=serializers.CharField(), min_length=1, max_length=25)
