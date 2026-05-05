# Backend (Django + DRF)

## Apps
- `accounts`: custom user + JWT auth endpoints
- `academics`: student profiles, courses, academic records
- `predictions`: Gemini integration and prediction history

## Auth & Roles
- Roles: `ADMIN`, `FACULTY`, `STUDENT`
- JWT access/refresh tokens
- Refresh token blacklist on logout

## Filters & Pagination
Enabled globally via DRF settings.

## Environment
Use `.env.example` to create `.env`.
