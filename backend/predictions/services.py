import json
import logging
from typing import Any
import requests
from django.conf import settings
from django.db.models import Avg
from academics.models import StudentProfile

logger = logging.getLogger(__name__)


class GeminiPredictionService:
    """Service layer for Gemini API inference calls."""

    STANDARD_PROMPT = (
        "You are an academic success prediction assistant for schools. "
        "Use subjects, marks, attendance, faculty remarks, and trend signals. "
        "Return only strict JSON with keys: risk_level (HIGH|MEDIUM|LOW), "
        "explanation (120-220 words), recommendations (3-6 bullets), "
        "study_strategies (3-6 bullets), intervention_priority (Immediate|This Week|Monitor)."
    )

    def __init__(self) -> None:
        self.api_key = settings.GEMINI_API_KEY
        self.model = settings.GEMINI_MODEL

    def _build_prompt(self, profile: StudentProfile) -> str:
        records = list(
            profile.records.select_related("course").values(
                "course__code",
                "course__title",
                "marks_obtained",
                "max_marks",
                "attendance_percentage",
                "remarks",
                "semester",
                "exam_date",
            )
        )

        payload = {
            "student": {
                "name": profile.user.get_full_name() or profile.user.username,
                "enrollment_no": profile.enrollment_no,
                "department": profile.department.name,
                "section": profile.section.name,
                "semester": profile.semester,
                "cgpa": float(profile.cgpa),
            },
            "records": records,
            "instruction": self.STANDARD_PROMPT,
        }
        return json.dumps(payload, default=str)

    def _sentiment_weight(self, profile: StudentProfile) -> float:
        records = profile.records.all()
        if not records.exists():
            return 50.0
        positive = records.filter(remarks_sentiment="POSITIVE").count()
        negative = records.filter(remarks_sentiment="NEGATIVE").count()
        total = records.count()
        score = ((positive - negative) / total) * 50 + 50
        return max(0.0, min(100.0, score))

    def _cgpa_weight(self, cgpa: float) -> float:
        return max(0.0, min(100.0, (cgpa / 10.0) * 100.0))

    def _attendance_weight(self, profile: StudentProfile) -> float:
        attendance = profile.records.aggregate(avg=Avg("attendance_percentage")).get("avg")
        if attendance is None:
            return 50.0
        return max(0.0, min(100.0, float(attendance)))

    def _risk_score(self, profile: StudentProfile) -> float:
        cgpa_w = self._cgpa_weight(float(profile.cgpa or 0))
        attendance_w = self._attendance_weight(profile)
        sentiment_w = self._sentiment_weight(profile)
        score = (0.5 * cgpa_w) + (0.3 * attendance_w) + (0.2 * sentiment_w)
        return round(score, 2)

    def _risk_level_from_score(self, score: float) -> str:
        if score < 45:
            return "HIGH"
        if score < 70:
            return "MEDIUM"
        return "LOW"

    def _weak_subjects(self, profile: StudentProfile) -> list[str]:
        weak = []
        for row in profile.records.select_related("course").values(
            "course__code", "course__title"
        ).annotate(avg_marks=Avg("marks_obtained"), avg_max=Avg("max_marks")):
            avg_marks = float(row.get("avg_marks") or 0)
            avg_max = float(row.get("avg_max") or 0)
            if avg_max <= 0:
                continue
            pct = (avg_marks / avg_max) * 100
            if pct < 50:
                weak.append(f"{row.get('course__code')} - {row.get('course__title')}")
        return weak[:8]

    def _semester_trend(self, profile: StudentProfile) -> dict[str, Any]:
        trend_rows = profile.records.values("semester").annotate(avg_marks=Avg("marks_obtained")).order_by("semester")
        data = [{"semester": int(r["semester"]), "avg_marks": round(float(r["avg_marks"] or 0), 2)} for r in trend_rows]
        direction = "stable"
        if len(data) >= 2:
            if data[-1]["avg_marks"] > data[0]["avg_marks"] + 3:
                direction = "improving"
            elif data[-1]["avg_marks"] < data[0]["avg_marks"] - 3:
                direction = "declining"
        return {"direction": direction, "points": data}

    def _performance_summary(self, profile: StudentProfile, risk_level: str, score: float) -> str:
        return (
            f"Current CGPA is {float(profile.cgpa or 0):.2f}. "
            f"Computed risk score is {score:.2f} with {risk_level} risk classification "
            "based on CGPA, attendance consistency, and faculty remarks sentiment."
        )

    def predict(self, profile: StudentProfile) -> dict[str, Any]:
        if not self.api_key:
            raise ValueError("GEMINI_API_KEY is not configured.")

        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
            f"?key={self.api_key}"
        )
        body = {
            "contents": [{"parts": [{"text": self._build_prompt(profile)}]}],
            "generationConfig": {"temperature": 0.2, "topK": 32, "topP": 0.95},
        }

        response = requests.post(url, json=body, timeout=40)
        response.raise_for_status()
        data = response.json()

        text = (
            data.get("candidates", [{}])[0]
            .get("content", {})
            .get("parts", [{}])[0]
            .get("text", "{}")
        )
        return self._parse_model_response(profile, text, data)

    def _parse_model_response(self, profile: StudentProfile, generated_text: str, raw: dict[str, Any]) -> dict[str, Any]:
        cleaned = generated_text.strip().replace("```json", "").replace("```", "")
        try:
            parsed = json.loads(cleaned)
        except json.JSONDecodeError:
            logger.warning("Gemini response was not valid JSON. Falling back to safe response.")
            parsed = {
                "risk_level": "MEDIUM",
                "explanation": cleaned[:700] or "Could not parse model output.",
                "recommendations": [
                    "Review weak subjects weekly.",
                    "Increase attendance to at least 85%.",
                    "Practice previous year papers.",
                ],
                "study_strategies": ["Pomodoro study cycles", "Active recall", "Spaced repetition"],
            }

        risk_score = self._risk_score(profile)
        risk_level = self._risk_level_from_score(risk_score)
        parsed["risk_score"] = risk_score
        parsed["risk_level"] = risk_level
        parsed["weak_subjects"] = self._weak_subjects(profile)
        parsed["semester_trend"] = self._semester_trend(profile)
        parsed["faculty_alert"] = risk_level == "HIGH"
        parsed["performance_summary"] = self._performance_summary(profile, risk_level, risk_score)
        parsed["raw_response"] = raw
        return parsed
