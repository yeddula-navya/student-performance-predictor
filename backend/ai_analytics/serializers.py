from rest_framework import serializers


class AIAnalysisRequestSerializer(serializers.Serializer):
    ROLE_CHOICES = ("student", "faculty", "principal")

    role = serializers.ChoiceField(choices=ROLE_CHOICES)
    student_id = serializers.IntegerField(required=False, min_value=1)
    semester = serializers.IntegerField(min_value=1)
    student_data = serializers.JSONField(required=False, default=dict)
    section_data = serializers.JSONField(required=False, default=dict)
    department_data = serializers.JSONField(required=False, default=dict)

    def validate_student_data(self, value):
        return value if isinstance(value, dict) else {}

    def validate_section_data(self, value):
        return value if isinstance(value, dict) else {}

    def validate_department_data(self, value):
        return value if isinstance(value, dict) else {}

    def validate(self, attrs):
        if attrs.get("role") == "student" and not attrs.get("student_id"):
            student_data = attrs.get("student_data") or {}
            student_id = student_data.get("id") or student_data.get("student_id")
            if student_id:
                attrs["student_id"] = int(student_id)
        return attrs
