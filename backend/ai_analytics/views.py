from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import AIAnalysis
from .serializers import AIAnalysisRequestSerializer
from .services.gemini_service import GeminiAnalyticsError, GeminiAnalyticsService


class AIAnalysisAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        """Create a new hybrid AI analysis and persist it."""
        serializer = AIAnalysisRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            service = GeminiAnalyticsService()
            analysis = service.generate_ai_analysis(serializer.validated_data)
            service.save_analysis(serializer.validated_data, analysis)
        except GeminiAnalyticsError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
        except Exception as exc:  # noqa: BLE001
            return Response(
                {"detail": "Unable to generate AI analysis.", "error": str(exc)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        return Response(analysis, status=status.HTTP_200_OK)


class AIAnalysisHistoryAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, student_id: int):
        """Return saved AI analyses for one student, ordered by semester."""
        records = AIAnalysis.objects.filter(student_id=student_id).order_by("semester", "created_at")
        payload = [
            {
                "id": item.id,
                "student_id": item.student_id,
                "semester": item.semester,
                "role": item.role,
                "result": item.result,
                "created_at": item.created_at.isoformat(),
            }
            for item in records
        ]
        return Response({"student_id": student_id, "count": len(payload), "results": payload}, status=status.HTTP_200_OK)
