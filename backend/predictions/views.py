from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from django.db.models import Q

from academics.models import StudentProfile
from accounts.permissions import IsFacultyOrAdmin
from .models import PredictionResult
from .serializers import GeneratePredictionSerializer, PredictionResultSerializer
from .services import GeminiPredictionService


class PredictionResultViewSet(viewsets.ModelViewSet):
    queryset = PredictionResult.objects.select_related("student", "student__user", "created_by").all()
    serializer_class = PredictionResultSerializer
    permission_classes = [IsAuthenticated]
    filterset_fields = ["risk_level", "student"]
    ordering_fields = ["created_at"]

    def get_queryset(self):
        user = self.request.user
        qs = self.queryset
        if user.role == "STUDENT":
            return qs.filter(student__user=user)
        return qs

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    @action(detail=False, methods=["post"], permission_classes=[IsAuthenticated, IsFacultyOrAdmin])
    def generate(self, request):
        serializer = GeneratePredictionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            student = StudentProfile.objects.get(id=serializer.validated_data["student_id"])
        except StudentProfile.DoesNotExist:
            return Response({"detail": "Student profile not found."}, status=status.HTTP_404_NOT_FOUND)

        service = GeminiPredictionService()
        try:
            result = service.predict(student)
        except Exception as exc:
            return Response(
                {"detail": "Prediction service failed.", "error": str(exc)},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        prediction = PredictionResult.objects.create(
            student=student,
            risk_score=result.get("risk_score", 0),
            risk_level=result["risk_level"],
            performance_summary=result.get("performance_summary", ""),
            weak_subjects=result.get("weak_subjects", []),
            semester_trend=result.get("semester_trend", {}),
            faculty_alert=result.get("faculty_alert", False),
            explanation=result.get("explanation", ""),
            recommendations=result.get("recommendations", []),
            raw_response=result.get("raw_response", {}),
            created_by=request.user,
        )

        return Response(PredictionResultSerializer(prediction).data, status=status.HTTP_201_CREATED)
        return Response(PredictionResultSerializer(prediction).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["get"], permission_classes=[IsAuthenticated, IsFacultyOrAdmin])
    def faculty_insights(self, request):
        """Return per-section insights: severe students (HIGH risk) and top performers by CGPA.

        Response structure:
        { sections: [ { department, section, severe: [PredictionResult], top_performers: [StudentProfile] } ] }
        """
        user = request.user
        from academics.models import StudentProfile

        # gather sections in faculty scope
        student_qs = StudentProfile.objects.select_related("section", "department", "user")
        student_qs = student_qs.filter(Q(section__class_teacher=user) | Q(department__hod=user))

        sections_map = {}
        for student in student_qs:
            sec = student.section
            key = f"{sec.department.code}::{sec.name}" if sec and sec.department else (student.department.code if student.department else "unknown")
            if key not in sections_map:
                sections_map[key] = {"department": sec.department.name if sec and sec.department else student.department.name if student.department else "", "section": sec.name if sec else "Unassigned", "students": []}
            sections_map[key]["students"].append(student)

        result = {"sections": []}

        for key, info in sections_map.items():
            students = info["students"]
            severe = []
            # collect latest prediction for each student
            for s in students:
                pred = PredictionResult.objects.filter(student=s).order_by("-created_at").first()
                if pred and pred.risk_level == PredictionResult.RiskLevel.HIGH:
                    severe.append(PredictionResultSerializer(pred).data)

            # top performers by CGPA
            top_performers = sorted(students, key=lambda x: float(x.cgpa or 0), reverse=True)[:5]
            result["sections"].append({
                "department": info["department"],
                "section": info["section"],
                "severe": severe,
                "top_performers": [
                    {"id": p.id, "enrollment_no": p.enrollment_no, "name": p.user.get_full_name(), "cgpa": float(p.cgpa or 0)} for p in top_performers
                ],
            })

        return Response(result)
