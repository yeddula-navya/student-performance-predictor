from django.contrib import admin

from .models import AIAnalysis


@admin.register(AIAnalysis)
class AIAnalysisAdmin(admin.ModelAdmin):
    list_display = ("student_id", "semester", "role", "created_at")
    list_filter = ("role", "semester", "created_at")
    search_fields = ("student_id", "role")
