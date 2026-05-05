import { useEffect, useMemo, useRef, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import Card from "./Card";
import AlertMessage from "./AlertMessage";
import { aiAnalyticsService } from "../services/aiAnalyticsService";

const riskStyles = {
  Low: { background: "#ecfdf5", color: "#166534", border: "#bbf7d0" },
  Moderate: { background: "#fffbeb", color: "#92400e", border: "#fde68a" },
  High: { background: "#fff7ed", color: "#c2410c", border: "#fdba74" },
  Critical: { background: "#fef2f2", color: "#b91c1c", border: "#fecaca" },
};

const confidenceMap = {
  Low: 30,
  Medium: 62,
  High: 88,
};

const chartPalette = ["#0f766e", "#2563eb", "#f59e0b", "#ef4444", "#8b5cf6"];
const EMPTY_OBJECT = Object.freeze({});

function RiskBadge({ risk }) {
  const tone = riskStyles[risk] || riskStyles.Moderate;
  return (
    <span
      style={{
        padding: "0.34rem 0.75rem",
        borderRadius: "999px",
        background: tone.background,
        color: tone.color,
        border: `1px solid ${tone.border}`,
        fontWeight: 800,
        fontSize: "0.82rem",
      }}
    >
      {risk} Risk
    </span>
  );
}

function ConfidenceBar({ value, semester }) {
  const label = semester === 1 ? "Low" : String(value || "Medium");
  const score = semester === 1 ? 22 : confidenceMap[label] || 62;

  return (
    <div style={{ minWidth: 180 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6, fontSize: "0.85rem", color: "#475569" }}>
        <span>Confidence</span>
        <span>{label}</span>
      </div>
      <div style={{ height: 10, borderRadius: 999, background: "#e2e8f0", overflow: "hidden" }}>
        <div
          style={{
            width: `${score}%`,
            height: "100%",
            borderRadius: 999,
            background: score >= 80 ? "#16a34a" : score >= 55 ? "#f59e0b" : "#dc2626",
            transition: "width 240ms ease",
          }}
        />
      </div>
    </div>
  );
}

function toNumber(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function getStudentId(studentData, explicitStudentId) {
  return explicitStudentId || studentData?.id || studentData?.student_id || studentData?.student?.id || null;
}

function toTitleCase(value) {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function normalizeList(value) {
  return Array.isArray(value) ? value.filter(Boolean) : [];
}

function statusScore(status) {
  return {
    Weak: 25,
    "Needs Attention": 50,
    Stable: 75,
    Strong: 92,
  }[String(status || "")] || 0;
}

function safeLabel(value, fallback) {
  const text = String(value || "").trim();
  return text || fallback;
}

function pickFirstText(source, keys) {
  if (!source || typeof source !== "object") return "";
  for (const key of keys) {
    const value = source[key];
    if (String(value || "").trim()) return String(value).trim();
  }
  return "";
}

function calculatePerformanceScore(item) {
  if (!item || typeof item !== "object") return 0;
  const explicitScore = toNumber(item.performance_score ?? item.rank_score ?? item.score);
  if (explicitScore > 0) {
    return explicitScore;
  }
  const metrics = [
    item.marks,
    item.attendance,
    item.pass_rate,
    item.avg_cgpa != null ? Number(item.avg_cgpa) * 10 : null,
    item.cgpa != null ? Number(item.cgpa) * 10 : null,
  ]
    .map((value) => toNumber(value))
    .filter((value) => value > 0);

  if (!metrics.length) return 0;
  return metrics.reduce((sum, value) => sum + value, 0) / metrics.length;
}

function normalizePerformanceItem(item, type) {
  const normalized = item && typeof item === "object" ? item : {};
  const name = type === "student"
    ? pickFirstText(normalized, ["name", "full_name", "student_name", "username"]) || (normalized.student_id || normalized.id ? `Student ${normalized.student_id || normalized.id}` : "Student")
    : type === "section"
      ? pickFirstText(normalized, ["name", "section_name", "label", "title"]) || (normalized.section_id || normalized.id ? `Section ${normalized.section_id || normalized.id}` : "Section")
      : pickFirstText(normalized, ["name", "department_name", "label", "title"]) || (normalized.department_code || normalized.department_id || normalized.id ? String(normalized.department_code || normalized.department_id || normalized.id) : "Department");

  const score = calculatePerformanceScore(normalized);

  return {
    ...normalized,
    name,
    department: pickFirstText(normalized, ["department", "department_name", "department_code"]),
    section: pickFirstText(normalized, ["section", "section_name", "section_code"]),
    score,
  };
}

function extractSubjectBreakdown(studentData) {
  const subjectSources = [
    studentData?.subject_breakdown,
    studentData?.subjects,
    studentData?.subject_marks,
    studentData?.internal_marks,
    studentData?.marks_by_subject,
    studentData?.subject_performance,
  ];

  for (const source of subjectSources) {
    if (Array.isArray(source)) {
      return source
        .map((item) => ({
          name: safeLabel(item?.name || item?.subject || item?.course_title || item?.title || item?.course_name, ""),
          marks: toNumber(item?.marks ?? item?.score ?? item?.value ?? item?.grade ?? item?.avg_marks),
          attendance: toNumber(item?.attendance ?? item?.attendance_percentage ?? item?.avg_attendance),
        }))
        .map((item, index) => ({
          ...item,
          name: item.name || `Subject ${index + 1}`,
          score: calculatePerformanceScore(item),
        }))
        .filter((item) => Number.isFinite(item.marks) || Number.isFinite(item.attendance) || Number.isFinite(item.score));
    }

    if (source && typeof source === "object") {
      return Object.entries(source)
        .map(([name, value]) => ({
          name: safeLabel(name, ""),
          marks: toNumber(value?.marks ?? value?.score ?? value?.value ?? value?.avg_marks ?? value),
          attendance: toNumber(value?.attendance ?? value?.attendance_percentage ?? value?.avg_attendance),
        }))
        .map((item, index) => ({
          ...item,
          name: item.name || `Subject ${index + 1}`,
          score: calculatePerformanceScore(item),
        }))
        .filter((item) => Number.isFinite(item.marks) || Number.isFinite(item.attendance) || Number.isFinite(item.score));
    }
  }

  return [];
}

function extractStudentPerformers(sectionData, departmentData) {
  const possibleSources = [
    sectionData?.students,
    sectionData?.top_students,
    sectionData?.weak_students,
    departmentData?.students,
    departmentData?.top_students,
    departmentData?.weak_students,
  ];

  for (const source of possibleSources) {
    if (!Array.isArray(source)) continue;
    const normalized = source
      .map((item) => ({
        name: safeLabel(item?.name || item?.full_name || item?.student_name || item?.username, ""),
        marks: toNumber(item?.marks ?? item?.score ?? item?.sgpa ?? item?.gpa ?? item?.value),
        attendance: toNumber(item?.attendance ?? item?.attendance_percentage),
      }))
      .map((item, index) => ({ ...item, name: item.name || `Student ${index + 1}` }))
      .filter((item) => Number.isFinite(item.marks) || Number.isFinite(item.attendance));
    if (normalized.length) return normalized;
  }

  return [];
}

export default function AIInsights({
  role,
  semester,
  studentId,
  studentData = EMPTY_OBJECT,
  sectionData = EMPTY_OBJECT,
  departmentData = EMPTY_OBJECT,
  title = "AI Insights",
  description = "",
  autoLoad = true,
  onResult,
}) {
  const principalMode = role === "principal";
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null);
  const lastAutoPayloadRef = useRef("");

  const resolvedStudentId = getStudentId(studentData, studentId);

  const payload = useMemo(
    () => ({
      role,
      student_id: resolvedStudentId || undefined,
      semester,
      student_data: studentData,
      section_data: sectionData,
      department_data: departmentData,
    }),
    [departmentData, resolvedStudentId, role, sectionData, semester, studentData]
  );
  const payloadKey = useMemo(() => JSON.stringify(payload), [payload]);

  const runAnalysis = async () => {
    if (!role) {
      setError("Role is required to generate AI insights.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      // Debug: log outgoing payload for troubleshooting empty responses in faculty mode
      try {
        // eslint-disable-next-line no-console
        console.debug("AIInsights outgoing payload:", payload);
      } catch (e) {}
      const data = await aiAnalyticsService.analyze(payload);
      try {
        // eslint-disable-next-line no-console
        console.debug("AIInsights response:", data);
      } catch (e) {}
      setResult(data);
      setLastUpdatedAt(new Date());
      onResult?.(data);
    } catch (err) {
      setError(err?.response?.data?.detail || "Unable to generate AI insights.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!autoLoad) return;
    if (payloadKey === lastAutoPayloadRef.current) return;
    lastAutoPayloadRef.current = payloadKey;
    runAnalysis();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLoad, payloadKey]);

  const risk = String(result?.risk_level || "Moderate");
  const riskTone = riskStyles[risk] || riskStyles.Moderate;
  const predictions = result?.predictions || {};
  const metadata = result?.metadata || {};
  const analysisScope = result?.analysis_scope || {};
  const gpaRange = predictions?.gpa_range;
  const insights = Array.isArray(result?.key_insights) ? result.key_insights : [];
  const recommendations = Array.isArray(result?.recommendations) ? result.recommendations : [];
  const explanations = Array.isArray(result?.explanations) ? result.explanations : [];
  const trend = String(result?.trend || predictions?.performance_trend || "stable");
  const departmentBreakdown = normalizeList(analysisScope?.department_breakdown);
  const sectionBreakdown = normalizeList(analysisScope?.section_breakdown);
  const improvementAreas = normalizeList(analysisScope?.improvement_areas || analysisScope?.weak_areas);
  const studentBreakdown = normalizeList(analysisScope?.student_breakdown || predictions?.student_wise);
  const subjectBreakdown = extractSubjectBreakdown(studentData);
  const studentPerformers = extractStudentPerformers(sectionData, departmentData);
  
  const normalizedDepartmentBreakdown = departmentBreakdown.map((item) => normalizePerformanceItem(item, "department"));
  const normalizedSectionBreakdown = sectionBreakdown.map((item) => normalizePerformanceItem(item, "section"));
  const normalizedStudentBreakdown = studentBreakdown.map((item) => normalizePerformanceItem(item, "student"));
  // Extract analysis_scope breakdowns computed by backend
  const confidenceValue = semester === 1 ? 22 : confidenceMap[String(result?.confidence_level || "Medium")] || 62;
  const analysisPulse = metadata?.gemini_used ? "Live AI + rule blend" : "Live fallback analysis";
  const latestStamp = lastUpdatedAt ? lastUpdatedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : null;

  // Compute original rankings from normalized data (always available as fallback)
  const bestDepartment = normalizedDepartmentBreakdown[0] || null;
  const worstDepartment = normalizedDepartmentBreakdown[normalizedDepartmentBreakdown.length - 1] || null;
  const bestSection = normalizedSectionBreakdown[0] || null;
  const worstSection = normalizedSectionBreakdown[normalizedSectionBreakdown.length - 1] || null;
  const bestSubject = subjectBreakdown[0] || null;
  const worstSubject = subjectBreakdown[subjectBreakdown.length - 1] || null;
  const bestStudent = normalizedStudentBreakdown[0] || null;
  const worstStudent = normalizedStudentBreakdown[normalizedStudentBreakdown.length - 1] || null;

  // Extract backend breakdowns (may be empty if not computed)
  const backendDepartmentBreakdown = result?.analysis_scope?.department_breakdown || [];
  const backendSectionBreakdown = result?.analysis_scope?.section_breakdown || [];
  const backendStudentBreakdown = result?.analysis_scope?.student_breakdown || [];
  const backendSubjectBreakdown = result?.analysis_scope?.subject_breakdown || [];

  // For faculty/student roles, prefer backend-computed breakdowns over frontend extraction
  const effectiveDepartmentBreakdown = role !== "principal" && backendDepartmentBreakdown.length ? backendDepartmentBreakdown : normalizedDepartmentBreakdown;
  const effectiveSectionBreakdown = role !== "principal" && backendSectionBreakdown.length ? backendSectionBreakdown : normalizedSectionBreakdown;
  const effectiveSubjectBreakdown = role !== "principal" && backendSubjectBreakdown.length ? backendSubjectBreakdown : subjectBreakdown;
  const effectiveStudentBreakdown = role !== "principal" && backendStudentBreakdown.length ? backendStudentBreakdown : normalizedStudentBreakdown;

  // Re-compute rankings using effective breakdowns (with fallbacks to original rankings)
  const bestDepartmentEffective = effectiveDepartmentBreakdown.length ? effectiveDepartmentBreakdown[effectiveDepartmentBreakdown.length - 1] : bestDepartment;
  const worstDepartmentEffective = effectiveDepartmentBreakdown.length ? effectiveDepartmentBreakdown[0] : worstDepartment;
  const bestSectionEffective = effectiveSectionBreakdown.length ? effectiveSectionBreakdown[effectiveSectionBreakdown.length - 1] : bestSection;
  const worstSectionEffective = effectiveSectionBreakdown.length ? effectiveSectionBreakdown[0] : worstSection;
  const bestSubjectEffective = effectiveSubjectBreakdown.length ? [...effectiveSubjectBreakdown].sort((a, b) => (b.marks || 0) - (a.marks || 0))[0] : bestSubject;
  const worstSubjectEffective = effectiveSubjectBreakdown.length ? [...effectiveSubjectBreakdown].sort((a, b) => (a.marks || 0) - (b.marks || 0))[0] : worstSubject;

  // Derive meaningful predictions from effective breakdowns (real data for faculty/student roles)
  const departmentWisePredictions = analysisScope?.department_wise_predictions || predictions?.department_wise
    ? normalizeList(analysisScope?.department_wise_predictions || predictions?.department_wise)
    : effectiveDepartmentBreakdown.map((dept) => {
        const marks = toNumber(dept.marks);
        const attendance = toNumber(dept.attendance);
        const passRate = toNumber(dept.pass_rate);
        let prediction = "Needs improvement";
        let focus = "Attendance and marks";
        if (marks >= 75 && attendance >= 85) {
          prediction = "Excellent performance";
          focus = "Maintain current momentum";
        } else if (marks >= 60 && attendance >= 70) {
          prediction = "On track";
          focus = "Sustain and improve weak subjects";
        } else if (marks >= 50 || attendance >= 60) {
          prediction = "Needs attention";
          focus = "Focus on attendance and subject clarity";
        } else {
          prediction = "Critical - Immediate intervention required";
          focus = "Urgent remediation and regular monitoring";
        }
        return { name: dept.name, prediction, focus, marks, attendance, pass_rate: passRate };
      });

  const departmentAllStudents = departmentData?.students || departmentData?.all_students || [];
  const sectionAllStudents = sectionData?.students || sectionData?.all_students || [];
  const realStudentData = [...departmentAllStudents, ...sectionAllStudents];
  
  const studentWisePredictions = analysisScope?.student_wise_predictions || predictions?.student_wise
    ? normalizeList(analysisScope?.student_wise_predictions || predictions?.student_wise)
    : (effectiveStudentBreakdown.length > 0 ? effectiveStudentBreakdown : realStudentData)
        .slice(0, 20)
        .map((student) => {
          const marks = toNumber(student.marks || student.avg_marks);
          const attendance = toNumber(student.attendance || student.attendance_percentage);
          const cgpa = toNumber(student.cgpa);
          let prediction = "Average performer";
          let focus = "Consistency";
          if (cgpa >= 9 && attendance >= 95) {
            prediction = "Outstanding - Best performer";
            focus = "Maintain excellence";
          } else if (cgpa >= 7.5 && attendance >= 80) {
            prediction = "Strong performer";
            focus = "Build on strengths";
          } else if (cgpa >= 6 && attendance >= 65) {
            prediction = "Average performer";
            focus = "Improve subject understanding";
          } else if (cgpa < 7 || attendance < 75) {
            prediction = "Needs support";
            focus = "Increase attendance and marks";
          } else {
            prediction = "At risk - Intervention needed";
            focus = "Urgent academic support";
          }
          return {
            id: student.id,
            name: student.name || student.full_name || student.student_name || `Student ${student.id}`,
            department: student.department || student.department_name || "-",
            section: student.section || student.section_name || "-",
            prediction,
            focus,
            risk_level: student.risk_level,
            cgpa,
            marks,
            attendance,
          };
        });

  const normalizedStudentPredictions = studentWisePredictions.map((item) => normalizePerformanceItem(item, "student"));

  const historySeries = useMemo(() => {
    const predictedGpa = semester === 1 || !gpaRange
      ? null
      : (toNumber(gpaRange?.min) + toNumber(gpaRange?.max)) / 2;
    return [{ semester: `Sem ${semester}`, gpa: predictedGpa }];
  }, [gpaRange, semester]);

  const currentComparison = useMemo(() => {
    const attendance = toNumber(studentData?.attendance_percentage || studentData?.attendance || 0);
    const internalMarks = toNumber(studentData?.marks_average || studentData?.internal_average || 0);
    return [
      { label: "Attendance", value: attendance },
      { label: "Marks", value: internalMarks },
    ];
  }, [studentData]);
  const departmentChartData = normalizedDepartmentBreakdown.map((item) => ({
    name: item.name,
    score: statusScore(item.status),
    marks: toNumber(item.marks),
    attendance: toNumber(item.attendance),
  }));
  const sectionChartData = normalizedSectionBreakdown.map((item) => ({
    name: item.name,
    score: statusScore(item.status),
    marks: toNumber(item.marks),
    attendance: toNumber(item.attendance),
  }));
  const statusDistribution = useMemo(() => {
    const counts = { Weak: 0, "Needs Attention": 0, Stable: 0, Strong: 0 };
    [...normalizedDepartmentBreakdown, ...normalizedSectionBreakdown, ...normalizedStudentBreakdown].forEach((item) => {
      const key = item?.status && counts[item.status] !== undefined ? item.status : "Needs Attention";
      counts[key] += 1;
    });
    return Object.entries(counts)
      .filter(([, value]) => value > 0)
      .map(([name, value]) => ({ name, value }));
  }, [normalizedDepartmentBreakdown, normalizedSectionBreakdown, normalizedStudentBreakdown]);

  const principalStudentChartData = normalizedStudentBreakdown.map((item) => ({
    name: item.name,
    score: statusScore(item.status || item.risk_level),
    marks: toNumber(item.marks),
    attendance: toNumber(item.attendance),
  }));

  return (
    <Card style={{ padding: "1rem", display: "grid", gap: "1rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: "0.75rem", flexWrap: "wrap" }}>
        <div>
          <h3 style={{ margin: 0 }}>{title}</h3>
          <p style={{ margin: "0.25rem 0 0", color: "#64748b" }}>{description}</p>
        </div>
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
          <RiskBadge risk={risk} />
          <span style={{ padding: "0.35rem 0.7rem", borderRadius: 999, background: "#f8fafc", color: "#0f172a", border: "1px solid #e2e8f0", fontSize: "0.82rem", fontWeight: 700 }}>
            {analysisPulse}
          </span>
          {latestStamp ? (
            <span style={{ padding: "0.35rem 0.7rem", borderRadius: 999, background: "#f8fafc", color: "#475569", border: "1px solid #e2e8f0", fontSize: "0.82rem", fontWeight: 700 }}>
              Updated {latestStamp}
            </span>
          ) : null}
          <button className="btn" type="button" onClick={runAnalysis} disabled={loading}>
            {loading ? "Analyzing..." : "Refresh"}
          </button>
        </div>
      </div>

      <ConfidenceBar value={result?.confidence_level} semester={semester} />

      {error ? <AlertMessage type="error" text={error} /> : null}

      {!result && !loading ? (
        role === "faculty" ? null : (
          <div style={{ color: "#64748b" }}>Open an analysis to load department, section, subject, and student-level insights.</div>
        )
      ) : null}

      {result ? (
        <div style={{ display: "grid", gap: "0.85rem" }}>
          <Card variant="primary" style={{ padding: "0.9rem" }}>
            <h4 style={{ marginTop: 0, marginBottom: "0.45rem" }}>Executive Summary</h4>
            <p style={{ margin: 0, color: "#0f172a", lineHeight: 1.6 }}>{result.summary}</p>
            {result.note ? <p style={{ margin: "0.6rem 0 0", color: "#475569" }}>{result.note}</p> : null}
          </Card>

          <div style={{ display: "grid", gap: "0.85rem", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
            <Card style={{ padding: "0.9rem" }}>
              <h4 style={{ marginTop: 0 }}>Department Snapshot</h4>
                {role === "student" ? (
                  <div style={{ display: "grid", gap: "0.35rem" }}>
                    <div><strong>Attendance:</strong> {Number(studentData?.attendance_percentage || studentData?.attendance || 0).toFixed(1)}%</div>
                    <div><strong>Marks Average:</strong> {Number(studentData?.marks_average || 0).toFixed(1)}</div>
                    <div><strong>CGPA:</strong> {Number(studentData?.cgpa || 0).toFixed(2)}</div>
                    <div><strong>Status:</strong> <span style={{ fontWeight: 600, color: risk === "Low" ? "#059669" : risk === "Moderate" ? "#d97706" : "#dc2626" }}>{risk}</span></div>
                  </div>
                ) : effectiveDepartmentBreakdown.length ? (
                <div style={{ display: "grid", gap: "0.35rem" }}>
                  <div><strong>Best:</strong> {bestDepartmentEffective?.name || "-"}</div>
                  <div><strong>Worst:</strong> {worstDepartmentEffective?.name || "-"}</div>
                  <div><strong>Improvement:</strong> {improvementAreas.join(", ") || "-"}</div>
                </div>
              ) : (
                <div style={{ color: "#475569" }}>Building department metrics from student data...</div>
              )}
            </Card>

            <Card style={{ padding: "0.9rem" }}>
                <h4 style={{ marginTop: 0 }}>{role === "student" ? "Subject Performance" : "Section Snapshot"}</h4>
                {role === "student" ? (
                  effectiveSubjectBreakdown.length ? (
                    <div style={{ display: "grid", gap: "0.35rem" }}>
                      <div><strong>Best subject:</strong> {bestSubjectEffective?.name || "-"}</div>
                      <div><strong>Needs focus:</strong> {worstSubjectEffective?.name || "-"}</div>
                      <div><strong>Total subjects:</strong> {effectiveSubjectBreakdown.length}</div>
                    </div>
                  ) : (
                    <div style={{ color: "#475569" }}>Building subject metrics from your records...</div>
                  )
                ) : effectiveSectionBreakdown.length ? (
                <div style={{ display: "grid", gap: "0.35rem" }}>
                  <div><strong>Best:</strong> {bestSectionEffective?.name || "-"}</div>
                  <div><strong>Worst:</strong> {worstSectionEffective?.name || "-"}</div>
                  <div><strong>Risk:</strong> {risk}</div>
                </div>
              ) : (
                <div style={{ color: "#475569" }}>Building section metrics from student data...</div>
              )}
            </Card>

            <Card style={{ padding: "0.9rem" }}>
                <h4 style={{ marginTop: 0 }}>{role === "student" ? "Recommendations" : "Student Snapshot"}</h4>
                {role === "student" ? (
                  recommendations.length ? (
                    <ul style={{ margin: 0, paddingLeft: "1.1rem", display: "grid", gap: "0.25rem", fontSize: "0.9rem" }}>
                      {recommendations.slice(0, 3).map((item, index) => <li key={index}>{item}</li>)}
                    </ul>
                  ) : (
                    <div style={{ color: "#475569", fontSize: "0.9rem" }}>Keep consistent with your studies</div>
                  )
                ) : principalMode ? (
                <div style={{ display: "grid", gap: "0.35rem" }}>
                  <div><strong>Students reviewed:</strong> {normalizedStudentBreakdown.length}</div>
                  <div><strong>Best student:</strong> {bestStudent?.name || "-"}</div>
                  <div><strong>Most at-risk:</strong> {worstStudent?.name || "-"}</div>
                </div>
              ) : (
                <div style={{ display: "grid", gap: "0.35rem" }}>
                  <div><strong>Name:</strong> {safeLabel(normalizedStudentPredictions?.[0]?.name || studentData?.name || studentData?.full_name || studentData?.student_name || studentData?.username, "Student")}</div>
                  <div><strong>Risk:</strong> {normalizedStudentPredictions?.[0]?.risk_level || risk}</div>
                  <div><strong>Focus:</strong> {normalizedStudentPredictions?.[0]?.focus || improvementAreas[0] || "Attendance and marks"}</div>
                </div>
              )}
            </Card>

            <Card style={{ padding: "0.9rem" }}>
              <h4 style={{ marginTop: 0 }}>Subject Focus</h4>
                {role !== "student" && effectiveSubjectBreakdown.length ? (
                <div style={{ display: "grid", gap: "0.35rem" }}>
                  <div><strong>Best subject:</strong> {bestSubjectEffective?.name || "-"}</div>
                  <div><strong>Worst subject:</strong> {worstSubjectEffective?.name || "-"}</div>
                  <div><strong>Total subjects:</strong> {effectiveSubjectBreakdown.length}</div>
                </div>
              ) : (
                <div style={{ color: "#475569" }}>Building subject metrics from student records...</div>
              )}
            </Card>
          </div>

          {role !== "student" && (
          <div style={{ display: "grid", gap: "0.85rem", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
            <Card style={{ padding: "0.9rem", minHeight: 320 }}>
              <h4 style={{ marginTop: 0 }}>Department Performance</h4>
              {departmentChartData.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={departmentChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" stroke="#64748b" hide />
                    <YAxis stroke="#64748b" />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="score" name="Status Score" radius={[8, 8, 0, 0]} fill="#2563eb" />
                    <Bar dataKey="marks" name="Marks" radius={[8, 8, 0, 0]} fill="#0f766e" />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div style={{ color: "#475569" }}>No department metrics found.</div>
              )}
            </Card>

            <Card style={{ padding: "0.9rem", minHeight: 320 }}>
              <h4 style={{ marginTop: 0 }}>Section Performance</h4>
              {sectionChartData.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={sectionChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" stroke="#64748b" hide />
                    <YAxis stroke="#64748b" />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="score" name="Status Score" radius={[8, 8, 0, 0]} fill="#f59e0b" />
                    <Bar dataKey="attendance" name="Attendance" radius={[8, 8, 0, 0]} fill="#ef4444" />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div style={{ color: "#475569" }}>No section metrics found.</div>
              )}
            </Card>
          </div>
          )}

          <div style={{ display: "grid", gap: "0.85rem", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
            <Card style={{ padding: "0.9rem", minHeight: 320 }}>
              <h4 style={{ marginTop: 0 }}>Attendance vs Marks</h4>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={currentComparison}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" stroke="#64748b" />
                  <YAxis stroke="#64748b" />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="value" radius={[8, 8, 0, 0]} fill="#2563eb" />
                </BarChart>
              </ResponsiveContainer>
            </Card>

            <Card style={{ padding: "0.9rem", minHeight: 320 }}>
              <h4 style={{ marginTop: 0 }}>Status Distribution</h4>
              {statusDistribution.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <PieChart>
                    <Pie data={statusDistribution} dataKey="value" nameKey="name" outerRadius={90} label>
                      {statusDistribution.map((entry, index) => (
                        <Cell key={entry.name} fill={chartPalette[index % chartPalette.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div style={{ color: "#475569" }}>No status data found.</div>
              )}
            </Card>
          </div>

          <div style={{ display: "grid", gap: "0.85rem", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
            <Card style={{ padding: "0.9rem" }}>
              <h4 style={{ marginTop: 0 }}>Best and Worst Performers</h4>
              <div style={{ display: "grid", gap: "0.5rem" }}>
                <div><strong>Best department:</strong> {bestDepartment?.name || "-"}</div>
                <div><strong>Worst department:</strong> {worstDepartment?.name || "-"}</div>
                <div><strong>Best section:</strong> {bestSection?.name || "-"}</div>
                <div><strong>Worst section:</strong> {worstSection?.name || "-"}</div>
                <div><strong>Best subject:</strong> {bestSubject?.name || "-"}</div>
                <div><strong>Worst subject:</strong> {worstSubject?.name || "-"}</div>
                {principalMode ? <div><strong>Students reviewed:</strong> {normalizedStudentBreakdown.length}</div> : null}
              </div>
            </Card>

            <Card style={{ padding: "0.9rem" }}>
              <h4 style={{ marginTop: 0 }}>{principalMode ? "Student Performance" : "Students to Watch"}</h4>
              {principalMode && normalizedStudentBreakdown.length ? (
                <div style={{ maxHeight: 260, overflowY: "auto", display: "grid", gap: "0.45rem" }}>
                  {normalizedStudentBreakdown.slice(0, 20).map((student) => (
                    <div key={student.id || student.name} style={{ padding: "0.65rem 0.75rem", border: "1px solid #e5ebf5", borderRadius: 10, background: "#fff" }}>
                      <div style={{ fontWeight: 800 }}>{student.name}</div>
                      <div style={{ color: "#475569", fontSize: "0.88rem" }}>
                        {student.department} | {student.section} | Attendance: {Number(student.attendance || 0).toFixed(1)}% | Marks: {Number(student.marks || 0).toFixed(1)} | Risk: {student.risk_level}
                      </div>
                      <div style={{ color: "#1d4ed8", fontSize: "0.88rem", fontWeight: 700 }}>Focus: {student.focus}</div>
                    </div>
                  ))}
                </div>
              ) : studentPerformers.length ? (
                <div style={{ display: "grid", gap: "0.45rem" }}>
                  {studentPerformers.slice(0, 5).map((student) => (
                    <div key={student.name} style={{ padding: "0.65rem 0.75rem", border: "1px solid #e5ebf5", borderRadius: 10, background: "#fff" }}>
                      <div style={{ fontWeight: 800 }}>{student.name}</div>
                      <div style={{ color: "#475569", fontSize: "0.88rem" }}>
                        Marks: {student.marks || "-"} {student.attendance ? ` | Attendance: ${student.attendance}%` : ""}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ color: "#475569" }}>Student-level performer data was not included.</div>
              )}
            </Card>
          </div>

          <Card style={{ padding: "0.9rem" }}>
            <h4 style={{ marginTop: 0 }}>Suggestions and Improvement Areas</h4>
            <div style={{ display: "grid", gap: "0.5rem" }}>
              {improvementAreas.length ? (
                improvementAreas.map((item) => (
                  <div key={item} style={{ padding: "0.65rem 0.75rem", border: "1px solid #dbeafe", borderRadius: 10, background: "#eff6ff", color: "#1d4ed8", fontWeight: 700 }}>
                    {item}
                  </div>
                ))
              ) : null}
              {recommendations.length ? (
                recommendations.map((item, index) => (
                  <div key={`${index}-${item}`} style={{ padding: "0.65rem 0.75rem", border: "1px solid #e5ebf5", borderRadius: 10, background: "#fff" }}>
                    {item}
                  </div>
                ))
              ) : null}
            </div>
          </Card>

          <div style={{ display: "grid", gap: "0.85rem", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
            <Card style={{ padding: "0.9rem" }}>
              <h4 style={{ marginTop: 0 }}>Why This Analysis?</h4>
              {explanations.length ? (
                <ul style={{ margin: 0, paddingLeft: "1.1rem", display: "grid", gap: "0.45rem" }}>
                  {explanations.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}
                </ul>
              ) : null}
            </Card>

            <Card style={{ padding: "0.9rem" }}>
              <h4 style={{ marginTop: 0 }}>Trend and Prediction</h4>
              <div style={{ display: "grid", gap: "0.45rem" }}>
                <div><strong>Trend:</strong> {trend}</div>
                <div><strong>Semester:</strong> {semester}</div>
                <div><strong>GPA Range:</strong> {semester === 1 || !gpaRange ? "Not predicted for Semester 1" : `${Number(gpaRange.min || 0).toFixed(2)} - ${Number(gpaRange.max || 0).toFixed(2)}`}</div>
                <div><strong>Failure probability:</strong> {predictions.failure_probability || "N/A"}</div>
              </div>
            </Card>
          </div>

          {role === "student" ? (
            <Card style={{ padding: "0.9rem" }}>
              <h4 style={{ marginTop: 0 }}>Your Performance Analysis</h4>
              <div style={{ display: "grid", gap: "0.65rem" }}>
                {studentWisePredictions.length ? (
                  <div style={{ display: "grid", gap: "0.5rem" }}>
                    <div key={`${studentWisePredictions[0]?.id || "student"}`} style={{ padding: "0.65rem", border: "1px solid #e5ebf5", borderRadius: 8, background: "#f8fafc" }}>
                      <div style={{ fontWeight: 600, marginBottom: "0.25rem", fontSize: "1rem" }}>{studentWisePredictions[0]?.name || studentData?.name || "Your Profile"}</div>
                      <div style={{ color: "#475569", fontSize: "0.9rem", display: "grid", gap: "0.5rem" }}>
                        <div><strong>Assessment:</strong> {studentWisePredictions[0]?.prediction}</div>
                        <div><strong>CGPA:</strong> {Number(studentWisePredictions[0]?.cgpa || studentData?.cgpa || 0).toFixed(2)} | <strong>Marks Avg:</strong> {Number(studentWisePredictions[0]?.marks || studentData?.marks_average || 0).toFixed(1)} | <strong>Attendance:</strong> {Number(studentWisePredictions[0]?.attendance || studentData?.attendance_percentage || 0).toFixed(1)}%</div>
                        <div style={{ marginTop: "0.3rem", padding: "0.5rem", background: "#ecfdf5", borderRadius: 6, borderLeft: "3px solid #059669" }}>
                          <strong style={{ color: "#059669" }}>Focus Areas:</strong>
                          <div style={{ marginTop: "0.25rem", color: "#047857" }}>{studentWisePredictions[0]?.focus}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div style={{ color: "#94a3b8", fontStyle: "italic" }}>Analyzing your performance data...</div>
                )}
              </div>
            </Card>
          ) : (
            <Card style={{ padding: "0.9rem" }}>
              <h4 style={{ marginTop: 0 }}>Department and Student Predictions</h4>
            <div style={{ display: "grid", gap: "0.65rem" }}>
              {departmentWisePredictions.length ? (
                <div style={{ display: "grid", gap: "0.5rem" }}>
                  <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "#64748b" }}>Departments:</div>
                  {departmentWisePredictions.map((item) => (
                    <div key={item.name} style={{ padding: "0.65rem", border: "1px solid #e5ebf5", borderRadius: 8, background: "#f8fafc" }}>
                      <div style={{ fontWeight: 600, marginBottom: "0.25rem" }}>{item.name}</div>
                      <div style={{ color: "#475569", fontSize: "0.85rem" }}>
                        <div><strong>{item.prediction}</strong></div>
                        <div style={{ marginTop: "0.2rem" }}>Avg Marks: {Number(item.marks || 0).toFixed(1)} | Attendance: {Number(item.attendance || 0).toFixed(1)}%</div>
                        <div style={{ marginTop: "0.2rem", color: "#64748b" }}>Focus: {item.focus}</div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
              
              {studentWisePredictions.length ? (
                <div style={{ display: "grid", gap: "0.5rem", marginTop: "0.5rem" }}>
                  <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "#64748b" }}>Students:</div>
                  <div style={{ maxHeight: 300, overflowY: "auto", display: "grid", gap: "0.45rem" }}>
                    {studentWisePredictions.slice(0, 20).map((student) => (
                      <div key={`${student.id || student.name}`} style={{ padding: "0.65rem", border: "1px solid #e5ebf5", borderRadius: 8, background: "#f8fafc" }}>
                        <div style={{ fontWeight: 600, marginBottom: "0.25rem" }}>{student.name}</div>
                        <div style={{ color: "#475569", fontSize: "0.85rem" }}>
                          <div>{student.department} {student.section ? `| ${student.section}` : ""}</div>
                          <div style={{ marginTop: "0.2rem" }}><strong>{student.prediction}</strong></div>
                          <div style={{ marginTop: "0.2rem" }}>CGPA: {Number(student.cgpa || 0).toFixed(2)} | Marks: {Number(student.marks || 0).toFixed(1)} | Attendance: {Number(student.attendance || 0).toFixed(1)}%</div>
                          <div style={{ marginTop: "0.2rem", color: "#64748b" }}>→ {student.focus}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
              
              {!departmentWisePredictions.length && !studentWisePredictions.length ? (
                <div style={{ color: "#94a3b8", fontStyle: "italic" }}>Building real-time predictions from student data...</div>
              ) : null}
            </div>
          </Card>
            )}

          {role !== "student" && principalMode && principalStudentChartData.length ? (
            <Card style={{ padding: "0.9rem", minHeight: 320 }}>
              <h4 style={{ marginTop: 0 }}>Student Performance</h4>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={principalStudentChartData.slice(0, 12)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" stroke="#64748b" hide />
                  <YAxis stroke="#64748b" />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="score" name="Status Score" radius={[8, 8, 0, 0]} fill="#8b5cf6" />
                  <Bar dataKey="attendance" name="Attendance" radius={[8, 8, 0, 0]} fill="#0f766e" />
                </BarChart>
              </ResponsiveContainer>
            </Card>
          ) : null}
        </div>
      ) : null}

      {risk === "High" || risk === "Critical" ? (
        <div style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem", fontSize: "0.9rem", color: "#b91c1c", fontWeight: 700 }}>
          <span style={{ width: 10, height: 10, borderRadius: "999px", background: "#ef4444", display: "inline-block" }} />
          Risk warning: immediate attention recommended.
        </div>
      ) : null}
    </Card>
  );
}
