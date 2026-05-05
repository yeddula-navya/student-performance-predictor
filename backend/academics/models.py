from django.conf import settings
from django.db import models


class Department(models.Model):
    name = models.CharField(max_length=120, unique=True)
    code = models.CharField(max_length=20, unique=True)
    hod = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="headed_departments",
        null=True,
        blank=True,
        limit_choices_to={"role": "FACULTY"},
    )

    def __str__(self) -> str:
        return f"{self.code} - {self.name}"


class Section(models.Model):
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name="sections")
    name = models.CharField(max_length=30)
    assignment_mode = models.CharField(max_length=10, choices=(("MANUAL", "Manual"), ("RANDOM", "Random")), default="MANUAL")
    class_teacher = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="class_sections",
        null=True,
        blank=True,
        limit_choices_to={"role": "FACULTY"},
    )
    theory_course_limit = models.PositiveSmallIntegerField(default=0)
    lab_course_limit = models.PositiveSmallIntegerField(default=0)
    open_elective_limit = models.PositiveSmallIntegerField(default=0)
    elective_selection_limit = models.PositiveSmallIntegerField(default=0)

    class Meta:
        unique_together = ("department", "name")

    def __str__(self) -> str:
        return f"{self.department.code} - {self.name}"


class StudentProfile(models.Model):
    class Gender(models.TextChoices):
        MALE = "MALE", "Male"
        FEMALE = "FEMALE", "Female"
        OTHER = "OTHER", "Other"

    class AdmissionType(models.TextChoices):
        COUNSELLING = "COUNSELLING", "Counselling"
        MANAGEMENT = "MANAGEMENT", "Management"

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="student_profile",
        limit_choices_to={"role": "STUDENT"},
    )
    enrollment_no = models.CharField(max_length=50, unique=True)
    department = models.ForeignKey(Department, on_delete=models.PROTECT, related_name="students")
    section = models.ForeignKey(Section, on_delete=models.PROTECT, related_name="students", null=True, blank=True)
    semester = models.PositiveSmallIntegerField(default=1)
    cgpa = models.DecimalField(max_digits=4, decimal_places=2, default=0.0)
    age = models.PositiveSmallIntegerField(null=True, blank=True)
    gender = models.CharField(max_length=10, choices=Gender.choices, blank=True)
    date_of_birth = models.DateField(null=True, blank=True)
    address = models.TextField(blank=True)
    father_name = models.CharField(max_length=120, blank=True)
    mother_name = models.CharField(max_length=120, blank=True)
    mobile_number = models.CharField(max_length=20, blank=True)
    parent_mobile_number = models.CharField(max_length=20, blank=True)
    admission_type = models.CharField(max_length=20, choices=AdmissionType.choices, default=AdmissionType.COUNSELLING)

    def __str__(self) -> str:
        return f"{self.user.username} - {self.enrollment_no}"


class Course(models.Model):
    class AssessmentType(models.TextChoices):
        INTERNAL = "INTERNAL", "Internal"
        EXTERNAL = "EXTERNAL", "External"

    class CourseNature(models.TextChoices):
        THEORY = "THEORY", "Theory"
        LAB = "LAB", "Lab"

    class CourseCategory(models.TextChoices):
        CORE = "CORE", "Core"
        OPEN_ELECTIVE = "OPEN_ELECTIVE", "Open Elective"
        NON_CREDIT = "NON_CREDIT", "Non-credit"

    class CreditMode(models.TextChoices):
        CREDIT = "CREDIT", "Credit"
        NON_CREDIT = "NON_CREDIT", "Non-credit"

    course_id = models.CharField(max_length=30, unique=True, blank=True)
    code = models.CharField(max_length=20, unique=True)
    title = models.CharField(max_length=150)
    credits = models.PositiveSmallIntegerField(default=3)
    assessment_type = models.CharField(
        max_length=20,
        choices=AssessmentType.choices,
        default=AssessmentType.EXTERNAL,
    )
    course_nature = models.CharField(
        max_length=10,
        choices=CourseNature.choices,
        default=CourseNature.THEORY,
    )
    course_category = models.CharField(
        max_length=20,
        choices=CourseCategory.choices,
        default=CourseCategory.CORE,
    )
    credit_mode = models.CharField(
        max_length=12,
        choices=CreditMode.choices,
        default=CreditMode.CREDIT,
    )

    def __str__(self) -> str:
        return f"{self.code} - {self.title}"


class AcademicRecord(models.Model):
    class RemarksSentiment(models.TextChoices):
        POSITIVE = "POSITIVE", "Positive"
        NEUTRAL = "NEUTRAL", "Neutral"
        NEGATIVE = "NEGATIVE", "Negative"

    student = models.ForeignKey(StudentProfile, on_delete=models.CASCADE, related_name="records")
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="records")
    marks_obtained = models.DecimalField(max_digits=5, decimal_places=2)
    max_marks = models.DecimalField(max_digits=5, decimal_places=2, default=100)
    internal_marks = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    external_marks = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    attendance_percentage = models.DecimalField(max_digits=5, decimal_places=2)
    is_absent = models.BooleanField(default=False)
    grade = models.CharField(max_length=2, blank=True, default="")
    grade_point = models.PositiveSmallIntegerField(default=0)
    is_failed = models.BooleanField(default=False)
    version = models.PositiveSmallIntegerField(default=1)
    remarks = models.TextField(blank=True)
    remarks_sentiment = models.CharField(
        max_length=10,
        choices=RemarksSentiment.choices,
        default=RemarksSentiment.NEUTRAL,
    )
    semester = models.PositiveSmallIntegerField()
    exam_date = models.DateField()
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="recorded_academic_records",
        null=True,
        blank=True,
    )
    updated_at = models.DateTimeField(auto_now=True)
    is_published = models.BooleanField(default=False)
    published_at = models.DateTimeField(null=True, blank=True)
    published_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="published_academic_records",
        null=True,
        blank=True,
    )

    class Meta:
        unique_together = ("student", "course", "semester", "exam_date")
        ordering = ["-exam_date"]

    def __str__(self) -> str:
        return f"{self.student.user.username} - {self.course.code} ({self.semester})"


class StudentElectiveSelection(models.Model):
    student = models.ForeignKey(StudentProfile, on_delete=models.CASCADE, related_name="elective_selections")
    section = models.ForeignKey(Section, on_delete=models.CASCADE, related_name="elective_selections")
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="elective_selections")
    semester = models.PositiveSmallIntegerField(default=1)
    selected_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="elective_selections_created",
        null=True,
        blank=True,
    )
    selected_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("student", "section", "course", "semester")
        ordering = ["section_id", "student_id", "course__code"]

    def __str__(self) -> str:
        return f"{self.student.enrollment_no} -> {self.course.code}"


class StudentBacklog(models.Model):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        RESOLVED = "RESOLVED", "Resolved"

    student = models.ForeignKey(StudentProfile, on_delete=models.CASCADE, related_name="backlogs")
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="backlogs")
    semester = models.PositiveSmallIntegerField()
    academic_record = models.ForeignKey(
        AcademicRecord,
        on_delete=models.SET_NULL,
        related_name="backlog_entries",
        null=True,
        blank=True,
    )
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    remarks = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        unique_together = ("student", "course", "semester")
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.student.enrollment_no} - {self.course.code} ({self.status})"


class AcademicRecordRevision(models.Model):
    academic_record = models.ForeignKey(AcademicRecord, on_delete=models.CASCADE, related_name="revisions")
    version = models.PositiveSmallIntegerField()
    snapshot = models.JSONField(default=dict)
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="academic_record_revisions",
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("academic_record", "version")
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.academic_record_id} v{self.version}"


class SectionCourseAssignment(models.Model):
    section = models.ForeignKey(Section, on_delete=models.CASCADE, related_name="course_assignments")
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="section_assignments")
    semester = models.PositiveSmallIntegerField(default=1)
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="section_course_assignments",
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("section", "course", "semester")
        ordering = ["section_id", "course__code"]

    def __str__(self) -> str:
        return f"{self.section} -> {self.course.code}"


class SemesterPerformance(models.Model):
    student = models.ForeignKey(StudentProfile, on_delete=models.CASCADE, related_name="semester_performances")
    semester = models.PositiveSmallIntegerField()
    sgpa = models.DecimalField(max_digits=4, decimal_places=2, default=0.0)
    total_credits = models.PositiveSmallIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("student", "semester")
        ordering = ["student", "semester"]

    def __str__(self) -> str:
        return f"{self.student.enrollment_no} - Sem {self.semester} ({self.sgpa})"


class StudentProfileChangeRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"

    student = models.ForeignKey(StudentProfile, on_delete=models.CASCADE, related_name="change_requests")
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="student_change_requests",
        limit_choices_to={"role": "FACULTY"},
    )
    payload = models.JSONField(default=dict)
    note = models.TextField(blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="reviewed_student_change_requests",
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.student.enrollment_no} ({self.status})"
