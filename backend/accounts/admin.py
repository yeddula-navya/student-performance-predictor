from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from .models import LoginChangeRequest, User


@admin.register(User)
class CustomUserAdmin(UserAdmin):
    fieldsets = UserAdmin.fieldsets + (("Role", {"fields": ("role", "employee_id", "designation", "qualification")}),)
    list_display = ("username", "email", "role", "employee_id", "designation", "is_active", "is_staff")
    list_filter = ("role", "is_active", "is_staff")


@admin.register(LoginChangeRequest)
class LoginChangeRequestAdmin(admin.ModelAdmin):
    list_display = ("requested_by", "target_user", "status", "created_at", "reviewed_at")
    list_filter = ("status", "created_at")
    search_fields = ("requested_by__username", "target_user__username", "note")
