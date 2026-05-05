from django.contrib import admin
from django.conf import settings
from django.conf.urls.static import static
from django.contrib.staticfiles.urls import staticfiles_urlpatterns
from django.urls import include, path
from rest_framework.routers import DefaultRouter
from academics.views import (
    AcademicRecordViewSet,
    CourseViewSet,
    DepartmentViewSet,
    SectionViewSet,
    StudentProfileViewSet,
)
from predictions.views import PredictionResultViewSet
from accounts.views import AuthViewSet, LoginChangeRequestViewSet, UserManagementViewSet

router = DefaultRouter()
router.register(r"auth", AuthViewSet, basename="auth")
router.register(r"users", UserManagementViewSet, basename="users")
router.register(r"login-change-requests", LoginChangeRequestViewSet, basename="login-change-requests")
router.register(r"students", StudentProfileViewSet, basename="students")
router.register(r"departments", DepartmentViewSet, basename="departments")
router.register(r"sections", SectionViewSet, basename="sections")
router.register(r"courses", CourseViewSet, basename="courses")
router.register(r"academic-records", AcademicRecordViewSet, basename="academic-records")
router.register(r"predictions", PredictionResultViewSet, basename="predictions")

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include(router.urls)),
    path("api/ai/", include("ai_analytics.urls")),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
    urlpatterns += staticfiles_urlpatterns()
