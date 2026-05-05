from rest_framework import serializers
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
from accounts.serializers import UserSerializer


class StudentProfileSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)
    user_id = serializers.IntegerField(write_only=True, required=False)
    department_name = serializers.CharField(source="department.name", read_only=True)
    section_name = serializers.CharField(source="section.name", read_only=True)
    backlog_count = serializers.SerializerMethodField()
    selected_electives = serializers.SerializerMethodField()

    class Meta:
        model = StudentProfile
        fields = [
            "id",
            "user",
            "user_id",
            "enrollment_no",
            "department",
            "department_name",
            "section",
            "section_name",
            "semester",
            "cgpa",
            "age",
            "gender",
            "date_of_birth",
            "address",
            "father_name",
            "mother_name",
            "mobile_number",
            "parent_mobile_number",
            "admission_type",
            "backlog_count",
            "selected_electives",
        ]

    def create(self, validated_data):
        user_id = validated_data.pop("user_id", None)
        if user_id is None:
            raise serializers.ValidationError({"user_id": "This field is required."})
        validated_data["user_id"] = user_id
        department = validated_data.get("department")
        section = validated_data.get("section")
        if section and department and section.department_id != department.id:
            raise serializers.ValidationError({"section": "Section must belong to selected department."})
        return super().create(validated_data)

    def update(self, instance, validated_data):
        department = validated_data.get("department", instance.department)
        section = validated_data.get("section", instance.section)
        if section and department and section.department_id != department.id:
            raise serializers.ValidationError({"section": "Section must belong to selected department."})
        return super().update(instance, validated_data)

    def get_backlog_count(self, obj):
        return obj.backlogs.filter(status=StudentBacklog.Status.PENDING).count()

    def get_selected_electives(self, obj):
        selections = obj.elective_selections.select_related("course", "section").all()
        return StudentElectiveSelectionSerializer(selections, many=True).data


class CourseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Course
        fields = [
            "id",
            "course_id",
            "code",
            "title",
            "credits",
            "assessment_type",
            "course_nature",
            "course_category",
            "credit_mode",
        ]

    def validate(self, attrs):
        credit_mode = attrs.get("credit_mode") or getattr(self.instance, "credit_mode", Course.CreditMode.CREDIT)
        credits = attrs.get("credits")

        if credit_mode == Course.CreditMode.NON_CREDIT:
            attrs["credits"] = 0
        elif credits is not None and int(credits) <= 0:
            raise serializers.ValidationError({"credits": "Credit course must have credits greater than 0."})

        return attrs

    def create(self, validated_data):
        if not validated_data.get("course_id"):
            validated_data["course_id"] = validated_data.get("code", "")
        return super().create(validated_data)

    def update(self, instance, validated_data):
        if "course_id" not in validated_data and not instance.course_id:
            validated_data["course_id"] = validated_data.get("code", instance.code)
        return super().update(instance, validated_data)


class DepartmentSerializer(serializers.ModelSerializer):
    hod_name = serializers.CharField(source="hod.get_full_name", read_only=True)

    class Meta:
        model = Department
        fields = ["id", "name", "code", "hod", "hod_name"]


class SectionSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source="department.name", read_only=True)
    class_teacher_name = serializers.CharField(source="class_teacher.get_full_name", read_only=True)
    assigned_courses = serializers.SerializerMethodField()

    class Meta:
        model = Section
        fields = [
            "id",
            "department",
            "department_name",
            "name",
            "class_teacher",
            "class_teacher_name",
            "assignment_mode",
            "theory_course_limit",
            "lab_course_limit",
            "open_elective_limit",
            "elective_selection_limit",
            "assigned_courses",
        ]

    def get_assigned_courses(self, obj):
        assignments = SectionCourseAssignment.objects.filter(section=obj).select_related("course")
        result = []
        for a in assignments:
            result.append({"course": CourseSerializer(a.course).data, "semester": a.semester})
        return result


class AcademicRecordSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source="student.user.get_full_name", read_only=True)
    course_title = serializers.CharField(source="course.title", read_only=True)
    recorded_by_name = serializers.CharField(source="recorded_by.username", read_only=True)
    published_by_name = serializers.CharField(source="published_by.username", read_only=True)

    class Meta:
        model = AcademicRecord
        fields = [
            "id",
            "student",
            "student_name",
            "course",
            "course_title",
            "marks_obtained",
            "max_marks",
            "internal_marks",
            "external_marks",
            "attendance_percentage",
            "is_absent",
            "grade",
            "grade_point",
            "is_failed",
            "version",
            "remarks",
            "remarks_sentiment",
            "semester",
            "exam_date",
            "recorded_by",
            "recorded_by_name",
            "is_published",
            "published_at",
            "published_by",
            "published_by_name",
            "updated_at",
        ]
        read_only_fields = ["recorded_by", "recorded_by_name", "published_by", "published_by_name", "updated_at"]

    def validate(self, attrs):
        internal = attrs.get("internal_marks")
        external = attrs.get("external_marks")
        marks = attrs.get("marks_obtained")
        max_marks = attrs.get("max_marks")
        attendance = attrs.get("attendance_percentage")
        is_absent = attrs.get("is_absent", getattr(self.instance, "is_absent", False))
        student = attrs.get("student") or getattr(self.instance, "student", None)
        course = attrs.get("course") or getattr(self.instance, "course", None)

        required_fields = {
            "student": student,
            "course": course,
            "semester": attrs.get("semester", getattr(self.instance, "semester", None)),
            "exam_date": attrs.get("exam_date", getattr(self.instance, "exam_date", None)),
            "attendance_percentage": attendance,
        }
        missing = [field for field, value in required_fields.items() if value in [None, ""]]
        if missing:
            raise serializers.ValidationError({field: "This field is required." for field in missing})

        if attendance is not None and float(attendance) > 100:
            raise serializers.ValidationError({"attendance_percentage": "Attendance cannot exceed 100."})

        if attendance is not None and float(attendance) < 0:
            raise serializers.ValidationError({"attendance_percentage": "Attendance cannot be negative."})

        if student and course:
            rec_semester = int(attrs.get("semester", getattr(self.instance, "semester", student.semester or 1)))
            assigned = SectionCourseAssignment.objects.filter(section=student.section, course=course, semester=rec_semester).exists()
            if not assigned:
                raise serializers.ValidationError({"course": "This course is not assigned to the student's section for the selected semester."})

        if internal is not None and float(internal) > 40:
            raise serializers.ValidationError({"internal_marks": "Internal marks cannot exceed 40."})

        if external is not None and float(external) > 60:
            raise serializers.ValidationError({"external_marks": "External marks cannot exceed 60."})

        if is_absent:
            attrs["marks_obtained"] = 0
            attrs["internal_marks"] = 0
            attrs["external_marks"] = 0
            attrs["max_marks"] = 100 if max_marks is None else max_marks
            return attrs

        if marks is None and (internal is not None or external is not None):
            attrs["marks_obtained"] = (internal or 0) + (external or 0)
            marks = attrs["marks_obtained"]
            attrs["max_marks"] = 100
            max_marks = 100

        if marks is None:
            raise serializers.ValidationError({"marks_obtained": "This field is required when the student is not absent."})

        if marks is not None and max_marks is not None and marks > max_marks:
            raise serializers.ValidationError({"marks_obtained": "Marks obtained cannot exceed max marks."})

        if internal is not None and external is not None and marks is not None:
            expected = (internal or 0) + (external or 0)
            if abs(float(expected) - float(marks)) > 0.01:
                raise serializers.ValidationError(
                    {"marks_obtained": "Marks obtained must equal internal_marks + external_marks when both are provided."}
                )

        return attrs


class SemesterPerformanceSerializer(serializers.ModelSerializer):
    student_roll = serializers.CharField(source="student.enrollment_no", read_only=True)

    class Meta:
        model = SemesterPerformance
        fields = ["id", "student", "student_roll", "semester", "sgpa", "total_credits", "updated_at"]


class StudentElectiveSelectionSerializer(serializers.ModelSerializer):
    course_code = serializers.CharField(source="course.code", read_only=True)
    course_title = serializers.CharField(source="course.title", read_only=True)
    section_name = serializers.CharField(source="section.name", read_only=True)

    class Meta:
        model = StudentElectiveSelection
        fields = [
            "id",
            "student",
            "section",
            "section_name",
            "course",
            "course_code",
            "course_title",
            "semester",
            "selected_by",
            "selected_at",
        ]


class StudentBacklogSerializer(serializers.ModelSerializer):
    course_code = serializers.CharField(source="course.code", read_only=True)
    course_title = serializers.CharField(source="course.title", read_only=True)

    class Meta:
        model = StudentBacklog
        fields = [
            "id",
            "student",
            "course",
            "course_code",
            "course_title",
            "semester",
            "academic_record",
            "status",
            "remarks",
            "created_at",
            "resolved_at",
        ]


class AcademicRecordRevisionSerializer(serializers.ModelSerializer):
    changed_by_name = serializers.CharField(source="changed_by.get_full_name", read_only=True)

    class Meta:
        model = AcademicRecordRevision
        fields = ["id", "academic_record", "version", "snapshot", "changed_by", "changed_by_name", "created_at"]


class StudentProfileChangeRequestSerializer(serializers.ModelSerializer):
    requested_by_name = serializers.CharField(source="requested_by.get_full_name", read_only=True)
    student_roll = serializers.CharField(source="student.enrollment_no", read_only=True)

    class Meta:
        model = StudentProfileChangeRequest
        fields = [
            "id",
            "student",
            "student_roll",
            "requested_by",
            "requested_by_name",
            "payload",
            "note",
            "status",
            "reviewed_by",
            "created_at",
            "reviewed_at",
        ]
        read_only_fields = ["status", "reviewed_by", "created_at", "reviewed_at", "requested_by"]


class StudentProfileChangeRequestReviewSerializer(serializers.Serializer):
    approve = serializers.BooleanField()
