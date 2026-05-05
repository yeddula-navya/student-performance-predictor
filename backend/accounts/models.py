from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    class Role(models.TextChoices):
        PRINCIPAL = "PRINCIPAL", "Principal"
        ADMIN = "ADMIN", "Admin"
        FACULTY = "FACULTY", "Faculty"
        STUDENT = "STUDENT", "Student"

    class Designation(models.TextChoices):
        PROFESSOR = "PROFESSOR", "Professor"
        ASSISTANT_PROFESSOR = "ASSISTANT_PROFESSOR", "Assistant Professor"
        ASSOCIATE_PROFESSOR = "ASSOCIATE_PROFESSOR", "Associate Professor"
        HOD = "HOD", "HOD"
        LAB_INCHARGE = "LAB_INCHARGE", "Lab Incharge"

    role = models.CharField(max_length=20, choices=Role.choices, default=Role.STUDENT)
    must_change_password = models.BooleanField(default=False)
    avatar = models.ImageField(upload_to="avatars/", null=True, blank=True)
    employee_id = models.CharField(max_length=50, blank=True)
    designation = models.CharField(max_length=30, choices=Designation.choices, blank=True)
    qualification = models.CharField(max_length=160, blank=True)

    def save(self, *args, **kwargs):
        if self.is_superuser:
            self.role = self.Role.PRINCIPAL
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.username} ({self.role})"


class LoginChangeRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"

    requested_by = models.ForeignKey(
        "accounts.User",
        on_delete=models.CASCADE,
        related_name="login_change_requests",
        limit_choices_to={"role": User.Role.FACULTY},
    )
    target_user = models.ForeignKey(
        "accounts.User",
        on_delete=models.CASCADE,
        related_name="requested_login_changes",
    )
    proposed_username = models.CharField(max_length=150, blank=True)
    proposed_email = models.EmailField(blank=True)
    proposed_password = models.CharField(max_length=128, blank=True)
    note = models.TextField(blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    approved_by = models.ForeignKey(
        "accounts.User",
        on_delete=models.SET_NULL,
        related_name="approved_login_change_requests",
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.requested_by.username} -> {self.target_user.username} ({self.status})"
