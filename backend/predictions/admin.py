from django.contrib import admin
from .models import PredictionResult


@admin.register(PredictionResult)
class PredictionResultAdmin(admin.ModelAdmin):
    list_display = ("student", "risk_score", "risk_level", "faculty_alert", "created_at", "created_by")
    list_filter = ("risk_level", "faculty_alert", "created_at")
    search_fields = ("student__user__username", "explanation")
