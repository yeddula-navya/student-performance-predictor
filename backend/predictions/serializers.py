from rest_framework import serializers
from .models import PredictionResult


class PredictionResultSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source="student.user.get_full_name", read_only=True)

    class Meta:
        model = PredictionResult
        fields = [
            "id",
            "student",
            "student_name",
            "risk_score",
            "risk_level",
            "performance_summary",
            "weak_subjects",
            "semester_trend",
            "faculty_alert",
            "explanation",
            "recommendations",
            "raw_response",
            "created_at",
            "created_by",
        ]
        read_only_fields = ["created_at", "created_by", "raw_response"]


class GeneratePredictionSerializer(serializers.Serializer):
    student_id = serializers.IntegerField()
