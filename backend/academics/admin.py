from django.contrib import admin
from .models import (
    AcademicRecord,
    AcademicRecordRevision,
    Course,
    Department,
    Section,
    SemesterPerformance,
    StudentBacklog,
    StudentElectiveSelection,
    StudentProfile,
    StudentProfileChangeRequest,
)


@admin.register(StudentProfile)
class StudentProfileAdmin(admin.ModelAdmin):
    list_display = ("enrollment_no", "user", "department", "section", "semester", "cgpa")
    list_filter = ("department", "section", "semester")
    search_fields = ("enrollment_no", "user__username", "user__first_name", "user__last_name")


@admin.register(Department)
class DepartmentAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "hod")
    search_fields = ("code", "name")


@admin.register(Section)
class SectionAdmin(admin.ModelAdmin):
    list_display = ("department", "name", "class_teacher", "assignment_mode", "elective_selection_limit")
    list_filter = ("department",)
    search_fields = ("department__code", "name")


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    list_display = ("code", "title", "credits", "assessment_type", "course_nature", "course_category")
    search_fields = ("code", "title")


@admin.register(AcademicRecord)
class AcademicRecordAdmin(admin.ModelAdmin):
    list_display = (
        "student",
        "course",
        "semester",
        "marks_obtained",
        "grade",
        "grade_point",
        "is_failed",
        "attendance_percentage",
        "remarks_sentiment",
        "exam_date",
    )
    list_filter = ("semester", "course")
    search_fields = ("student__user__username", "course__code")


@admin.register(SemesterPerformance)
class SemesterPerformanceAdmin(admin.ModelAdmin):
    list_display = ("student", "semester", "sgpa", "total_credits", "updated_at")
    list_filter = ("semester",)
    search_fields = ("student__enrollment_no", "student__user__username")


@admin.register(StudentProfileChangeRequest)
class StudentProfileChangeRequestAdmin(admin.ModelAdmin):
    list_display = ("student", "requested_by", "status", "created_at", "reviewed_at")
    list_filter = ("status", "created_at")
    search_fields = ("student__enrollment_no", "requested_by__username", "note")


@admin.register(StudentElectiveSelection)
class StudentElectiveSelectionAdmin(admin.ModelAdmin):
    list_display = ("student", "section", "course", "semester", "selected_by", "selected_at")
    list_filter = ("semester", "section")
    search_fields = ("student__enrollment_no", "course__code", "course__title")


@admin.register(StudentBacklog)
class StudentBacklogAdmin(admin.ModelAdmin):
    list_display = ("student", "course", "semester", "status", "created_at", "resolved_at")
    list_filter = ("status", "semester")
    search_fields = ("student__enrollment_no", "course__code", "course__title")


@admin.register(AcademicRecordRevision)
class AcademicRecordRevisionAdmin(admin.ModelAdmin):
    list_display = ("academic_record", "version", "changed_by", "created_at")
    list_filter = ("version",)
    search_fields = ("academic_record__student__enrollment_no", "academic_record__course__code")
