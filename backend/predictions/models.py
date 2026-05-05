from django.conf import settings
from django.db import models
from academics.models import StudentProfile


class PredictionResult(models.Model):
    class RiskLevel(models.TextChoices):
        HIGH = "HIGH", "High"
        MEDIUM = "MEDIUM", "Medium"
        LOW = "LOW", "Low"

    student = models.ForeignKey(StudentProfile, on_delete=models.CASCADE, related_name="predictions")
    risk_score = models.DecimalField(max_digits=5, decimal_places=2, default=0.0)
    risk_level = models.CharField(max_length=10, choices=RiskLevel.choices)
    performance_summary = models.TextField(blank=True)
    weak_subjects = models.JSONField(default=list)
    semester_trend = models.JSONField(default=dict)
    faculty_alert = models.BooleanField(default=False)
    explanation = models.TextField()
    recommendations = models.JSONField(default=list)
    raw_response = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_predictions",
    )

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.student.user.username}: {self.risk_level}"
