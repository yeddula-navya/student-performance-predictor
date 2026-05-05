# Hybrid AI-Based Predictive Analytics Framework for Student Academic Success

A full-stack, role-based analytics platform for student performance monitoring and AI-driven prediction.

## Stack
- Backend: Django + DRF + JWT
- Frontend: React + Vite
- AI: Gemini API integration
- DB: PostgreSQL (production) / SQLite (development)

## Structure
- backend/
- frontend/

## Quick Start

### 1) Backend
1. Go to backend and create `.env` from `.env.example`.
2. Install dependencies:
   - `pip install -r requirements.txt`
3. Run migrations and create admin:
   - `python manage.py makemigrations`
   - `python manage.py migrate`
   - `python manage.py createsuperuser`
4. Run server:
   - `python manage.py runserver`

### 2) Frontend
1. Go to frontend and create `.env` from `.env.example`.
2. Install dependencies:
   - `npm install`
3. Start app:
   - `npm run dev`

## API Base
- Backend: `http://127.0.0.1:8000`
- Frontend: `http://127.0.0.1:5173`

## Main API Endpoints
- `POST /api/auth/login/`
- `POST /api/auth/refresh/`
- `GET /api/auth/me/`
- `POST /api/auth/logout/`
- `POST /api/auth/register/` (Principal only)
- `GET/POST /api/users/` (Principal creates teacher/student/parent logins)
- `POST /api/users/request_login_change/` (Teacher requests student/parent login change)
- `GET /api/login-change-requests/` (Teacher sees own, Principal sees all)
- `POST /api/login-change-requests/{id}/review/` (Principal approval/rejection)
- `GET/POST /api/students/`
- `GET/POST /api/academic-records/`
- `GET/POST /api/predictions/`
- `POST /api/predictions/generate/`

## Role Workflow
- Principal: superuser role, creates teacher/student/parent logins, approves teacher login-change requests.
- Teacher: enters real-time subject marks, attendance, remarks, and requests login updates for student/parent accounts.
- Student/Parent: views student overall performance and AI-based analysis.

## Gemini Setup
Set these keys in backend `.env`:
- `GEMINI_API_KEY=...`
- `GEMINI_MODEL=gemini-1.5-flash`

The prediction module sends structured student performance data and stores:
- Risk level (`HIGH` / `MEDIUM` / `LOW`)
- Explanation
- Recommendations
- Raw AI response
