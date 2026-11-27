from rest_framework import serializers

AVATAR_COLORS = ["indigo", "blue", "teal", "amber", "rose", "violet"]


class SignupSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=2, max_length=80, trim_whitespace=True)
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(min_length=8, max_length=128, trim_whitespace=False)

    def validate_email(self, value):
        return value.strip().lower()

    def validate_password(self, value):
        if value.isdigit() or value.isalpha():
            raise serializers.ValidationError("Use a mix of letters and numbers or symbols.")
        return value


class SigninSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(trim_whitespace=False)

    def validate_email(self, value):
        return value.strip().lower()


class RefreshSerializer(serializers.Serializer):
    refresh = serializers.CharField()


class ProfileSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=2, max_length=80, required=False)
    bio = serializers.CharField(max_length=280, allow_blank=True, required=False)
    education_level = serializers.CharField(max_length=80, allow_blank=True, required=False)
    target_exam = serializers.CharField(max_length=120, allow_blank=True, required=False)
    avatar_color = serializers.ChoiceField(choices=AVATAR_COLORS, required=False)


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(trim_whitespace=False)
    new_password = serializers.CharField(min_length=8, max_length=128, trim_whitespace=False)

    def validate_new_password(self, value):
        if value.isdigit() or value.isalpha():
            raise serializers.ValidationError("Use a mix of letters and numbers or symbols.")
        return value
