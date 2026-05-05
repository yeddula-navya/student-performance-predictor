export { default } from "./FacultyDashboardV2";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { useForm } from "react-hook-form";
import { useLocation } from "react-router-dom";
import AlertMessage from "../components/AlertMessage";
import ProfileSection from "../components/ProfileSection";
import SectionGrid from "../components/SectionGrid";
import { studentService } from "../services/studentService";
import { userService } from "../services/userService";
import { analyzePerformance, buildCourseCode, calculateCgpa, calculateSgpa, getGradeInfo } from "../utils/academicUtils";
import { parseCsv } from "../utils/csvUtils";

const COURSE_TYPE_OPTIONS = [
  { label: "Theory", value: "THEORY", category: "CORE" },
  { label: "Lab", value: "LAB", category: "CORE" },
  { label: "Open Elective", value: "OPEN_ELECTIVE", category: "OPEN_ELECTIVE" },
];

const getFullName = (profile) => {
  const firstName = profile?.user?.first_name || "";
  const lastName = profile?.user?.last_name || "";
  const name = `${firstName} ${lastName}`.trim();
  return name || profile?.user?.username || "Student";
};

const formatTime = (value) => {
      <div className="modal-card modal-wide" onClick={(event) => event.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 style={{ margin: 0 }}>{getFullName(profile)} — Academic Progress</h3>
          <button className="btn" onClick={onClose}>Close</button>
        </div>

        <div style={{ marginTop: "0.9rem", display: "grid", gap: "0.75rem" }}>
          {enriched.length ? (
            enriched.map((record) => (
              <div key={record.id} style={{ border: "1px solid #e5ebf5", borderRadius: 10, padding: "0.75rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{record.courseInfo?.code || record.course_title} — {record.courseInfo?.title || record.course_title}</div>
                    <div style={{ color: "#64748b", marginTop: "0.25rem" }}>Semester {record.semester}</div>
                  </div>
                  <div style={{ display: "grid", gap: "0.25rem", textAlign: "right" }}>
                    <div>Grade: <strong>{record.grade}</strong></div>
                    <div>Points: <strong>{record.gradePoints}</strong></div>
                  </div>
                </div>
                <div style={{ marginTop: "0.6rem", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "0.6rem" }}>
                  <Field label="Marks">
                    {editMode ? (
                      <input
                        className="input"
                        type="number"
                        value={record.marks_obtained}
                        onChange={(event) => updateDraft(record.id, "marks_obtained", event.target.value)}
                      />
                    ) : (
                      <div style={{ padding: "0.5rem 0" }}>{record.marks_obtained}</div>
                    )}
                  </Field>
                  <Field label="Attendance %">
                    {editMode ? (
                      <input
                        className="input"
                        type="number"
                        value={record.attendance_percentage}
                        onChange={(event) => updateDraft(record.id, "attendance_percentage", event.target.value)}
                      />
                    ) : (
                      <div style={{ padding: "0.5rem 0" }}>{record.attendance_percentage}</div>
                    )}
                  </Field>
                  <Field label="Remarks">
                    {editMode ? (
                      <input
                        className="input"
                        value={record.remarks || ""}
                        onChange={(event) => updateDraft(record.id, "remarks", event.target.value)}
                      />
                    ) : (
                      <div style={{ padding: "0.5rem 0" }}>{record.remarks || "-"}</div>
                    )}
                  </Field>
                </div>
              </div>
            ))
          ) : (
            <div style={{ padding: "1rem", textAlign: "center", color: "#64748b" }}>No progress records yet.</div>
          )}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.6rem", marginTop: "1rem" }}>
          <div style={{ border: "1px solid #e5ebf5", borderRadius: 10, padding: "0.7rem" }}>
            <div style={{ color: "#64748b", fontSize: "0.9rem" }}>SGPA</div>
            <div style={{ fontWeight: 800, fontSize: "1.2rem" }}>{Number(latestSgpa || 0).toFixed(2)}</div>
          </div>
          <div style={{ border: "1px solid #e5ebf5", borderRadius: 10, padding: "0.7rem" }}>
            <div style={{ color: "#64748b", fontSize: "0.9rem" }}>CGPA</div>
            <div style={{ fontWeight: 800, fontSize: "1.2rem" }}>{Number(cgpa || 0).toFixed(2)}</div>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "1rem" }}>
          <button className="btn" type="button" onClick={() => setEditMode(true)} disabled={editMode}>Update</button>
          <button className="btn btn-primary" type="button" onClick={saveChanges} disabled={!editMode || isSaving}>
            {isSaving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}

function AddMarksModal({ isOpen, student, courses, summary, isSaving, onClose, onSave }) {
  const [entries, setEntries] = useState([]);
  const [semester, setSemester] = useState(1);

  useEffect(() => {
    if (isOpen && student) {
      setEntries([createEmptyEntry(courses)]);
      setSemester(student.semester || 1);
    }
  }, [isOpen, student, courses]);

  if (!isOpen || !student) return null;

  const updateEntry = (index, patch) => {
    setEntries((prev) => prev.map((entry, idx) => (idx === index ? { ...entry, ...patch } : entry)));
  };

  const addEntry = () => setEntries((prev) => [...prev, createEmptyEntry(courses)]);
  const removeEntry = (index) => setEntries((prev) => prev.filter((_, idx) => idx !== index));

  const enrichedEntries = entries.map((entry) => {
    const gradeInfo = getGradeInfo({ marks: entry.marks, maxMarks: entry.maxMarks, isAbsent: entry.isAbsent });
    return {
      ...entry,
      grade: gradeInfo?.grade || "-",
      gradePoints: gradeInfo?.points ?? 0,
    };
  });

  const sgpa = calculateSgpa(
    enrichedEntries.map((entry) => ({
      credits: entry.credits || 0,
      gradePoints: entry.gradePoints || 0,
    }))
  );

  const existingSgpas = (summary?.semester_performance || []).map((item) => item.sgpa);
  const updatedCgpa = calculateCgpa([...existingSgpas.filter((item) => item !== null), sgpa]);
  const attendanceAverage = enrichedEntries.length
    ? enrichedEntries.reduce((sum, entry) => sum + Number(entry.attendance || 0), 0) / enrichedEntries.length
    : null;
  const analysis = analyzePerformance({
    entries: enrichedEntries,
    attendanceAverage,
    remarks: enrichedEntries.map((entry) => entry.remarks || "").join(" "),
  });

  const canSave = enrichedEntries.every((entry) => entry.courseId && (entry.isAbsent || entry.marks !== "") && entry.attendance !== "");

  const handleSave = () => {
    if (!canSave) return;
    const payload = enrichedEntries.map((entry) => ({
      student: student.id,
      course: Number(entry.courseId),
      marks_obtained: entry.isAbsent ? 0 : Number(entry.marks || 0),
      max_marks: Number(entry.maxMarks || 100),
      attendance_percentage: Number(entry.attendance || 0),
      remarks: entry.remarks || "",
      semester: Number(semester || 1),
      exam_date: entry.examDate,
    }));
    onSave(payload);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card modal-wide" onClick={(event) => event.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 style={{ margin: 0 }}>Add Marks — {getFullName(student)}</h3>
          <button className="btn" onClick={onClose}>Close</button>
        </div>
        <div style={{ marginTop: "0.5rem", color: "#64748b" }}>Roll: {student.enrollment_no}</div>

        <div style={{ marginTop: "0.85rem" }}>
          <Field label="Semester">
            <input className="input" type="number" value={semester} onChange={(event) => setSemester(event.target.value)} />
          </Field>
        </div>

        <div style={{ marginTop: "0.9rem", display: "grid", gap: "0.8rem" }}>
          {enrichedEntries.map((entry, index) => (
            <div key={entry.key} style={{ border: "1px solid #e5ebf5", borderRadius: 12, padding: "0.85rem" }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "0.6rem" }}>
                <Field label="Course">
                  <select
                    className="input"
                    value={entry.courseId}
                    onChange={(event) => {
                      const courseId = Number(event.target.value || 0);
                      const course = courses.find((item) => item.id === courseId);
                      updateEntry(index, { courseId, credits: course?.credits || 0 });
                    }}
                  >
                    <option value="">Select course</option>
                    {courses.map((course) => (
                      <option key={course.id} value={course.id}>{course.code} - {course.title}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Exam date">
                  <input
                    className="input"
                    type="date"
                    value={entry.examDate}
                    onChange={(event) => updateEntry(index, { examDate: event.target.value })}
                  />
                </Field>
                <Field label="Marks">
                  <input
                    className="input"
                    type="number"
                    min="0"
                    max={entry.maxMarks}
                    value={entry.marks}
                    onChange={(event) => updateEntry(index, { marks: event.target.value })}
                    disabled={entry.isAbsent}
                  />
                </Field>
                <Field label="Attendance %">
                  <input
                    className="input"
                    type="number"
                    min="0"
                    max="100"
                    value={entry.attendance}
                    onChange={(event) => updateEntry(index, { attendance: event.target.value })}
                  />
                </Field>
                <Field label="Credits">
                  <input className="input" type="number" value={entry.credits} disabled />
                </Field>
              </div>

              <div style={{ marginTop: "0.6rem", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "0.6rem", alignItems: "center" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
                  <input type="checkbox" checked={entry.isAbsent} onChange={(event) => updateEntry(index, { isAbsent: event.target.checked })} />
                  Absent
                </label>
                <div style={{ fontWeight: 700 }}>Grade: {entry.grade}</div>
                <div style={{ fontWeight: 700 }}>Points: {entry.gradePoints}</div>
                <button className="btn" type="button" onClick={() => removeEntry(index)} disabled={entries.length === 1}>Remove</button>
              </div>

              <div style={{ marginTop: "0.6rem" }}>
                <Field label="Remarks">
                  <input
                    className="input"
                    value={entry.remarks}
                    onChange={(event) => updateEntry(index, { remarks: event.target.value })}
                  />
                </Field>
              </div>
            </div>
          ))}
        </div>

        <button className="btn" type="button" onClick={addEntry} style={{ marginTop: "0.8rem" }}>+ Add Subject</button>

        <div style={{ marginTop: "1rem", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "0.6rem" }}>
          <div style={{ border: "1px solid #e5ebf5", borderRadius: 10, padding: "0.7rem" }}>
            <div style={{ color: "#64748b", fontSize: "0.9rem" }}>SGPA</div>
            <div style={{ fontWeight: 800, fontSize: "1.2rem" }}>{Number(sgpa || 0).toFixed(2)}</div>
          </div>
          <div style={{ border: "1px solid #e5ebf5", borderRadius: 10, padding: "0.7rem" }}>
            <div style={{ color: "#64748b", fontSize: "0.9rem" }}>CGPA</div>
            <div style={{ fontWeight: 800, fontSize: "1.2rem" }}>{Number(updatedCgpa || 0).toFixed(2)}</div>
          </div>
        </div>

        <div style={{ marginTop: "1rem", borderTop: "1px solid #e5ebf5", paddingTop: "0.9rem" }}>
          <h4 style={{ margin: "0 0 0.5rem" }}>AI Performance Analysis</h4>
          <div style={{ display: "grid", gap: "0.4rem" }}>
            <div>Weak subjects: {analysis.weakSubjects.length ? analysis.weakSubjects.map((entry) => entry.courseCode || "Subject").join(", ") : "None"}</div>
            <div>Attendance: {analysis.lowAttendance ? "Low attendance detected" : "Stable"}</div>
            <div>
              Suggestions:
              <ul style={{ margin: "0.4rem 0 0", paddingLeft: "1.1rem" }}>
                {analysis.suggestions.map((suggestion) => (
                  <li key={suggestion}>{suggestion}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "1rem" }}>
          <button className="btn btn-primary" type="button" onClick={handleSave} disabled={!canSave || isSaving}>
            {isSaving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}

function createEmptyEntry(courses) {
  const firstCourse = courses[0];
  return {
    key: `entry-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    courseId: firstCourse?.id || "",
    courseCode: firstCourse?.code || "",
    credits: firstCourse?.credits || 0,
    marks: "",
    maxMarks: 100,
    attendance: "",
    remarks: "",
    examDate: new Date().toISOString().split("T")[0],
    isAbsent: false,
  };
}
