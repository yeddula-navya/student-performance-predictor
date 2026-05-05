from django.urls import path

from .views import AIAnalysisAPIView, AIAnalysisHistoryAPIView

urlpatterns = [
    path("analyze/", AIAnalysisAPIView.as_view(), name="ai-analyze"),
    path("history/<int:student_id>/", AIAnalysisHistoryAPIView.as_view(), name="ai-history"),
]
