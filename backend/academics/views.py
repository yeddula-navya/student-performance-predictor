import csv
import io
import random
from datetime import date
import time
from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.utils import OperationalError
from django.db.models import Avg, Q
from django.utils import timezone
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.parsers import JSONParser, FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework import status

from openpyxl import load_workbook

from accounts.permissions import IsAdmin, IsFacultyOrAdmin, IsPrincipal, IsFaculty
from .models import (
    AcademicRecord,
    AcademicRecordRevision,
    Course,
    Department,
    Section,
    SectionCourseAssignment,
    SemesterPerformance,
    StudentBacklog,
    StudentElectiveSelection,
    StudentProfile,
    StudentProfileChangeRequest,
)
from .serializers import (
    AcademicRecordSerializer,
    AcademicRecordRevisionSerializer,
    CourseSerializer,
    DepartmentSerializer,
    SemesterPerformanceSerializer,
    SectionSerializer,
    StudentProfileChangeRequestReviewSerializer,
    StudentProfileChangeRequestSerializer,
    StudentBacklogSerializer,
    StudentElectiveSelectionSerializer,
    StudentProfileSerializer,
)

User = get_user_model()


POSITIVE_REMARK_KEYWORDS = {
    "excellent",
    "good",
    "improved",
    "consistent",
    "active",
    "great",
    "outstanding",
    "progress",
}
NEGATIVE_REMARK_KEYWORDS = {
    "poor",
    "weak",
    "absent",
    "low",
    "struggling",
    "needs improvement",
    "irregular",
    "backlog",
}


def _infer_remarks_sentiment(remarks: str) -> str:
    text = (remarks or "").strip().lower()
    if not text:
        return AcademicRecord.RemarksSentiment.NEUTRAL

    positive_hits = sum(1 for token in POSITIVE_REMARK_KEYWORDS if token in text)
    negative_hits = sum(1 for token in NEGATIVE_REMARK_KEYWORDS if token in text)

    if negative_hits > positive_hits:
        return AcademicRecord.RemarksSentiment.NEGATIVE
    if positive_hits > negative_hits:
        return AcademicRecord.RemarksSentiment.POSITIVE
    return AcademicRecord.RemarksSentiment.NEUTRAL


def _grade_point_from_percentage(percentage: float) -> float:
    if percentage >= 90:
        return 10.0
    if percentage >= 80:
        return 9.0
    if percentage >= 70:
        return 8.0
    if percentage >= 60:
        return 7.0
    if percentage >= 50:
        return 6.0
    if percentage >= 40:
        return 5.0
    return 0.0


def _grade_outcome_from_percentage(percentage: float, is_absent: bool = False) -> dict:
    if is_absent:
        return {"grade": "Ab", "grade_point": 0, "is_failed": True}
    if percentage >= 90:
        return {"grade": "S", "grade_point": 10, "is_failed": False}
    if percentage >= 80:
        return {"grade": "A", "grade_point": 9, "is_failed": False}
    if percentage >= 70:
        return {"grade": "B", "grade_point": 8, "is_failed": False}
    if percentage >= 60:
        return {"grade": "C", "grade_point": 7, "is_failed": False}
    if percentage >= 50:
        return {"grade": "D", "grade_point": 6, "is_failed": False}
    if percentage >= 40:
        return {"grade": "E", "grade_point": 5, "is_failed": False}
    return {"grade": "F", "grade_point": 0, "is_failed": True}


def _academic_record_snapshot(record: AcademicRecord) -> dict:
    return {
        "student": record.student_id,
        "course": record.course_id,
        "marks_obtained": float(record.marks_obtained or 0),
        "max_marks": float(record.max_marks or 0),
        "internal_marks": float(record.internal_marks) if record.internal_marks is not None else None,
        "external_marks": float(record.external_marks) if record.external_marks is not None else None,
        "attendance_percentage": float(record.attendance_percentage or 0),
        "is_absent": bool(record.is_absent),
        "grade": record.grade,
        "grade_point": int(record.grade_point or 0),
        "is_failed": bool(record.is_failed),
        "semester": record.semester,
        "exam_date": record.exam_date.isoformat() if record.exam_date else None,
        "remarks": record.remarks,
        "remarks_sentiment": record.remarks_sentiment,
        "version": record.version,
    }


def _sync_backlog(record: AcademicRecord) -> None:
    backlog, _ = StudentBacklog.objects.get_or_create(
        student=record.student,
        course=record.course,
        semester=record.semester,
        defaults={
            "academic_record": record,
            "status": StudentBacklog.Status.PENDING,
            "remarks": f"Auto-generated from {record.grade} grade.",
        },
    )
    if record.is_failed:
        backlog.academic_record = record
        backlog.status = StudentBacklog.Status.PENDING
        backlog.remarks = f"Auto-generated from {record.grade} grade."
        backlog.resolved_at = None
        backlog.save(update_fields=["academic_record", "status", "remarks", "resolved_at"])
    elif backlog.status != StudentBacklog.Status.RESOLVED:
        backlog.academic_record = record
        backlog.status = StudentBacklog.Status.RESOLVED
        backlog.resolved_at = timezone.now()
        backlog.save(update_fields=["academic_record", "status", "resolved_at"])


def _refresh_student_performance(student: StudentProfile) -> None:
    records = student.records.select_related("course").all()
    per_semester = {}
    for record in records:
        if getattr(record.course, "credit_mode", Course.CreditMode.CREDIT) == Course.CreditMode.NON_CREDIT:
            continue

        credits = int(record.course.credits or 0)
        if credits <= 0:
            continue

        sem = int(record.semester)
        if sem not in per_semester:
            per_semester[sem] = {"quality_points": 0.0, "credits": 0}

        per_semester[sem]["quality_points"] += float(record.grade_point or 0) * credits
        per_semester[sem]["credits"] += credits

    total_quality_points = 0.0
    total_credits = 0

    for semester, values in per_semester.items():
        sem_credits = values["credits"]
        sem_sgpa = round(values["quality_points"] / sem_credits, 2) if sem_credits else 0.0
        # Retry update_or_create on transient 'database is locked' errors (SQLite)
        retries = 6
        delay = 0.05
        while True:
            try:
                SemesterPerformance.objects.update_or_create(
                    student=student,
                    semester=semester,
                    defaults={"sgpa": sem_sgpa, "total_credits": sem_credits},
                )
                break
            except OperationalError as exc:
                if "locked" in str(exc).lower() and retries > 0:
                    retries -= 1
                    time.sleep(delay)
                    delay = min(1.0, delay * 2)
                    continue
                raise
        total_quality_points += values["quality_points"]
        total_credits += sem_credits

    if total_credits:
        # Save with retry to avoid SQLite locked errors under concurrent writes
        student.cgpa = round(total_quality_points / total_credits, 2)
        retries = 6
        delay = 0.05
        while True:
            try:
                student.save(update_fields=["cgpa"])
                break
            except OperationalError as exc:
                if "locked" in str(exc).lower() and retries > 0:
                    retries -= 1
                    time.sleep(delay)
                    delay = min(1.0, delay * 2)
                    continue
                raise


def _faculty_students(user):
    return StudentProfile.objects.select_related("user", "department", "section").filter(
        Q(section__class_teacher=user) | Q(department__hod=user)
    ).distinct()


def _faculty_sections(user):
    return Section.objects.select_related("department", "class_teacher").filter(Q(class_teacher=user) | Q(department__hod=user)).distinct()


def _latest_prediction_map(students):
    from predictions.models import PredictionResult

    student_ids = [student.id for student in students]
    latest_predictions = PredictionResult.objects.filter(student_id__in=student_ids).order_by("student_id", "-created_at")
    result = {}
    for prediction in latest_predictions:
        result.setdefault(prediction.student_id, prediction)
    return result


def _serialize_student_overview(student: StudentProfile, prediction=None):
    latest_records = list(student.records.select_related("course").order_by("-exam_date", "-id")[:5])
    fail_count = student.backlogs.filter(status=StudentBacklog.Status.PENDING).count()
    attendance_average = student.records.aggregate(avg=Avg("attendance_percentage")).get("avg") or 0
    return {
        "student": StudentProfileSerializer(student).data,
        "attendance_average": round(float(attendance_average or 0), 2),
        "backlog_count": fail_count,
        "prediction": prediction and {
            "risk_score": float(prediction.risk_score or 0),
            "risk_level": prediction.risk_level,
            "faculty_alert": prediction.faculty_alert,
            "performance_summary": prediction.performance_summary,
        },
        "recent_records": AcademicRecordSerializer(latest_records, many=True).data,
    }


def _recompute_student_performance(student: StudentProfile) -> None:
    records = student.records.select_related("course").all()
    per_semester = {}
    for record in records:
        if getattr(record.course, "credit_mode", Course.CreditMode.CREDIT) == Course.CreditMode.NON_CREDIT:
            continue

        credits = int(record.course.credits or 0)
        if credits <= 0:
            continue
        marks = float(record.marks_obtained or 0)
        max_marks = float(record.max_marks or 0)
        if max_marks <= 0:
            continue
        percent = (marks / max_marks) * 100
        gp = _grade_point_from_percentage(percent)

        sem = int(record.semester)
        if sem not in per_semester:
            per_semester[sem] = {"quality_points": 0.0, "credits": 0}
        per_semester[sem]["quality_points"] += gp * credits
        per_semester[sem]["credits"] += credits

    total_quality_points = 0.0
    total_credits = 0

    for semester, values in per_semester.items():
        sem_credits = values["credits"]
        sem_sgpa = round(values["quality_points"] / sem_credits, 2) if sem_credits else 0.0
        SemesterPerformance.objects.update_or_create(
            student=student,
            semester=semester,
            defaults={"sgpa": sem_sgpa, "total_credits": sem_credits},
        )
        total_quality_points += values["quality_points"]
        total_credits += sem_credits

    if total_credits:
        student.cgpa = round(total_quality_points / total_credits, 2)
        student.save(update_fields=["cgpa"])


def _faculty_scope_filter(user, queryset):
    return queryset.filter(section__class_teacher=user) | queryset.filter(department__hod=user)


def _row_value(row, *keys):
    for key in keys:
        value = row.get(key)
        if value is None:
            continue
        text = str(value).strip()
        if text != "":
            return text
    return ""


class StudentProfileViewSet(viewsets.ModelViewSet):
    queryset = StudentProfile.objects.select_related("user").all()
    serializer_class = StudentProfileSerializer
    filterset_fields = ["department", "section", "semester"]
    search_fields = ["user__username", "user__first_name", "user__last_name", "enrollment_no"]
    ordering_fields = ["semester", "cgpa"]
    parser_classes = [JSONParser, FormParser, MultiPartParser]

    def get_permissions(self):
        if self.action in ["destroy"]:
            return [IsAuthenticated(), IsFacultyOrAdmin()]
        if self.action in ["create", "create_with_login", "bulk_upload"]:
            return [IsAuthenticated(), IsFacultyOrAdmin()]
        if self.action in ["request_update"]:
            return [IsAuthenticated(), IsFaculty()]
        if self.action in ["review_change_request"]:
            return [IsAuthenticated(), IsPrincipal()]
        return [IsAuthenticated()]

    def get_queryset(self):
        user = self.request.user
        qs = self.queryset
        if user.role == "STUDENT":
            return qs.filter(user=user)
        if user.role == "FACULTY":
            return _faculty_scope_filter(user, qs).distinct()
        return qs

    def create(self, request, *args, **kwargs):
        if request.user.role in ["FACULTY"]:
            section_id = request.data.get("section")
            if not section_id:
                return Response({"detail": "Section is required."}, status=status.HTTP_400_BAD_REQUEST)
            try:
                section = Section.objects.select_related("department").get(id=section_id)
            except Section.DoesNotExist:
                return Response({"detail": "Invalid section."}, status=status.HTTP_400_BAD_REQUEST)
            if section.class_teacher_id != request.user.id and section.department.hod_id != request.user.id:
                return Response({"detail": "You can only add students to your section/department."}, status=status.HTTP_403_FORBIDDEN)

        return super().create(request, *args, **kwargs)

    @action(detail=False, methods=["post"])
    def create_with_login(self, request):
        try:
            roll = str(request.data.get("enrollment_no", "")).strip()
            username = str(request.data.get("username", roll)).strip()
            first_name = str(request.data.get("first_name", "")).strip()
            last_name = str(request.data.get("last_name", "")).strip()
            email = str(request.data.get("email", "")).strip()
            section_id = request.data.get("section")
            department_id = request.data.get("department")

            if not roll:
                return Response({"detail": "enrollment_no is required."}, status=status.HTTP_400_BAD_REQUEST)
            if not username:
                return Response({"detail": "username is required."}, status=status.HTTP_400_BAD_REQUEST)
            if not section_id:
                return Response({"detail": "section is required."}, status=status.HTTP_400_BAD_REQUEST)

            section = Section.objects.select_related("department").get(id=section_id)
            inferred_department_id = section.department_id

            if department_id and str(section.department_id) != str(department_id):
                return Response({"detail": "Section must belong to selected department."}, status=status.HTTP_400_BAD_REQUEST)

            if request.user.role == "FACULTY" and section.class_teacher_id != request.user.id and section.department.hod_id != request.user.id:
                return Response({"detail": "You can only add students to your section/department."}, status=status.HTTP_403_FORBIDDEN)

            with transaction.atomic():
                existing = User.objects.filter(username=username).first()
                if existing and hasattr(existing, "student_profile"):
                    return Response({"detail": f"Username already exists: {username}"}, status=status.HTTP_400_BAD_REQUEST)

                student_user = existing
                if student_user is None:
                    student_user = User(username=username)
                student_user.first_name = first_name
                student_user.last_name = last_name
                student_user.email = email
                student_user.role = "STUDENT"
                student_user.must_change_password = True
                student_user.set_password(roll)
                student_user.save()

                if StudentProfile.objects.filter(enrollment_no=roll).exists():
                    return Response({"detail": f"Roll number already exists: {roll}"}, status=status.HTTP_400_BAD_REQUEST)

                profile = StudentProfile.objects.create(
                    user=student_user,
                    enrollment_no=roll,
                    department_id=inferred_department_id,
                    section=section,
                    semester=int(request.data.get("semester", 1) or 1),
                    age=request.data.get("age") or None,
                    gender=str(request.data.get("gender", "")).strip(),
                    date_of_birth=request.data.get("date_of_birth") or None,
                    address=str(request.data.get("address", "")).strip(),
                    father_name=str(request.data.get("father_name", "")).strip(),
                    mother_name=str(request.data.get("mother_name", "")).strip(),
                    mobile_number=str(request.data.get("mobile_number", "")).strip(),
                    parent_mobile_number=str(request.data.get("parent_mobile_number", "")).strip(),
                    admission_type=str(request.data.get("admission_type", StudentProfile.AdmissionType.COUNSELLING)).strip() or StudentProfile.AdmissionType.COUNSELLING,
                )

            return Response(StudentProfileSerializer(profile).data, status=status.HTTP_201_CREATED)
        except Section.DoesNotExist:
            return Response({"detail": "Invalid section."}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    def destroy(self, request, *args, **kwargs):
        profile = self.get_object()

        if request.user.role == "FACULTY":
            in_scope = (profile.section and profile.section.class_teacher_id == request.user.id) or profile.department.hod_id == request.user.id
            if not in_scope:
                return Response({"detail": "You can only delete students in your section/department."}, status=status.HTTP_403_FORBIDDEN)

        user = profile.user
        with transaction.atomic():
            profile.delete()
            if user:
                user.delete()

        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["get"])
    def performance_summary(self, request, pk=None):
        profile = self.get_object()
        records = profile.records.all()
        semester_perf = SemesterPerformance.objects.filter(student=profile).order_by("semester")
        summary = records.aggregate(
            avg_marks=Avg("marks_obtained"),
            avg_attendance=Avg("attendance_percentage"),
        )
        return Response(
            {
                "student": StudentProfileSerializer(profile).data,
                "summary": summary,
                "records_count": records.count(),
                "semester_performance": SemesterPerformanceSerializer(semester_perf, many=True).data,
                "backlogs": StudentBacklogSerializer(profile.backlogs.select_related("course").all(), many=True).data,
            }
        )

    @action(detail=True, methods=["get"])
    def backlogs(self, request, pk=None):
        profile = self.get_object()
        return Response(StudentBacklogSerializer(profile.backlogs.select_related("course").all(), many=True).data)

    @action(detail=True, methods=["get", "post"])
    def electives(self, request, pk=None):
        student = self.get_object()
        if request.user.role == "STUDENT" and student.user_id != request.user.id:
            return Response({"detail": "You can only manage your own electives."}, status=status.HTTP_403_FORBIDDEN)

        section = student.section
        if not section:
            return Response({"detail": "Student is not mapped to a section."}, status=status.HTTP_400_BAD_REQUEST)

        elective_pool = SectionCourseAssignment.objects.select_related("course").filter(
            section=section,
            course__course_category=Course.CourseCategory.OPEN_ELECTIVE,
        )
        pool_courses = [assignment.course for assignment in elective_pool]
        limit = int(section.elective_selection_limit or section.open_elective_limit or 0)
        semester = int(request.data.get("semester") or student.semester or 1)

        if request.method == "GET":
            selections = StudentElectiveSelection.objects.filter(student=student, section=section, semester=semester).select_related("course")
            return Response(
                {
                    "student": StudentProfileSerializer(student).data,
                    "section": SectionSerializer(section).data,
                    "limit": limit,
                    "pool": CourseSerializer(pool_courses, many=True).data,
                    "selected": StudentElectiveSelectionSerializer(selections, many=True).data,
                }
            )

        course_ids = request.data.get("course_ids") or []
        if not isinstance(course_ids, list):
            return Response({"detail": "course_ids must be a list."}, status=status.HTTP_400_BAD_REQUEST)

        unique_ids = []
        for course_id in course_ids:
            if course_id not in unique_ids:
                unique_ids.append(course_id)

        if limit and len(unique_ids) != limit:
            return Response({"detail": f"Select exactly {limit} elective course(s)."}, status=status.HTTP_400_BAD_REQUEST)

        selected_courses = list(Course.objects.filter(id__in=unique_ids, course_category=Course.CourseCategory.OPEN_ELECTIVE))
        if len(selected_courses) != len(unique_ids):
            return Response({"detail": "One or more electives are invalid."}, status=status.HTTP_400_BAD_REQUEST)

        allowed_ids = set(
            SectionCourseAssignment.objects.filter(section=section, course__in=selected_courses).values_list("course_id", flat=True)
        )
        if len(allowed_ids) != len(unique_ids):
            return Response({"detail": "All electives must belong to the section elective pool."}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            StudentElectiveSelection.objects.filter(student=student, section=section, semester=semester).delete()
            StudentElectiveSelection.objects.bulk_create(
                [
                    StudentElectiveSelection(
                        student=student,
                        section=section,
                        course=course,
                        semester=semester,
                        selected_by=request.user,
                    )
                    for course in selected_courses
                ]
            )

        selections = StudentElectiveSelection.objects.filter(student=student, section=section, semester=semester).select_related("course")
        return Response(StudentElectiveSelectionSerializer(selections, many=True).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["post"])
    def bulk_upload(self, request):
        upload = request.FILES.get("file")
        if not upload:
            return Response({"detail": "file is required"}, status=status.HTTP_400_BAD_REQUEST)

        created = 0
        errors = []

        def row_iter():
            if upload.name.lower().endswith(".csv"):
                text = upload.read().decode("utf-8", errors="ignore")
                reader = csv.DictReader(io.StringIO(text))
                for row in reader:
                    yield row
                return

            wb = load_workbook(upload, read_only=True)
            ws = wb.active
            headers = [str(cell.value).strip() if cell.value else "" for cell in next(ws.rows)]
            for r in ws.rows:
                values = [cell.value for cell in r]
                if any(v is not None and str(v).strip() != "" for v in values):
                    yield {headers[i]: values[i] for i in range(min(len(headers), len(values)))}

        for idx, row in enumerate(row_iter(), start=1):
            if idx == 1 and (
                str(row.get("roll_number", "")).lower() == "roll_number"
                or str(row.get("enrollment_no", "")).lower() == "enrollment_no"
            ):
                continue
            try:
                user = request.user
                first_name = _row_value(row, "first_name")
                last_name = _row_value(row, "last_name")
                if not first_name and row.get("name"):
                    full_name = str(row.get("name", "")).strip()
                    first_name, _, last_name = full_name.partition(" ")
                roll = _row_value(row, "enrollment_no", "roll_number")
                if not roll:
                    raise ValueError("enrollment_no (or roll_number) is required")

                username = _row_value(row, "username") or roll
                email = _row_value(row, "email")
                section_ref = _row_value(row, "section", "section_id")
                if not section_ref:
                    raise ValueError("section is required")

                department_code = _row_value(row, "department_code")
                admission_type = _row_value(row, "admission_type") or StudentProfile.AdmissionType.COUNSELLING

                section_qs = Section.objects.select_related("department")
                if department_code:
                    section_qs = section_qs.filter(department__code=department_code)

                if user.role == "FACULTY":
                    section_qs = section_qs.filter(Q(class_teacher=user) | Q(department__hod=user))

                matches = list(section_qs.filter(name=section_ref)[:2])
                if not matches and section_ref.isdigit():
                    matches = list(section_qs.filter(id=int(section_ref))[:2])

                if not matches:
                    raise ValueError(f"Section not found for value: {section_ref}")
                if len(matches) > 1:
                    raise ValueError(
                        f"Multiple sections matched '{section_ref}'. Add department_code or use section id."
                    )
                section = matches[0]

                department = section.department

                if user.role == "FACULTY" and section.class_teacher_id != user.id and department.hod_id != user.id:
                    raise ValueError("Out of faculty scope")

                with transaction.atomic():
                    existing = User.objects.filter(username=username).first()
                    if existing and hasattr(existing, "student_profile"):
                        raise ValueError(f"Username already exists: {username}")

                    student_user = existing or User(username=username)
                    student_user.first_name = first_name
                    student_user.last_name = last_name
                    student_user.email = email
                    student_user.role = "STUDENT"
                    student_user.must_change_password = True
                    student_user.set_password(roll)
                    student_user.save()

                    if StudentProfile.objects.filter(enrollment_no=roll).exists():
                        raise ValueError(f"Roll number already exists: {roll}")

                    StudentProfile.objects.create(
                        user=student_user,
                        enrollment_no=roll,
                        department=department,
                        section=section,
                        semester=int(_row_value(row, "semester") or 1),
                        age=int(_row_value(row, "age") or 0) or None,
                        gender=_row_value(row, "gender"),
                        date_of_birth=_row_value(row, "date_of_birth") or None,
                        address=_row_value(row, "address"),
                        father_name=_row_value(row, "father_name"),
                        mother_name=_row_value(row, "mother_name"),
                        mobile_number=_row_value(row, "mobile_number"),
                        parent_mobile_number=_row_value(row, "parent_mobile_number"),
                        admission_type=admission_type,
                    )
                created += 1
            except Exception as exc:
                errors.append({"row": idx, "error": str(exc)})

        return Response({"created": created, "errors": errors}, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def request_update(self, request, pk=None):
        student = self.get_object()
        if request.user.role != "FACULTY":
            return Response({"detail": "Only faculty/HOD can request updates."}, status=status.HTTP_403_FORBIDDEN)
        in_scope = (student.section and student.section.class_teacher_id == request.user.id) or student.department.hod_id == request.user.id
        if not in_scope:
            return Response({"detail": "Student is outside your department/section."}, status=status.HTTP_403_FORBIDDEN)

        req = StudentProfileChangeRequest.objects.create(
            student=student,
            requested_by=request.user,
            payload=request.data.get("payload", {}),
            note=request.data.get("note", ""),
        )
        return Response(StudentProfileChangeRequestSerializer(req).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def review_change_request(self, request, pk=None):
        try:
            req = StudentProfileChangeRequest.objects.select_related("student").get(id=request.data.get("request_id"))
        except StudentProfileChangeRequest.DoesNotExist:
            return Response({"detail": "Request not found"}, status=status.HTTP_404_NOT_FOUND)

        serializer = StudentProfileChangeRequestReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        approve = serializer.validated_data["approve"]

        if req.status != StudentProfileChangeRequest.Status.PENDING:
            return Response({"detail": "Already reviewed"}, status=status.HTTP_400_BAD_REQUEST)

        if approve:
            payload = req.payload or {}
            student = req.student
            for key in ["semester", "cgpa", "enrollment_no", "department", "section"]:
                if key in payload:
                    setattr(student, f"{key}_id" if key in ["department", "section"] else key, payload[key])
            student.save()
            req.status = StudentProfileChangeRequest.Status.APPROVED
        else:
            req.status = StudentProfileChangeRequest.Status.REJECTED

        req.reviewed_by = request.user
        req.reviewed_at = timezone.now()
        req.save()
        return Response(StudentProfileChangeRequestSerializer(req).data)

    @action(detail=False, methods=["get"])
    def change_requests(self, request):
        qs = StudentProfileChangeRequest.objects.select_related("student", "requested_by", "reviewed_by")
        if request.user.role == "FACULTY":
            qs = qs.filter(requested_by=request.user)
        elif request.user.role not in ["PRINCIPAL", "ADMIN"] and not request.user.is_superuser:
            qs = qs.none()

        status_filter = request.query_params.get("status")
        if status_filter:
            qs = qs.filter(status=status_filter)
        serializer = StudentProfileChangeRequestSerializer(qs, many=True)
        return Response(serializer.data)


class DepartmentViewSet(viewsets.ModelViewSet):
    queryset = Department.objects.select_related("hod").all().order_by("code")
    serializer_class = DepartmentSerializer
    permission_classes = [IsAuthenticated]
    search_fields = ["name", "code", "hod__username", "hod__first_name", "hod__last_name"]

    def get_permissions(self):
        if self.action in ["create", "update", "partial_update", "destroy"]:
            return [IsAuthenticated(), IsPrincipal()]
        return [IsAuthenticated()]

    def get_queryset(self):
        user = self.request.user
        qs = self.queryset
        if user.role == "FACULTY":
            return qs.filter(hod=user)
        return qs


class SectionViewSet(viewsets.ModelViewSet):
    queryset = Section.objects.select_related("department", "class_teacher").all().order_by("department__code", "name")
    serializer_class = SectionSerializer
    permission_classes = [IsAuthenticated]
    filterset_fields = ["department", "class_teacher"]
    search_fields = ["name", "department__code", "department__name", "class_teacher__username"]

    def get_permissions(self):
        if self.action in ["create", "update", "partial_update", "destroy"]:
            return [IsAuthenticated(), IsPrincipal()]
        return [IsAuthenticated()]

    def get_queryset(self):
        user = self.request.user
        qs = self.queryset
        if user.role == "FACULTY":
            return qs.filter(Q(class_teacher=user) | Q(department__hod=user))
        return qs

    @action(detail=True, methods=["post"])
    def assign_courses(self, request, pk=None):
        section = self.get_object()
        semester = int(request.data.get("semester") or request.data.get("sem") or 0) or None
        course_ids = request.data.get("course_ids") or []
        if not isinstance(course_ids, list):
            return Response({"detail": "course_ids must be a list."}, status=status.HTTP_400_BAD_REQUEST)

        assignment_mode = str(request.data.get("assignment_mode") or section.assignment_mode or "MANUAL").upper()
        selected_ids = []

        if assignment_mode == "RANDOM":
            pool = Course.objects.all()
            if course_ids:
                pool = pool.filter(id__in=course_ids)

            def pick_courses(queryset, target_count):
                ids = list(queryset.values_list("id", flat=True))
                random.shuffle(ids)
                if target_count and target_count > 0:
                    return ids[: min(target_count, len(ids))]
                return ids

            theory_target = int(request.data.get("theory_count") or section.theory_course_limit or 0)
            lab_target = int(request.data.get("lab_count") or section.lab_course_limit or 0)
            elective_target = int(request.data.get("open_elective_count") or section.open_elective_limit or 0)

            theory_ids = pick_courses(
                pool.filter(course_nature=Course.CourseNature.THEORY, course_category=Course.CourseCategory.CORE),
                theory_target,
            )
            lab_ids = pick_courses(pool.filter(course_nature=Course.CourseNature.LAB), lab_target)
            elective_ids = pick_courses(pool.filter(course_category=Course.CourseCategory.OPEN_ELECTIVE), elective_target)
            selected_ids = list(dict.fromkeys(theory_ids + lab_ids + elective_ids))
        else:
            selected_ids = list(dict.fromkeys(course_ids))

        courses = Course.objects.filter(id__in=selected_ids)
        if len(selected_ids) != courses.count():
            return Response({"detail": "One or more course IDs are invalid."}, status=status.HTTP_400_BAD_REQUEST)

        theory_count = courses.filter(course_nature=Course.CourseNature.THEORY, course_category=Course.CourseCategory.CORE).count()
        lab_count = courses.filter(course_nature=Course.CourseNature.LAB).count()
        open_elective_count = courses.filter(course_category=Course.CourseCategory.OPEN_ELECTIVE).count()

        if section.theory_course_limit and theory_count > section.theory_course_limit:
            return Response(
                {"detail": f"Theory courses exceed limit ({section.theory_course_limit})."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if section.lab_course_limit and lab_count > section.lab_course_limit:
            return Response(
                {"detail": f"Lab courses exceed limit ({section.lab_course_limit})."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if section.open_elective_limit and open_elective_count > section.open_elective_limit:
            return Response(
                {"detail": f"Open elective courses exceed limit ({section.open_elective_limit})."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            if semester:
                SectionCourseAssignment.objects.filter(section=section, semester=semester).delete()
                SectionCourseAssignment.objects.bulk_create(
                    [
                        SectionCourseAssignment(section=section, course=course, semester=semester, assigned_by=request.user)
                        for course in courses
                    ]
                )
            else:
                # when semester not provided, replace all assignments for this section across semesters
                SectionCourseAssignment.objects.filter(section=section).delete()
                SectionCourseAssignment.objects.bulk_create(
                    [
                        SectionCourseAssignment(section=section, course=course, semester=1, assigned_by=request.user)
                        for course in courses
                    ]
                )

        serializer = self.get_serializer(section)
        return Response(serializer.data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def assign_open_electives(self, request, pk=None):
        section = self.get_object()
        selection_limit = int(
            request.data.get("selection_limit")
            or request.data.get("max_selection")
            or request.data.get("elective_selection_limit")
            or 0
        )
        if selection_limit:
            section.elective_selection_limit = selection_limit
            section.save(update_fields=["elective_selection_limit"])

        course_ids = request.data.get("course_ids") or []
        if course_ids:
            if not isinstance(course_ids, list):
                return Response({"detail": "course_ids must be a list."}, status=status.HTTP_400_BAD_REQUEST)

            unique_ids = []
            for course_id in course_ids:
                if course_id not in unique_ids:
                    unique_ids.append(course_id)

            selected_courses = list(
                Course.objects.filter(id__in=unique_ids, course_category=Course.CourseCategory.OPEN_ELECTIVE)
            )
            if len(selected_courses) != len(unique_ids):
                return Response({"detail": "One or more electives are invalid."}, status=status.HTTP_400_BAD_REQUEST)

            if section.open_elective_limit and len(selected_courses) > section.open_elective_limit:
                return Response(
                    {"detail": f"Open elective courses exceed limit ({section.open_elective_limit})."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            semester = int(request.data.get("semester") or request.data.get("sem") or 0) or None
            with transaction.atomic():
                if semester:
                    SectionCourseAssignment.objects.filter(
                        section=section,
                        course__course_category=Course.CourseCategory.OPEN_ELECTIVE,
                        semester=semester,
                    ).delete()
                    SectionCourseAssignment.objects.bulk_create(
                        [
                            SectionCourseAssignment(section=section, course=course, semester=semester, assigned_by=request.user)
                            for course in selected_courses
                        ]
                    )
                else:
                    SectionCourseAssignment.objects.filter(
                        section=section,
                        course__course_category=Course.CourseCategory.OPEN_ELECTIVE,
                    ).delete()
                    SectionCourseAssignment.objects.bulk_create(
                        [
                            SectionCourseAssignment(section=section, course=course, semester=1, assigned_by=request.user)
                            for course in selected_courses
                        ]
                    )

            serializer = self.get_serializer(section)
            return Response(serializer.data, status=status.HTTP_200_OK)

        serializer = self.get_serializer(section)
        return Response(serializer.data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["patch"])
    def set_course_policy(self, request, pk=None):
        section = self.get_object()
        section.theory_course_limit = int(request.data.get("theory_course_limit") or 0)
        section.lab_course_limit = int(request.data.get("lab_course_limit") or 0)
        section.open_elective_limit = int(request.data.get("open_elective_limit") or 0)
        section.elective_selection_limit = int(
            request.data.get("elective_selection_limit") or request.data.get("max_selection") or section.elective_selection_limit or 0
        )
        section.assignment_mode = str(request.data.get("assignment_mode") or section.assignment_mode or "MANUAL").upper()
        section.save(update_fields=["theory_course_limit", "lab_course_limit", "open_elective_limit", "elective_selection_limit", "assignment_mode"])
        return Response(self.get_serializer(section).data, status=status.HTTP_200_OK)

    @action(detail=False, methods=["get"])
    def dashboard_summary(self, request):
        user = request.user
        sections = _faculty_sections(user)
        students = _faculty_students(user)
        latest_predictions = _latest_prediction_map(students)

        section_rows = []
        total_pending_backlogs = 0
        risk_students = []

        for section in sections:
            section_students = [student for student in students if student.section_id == section.id]
            if not section_students:
                section_rows.append(
                    {
                        "id": section.id,
                        "department": section.department.name,
                        "department_code": section.department.code,
                        "name": section.name,
                        "student_count": 0,
                        "avg_cgpa": 0,
                        "avg_attendance": 0,
                        "pass_rate": 0,
                        "fail_rate": 0,
                        "at_risk_count": 0,
                        "top_performers": [],
                    }
                )
                continue

            student_ids = [student.id for student in section_students]
            records = AcademicRecord.objects.filter(student_id__in=student_ids).select_related("student", "course")
            avg_attendance = records.aggregate(avg=Avg("attendance_percentage")).get("avg") or 0
            backlog_qs = StudentBacklog.objects.filter(student_id__in=student_ids, status=StudentBacklog.Status.PENDING)
            pending_backlogs = backlog_qs.count()
            total_pending_backlogs += pending_backlogs
            fail_student_ids = {backlog.student_id for backlog in backlog_qs}
            pass_count = max(len(section_students) - len(fail_student_ids), 0)
            top_students = sorted(section_students, key=lambda student: float(student.cgpa or 0), reverse=True)[:5]

            section_risk_rows = []
            for student in section_students:
                prediction = latest_predictions.get(student.id)
                records_for_student = list(student.records.select_related("course").all())
                low_attendance = any(float(record.attendance_percentage or 0) < 75 for record in records_for_student)
                low_marks = any(float(record.marks_obtained or 0) < 40 for record in records_for_student)
                is_at_risk = bool(prediction and prediction.risk_level == "HIGH") or (low_attendance and low_marks)
                if is_at_risk:
                    overview = _serialize_student_overview(student, prediction)
                    section_risk_rows.append(overview)
                    risk_students.append(overview)

            section_rows.append(
                {
                    "id": section.id,
                    "department": section.department.name,
                    "department_code": section.department.code,
                    "name": section.name,
                    "student_count": len(section_students),
                    "avg_cgpa": round(float(sum(float(student.cgpa or 0) for student in section_students) / len(section_students)), 2),
                    "avg_attendance": round(float(avg_attendance or 0), 2),
                    "pass_rate": round((pass_count / len(section_students)) * 100, 2),
                    "fail_rate": round((len(fail_student_ids) / len(section_students)) * 100, 2),
                    "at_risk_count": len(section_risk_rows),
                    "top_performers": [
                        {
                            "id": student.id,
                            "enrollment_no": student.enrollment_no,
                            "name": student.user.get_full_name(),
                            "cgpa": float(student.cgpa or 0),
                        }
                        for student in top_students
                    ],
                }
            )

        weak_subjects = []
        subject_map = {}
        for record in AcademicRecord.objects.filter(student__in=students).select_related("course"):
            course_key = record.course.title or record.course.code
            bucket = subject_map.setdefault(course_key, {"course": course_key, "students": 0, "marks": 0.0, "attendance": 0.0})
            bucket["students"] += 1
            bucket["marks"] += float(record.marks_obtained or 0)
            bucket["attendance"] += float(record.attendance_percentage or 0)
        for bucket in subject_map.values():
            if bucket["students"]:
                bucket["avg_marks"] = round(bucket.pop("marks") / bucket["students"], 2)
                bucket["avg_attendance"] = round(bucket.pop("attendance") / bucket["students"], 2)
                weak_subjects.append(bucket)
        weak_subjects = sorted(weak_subjects, key=lambda row: row["avg_marks"])[:10]

        average_cgpa = round(float(sum(float(student.cgpa or 0) for student in students) / len(students)), 2) if students else 0
        average_attendance = round(float(AcademicRecord.objects.filter(student__in=students).aggregate(avg=Avg("attendance_percentage")).get("avg") or 0), 2)
        failed_students = len({backlog.student_id for backlog in StudentBacklog.objects.filter(student__in=students, status=StudentBacklog.Status.PENDING)})

        return Response(
            {
                "generated_at": timezone.now(),
                "total_sections": sections.count(),
                "total_students": students.count(),
                "average_cgpa": average_cgpa,
                "average_attendance": average_attendance,
                "pass_count": max(students.count() - failed_students, 0),
                "fail_count": failed_students,
                "pending_backlogs": total_pending_backlogs,
                "at_risk_students": risk_students[:20],
                "section_stats": section_rows,
                "weak_subjects": weak_subjects,
            }
        )


class CourseViewSet(viewsets.ModelViewSet):
    queryset = Course.objects.all().order_by("code")
    serializer_class = CourseSerializer
    permission_classes = [IsAuthenticated]
    search_fields = ["code", "title"]

    def get_permissions(self):
        if self.action in ["update", "partial_update", "destroy"]:
            return [IsAuthenticated(), IsAdmin()]
        if self.action in ["create"]:
            return [IsAuthenticated(), IsFacultyOrAdmin()]
        return [IsAuthenticated()]

    def get_queryset(self):
        qs = self.queryset
        nature = self.request.query_params.get("course_nature")
        category = self.request.query_params.get("course_category")
        credit_mode = self.request.query_params.get("credit_mode")
        if nature:
            qs = qs.filter(course_nature=nature)
        if category:
            qs = qs.filter(course_category=category)
        if credit_mode:
            qs = qs.filter(credit_mode=credit_mode)
        return qs

    @action(detail=False, methods=["post"])
    def bulk_upload(self, request):
        courses = request.data.get("courses") or []
        if not isinstance(courses, list):
            return Response({"detail": "courses must be a list."}, status=status.HTTP_400_BAD_REQUEST)

        created = 0
        errors = []
        with transaction.atomic():
            for index, payload in enumerate(courses, start=1):
                serializer = self.get_serializer(data=payload)
                if serializer.is_valid():
                    try:
                        serializer.save()
                        created += 1
                    except Exception as exc:
                        errors.append({"row": index, "error": str(exc)})
                else:
                    errors.append({"row": index, "error": serializer.errors})

        return Response({"created": created, "errors": errors}, status=status.HTTP_201_CREATED)


class AcademicRecordViewSet(viewsets.ModelViewSet):
    queryset = AcademicRecord.objects.select_related("student", "student__user", "course").all()
    serializer_class = AcademicRecordSerializer
    filterset_fields = ["semester", "course", "student"]
    search_fields = ["student__user__username", "course__code", "course__title"]
    ordering_fields = ["exam_date", "marks_obtained", "attendance_percentage"]

    def get_permissions(self):
        if self.action in ["create", "update", "partial_update", "destroy"]:
            return [IsAuthenticated(), IsFacultyOrAdmin()]
        return [IsAuthenticated()]

    def get_queryset(self):
        user = self.request.user
        qs = self.queryset
        if user.role == "STUDENT":
            # Students can only see published results
            qs = qs.filter(student__user=user, is_published=True)
        elif user.role == "FACULTY":
            qs = (qs.filter(student__section__class_teacher=user) | qs.filter(student__department__hod=user))
        return qs.distinct()

    def _finalize_record(self, record: AcademicRecord, changed_by=None, previous_snapshot=None):
        max_marks = float(record.max_marks or 100)
        marks = float(record.marks_obtained or 0)
        percentage = (marks / max_marks) * 100 if max_marks > 0 else 0
        outcome = _grade_outcome_from_percentage(percentage, bool(record.is_absent))
        record.grade = outcome["grade"]
        record.grade_point = int(outcome["grade_point"])
        record.is_failed = bool(outcome["is_failed"])
        if previous_snapshot is not None:
            record.version = int(record.version or 1) + 1
        record.save(update_fields=["grade", "grade_point", "is_failed", "version", "is_absent", "recorded_by", "remarks_sentiment", "updated_at"])

        if previous_snapshot is not None:
            AcademicRecordRevision.objects.create(
                academic_record=record,
                version=record.version,
                snapshot=previous_snapshot,
                changed_by=changed_by,
            )

        _sync_backlog(record)
        _refresh_student_performance(record.student)

    @action(detail=True, methods=["get"])
    def history(self, request, pk=None):
        record = self.get_object()
        revisions = record.revisions.select_related("changed_by").all().order_by("-created_at")
        return Response(AcademicRecordRevisionSerializer(revisions, many=True).data)

    @action(detail=False, methods=["post"])
    def publish_results(self, request):
        """Publish results for students (one or multiple). Faculty can bulk publish."""
        if request.user.role not in ["FACULTY", "ADMIN"]:
            return Response({"detail": "Only faculty can publish results."}, status=status.HTTP_403_FORBIDDEN)

        student_ids = request.data.get("student_ids") or []
        if not isinstance(student_ids, list):
            return Response({"detail": "student_ids must be a list."}, status=status.HTTP_400_BAD_REQUEST)

        if not student_ids:
            return Response({"detail": "At least one student_id is required."}, status=status.HTTP_400_BAD_REQUEST)

        # Check faculty scope
        students = StudentProfile.objects.filter(id__in=student_ids)
        for student in students:
            in_scope = (student.section and student.section.class_teacher_id == request.user.id) or student.department.hod_id == request.user.id
            if not in_scope and request.user.role != "ADMIN":
                return Response({"detail": f"Student {student.enrollment_no} is outside your scope."}, status=status.HTTP_403_FORBIDDEN)

        # Publish all records for these students
        published_count = 0
        records = AcademicRecord.objects.filter(student_id__in=student_ids, is_published=False)
        for record in records:
            record.is_published = True
            record.published_at = timezone.now()
            record.published_by = request.user
            record.save(update_fields=["is_published", "published_at", "published_by"])
            published_count += 1

        return Response(
            {
                "detail": f"Published {published_count} records for {len(students)} student(s).",
                "published_count": published_count,
                "student_count": len(students),
            },
            status=status.HTTP_200_OK,
        )

    def perform_create(self, serializer):
        validated_data = serializer.validated_data
        remarks = validated_data.get("remarks", "")
        lookup = {
            "student": validated_data["student"],
            "course": validated_data["course"],
            "semester": validated_data["semester"],
            "exam_date": validated_data["exam_date"],
        }
        existing = AcademicRecord.objects.filter(**lookup).first()

        if existing:
            previous_snapshot = _academic_record_snapshot(existing)
            for field, value in validated_data.items():
                setattr(existing, field, value)
            existing.recorded_by = self.request.user
            existing.remarks_sentiment = _infer_remarks_sentiment(remarks)
            existing.save()
            self._finalize_record(existing, changed_by=self.request.user, previous_snapshot=previous_snapshot)
            serializer.instance = existing
            return

        record = serializer.save(
            recorded_by=self.request.user,
            remarks_sentiment=_infer_remarks_sentiment(remarks),
        )
        self._finalize_record(record, changed_by=self.request.user)
        serializer.instance = record

    def perform_update(self, serializer):
        previous_snapshot = _academic_record_snapshot(serializer.instance)
        remarks = serializer.validated_data.get("remarks", serializer.instance.remarks)
        record = serializer.save(
            recorded_by=self.request.user,
            remarks_sentiment=_infer_remarks_sentiment(remarks),
        )
        self._finalize_record(record, changed_by=self.request.user, previous_snapshot=previous_snapshot)

    def perform_destroy(self, instance):
        student = instance.student
        super().perform_destroy(instance)
        _refresh_student_performance(student)
