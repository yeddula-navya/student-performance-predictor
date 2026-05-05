from django.contrib.auth import get_user_model
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from .models import LoginChangeRequest

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "first_name",
            "last_name",
            "email",
            "role",
            "must_change_password",
            "avatar",
            "employee_id",
            "designation",
            "qualification",
        ]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if instance.is_superuser:
            data["role"] = "PRINCIPAL"
        return data


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8)

    class Meta:
        model = User
        fields = ["username", "first_name", "last_name", "email", "password", "role"]

    def create(self, validated_data):
        password = validated_data.pop("password")
        user = User(**validated_data)
        user.set_password(password)
        user.save()
        return user


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token["role"] = "PRINCIPAL" if user.is_superuser else user.role
        token["username"] = user.username
        return token

    def validate(self, attrs):
        data = super().validate(attrs)
        data["user"] = UserSerializer(self.user).data
        return data


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField()


class UserCreateSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=6, required=False)
    roll_number = serializers.CharField(write_only=True, required=False)

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "first_name",
            "last_name",
            "email",
            "employee_id",
            "designation",
            "qualification",
            "password",
            "role",
            "is_active",
            "must_change_password",
            "roll_number",
        ]

    def create(self, validated_data):
        roll_number = validated_data.pop("roll_number", "")
        password = validated_data.pop("password", "")
        role = validated_data.get("role")
        if role == "STUDENT":
            password = roll_number or password
            validated_data["must_change_password"] = True
        if not password:
            raise serializers.ValidationError({"password": "Password is required."})

        if role == "STUDENT":
            username = validated_data.get("username", "")
            existing = User.objects.filter(username=username).first()
            if existing:
                if existing.role != "STUDENT":
                    raise serializers.ValidationError({"username": "Username already exists for a non-student account."})
                for key, value in validated_data.items():
                    setattr(existing, key, value)
                existing.role = "STUDENT"
                existing.must_change_password = True
                existing.set_password(password)
                existing.save()
                return existing

        user = User(**validated_data)
        user.set_password(password)
        user.save()
        return user


class UserUpdateSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8, required=False)

    class Meta:
        model = User
        fields = [
            "username",
            "first_name",
            "last_name",
            "email",
            "employee_id",
            "designation",
            "qualification",
            "password",
            "is_active",
        ]

    def update(self, instance, validated_data):
        password = validated_data.pop("password", None)
        for key, value in validated_data.items():
            setattr(instance, key, value)
        if password:
            instance.set_password(password)
        instance.save()
        return instance


class ProfileUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["username", "first_name", "last_name", "email", "avatar", "employee_id", "designation", "qualification"]


class LoginChangeRequestCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = LoginChangeRequest
        fields = ["target_user", "proposed_username", "proposed_email", "proposed_password", "note"]

    def validate_target_user(self, value):
        if value.role != "STUDENT":
            raise serializers.ValidationError("Faculty can request changes only for student logins.")
        return value


class LoginChangeRequestSerializer(serializers.ModelSerializer):
    requested_by_name = serializers.CharField(source="requested_by.username", read_only=True)
    target_user_name = serializers.CharField(source="target_user.username", read_only=True)

    class Meta:
        model = LoginChangeRequest
        fields = [
            "id",
            "requested_by",
            "requested_by_name",
            "target_user",
            "target_user_name",
            "proposed_username",
            "proposed_email",
            "note",
            "status",
            "approved_by",
            "created_at",
            "reviewed_at",
        ]
        read_only_fields = ["status", "approved_by", "created_at", "reviewed_at", "requested_by"]


class LoginChangeRequestReviewSerializer(serializers.Serializer):
    approve = serializers.BooleanField()


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField()
    new_password = serializers.CharField(min_length=8)
