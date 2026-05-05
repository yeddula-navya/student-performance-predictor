from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from typing import Any

import requests
from django.conf import settings

from ..models import AIAnalysis

logger = logging.getLogger(__name__)


@dataclass
class GeminiAnalyticsError(Exception):
    message: str

    def __str__(self) -> str:
        return self.message


class GeminiAnalyticsService:
    PROMPT_TEMPLATE = (
        "You are Gemini for an academic analytics system.\n"
        "Use ONLY the provided payload (student_data, section_data, department_data) for analysis.\n"
        "No hallucinations, no generic placeholders.\n\n"
        "Role-specific requirements:\n"
        "1) student role:\n"
        "- Explain strengths and weak areas from marks, attendance, remarks, and trends.\n"
        "- Predict next semester outcome (if semester >= 2) with actionable guidance.\n"
        "- Identify strong subjects and weak subjects clearly.\n"
        "2) faculty role:\n"
        "- Provide section-wise and student-wise analysis from section_data and student_data.\n"
        "- State critical student count, good/healthy student count, and top intervention actions.\n"
        "3) principal role:\n"
        "- Use SIMPLE and CLEAR language suitable for principal dashboard users.\n"
        "- Clearly identify: weakest department, weakest section, weakest students, and top improvement areas.\n"
        "- Do NOT give only an overall summary. Provide department-wise and student-wise analysis and predictions.\n"
        "- Provide department-wise, section-wise, and student-wise analysis from department_data, section_data, and student_data.\n"
        "- Include counts: critical students, moderate students, good students, and priority actions.\n\n"
        "Rules:\n"
        "- If semester == 1, do not predict GPA range.\n"
        "- If semester >= 2, include GPA prediction range.\n"
        "- Keep all values grounded in the payload.\n\n"
        "Return ONLY valid JSON with keys:\n"
        "summary, key_insights, predictions, risk_level, recommendations, confidence_level, explanations, trend, note, analysis_scope\n"
        "Where analysis_scope is an object that may include:\n"
        "department_breakdown, section_breakdown, student_breakdown, department_wise_predictions, student_wise_predictions, critical_count, good_count, moderate_count, strong_areas, weak_areas, action_plan\n\n"
        "Data:\n"
        "{input_json}"
    )

    def __init__(self) -> None:
        self.api_key = settings.GEMINI_API_KEY.strip()
        self.model = settings.GEMINI_MODEL.strip() or "gemini-2.0-flash"
        self.last_used_model = self.model

    def generate_ai_analysis(self, data: dict[str, Any]) -> dict[str, Any]:
        """Run the hybrid pipeline and return the final normalized analysis."""
        if not isinstance(data, dict):
            raise GeminiAnalyticsError("Input data must be a JSON object.")

        payload = self._build_payload(data)
        rule_analysis = self.rule_based_analysis(payload)
        gemini_output = self.gemini_analysis(payload)
        trend = self.generate_trend(payload.get("student_id"), payload)
        merged = self.merge_analysis(rule_analysis, gemini_output, trend, payload)
        return merged

    def rule_based_analysis(self, data: dict[str, Any]) -> dict[str, Any]:
        """Compute deterministic academic signals from attendance, marks, and history."""
        semester = int(data.get("semester") or 1)
        student_data = data.get("student_data") or {}
        attendance = self._extract_attendance(student_data)
        marks = self._extract_mark_average(student_data)
        gpa_history = self._extract_gpa_history(student_data)
        trend = self.generate_trend(data.get("student_id"), data)

        explanations = []
        risk_score = 0

        if attendance < 75:
            risk_score += 2
            explanations.append(f"Low attendance at {attendance:.1f}% reduced predicted GPA.")
        elif attendance < 85:
            risk_score += 1
            explanations.append(f"Attendance at {attendance:.1f}% indicates a moderate participation pattern.")
        else:
            explanations.append(f"Strong attendance at {attendance:.1f}% supports stronger performance.")

        if marks < 50:
            risk_score += 2
            explanations.append(f"Low marks near {marks:.1f}/100 raised the risk level.")
        elif marks < 65:
            risk_score += 1
            explanations.append(f"Average marks near {marks:.1f}/100 show room for improvement.")
        else:
            explanations.append(f"Strong internal marks near {marks:.1f}/100 improved performance outlook.")

        if semester == 1:
            explanations.append("Semester 1 is treated as a baseline phase with no GPA prediction.")

        risk_level = self._risk_level_from_score(risk_score, semester, attendance, marks, trend)
        predicted_gpa = None if semester == 1 else self._predict_gpa_range(attendance, marks, gpa_history, trend, risk_level)

        return {
            "summary": self._build_rule_summary(semester, attendance, marks, risk_level, trend),
            "key_insights": self._build_rule_insights(attendance, marks, trend),
            "predictions": {
                "gpa_range": predicted_gpa,
                "performance_trend": trend,
                "performance_category": self._performance_category(risk_level),
                "failure_probability": self._failure_probability(attendance, marks, risk_level),
                "subject_performance": {
                    "attendance_signal": self._attendance_signal(attendance),
                    "marks_signal": self._marks_signal(marks),
                },
            },
            "risk_level": risk_level,
            "recommendations": self._recommendations(risk_level, semester, attendance, marks, trend),
            "confidence_level": self._confidence_level(semester, attendance, marks, gpa_history, trend),
            "explanations": explanations,
            "trend": trend,
            "note": "Baseline phase: predictions improve after more data" if semester == 1 else "",
        }

    def gemini_analysis(self, data: dict[str, Any]) -> dict[str, Any]:
        """Call Gemini and normalize the response into the shared analysis shape."""
        if not self.api_key:
            raise GeminiAnalyticsError(
                "GEMINI_API_KEY is missing. Configure backend/.env to enable real Gemini analysis."
            )

        try:
            generated = self._call_gemini(data)
            return self._normalize_response(generated, data)
        except GeminiAnalyticsError as exc:
            if self._is_rate_limited_error(exc.message):
                logger.warning("Gemini rate-limited. Falling back to rule-based output only.")
                return self._build_rate_limited_ai_response(data)
            raise
        except Exception as exc:  # noqa: BLE001
            logger.exception("Gemini analysis failed.")
            raise GeminiAnalyticsError(f"Gemini request failed: {exc}") from exc

    def merge_analysis(self, rule: dict[str, Any], ai: dict[str, Any], trend: str, payload: dict[str, Any]) -> dict[str, Any]:
        """Merge rule-based and Gemini output while preserving critical deterministic warnings."""
        semester = int(payload.get("semester") or 1)
        role = str(payload.get("role") or "student").lower()
        rule_risk = str(rule.get("risk_level") or "Moderate")
        ai_risk = str(ai.get("risk_level") or rule_risk)
        risk_level = rule_risk if rule_risk == "Critical" else ai_risk
        merged_scope = self._merge_dicts(rule.get("analysis_scope"), ai.get("analysis_scope"))
        ai_metadata = ai.get("metadata") if isinstance(ai.get("metadata"), dict) else {}
        metadata_model = str(ai_metadata.get("model") or self.last_used_model or self.model)
        metadata_engine = str(ai_metadata.get("engine") or "gemini_hybrid")
        metadata_gemini_used = bool(ai_metadata.get("gemini_used", True))

        result = {
            "summary": ai.get("summary") or rule.get("summary") or "Analysis completed.",
            "key_insights": self._merge_lists(rule.get("key_insights"), ai.get("key_insights"), limit=8),
            "predictions": self._merge_predictions(rule.get("predictions") or {}, ai.get("predictions") or {}, semester, trend),
            "risk_level": risk_level,
            "recommendations": self._merge_lists(rule.get("recommendations"), ai.get("recommendations"), limit=8),
            "confidence_level": self._choose_confidence(rule.get("confidence_level"), ai.get("confidence_level"), semester),
            "explanations": self._merge_lists(rule.get("explanations"), ai.get("explanations"), limit=8),
            "trend": trend,
            "note": rule.get("note") or ai.get("note") or ("Baseline phase: predictions improve after more data" if semester == 1 else ""),
            "analysis_scope": merged_scope,
            "metadata": {
                "engine": metadata_engine,
                "gemini_used": metadata_gemini_used,
                "model": metadata_model,
            },
            "sources": {
                "rule_based": rule,
                "gemini": ai,
            },
        }

        if semester == 1:
            result["predictions"]["gpa_range"] = None
            result["note"] = "Baseline phase: predictions improve after more data"

        if role == "principal":
            principal_report = self._build_principal_report(payload, result.get("analysis_scope") or {})
            result["summary"] = principal_report["summary"]
            result["key_insights"] = self._merge_lists(principal_report["key_insights"], result.get("key_insights"), limit=8)
            result["recommendations"] = self._merge_lists(principal_report["recommendations"], result.get("recommendations"), limit=8)
            result["analysis_scope"] = self._merge_dicts(result.get("analysis_scope"), principal_report["analysis_scope"])
            result["explanations"] = self._merge_lists(principal_report["explanations"], result.get("explanations"), limit=8)
            result["predictions"] = self._merge_dicts(result.get("predictions") or {}, principal_report.get("predictions") or {})

        # Always enrich analysis_scope with deterministic breakdowns derived from the incoming payload.
        # This ensures faculty and student roles receive useful section/department/student metrics
        # even when Gemini returns empty or is rate-limited.
        try:
            department_rows = self._extract_scope_rows(payload.get("department_data"), ["departments", "department_breakdown", "data"]) or []
            section_rows = self._extract_scope_rows(payload.get("section_data"), ["sections", "section_breakdown", "data"]) or []
            student_rows = self._extract_student_rows(payload) or []
            
            # Extract subject-level breakdown from student subjects array
            subject_breakdown = []
            for student_row in student_rows:
                subjects_list = student_row.get("subjects") or student_row.get("subject_breakdown") or []
                if isinstance(subjects_list, list):
                    for subject_item in subjects_list:
                        if isinstance(subject_item, dict):
                            subject_name = subject_item.get("subject") or subject_item.get("name") or subject_item.get("course")
                            subject_marks = self._is_number(subject_item.get("marks")) and float(subject_item.get("marks")) or 0
                            subject_attendance = self._is_number(subject_item.get("attendance")) and float(subject_item.get("attendance")) or 0
                            if subject_name:
                                existing = next((s for s in subject_breakdown if s["name"] == subject_name), None)
                                if existing:
                                    existing["total_marks"] += subject_marks
                                    existing["total_attendance"] += subject_attendance
                                    existing["count"] += 1
                                else:
                                    subject_breakdown.append({
                                        "name": str(subject_name),
                                        "total_marks": subject_marks,
                                        "total_attendance": subject_attendance,
                                        "count": 1,
                                    })

            # Compute averages for subject breakdown
            subject_breakdown = [
                {
                    "name": s["name"],
                    "marks": round(s["total_marks"] / s["count"], 2) if s["count"] > 0 else 0,
                    "attendance": round(s["total_attendance"] / s["count"], 2) if s["count"] > 0 else 0,
                    "student_count": s["count"],
                }
                for s in subject_breakdown
            ]

            derived_scope = {
                "department_breakdown": self._build_department_breakdown(department_rows) or [{"name": "Primary Department", "marks": None, "attendance": None, "status": "Stable"}],
                "section_breakdown": self._build_section_breakdown(section_rows) or [{"name": "Primary Section", "marks": None, "attendance": None, "status": "Stable"}],
                "student_breakdown": self._build_student_breakdown(student_rows) or [],
                "subject_breakdown": subject_breakdown,
            }
            result["analysis_scope"] = self._merge_dicts(result.get("analysis_scope"), derived_scope)
        except Exception as e:
            # Avoid failing analysis due to secondary scope building issues; keep original result.
            logger.exception("Failed to derive deterministic analysis_scope from payload: %s", str(e))

        return result

    def _build_principal_report(self, payload: dict[str, Any], existing_scope: dict[str, Any]) -> dict[str, Any]:
        """Build a clear principal-facing report with weakest department/section and action areas."""
        department_rows = self._extract_scope_rows(payload.get("department_data"), ["departments", "department_breakdown", "data"])
        section_rows = self._extract_scope_rows(payload.get("section_data"), ["sections", "section_breakdown", "data"])
        student_rows = self._extract_student_rows(payload)

        weakest_department = self._pick_weakest_unit(department_rows, "Department")
        weakest_section = self._pick_weakest_unit(section_rows, "Section")
        student_breakdown = self._build_student_breakdown(student_rows)
        department_breakdown = self._build_department_breakdown(department_rows)
        section_breakdown = self._build_section_breakdown(section_rows)
        improvement_areas = self._derive_improvement_areas(department_rows, section_rows)
        action_plan = self._derive_action_plan(weakest_department["name"], weakest_section["name"], improvement_areas)
        department_predictions = self._build_department_predictions(department_rows)
        student_predictions = self._build_student_predictions(student_rows)

        worst_student = min(
            student_breakdown,
            key=lambda item: (
                self._student_risk_rank(str(item.get("risk_level") or "")),
                float(item.get("performance_score") or 0.0),
                float(item.get("attendance") or 0.0),
                float(item.get("marks") or 0.0),
            ),
        ) if student_breakdown else {
            "name": "Unknown Student",
            "reason": "no student data provided",
            "detail": "No student-specific data was available in the payload.",
        }
        best_student = max(
            student_breakdown,
            key=lambda item: (
                1 if item.get("is_best_student") else 0,
                float(item.get("performance_score") or 0.0),
                float(item.get("attendance") or 0.0),
                float(item.get("marks") or 0.0),
            ),
        ) if student_breakdown else worst_student

        summary = (
            f"Department-wise review shows the weakest area in {weakest_department['name']}. "
            f"Section-wise review highlights {weakest_section['name']} as the weakest section. "
            f"Student-wise review covers {len(student_breakdown)} students, with {worst_student['name']} needing the most attention. "
            f"Priority improvement areas are {', '.join(improvement_areas)}."
        )

        key_insights = [
            f"Weakest department: {weakest_department['name']} ({weakest_department['reason']})",
            f"Weakest section: {weakest_section['name']} ({weakest_section['reason']})",
            f"Most at-risk student: {worst_student['name']} ({worst_student['reason']})",
            f"Best performing student: {best_student['name']} ({best_student.get('reason', 'strong performance')})",
            f"Top improvement areas: {', '.join(improvement_areas)}",
        ]

        explanations = [
            weakest_department["detail"],
            weakest_section["detail"],
            f"Student ranking covers {len(student_breakdown)} students and surfaces both best and worst performers.",
            "Improvement areas are derived from attendance, marks, and pass-rate signals in provided department/section data.",
        ]

        scope_block = {
            "department_breakdown": department_breakdown,
            "section_breakdown": section_breakdown,
            "student_breakdown": student_breakdown,
            "department_wise_predictions": department_predictions,
            "student_wise_predictions": student_predictions,
            "weakest_department": weakest_department,
            "weakest_section": weakest_section,
            "improvement_areas": improvement_areas,
            "weak_areas": improvement_areas,
            "action_plan": action_plan,
        }

        merged_scope = self._merge_dicts(existing_scope, scope_block)

        return {
            "summary": summary,
            "key_insights": key_insights,
            "recommendations": action_plan,
            "predictions": {
                "department_wise": department_predictions,
                "student_wise": student_predictions,
            },
            "analysis_scope": merged_scope,
            "explanations": explanations,
        }

    def generate_trend(self, student_id: int | None, payload: dict[str, Any] | None = None) -> str:
        """Compare stored semester GPAs and classify the trajectory."""
        if not student_id:
            student_data = (payload or {}).get("student_data") or {}
            student_id = student_data.get("student_id") or student_data.get("id")
        if not student_id:
            return "stable"

        records = AIAnalysis.objects.filter(student_id=student_id).order_by("semester", "created_at")
        semesters: list[float] = []
        for record in records:
            result = record.result if isinstance(record.result, dict) else {}
            predictions = result.get("predictions") if isinstance(result.get("predictions"), dict) else {}
            gpa_range = predictions.get("gpa_range")
            if isinstance(gpa_range, dict):
                minimum = gpa_range.get("min")
                maximum = gpa_range.get("max")
                if self._is_number(minimum) and self._is_number(maximum):
                    semesters.append((float(minimum) + float(maximum)) / 2)
                    continue
            if self._is_number(result.get("sgpa")):
                semesters.append(float(result.get("sgpa")))

        if len(semesters) < 2:
            return "stable"

        first = semesters[0]
        last = semesters[-1]
        if last - first >= 0.25:
            return "improving"
        if first - last >= 0.25:
            return "declining"
        return "stable"

    def save_analysis(self, payload: dict[str, Any], result: dict[str, Any]) -> AIAnalysis | None:
        """Persist every generated AI response for later history and trend views."""
        student_id = int(payload.get("student_id") or 0)
        if not student_id:
            return None

        semester = int(payload.get("semester") or 1)
        role = str(payload.get("role") or "student")
        latest = (
            AIAnalysis.objects.filter(student_id=student_id, semester=semester, role=role)
            .order_by("-created_at", "-id")
            .first()
        )
        # Avoid history spam when the same payload is auto-submitted repeatedly.
        if latest and latest.result == result:
            return latest

        return AIAnalysis.objects.create(
            student_id=student_id,
            semester=semester,
            role=role,
            result=result,
        )

    def _build_payload(self, data: dict[str, Any]) -> dict[str, Any]:
        """Normalize the incoming request payload before analysis."""
        semester = int(data.get("semester") or 1)
        student_data = data.get("student_data") if isinstance(data.get("student_data"), dict) else {}
        return {
            "role": str(data.get("role") or "student").lower(),
            "student_id": int(data.get("student_id") or student_data.get("id") or student_data.get("student_id") or 0),
            "semester": semester,
            "student_data": student_data,
            "section_data": data.get("section_data") if isinstance(data.get("section_data"), dict) else {},
            "department_data": data.get("department_data") if isinstance(data.get("department_data"), dict) else {},
        }

    def _call_gemini(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Call Gemini with a strict JSON-only prompt and endpoint/model fallbacks."""
        prompt = self.PROMPT_TEMPLATE.format(input_json=json.dumps(payload, ensure_ascii=False, default=str, indent=2))
        body = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {
                "temperature": 0.2,
                "topK": 32,
                "topP": 0.95,
                "responseMimeType": "application/json",
            },
        }
        rate_limited_attempts = 0
        attempt_notes: list[str] = []
        last_retryable_error: str = ""

        for api_version in ("v1beta", "v1"):
            for model_name in self._candidate_models():
                url = (
                    f"https://generativelanguage.googleapis.com/{api_version}/models/{model_name}:generateContent"
                    f"?key={self.api_key}"
                )
                try:
                    response = requests.post(url, json=body, timeout=40)
                except requests.RequestException as exc:
                    raise GeminiAnalyticsError(f"Gemini request failed: {exc}") from exc

                if response.status_code == 404:
                    attempt_notes.append(f"{api_version}/{model_name}:404")
                    continue
                if response.status_code == 429:
                    attempt_notes.append(f"{api_version}/{model_name}:429")
                    rate_limited_attempts += 1
                    continue

                if response.status_code == 400:
                    error_text = self._extract_gemini_error_text(response)
                    if self._is_retryable_gemini_400(error_text):
                        attempt_notes.append(f"{api_version}/{model_name}:400")
                        last_retryable_error = error_text or last_retryable_error
                        continue
                    raise GeminiAnalyticsError(
                        f"Gemini request failed with 400 Bad Request for {api_version}/{model_name}: {error_text or response.text}"
                    )

                try:
                    response.raise_for_status()
                except requests.RequestException as exc:
                    raise GeminiAnalyticsError(f"Gemini request failed: {exc}") from exc

                data = response.json()
                text = (
                    data.get("candidates", [{}])[0]
                    .get("content", {})
                    .get("parts", [{}])[0]
                    .get("text", "{}")
                )

                cleaned = text.strip().replace("```json", "").replace("```", "")
                try:
                    parsed = json.loads(cleaned)
                except json.JSONDecodeError as exc:
                    raise GeminiAnalyticsError("Gemini returned invalid JSON.") from exc

                if isinstance(parsed, dict):
                    parsed["_resolved_model"] = model_name
                    parsed["_resolved_api_version"] = api_version
                self.last_used_model = model_name
                return parsed

        if rate_limited_attempts > 0:
            attempted = ", ".join(attempt_notes) or "none"
            raise GeminiAnalyticsError(
                "Gemini request failed: 429 rate limit reached for available endpoints/models. "
                f"Tried {attempted}."
            )

        attempted = ", ".join(attempt_notes) or "none"
        raise GeminiAnalyticsError(
            "Gemini request failed: model or endpoint not found for this API key. "
            f"Tried {attempted}. Configure GEMINI_MODEL to an available model for your key."
            + (f" Last retryable error: {last_retryable_error}" if last_retryable_error else "")
        )

    def _build_rate_limited_ai_response(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Return a safe AI-shaped payload when Gemini is temporarily rate-limited."""
        semester = int(payload.get("semester") or 1)
        return {
            "summary": "",
            "key_insights": [
                "Live Gemini analysis is temporarily rate-limited.",
                "Showing rule-based analysis from current student/section/department data.",
            ],
            "predictions": self._normalize_predictions({}, semester),
            "risk_level": "Moderate",
            "recommendations": [
                "Retry AI refresh after a short cooldown period.",
                "Continue using the current rule-based risk and trend indicators for immediate decisions.",
            ],
            "confidence_level": "Low" if semester == 1 else "Medium",
            "explanations": [
                "Gemini API returned HTTP 429 (Too Many Requests).",
                "Fallback mode keeps dashboard analysis available without interruption.",
            ],
            "trend": "stable",
            "note": "Live Gemini response skipped due to temporary rate limits.",
            "analysis_scope": {},
            "metadata": {
                "engine": "rule_based_fallback",
                "gemini_used": False,
                "model": self.model,
                "api_version": "n/a",
            },
        }

    def _normalize_response(self, response_data: dict[str, Any], payload: dict[str, Any]) -> dict[str, Any]:
        """Normalize Gemini output into the final public response schema."""
        semester = int(payload.get("semester") or 1)
        key_insights = response_data.get("key_insights") or response_data.get("insights") or []
        if isinstance(key_insights, str):
            key_insights = [item.strip() for item in key_insights.split("\n") if item.strip()]
        if not isinstance(key_insights, list):
            key_insights = []

        recommendations = response_data.get("recommendations") or []
        if isinstance(recommendations, str):
            recommendations = [item.strip() for item in recommendations.split("\n") if item.strip()]
        if not isinstance(recommendations, list):
            recommendations = []

        predictions = response_data.get("predictions") or {}
        if not isinstance(predictions, dict):
            predictions = {}

        normalized = {
            "summary": str(response_data.get("summary") or response_data.get("explanation") or "Analysis completed.").strip(),
            "key_insights": key_insights[:8],
            "predictions": self._normalize_predictions(predictions, semester),
            "risk_level": self._normalize_risk_level(response_data.get("risk_level") or response_data.get("riskLevel")),
            "recommendations": recommendations[:8],
            "confidence_level": self._normalize_confidence(response_data.get("confidence_level") or response_data.get("confidence") or "Medium"),
            "explanations": self._normalize_text_list(response_data.get("explanations") or response_data.get("why") or []),
            "trend": str(response_data.get("trend") or predictions.get("performance_trend") or "stable").strip(),
            "note": str(response_data.get("note") or "").strip(),
            "analysis_scope": self._normalize_scope(response_data.get("analysis_scope") or {}),
            "metadata": {
                "engine": "gemini_hybrid",
                "gemini_used": True,
                "model": str(response_data.get("_resolved_model") or self.last_used_model or self.model),
                "api_version": str(response_data.get("_resolved_api_version") or "v1beta"),
            },
        }

        if semester == 1:
            normalized["predictions"]["gpa_range"] = None
            normalized["confidence_level"] = "Low"
            normalized["note"] = normalized["note"] or "Baseline phase: predictions improve after more data"

        return normalized

    def _normalize_predictions(self, predictions: dict[str, Any], semester: int) -> dict[str, Any]:
        """Normalize the nested prediction block."""
        gpa_range = predictions.get("gpa_range")
        if isinstance(gpa_range, (list, tuple)) and len(gpa_range) >= 2:
            gpa_range = {"min": self._clamp_gpa(gpa_range[0]), "max": self._clamp_gpa(gpa_range[1])}
        elif isinstance(gpa_range, dict):
            gpa_range = {
                "min": self._clamp_gpa(gpa_range.get("min", gpa_range.get("low", 0))),
                "max": self._clamp_gpa(gpa_range.get("max", gpa_range.get("high", 0))),
            }
        elif semester >= 2:
            gpa_range = {"min": 0.0, "max": 0.0}
        else:
            gpa_range = None

        normalized = {
            "gpa_range": gpa_range,
            "performance_trend": str(predictions.get("performance_trend") or predictions.get("trend") or "baseline").strip(),
            "performance_category": str(predictions.get("performance_category") or predictions.get("category") or "Average").strip(),
            "failure_probability": predictions.get("failure_probability", predictions.get("probability_of_failure", "N/A")),
            "subject_performance": predictions.get("subject_performance", predictions.get("subject_predictions", {})),
        }
        for key, value in predictions.items():
            if key not in normalized:
                normalized[key] = value
        return normalized

    def _normalize_scope(self, value: Any) -> dict[str, Any]:
        """Normalize optional role-specific analysis scope content."""
        return value if isinstance(value, dict) else {}

    def _merge_dicts(self, rule_part: Any, ai_part: Any) -> dict[str, Any]:
        """Shallow-merge dict-like analysis scope payloads."""
        merged: dict[str, Any] = {}
        if isinstance(rule_part, dict):
            merged.update(rule_part)
        if isinstance(ai_part, dict):
            merged.update(ai_part)
        return merged

    def _normalize_risk_level(self, value: Any) -> str:
        """Normalize risk labels to a constrained set."""
        candidate = str(value or "Moderate").strip().capitalize()
        if candidate not in {"Low", "Moderate", "High", "Critical"}:
            return "Moderate"
        return candidate

    def _normalize_confidence(self, value: Any) -> str:
        """Normalize confidence labels to a constrained set."""
        candidate = str(value or "Medium").strip().capitalize()
        if candidate not in {"Low", "Medium", "High"}:
            return "Medium"
        return candidate

    def _normalize_text_list(self, value: Any) -> list[str]:
        """Coerce list-like or string-like values into a list of strings."""
        if isinstance(value, list):
            return [str(item).strip() for item in value if str(item).strip()]
        if isinstance(value, str):
            return [item.strip() for item in value.split("\n") if item.strip()]
        return []

    def _merge_lists(self, rule_items: Any, ai_items: Any, limit: int = 8) -> list[str]:
        """Merge two list-like payloads while de-duplicating values."""
        normalized: list[str] = []
        for items in (rule_items, ai_items):
            for item in self._normalize_text_list(items):
                if item not in normalized:
                    normalized.append(item)
        return normalized[:limit]

    def _merge_predictions(self, rule_predictions: dict[str, Any], ai_predictions: dict[str, Any], semester: int, trend: str) -> dict[str, Any]:
        """Combine prediction blocks from both engines."""
        merged = {**rule_predictions, **ai_predictions}
        merged["performance_trend"] = ai_predictions.get("performance_trend") or rule_predictions.get("performance_trend") or trend
        if semester == 1:
            merged["gpa_range"] = None
        return merged

    def _choose_confidence(self, rule_confidence: Any, ai_confidence: Any, semester: int) -> str:
        """Choose the most useful confidence label."""
        if semester == 1:
            return "Low"
        if str(ai_confidence or "").strip():
            return str(ai_confidence)
        if str(rule_confidence or "").strip():
            return str(rule_confidence)
        return "Medium"

    def _build_rule_summary(self, semester: int, attendance: float, marks: float, risk_level: str, trend: str) -> str:
        """Build a short deterministic summary for the rule-based layer."""
        if semester == 1:
            return (
                f"Baseline analysis shows attendance at {attendance:.1f}% and marks near {marks:.1f}/100. "
                f"Current risk is {risk_level}; trend is {trend}."
            )
        return (
            f"Attendance is {attendance:.1f}%, marks are near {marks:.1f}/100, risk is {risk_level}, and the trend is {trend}."
        )

    def _build_rule_insights(self, attendance: float, marks: float, trend: str) -> list[str]:
        """Create compact rule-driven insight bullets."""
        return [f"Attendance: {attendance:.1f}%", f"Average marks: {marks:.1f}/100", f"Trend direction: {trend}"]

    def _predict_gpa_range(self, attendance: float, marks: float, gpa_history: list[float], trend: str, risk_level: str) -> dict[str, float]:
        """Estimate a GPA range from deterministic rules."""
        baseline = sum(gpa_history) / len(gpa_history) if gpa_history else 6.5
        adjustment = 0.0
        if attendance < 75:
            adjustment -= 0.4
        elif attendance >= 85:
            adjustment += 0.3
        if marks < 55:
            adjustment -= 0.45
        elif marks >= 75:
            adjustment += 0.35
        if trend == "improving":
            adjustment += 0.25
        elif trend == "declining":
            adjustment -= 0.25
        if risk_level == "Critical":
            adjustment -= 0.5
        elif risk_level == "Low":
            adjustment += 0.2

        center = self._clamp_gpa(baseline + adjustment)
        lower = self._clamp_gpa(center - 0.35)
        upper = self._clamp_gpa(center + 0.45)
        if upper < lower:
            upper = lower
        return {"min": lower, "max": upper}

    def _performance_category(self, risk_level: str) -> str:
        """Map the risk level to a user-facing performance category."""
        return {
            "Low": "Strong",
            "Moderate": "Average",
            "High": "Needs Attention",
            "Critical": "Critical",
        }.get(risk_level, "Average")

    def _risk_level_from_score(self, score: int, semester: int, attendance: float, marks: float, trend: str) -> str:
        """Convert a rule score into a risk label."""
        if semester == 1:
            if attendance < 65 or marks < 45 or score >= 4:
                return "High"
            if attendance < 80 or marks < 60 or score >= 2:
                return "Moderate"
            return "Low"
        if score >= 4 or attendance < 60 or marks < 45 or trend == "declining":
            return "Critical"
        if score >= 3 or attendance < 70 or marks < 55:
            return "High"
        if score >= 1:
            return "Moderate"
        return "Low"

    def _confidence_level(self, semester: int, attendance: float, marks: float, historical_gpa: list[float], trend: str) -> str:
        """Estimate confidence from available evidence."""
        if semester == 1:
            return "Low"
        if len(historical_gpa) >= 3 and attendance >= 75 and marks >= 60 and trend != "declining":
            return "High"
        if len(historical_gpa) >= 1 and attendance >= 65:
            return "Medium"
        return "Low"

    def _recommendations(self, risk_level: str, semester: int, attendance: float, marks: float, trend: str) -> list[str]:
        """Generate practical follow-up steps from the rule engine."""
        recommendations = []
        if attendance < 75:
            recommendations.append("Improve attendance by attending every scheduled class and lab.")
        if marks < 55:
            recommendations.append("Focus on weekly revision and concept clarification in weak subjects.")
        if semester == 1:
            recommendations.append("Use the baseline semester to build a stable study routine early.")
        elif trend == "declining":
            recommendations.append("Intervene early because the semester trend is declining.")
        elif risk_level in {"High", "Critical"}:
            recommendations.append("Schedule immediate faculty intervention and remedial practice sessions.")
        else:
            recommendations.append("Maintain consistency and monitor subject-wise trends every week.")
        recommendations.append("Track marks, attendance, and remarks together to catch early decline.")
        return recommendations[:6]

    def _attendance_signal(self, attendance: float) -> str:
        """Translate attendance into a qualitative signal."""
        if attendance < 65:
            return "Poor"
        if attendance < 80:
            return "Average"
        return "Strong"

    def _marks_signal(self, marks: float) -> str:
        """Translate marks into a qualitative signal."""
        if marks < 50:
            return "Weak"
        if marks < 70:
            return "Average"
        return "Strong"

    def _failure_probability(self, attendance: float, marks: float, risk_level: str) -> str:
        """Provide a simple failure-probability label."""
        if risk_level == "Critical":
            return "High"
        if risk_level == "High":
            return "Moderate-High"
        if attendance >= 85 and marks >= 70:
            return "Low"
        return "Moderate"

    def _extract_attendance(self, student_data: dict[str, Any]) -> float:
        """Read attendance from the student payload."""
        if self._is_number(student_data.get("attendance")):
            return float(student_data["attendance"])
        if self._is_number(student_data.get("attendance_percentage")):
            return float(student_data["attendance_percentage"])
        return 0.0

    def _extract_mark_average(self, student_data: dict[str, Any]) -> float:
        """Compute an average mark signal from the payload."""
        if self._is_number(student_data.get("marks")):
            return float(student_data["marks"])
        internal_marks = student_data.get("internal_marks") or {}
        if isinstance(internal_marks, dict) and internal_marks:
            numeric_values = [float(value) for value in internal_marks.values() if self._is_number(value)]
            if numeric_values:
                total = sum(numeric_values) / len(numeric_values)
                return total / 0.4 if max(numeric_values) <= 40 else total
        if self._is_number(student_data.get("marks_average")):
            return float(student_data["marks_average"])
        return 0.0

    def _extract_gpa_history(self, student_data: dict[str, Any]) -> list[float]:
        """Read prior GPA values from the request payload when available."""
        history = student_data.get("gpa_history") or student_data.get("semester_gpa_history") or []
        if not isinstance(history, list):
            return []
        return [float(item) for item in history if self._is_number(item)]

    def _extract_remarks(self, student_data: dict[str, Any]) -> list[str]:
        """Normalize remarks into a string list."""
        remarks = student_data.get("remarks") or []
        if isinstance(remarks, list):
            return [str(item) for item in remarks if str(item).strip()]
        if isinstance(remarks, str) and remarks.strip():
            return [remarks.strip()]
        return []

    def _remark_text(self, student_data: dict[str, Any]) -> str:
        """Join all remark text into a single lowercase search string."""
        return " ".join(self._extract_remarks(student_data)).lower()

    def _contains_any_keyword(self, text: str, keywords: list[str]) -> bool:
        """Check whether any keyword appears in the provided text."""
        candidate = str(text or "").lower()
        return any(keyword in candidate for keyword in keywords)

    def _has_negative_remarks(self, student_data: dict[str, Any]) -> bool:
        """Detect negative language in remarks."""
        negative_keywords = [
            "poor",
            "weak",
            "late",
            "absent",
            "missing",
            "irregular",
            "low",
            "needs improvement",
            "below average",
            "unsatisfactory",
            "fail",
            "failing",
            "discipline",
            "careless",
            "inactive",
            "not satisfactory",
        ]
        return self._contains_any_keyword(self._remark_text(student_data), negative_keywords)

    def _has_positive_remarks(self, student_data: dict[str, Any]) -> bool:
        """Detect positive language in remarks."""
        positive_keywords = [
            "excellent",
            "good",
            "great",
            "very good",
            "outstanding",
            "strong",
            "positive",
            "well done",
            "improved",
            "improving",
            "best",
            "commendable",
            "satisfactory",
            "brilliant",
            "consistent",
        ]
        return self._contains_any_keyword(self._remark_text(student_data), positive_keywords)

    def _student_risk_level(self, attendance: float, cgpa: float, student_data: dict[str, Any]) -> str:
        """Classify student risk from the requested attendance, CGPA, and remarks criteria."""
        attendance_flag = attendance < 75
        cgpa_flag = cgpa < 7
        remarks_flag = self._has_negative_remarks(student_data)
        satisfied_count = sum([attendance_flag, cgpa_flag, remarks_flag])

        if satisfied_count == 3:
            return "Critical"
        if satisfied_count == 2:
            return "Medium"
        if satisfied_count == 1:
            return "Low"
        return "Low"

    def _is_best_student(self, attendance: float, cgpa: float, student_data: dict[str, Any]) -> bool:
        """Identify students who meet the strongest performance threshold."""
        return attendance >= 95 and cgpa >= 9.5 and self._has_positive_remarks(student_data)

    def _student_performance_score(self, attendance: float, cgpa: float, student_data: dict[str, Any]) -> float:
        """Create a score that puts the best student above all others."""
        score = 0.0
        score += min(max(attendance, 0.0), 100.0) * 0.4
        score += min(max(cgpa, 0.0), 10.0) * 6.0
        if self._has_positive_remarks(student_data):
            score += 10.0
        if self._has_negative_remarks(student_data):
            score -= 10.0
        if self._is_best_student(attendance, cgpa, student_data):
            score += 20.0
        return round(max(0.0, min(100.0, score)), 2)

    def _clamp_gpa(self, value: Any) -> float:
        """Clamp a numeric GPA-like value into the 0-10 range."""
        try:
            numeric = float(value)
        except (TypeError, ValueError):
            numeric = 0.0
        return round(max(0.0, min(10.0, numeric)), 2)

    def _normalize_list_or_string(self, value: Any) -> list[str]:
        """Normalize a mixed Gemini field into a list of strings."""
        if isinstance(value, list):
            return [str(item).strip() for item in value if str(item).strip()]
        if isinstance(value, str):
            return [item.strip() for item in value.split("\n") if item.strip()]
        return []

    def _is_number(self, value: Any) -> bool:
        """Check whether a value can be parsed as a float."""
        try:
            float(value)
            return True
        except (TypeError, ValueError):
            return False

    def _extract_scope_rows(self, scope_data: Any, list_keys: list[str]) -> list[dict[str, Any]]:
        """Extract named rows from department/section payloads using tolerant key matching."""
        if isinstance(scope_data, list):
            return [row for row in scope_data if isinstance(row, dict)]

        if not isinstance(scope_data, dict):
            return []

        for key in list_keys:
            candidate = scope_data.get(key)
            if isinstance(candidate, list):
                return [row for row in candidate if isinstance(row, dict)]

        rows: list[dict[str, Any]] = []
        for key, value in scope_data.items():
            if isinstance(value, dict):
                row = {"name": key}
                row.update(value)
                rows.append(row)
            elif self._is_number(value):
                rows.append({"name": key, "marks": float(value)})
        return rows

    def _extract_student_rows(self, payload: dict[str, Any]) -> list[dict[str, Any]]:
        """Extract all student rows from the principal payload."""
        candidates = []
        for container in (
            payload.get("student_data"),
            payload.get("department_data"),
            payload.get("section_data"),
        ):
            if not isinstance(container, dict):
                continue
            for key in ("all_students", "students", "student_breakdown", "student_stats"):
                value = container.get(key)
                if isinstance(value, list):
                    candidates.extend([row for row in value if isinstance(row, dict)])
        return candidates

    def _build_department_breakdown(self, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Create a department-wise breakdown sorted from weakest to strongest."""
        breakdown: list[dict[str, Any]] = []
        for row in rows:
            marks = self._read_metric(row, ["avg_marks", "average_marks", "marks", "marks_average", "score", "performance"])
            attendance = self._read_metric(row, ["avg_attendance", "attendance", "attendance_percentage"])
            pass_rate = self._read_metric(row, ["pass_rate", "result_rate", "success_rate"])
            breakdown.append({
                "name": self._read_name(row, "Department"),
                "marks": marks if marks >= 0 else None,
                "attendance": attendance if attendance >= 0 else None,
                "pass_rate": pass_rate if pass_rate >= 0 else None,
                "status": self._performance_status(marks, attendance, pass_rate),
            })
        breakdown.sort(key=lambda item: self._status_rank(item["status"]))
        return breakdown[:8]

    def _build_section_breakdown(self, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Create a section-wise breakdown sorted from weakest to strongest."""
        breakdown: list[dict[str, Any]] = []
        for row in rows:
            marks = self._read_metric(row, ["avg_marks", "average_marks", "marks", "marks_average", "score", "performance"])
            attendance = self._read_metric(row, ["avg_attendance", "attendance", "attendance_percentage"])
            pass_rate = self._read_metric(row, ["pass_rate", "result_rate", "success_rate"])
            breakdown.append({
                "name": self._read_name(row, "Section"),
                "marks": marks if marks >= 0 else None,
                "attendance": attendance if attendance >= 0 else None,
                "pass_rate": pass_rate if pass_rate >= 0 else None,
                "status": self._performance_status(marks, attendance, pass_rate),
            })
        breakdown.sort(key=lambda item: self._status_rank(item["status"]))
        return breakdown[:8]

    def _build_student_breakdown(self, student_rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Create a student-wise ranking for the current payload."""
        if not student_rows:
            return []

        breakdown: list[dict[str, Any]] = []
        for student_row in student_rows:
            attendance = self._extract_attendance(student_row)
            marks = self._extract_mark_average(student_row)
            cgpa = self._clamp_gpa(student_row.get("cgpa")) if self._is_number(student_row.get("cgpa")) else None
            cgpa_value = cgpa if cgpa is not None else 0.0
            risk = self._student_risk_level(attendance, cgpa_value, student_row)
            is_best_student = self._is_best_student(attendance, cgpa_value, student_row)
            performance_score = self._student_performance_score(attendance, cgpa_value, student_row)
            status = "Strong" if is_best_student else {"Critical": "Weak", "Medium": "Needs Attention", "Low": "Stable"}.get(risk, "Stable")
            breakdown.append({
                "id": student_row.get("id") or student_row.get("student_id"),
                "name": self._read_student_name(student_row),
                "department": str(student_row.get("department") or student_row.get("department_name") or "Unknown Department").strip(),
                "section": str(student_row.get("section") or student_row.get("section_name") or "Unknown Section").strip(),
                "attendance": attendance,
                "marks": marks,
                "cgpa": cgpa,
                "risk_level": risk,
                "status": status,
                "reason": f"attendance {attendance:.1f}% and marks {marks:.1f}/100",
                "detail": f"{self._read_student_name(student_row)} needs attention on attendance, CGPA, and remarks based on the current student data.",
                "focus": self._focus_area(marks, attendance, cgpa_value * 10),
                "remarks": self._extract_remarks(student_row),
                "performance_score": performance_score,
                "is_best_student": is_best_student,
            })

        breakdown.sort(
            key=lambda item: (
                0 if item.get("is_best_student") else 1,
                -float(item.get("performance_score") or 0.0),
                self._student_risk_rank(str(item.get("risk_level") or "")),
                -float(item.get("attendance") or 0.0),
                -float(item.get("marks") or 0.0),
            )
        )
        return breakdown[:50]

    def _build_department_predictions(self, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Create department-wise predictions for the principal view."""
        predictions: list[dict[str, Any]] = []
        for row in rows:
            name = self._read_name(row, "Department")
            marks = self._read_metric(row, ["avg_marks", "average_marks", "marks", "marks_average", "score", "performance"])
            attendance = self._read_metric(row, ["avg_attendance", "attendance", "attendance_percentage"])
            pass_rate = self._read_metric(row, ["pass_rate", "result_rate", "success_rate"])
            predictions.append({
                "name": name,
                "prediction": self._performance_category(self._risk_level_from_score(self._score_from_metrics(marks, attendance, pass_rate), 2, attendance if attendance >= 0 else 0.0, marks if marks >= 0 else 0.0, "stable")),
                "focus": self._focus_area(marks, attendance, pass_rate),
            })
        return predictions[:8]

    def _build_student_predictions(self, student_rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Create student-wise predictions for the principal view."""
        if not student_rows:
            return []

        predictions: list[dict[str, Any]] = []
        for item in self._build_student_breakdown(student_rows):
            predictions.append({
                "id": item.get("id"),
                "name": item.get("name"),
                "department": item.get("department"),
                "section": item.get("section"),
                "prediction": self._performance_category(item.get("risk_level", "Moderate")),
                "focus": item.get("focus"),
                "attendance": item.get("attendance"),
                "marks": item.get("marks"),
                "risk_level": item.get("risk_level"),
            })
        return predictions

    def _read_student_name(self, student_row: dict[str, Any]) -> str:
        """Read a display name for student-wise summaries."""
        first_name = str(student_row.get("first_name") or "").strip()
        last_name = str(student_row.get("last_name") or "").strip()
        if first_name or last_name:
            return " ".join(part for part in (first_name, last_name) if part).strip()

        for key in ("name", "full_name", "student_name", "username"):
            value = str(student_row.get(key) or "").strip()
            if value:
                return value

        identifier = student_row.get("student_id") or student_row.get("id")
        if identifier:
            return f"Student {identifier}"
        return "Student"

    def _score_from_metrics(self, marks: float, attendance: float, pass_rate: float) -> float:
        """Combine available metrics into a single comparable score."""
        values = [value for value in (marks, attendance, pass_rate) if value >= 0]
        if not values:
            return 0.0
        return sum(values) / len(values)

    def _performance_status(self, marks: float, attendance: float, pass_rate: float) -> str:
        """Convert department or section metrics into a simple status label."""
        score = self._score_from_metrics(marks, attendance, pass_rate)
        if score < 50:
            return "Weak"
        if score < 70:
            return "Needs Attention"
        if score < 85:
            return "Stable"
        return "Strong"

    def _status_rank(self, status: str) -> int:
        """Rank status labels from weakest to strongest for sorting."""
        return {
            "Weak": 0,
            "Needs Attention": 1,
            "Stable": 2,
            "Strong": 3,
        }.get(str(status or "").strip(), 1)

    def _student_risk_rank(self, risk_level: str) -> int:
        """Rank student risk labels from worst to best."""
        return {
            "Critical": 0,
            "Medium": 1,
            "Low": 2,
            "High": 1,
        }.get(str(risk_level or "").strip(), 2)

    def _focus_area(self, marks: float, attendance: float, pass_rate: float) -> str:
        """Pick the main improvement area from the weakest metric."""
        weakest_metric = "marks"
        weakest_value = marks if marks >= 0 else 101.0

        if attendance >= 0 and attendance < weakest_value:
            weakest_metric = "attendance"
            weakest_value = attendance
        if pass_rate >= 0 and pass_rate < weakest_value:
            weakest_metric = "pass rate"

        return {
            "marks": "Improve subject understanding and exam practice",
            "attendance": "Improve class attendance and regular participation",
            "pass rate": "Improve exam readiness and remediation support",
        }.get(weakest_metric, "Improve core academic performance")

    def _pick_weakest_unit(self, rows: list[dict[str, Any]], fallback_prefix: str) -> dict[str, str]:
        """Pick the weakest unit from rows using attendance, marks, and pass-rate signals."""
        if not rows:
            return {
                "name": f"Unknown {fallback_prefix}",
                "reason": "insufficient data",
                "detail": f"No usable {fallback_prefix.lower()} metrics were provided in the payload.",
            }

        scored_rows: list[tuple[float, dict[str, Any], float, float, float]] = []
        for row in rows:
            marks = self._read_metric(row, ["avg_marks", "average_marks", "marks", "marks_average", "score", "performance"])
            attendance = self._read_metric(row, ["avg_attendance", "attendance", "attendance_percentage"])
            pass_rate = self._read_metric(row, ["pass_rate", "result_rate", "success_rate"])
            score = self._unit_score(marks, attendance, pass_rate)
            scored_rows.append((score, row, marks, attendance, pass_rate))

        scored_rows.sort(key=lambda item: item[0])
        _, weakest_row, marks, attendance, pass_rate = scored_rows[0]
        name = self._read_name(weakest_row, fallback_prefix)
        reason_parts: list[str] = []
        if marks >= 0:
            reason_parts.append(f"marks {marks:.1f}")
        if attendance >= 0:
            reason_parts.append(f"attendance {attendance:.1f}%")
        if pass_rate >= 0:
            reason_parts.append(f"pass rate {pass_rate:.1f}%")
        reason = ", ".join(reason_parts) if reason_parts else "lowest overall performance signal"

        return {
            "name": name,
            "reason": reason,
            "detail": f"{name} has the weakest combined signal based on {reason}.",
        }

    def _derive_improvement_areas(self, department_rows: list[dict[str, Any]], section_rows: list[dict[str, Any]]) -> list[str]:
        """Identify top improvement areas for principal-level action."""
        pool = [*department_rows, *section_rows]
        if not pool:
            return ["Attendance consistency", "Core subject understanding", "Exam preparation"]

        attendance_values = [self._read_metric(row, ["avg_attendance", "attendance", "attendance_percentage"]) for row in pool]
        attendance_values = [value for value in attendance_values if value >= 0]
        marks_values = [self._read_metric(row, ["avg_marks", "average_marks", "marks", "marks_average", "score", "performance"]) for row in pool]
        marks_values = [value for value in marks_values if value >= 0]
        pass_values = [self._read_metric(row, ["pass_rate", "result_rate", "success_rate"]) for row in pool]
        pass_values = [value for value in pass_values if value >= 0]

        areas: list[str] = []
        avg_attendance = (sum(attendance_values) / len(attendance_values)) if attendance_values else -1
        avg_marks = (sum(marks_values) / len(marks_values)) if marks_values else -1
        avg_pass = (sum(pass_values) / len(pass_values)) if pass_values else -1

        if avg_attendance < 75 and avg_attendance >= 0:
            areas.append("Attendance consistency")
        if avg_marks < 60 and avg_marks >= 0:
            areas.append("Core subject understanding")
        if avg_pass < 75 and avg_pass >= 0:
            areas.append("Exam preparation and pass outcomes")

        if not areas:
            areas = ["Core subject depth", "Advanced problem solving", "Regular performance monitoring"]

        return areas[:3]

    def _derive_action_plan(self, weakest_department: str, weakest_section: str, improvement_areas: list[str]) -> list[str]:
        """Create short principal-level actions in simple language."""
        area_text = ", ".join(improvement_areas)
        return [
            f"Start an immediate support plan for {weakest_department} department and track weekly progress.",
            f"Assign focused mentoring for {weakest_section} section with faculty follow-up every week.",
            f"Run targeted interventions for {area_text} and review outcomes at the end of each month.",
        ]

    def _read_name(self, row: dict[str, Any], fallback_prefix: str) -> str:
        """Read a display name from a row with fallback."""
        for key in ("name", "department_name", "section_name", "department", "section", "label", "title"):
            value = row.get(key)
            if str(value or "").strip():
                return str(value).strip()

        if fallback_prefix == "Department":
            for key in ("department_code", "code", "dept_code"):
                value = row.get(key)
                if str(value or "").strip():
                    return str(value).strip()
        if fallback_prefix == "Section":
            for key in ("section_code", "code", "section_id"):
                value = row.get(key)
                if str(value or "").strip():
                    return str(value).strip()

        if fallback_prefix == "Student":
            identifier = row.get("student_id") or row.get("id")
            if identifier:
                return f"Student {identifier}"

        return fallback_prefix

    def _read_metric(self, row: dict[str, Any], keys: list[str]) -> float:
        """Read the first numeric metric from a row; return -1 if unavailable."""
        for key in keys:
            value = row.get(key)
            if self._is_number(value):
                return float(value)
        return -1.0

    def _unit_score(self, marks: float, attendance: float, pass_rate: float) -> float:
        """Calculate a normalized score for ranking units (higher is better)."""
        components: list[float] = []
        if marks >= 0:
            components.append(max(0.0, min(100.0, marks)))
        if attendance >= 0:
            components.append(max(0.0, min(100.0, attendance)))
        if pass_rate >= 0:
            components.append(max(0.0, min(100.0, pass_rate)))
        if not components:
            return 0.0
        return sum(components) / len(components)

    def _candidate_models(self) -> list[str]:
        """Return deduplicated Gemini model candidates with configured model first."""
        candidates = [
            self.model,
            "gemini-2.0-flash",
            "gemini-1.5-flash",
            "gemini-1.5-flash-latest",
        ]
        ordered: list[str] = []
        for candidate in candidates:
            value = str(candidate or "").strip()
            if value and value not in ordered:
                ordered.append(value)
        return ordered

    def _is_rate_limited_error(self, message: str) -> bool:
        """Detect Gemini API rate-limit failures from normalized error messages."""
        text = str(message or "").lower()
        return "429" in text or "too many requests" in text or "rate limit" in text

    def _is_retryable_gemini_400(self, message: str) -> bool:
        """Detect 400 responses that usually mean the current model/endpoint is incompatible."""
        text = str(message or "").lower()
        return any(
            token in text
            for token in (
                "model not found",
                "not found",
                "invalid argument",
                "unsupported",
                "unrecognized",
                "responsemimetype",
                "response mime type",
                "generationconfig",
            )
        )

    def _extract_gemini_error_text(self, response: requests.Response) -> str:
        """Pull a useful message from Gemini error responses."""
        try:
            data = response.json()
        except ValueError:
            return response.text.strip()

        if isinstance(data, dict):
            error = data.get("error")
            if isinstance(error, dict):
                message = error.get("message")
                if str(message or "").strip():
                    return str(message).strip()
                details = error.get("details")
                if str(details or "").strip():
                    return str(details).strip()
            message = data.get("message")
            if str(message or "").strip():
                return str(message).strip()
        return response.text.strip()
