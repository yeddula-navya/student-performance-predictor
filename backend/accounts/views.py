from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
import csv
import io
from django.db import transaction

from .models import LoginChangeRequest
from .permissions import IsAdmin, IsPrincipal, IsFaculty
from .serializers import (
    ChangePasswordSerializer,
    CustomTokenObtainPairSerializer,
    LoginChangeRequestCreateSerializer,
    LoginChangeRequestReviewSerializer,
    LoginChangeRequestSerializer,
    LogoutSerializer,
    RegisterSerializer,
    ProfileUpdateSerializer,
    UserCreateSerializer,
    UserUpdateSerializer,
    UserSerializer,
)

User = get_user_model()


class AuthViewSet(viewsets.GenericViewSet, mixins.CreateModelMixin):
    queryset = User.objects.all().order_by("id")
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_permissions(self):
        if self.action in ["login", "refresh"]:
            return [AllowAny()]
        if self.action == "register":
            return [IsAuthenticated(), IsAdmin()]
        if self.action in ["me", "logout"]:
            return [IsAuthenticated()]
        if self.action == "change_password":
            return [IsAuthenticated()]
        if self.action == "update_profile":
            return [IsAuthenticated()]
        return [IsAuthenticated()]

    @action(detail=False, methods=["post"], permission_classes=[AllowAny])
    def login(self, request):
        serializer = CustomTokenObtainPairSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(serializer.validated_data, status=status.HTTP_200_OK)

    @action(detail=False, methods=["post"], permission_classes=[AllowAny])
    def refresh(self, request):
        refresh_token = request.data.get("refresh")
        if not refresh_token:
            return Response({"detail": "Refresh token is required."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            token = RefreshToken(refresh_token)
        except TokenError:
            return Response({"detail": "Invalid refresh token."}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"access": str(token.access_token)}, status=status.HTTP_200_OK)

    @action(detail=False, methods=["post"])
    def register(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["get"])
    def me(self, request):
        return Response(UserSerializer(request.user).data, status=status.HTTP_200_OK)

    @action(detail=False, methods=["post"])
    def logout(self, request):
        serializer = LogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            token = RefreshToken(serializer.validated_data["refresh"])
            token.blacklist()
        except TokenError:
            return Response({"detail": "Invalid token."}, status=status.HTTP_400_BAD_REQUEST)

        return Response({"detail": "Logged out successfully."}, status=status.HTTP_205_RESET_CONTENT)

    @action(detail=False, methods=["post"])
    def change_password(self, request):
        serializer = ChangePasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = request.user
        if not user.check_password(serializer.validated_data["old_password"]):
            return Response({"detail": "Old password is incorrect."}, status=status.HTTP_400_BAD_REQUEST)

        user.set_password(serializer.validated_data["new_password"])
        user.must_change_password = False
        user.save()
        return Response({"detail": "Password updated successfully."}, status=status.HTTP_200_OK)

    @action(detail=False, methods=["patch"])
    def update_profile(self, request):
        serializer = ProfileUpdateSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(UserSerializer(request.user).data, status=status.HTTP_200_OK)


class UserManagementViewSet(viewsets.ModelViewSet):
    queryset = User.objects.all().order_by("id")
    serializer_class = UserSerializer
    filterset_fields = ["role", "is_active"]
    search_fields = ["username", "first_name", "last_name", "email"]

    def get_permissions(self):
        if self.action in ["update", "partial_update", "destroy"]:
            return [IsAuthenticated(), IsPrincipal()]
        if self.action in ["list", "retrieve"]:
            return [IsAuthenticated()]
        if self.action in ["create"]:
            return [IsAuthenticated()]
        if self.action == "request_login_change":
            return [IsAuthenticated(), IsFaculty()]
        return [IsAuthenticated()]

    def get_serializer_class(self):
        if self.action == "create":
            return UserCreateSerializer
        if self.action in ["update", "partial_update"]:
            return UserUpdateSerializer
        return UserSerializer

    def get_queryset(self):
        user = self.request.user
        qs = self.queryset
        if user.role in ["PRINCIPAL", "ADMIN"] or user.is_superuser:
            return qs
        if user.role == "FACULTY":
            return qs.filter(role__in=["STUDENT", "FACULTY"])
        return qs.filter(id=user.id)

    def create(self, request, *args, **kwargs):
        if request.user.role == "FACULTY":
            allowed_roles = ["STUDENT"]
            role = request.data.get("role")
            if role not in allowed_roles:
                return Response({"detail": "Faculty/HOD can only create student logins."}, status=status.HTTP_403_FORBIDDEN)
        elif request.user.role not in ["PRINCIPAL", "ADMIN"] and not request.user.is_superuser:
            return Response({"detail": "Not allowed."}, status=status.HTTP_403_FORBIDDEN)

        return super().create(request, *args, **kwargs)

    @action(detail=False, methods=["post"], parser_classes=[MultiPartParser, FormParser])
    def bulk_upload(self, request):
        # Only principal/superuser allowed by permission in get_permissions
        upload = request.FILES.get("file")
        if not upload:
            return Response({"detail": "file is required"}, status=status.HTTP_400_BAD_REQUEST)

        created = 0
        errors = []

        def row_iter():
            text = upload.read().decode("utf-8", errors="ignore")
            reader = csv.DictReader(io.StringIO(text))
            for row in reader:
                yield row

        for idx, row in enumerate(row_iter(), start=1):
            try:
                username = (row.get("username") or "").strip()
                first_name = (row.get("first_name") or "").strip()
                last_name = (row.get("last_name") or "").strip()
                email = (row.get("email") or "").strip()
                employee_id = (row.get("employee_id") or "").strip()
                designation = (row.get("designation") or "").strip()
                qualification = (row.get("qualification") or "").strip()

                if not username:
                    raise ValueError("username is required")
                if not first_name and not last_name:
                    raise ValueError("first_name or last_name is required")

                with transaction.atomic():
                    existing = User.objects.filter(username=username).first()
                    if existing:
                        raise ValueError(f"Username already exists: {username}")

                    user = User(username=username)
                    user.first_name = first_name
                    user.last_name = last_name
                    user.email = email
                    user.role = User.Role.FACULTY
                    user.employee_id = employee_id
                    if designation:
                        user.designation = designation
                    if qualification:
                        user.qualification = qualification
                    # Use employee_id as initial password if provided, else leave unset
                    pwd = employee_id or User.objects.make_random_password()
                    user.set_password(pwd)
                    user.must_change_password = True
                    user.save()
                created += 1
            except Exception as exc:
                errors.append({"row": idx, "error": str(exc)})

        return Response({"created": created, "errors": errors}, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["post"])
    def request_login_change(self, request):
        serializer = LoginChangeRequestCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        obj = serializer.save(requested_by=request.user)
        return Response(LoginChangeRequestSerializer(obj).data, status=status.HTTP_201_CREATED)


class LoginChangeRequestViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = LoginChangeRequest.objects.select_related("requested_by", "target_user", "approved_by").all()
    serializer_class = LoginChangeRequestSerializer
    filterset_fields = ["status", "target_user"]
    search_fields = ["requested_by__username", "target_user__username", "note"]

    def get_permissions(self):
        if self.action in ["review"]:
            return [IsAuthenticated(), IsPrincipal()]
        if self.action in ["list", "retrieve"]:
            return [IsAuthenticated()]
        return [IsAuthenticated(), IsPrincipal()]

    def get_queryset(self):
        user = self.request.user
        if user.role == "FACULTY":
            return self.queryset.filter(requested_by=user)
        if user.role == "PRINCIPAL" or user.is_superuser:
            return self.queryset
        return self.queryset.none()

    @action(detail=True, methods=["post"])
    def review(self, request, pk=None):
        req = self.get_object()
        if req.status != LoginChangeRequest.Status.PENDING:
            return Response({"detail": "This request has already been reviewed."}, status=status.HTTP_400_BAD_REQUEST)

        serializer = LoginChangeRequestReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        approve = serializer.validated_data["approve"]

        if approve:
            if req.proposed_username:
                req.target_user.username = req.proposed_username
            if req.proposed_email:
                req.target_user.email = req.proposed_email
            if req.proposed_password:
                req.target_user.set_password(req.proposed_password)
            req.target_user.save()
            req.status = LoginChangeRequest.Status.APPROVED
        else:
            req.status = LoginChangeRequest.Status.REJECTED

        req.approved_by = request.user
        req.reviewed_at = timezone.now()
        req.save()

        return Response(LoginChangeRequestSerializer(req).data, status=status.HTTP_200_OK)
