import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { useLocation } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from "recharts";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import DashboardCard from "../components/DashboardCard";
import AlertMessage from "../components/AlertMessage";
import LoadingSkeleton from "../components/LoadingSkeleton";
import PredictionResultPanel from "../components/PredictionResultPanel";
import ProfileSection from "../components/ProfileSection";
import AIInsights from "../components/AIInsights";
import { studentService } from "../services/studentService";
import { predictionService } from "../services/predictionService";

export default function StudentDashboard({ title = "Student Dashboard" }) {
  const location = useLocation();
  const currentSection = new URLSearchParams(location.search).get("section") || "dashboard";
  const [records, setRecords] = useState([]);
  const [predictions, setPredictions] = useState([]);
  const [profile, setProfile] = useState(null);
  const [electiveData, setElectiveData] = useState({ pool: [], selected: [], limit: 0 });
  const [assignedCourses, setAssignedCourses] = useState([]);
  const [selectedElectives, setSelectedElectives] = useState([]);
  const [electiveStatus, setElectiveStatus] = useState("");
  const [profileSummary, setProfileSummary] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshPublishedResults = useCallback(async () => {
    const recordsRes = await studentService.getAcademicRecords();
    setRecords(recordsRes.results || recordsRes || []);
    if (profile?.id) {
      const summaryRes = await studentService.getProfileSummary(profile.id).catch(() => null);
      setProfileSummary(summaryRes);
    }
  }, [profile?.id]);

  const loadDashboardData = useCallback(async () => {
    try {
      const [profilesRes, recordsRes, predictionsRes, sectionsRes] = await Promise.all([
        studentService.getProfiles(),
        studentService.getAcademicRecords(),
        predictionService.list(),
        studentService.getSections().catch(() => []),
      ]);
      const currentProfile = Array.isArray(profilesRes) ? profilesRes[0] || null : (profilesRes?.results?.[0] || null);
      setProfile(currentProfile);
      setRecords(recordsRes.results || recordsRes || []);
      setPredictions(predictionsRes.results || predictionsRes);
      if (currentProfile?.id) {
        const summaryRes = await studentService.getProfileSummary(currentProfile.id).catch(() => null);
        setProfileSummary(summaryRes);
      }

      const sectionId = currentProfile?.section?.id || currentProfile?.section;
      const sections = Array.isArray(sectionsRes) ? sectionsRes : (sectionsRes?.results || []);
      const section = sections.find((entry) => String(entry.id) === String(sectionId));
      const normalizedAssignments = Array.isArray(section?.assigned_courses)
        ? section.assigned_courses.map((entry) => ({
            course: entry?.course || entry,
            semester: Number(entry?.semester || entry?.assigned_semester || currentProfile?.semester || 1) || 1,
          }))
        : [];
      setAssignedCourses(normalizedAssignments);

      if (currentProfile?.id) {
        const electiveRes = await studentService.getElectives(currentProfile.id).catch(() => null);
        const pool = Array.isArray(electiveRes?.pool) ? electiveRes.pool : [];
        const selected = Array.isArray(electiveRes?.selected) ? electiveRes.selected : [];
        setElectiveData({
          pool,
          selected,
          limit: Number(electiveRes?.limit || 0),
        });
        setSelectedElectives(selected.map((item) => String(item.course)));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  useEffect(() => {
    if (currentSection !== "view-results" || !profile?.id) return;
    refreshPublishedResults().catch(() => null);
  }, [currentSection, profile?.id, refreshPublishedResults]);

  const stats = useMemo(() => {
    if (!records.length) return { cgpaProxy: 0, attendance: 0, subjects: 0 };
    const avgMarks = records.reduce((sum, r) => sum + Number(r.marks_obtained), 0) / records.length;
    const avgAttendance = records.reduce((sum, r) => sum + Number(r.attendance_percentage), 0) / records.length;
    return {
      cgpaProxy: Number(profile?.cgpa || 0).toFixed(2),
      attendance: avgAttendance.toFixed(1),
      subjects: new Set(records.map((r) => r.course)).size,
    };
  }, [profile?.cgpa, records]);

  const aiStudentData = useMemo(() => {
    if (!profile) return {};
    const averageMarks = records.length
      ? records.reduce((sum, row) => sum + Number(row.marks_obtained || 0), 0) / records.length
      : Number(profile?.cgpa || 0) * 10;
    const averageAttendance = records.length
      ? records.reduce((sum, row) => sum + Number(row.attendance_percentage || 0), 0) / records.length
      : 0;
    const remarks = records
      .map((row) => String(row.remarks || "").trim())
      .filter(Boolean)
      .slice(-12);

    const subjectSignals = records.map((row) => {
      const maxMarks = Number(row.max_marks || 100) || 100;
      const marksPct = (Number(row.marks_obtained || 0) / maxMarks) * 100;
      return {
        course: row.course_title || row.course?.title || row.course,
        marks_percentage: Number.isFinite(marksPct) ? Number(marksPct.toFixed(2)) : 0,
        attendance_percentage: Number(row.attendance_percentage || 0),
      };
    });

    const weakSubjects = subjectSignals
      .filter((item) => item.marks_percentage < 55 || item.attendance_percentage < 75)
      .map((item) => item.course)
      .filter(Boolean);

    const strongSubjects = subjectSignals
      .filter((item) => item.marks_percentage >= 75 && item.attendance_percentage >= 85)
      .map((item) => item.course)
      .filter(Boolean);

    const semesterBuckets = new Map();
    records.forEach((row) => {
      const sem = Number(row.semester || profile?.semester || 1) || 1;
      if (!semesterBuckets.has(sem)) {
        semesterBuckets.set(sem, { obtained: 0, max: 0 });
      }
      const bucket = semesterBuckets.get(sem);
      bucket.obtained += Number(row.marks_obtained || 0);
      bucket.max += Number(row.max_marks || 0);
    });

    const gpaHistory = Array.from(semesterBuckets.entries())
      .sort((left, right) => left[0] - right[0])
      .map(([, bucket]) => (bucket.max > 0 ? Number((((bucket.obtained / bucket.max) * 100) / 10).toFixed(2)) : 0));

    return {
      ...profile,
      student_id: profile.id,
      attendance_percentage: averageAttendance,
      marks_average: averageMarks,
      internal_average: averageMarks,
      remarks,
      strong_subjects: [...new Set(strongSubjects)].slice(0, 8),
      weak_subjects: [...new Set(weakSubjects)].slice(0, 8),
      gpa_history: gpaHistory,
      subject_signals: subjectSignals,
    };
  }, [profile, records]);

  const semesterResults = useMemo(() => {
    const grouped = new Map();
    const merged = [...records];
    const semesterPerformanceMap = new Map(
      (profileSummary?.semester_performance || []).map((item) => [Number(item.semester), item])
    );
    const recordKeySet = new Set(
      records.map((record) => {
        const courseId = String(record.course?.id || record.course || "");
        const semester = Number(record.semester || profile?.semester || 1) || 1;
        return `${courseId}::${semester}`;
      })
    );

    assignedCourses
      .filter((entry) => entry?.course?.id)
      .forEach((entry) => {
        const semester = Number(entry.semester || profile?.semester || 1) || 1;
        const courseId = String(entry.course.id);
        const key = `${courseId}::${semester}`;
        if (recordKeySet.has(key)) return;
        merged.push({
          id: `pending-${courseId}-${semester}`,
          semester,
          course: entry.course,
          course_title: entry.course?.title,
          marks_obtained: 0,
          max_marks: 100,
          attendance_percentage: 0,
          grade: "-",
          remarks: "Result not published yet",
          exam_date: null,
          __pendingPublication: true,
        });
      });

    merged.forEach((record) => {
      const semester = Number(record.semester || 0) || 0;
      if (!grouped.has(semester)) grouped.set(semester, []);
      grouped.get(semester).push(record);
    });

    return Array.from(grouped.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([semester, semRecords]) => {
        const publishedRows = semRecords.filter((row) => !row.__pendingPublication);
        const totalObtained = publishedRows.reduce((sum, r) => sum + Number(r.marks_obtained || 0), 0);
        const totalMax = publishedRows.reduce((sum, r) => sum + Number(r.max_marks || 0), 0);
        const avgAttendance = publishedRows.length
          ? publishedRows.reduce((sum, r) => sum + Number(r.attendance_percentage || 0), 0) / publishedRows.length
          : 0;
        const semPct = totalMax > 0 ? (totalObtained / totalMax) * 100 : 0;

        return {
          semester,
          records: [...semRecords].sort((a, b) => {
            if (Boolean(a.__pendingPublication) !== Boolean(b.__pendingPublication)) {
              return Number(Boolean(a.__pendingPublication)) - Number(Boolean(b.__pendingPublication));
            }
            return new Date(b.exam_date || 0) - new Date(a.exam_date || 0);
          }),
          totalObtained,
          totalMax,
          avgAttendance,
          sgpa: Number(semesterPerformanceMap.get(semester)?.sgpa || 0).toFixed(2),
        };
      });
  }, [assignedCourses, profile?.semester, profileSummary?.semester_performance, records]);

  const downloadResultsPdf = useCallback(() => {
    if (!semesterResults.length || !profile) return;

    const doc = new jsPDF();
    const studentName = [profile?.user?.first_name, profile?.user?.last_name].filter(Boolean).join(" ") || profile?.name || profile?.enrollment_no || "Student";

    doc.setFontSize(16);
    doc.text("Published Results", 14, 16);
    doc.setFontSize(10);
    doc.text(`Name: ${studentName}`, 14, 24);
    doc.text(`Roll No: ${profile?.enrollment_no || "-"}`, 14, 30);
    doc.text(`Semester: ${profile?.semester || "-"}`, 14, 36);
    doc.text(`CGPA: ${Number(profile?.cgpa || 0).toFixed(2)}`, 14, 42);

    semesterResults.forEach((result, index) => {
      const startY = index === 0 ? 50 : doc.lastAutoTable.finalY + 12;
      doc.setFontSize(13);
      doc.text(`Semester ${result.semester}`, 14, startY);
      doc.setFontSize(10);
      doc.text(
        `SGPA: ${Number(result.sgpa || 0).toFixed(2)} | Total Marks: ${Number(result.totalObtained || 0).toFixed(2)} / ${Number(result.totalMax || 0).toFixed(2)} | Avg Attendance: ${Number(result.avgAttendance || 0).toFixed(1)}%`,
        14,
        startY + 6
      );

      autoTable(doc, {
        startY: startY + 10,
        head: [["Subject", "Marks", "Percentage", "Attendance", "Grade", "Remarks"]],
        body: result.records.map((record) => {
          const maxMarks = Number(record.max_marks || 0);
          const marks = Number(record.marks_obtained || 0);
          const percentage = maxMarks > 0 ? `${((marks / maxMarks) * 100).toFixed(1)}%` : "0.0%";
          return [
            record.course_title || record.course || "-",
            record.__pendingPublication ? "-" : `${marks.toFixed(2)} / ${maxMarks.toFixed(2)}`,
            record.__pendingPublication ? "-" : percentage,
            record.__pendingPublication ? "-" : `${Number(record.attendance_percentage || 0).toFixed(1)}%`,
            record.__pendingPublication ? "Pending" : (record.grade || "-"),
            record.__pendingPublication ? "Result not published yet" : (record.remarks || "-"),
          ];
        }),
        styles: { fontSize: 8 },
        headStyles: { fillColor: [30, 58, 138] },
        margin: { left: 14, right: 14 },
      });
    });

    doc.save(`results-${String(profile?.enrollment_no || profile?.id || "student")}.pdf`);
  }, [profile, semesterResults]);

  const electivePool = electiveData.pool || [];
  const electiveLimit = Number(electiveData.limit || 0);

  const toggleElective = (courseId) => {
    setSelectedElectives((current) => {
      if (current.includes(courseId)) {
        return current.filter((item) => item !== courseId);
      }
      if (electiveLimit && current.length >= electiveLimit) {
        return current;
      }
      return [...current, courseId];
    });
  };

  const saveElectives = async () => {
    if (!profile?.id) return;
    if (electiveLimit && selectedElectives.length !== electiveLimit) {
      setElectiveStatus(`Select exactly ${electiveLimit} elective(s).`);
      return;
    }
    try {
      setElectiveStatus("");
      await studentService.selectElectives(profile.id, { course_ids: selectedElectives, semester: profile.semester });
      setElectiveStatus("Elective selection saved.");
      const refreshed = await studentService.getElectives(profile.id);
      setElectiveData({
        pool: Array.isArray(refreshed?.pool) ? refreshed.pool : [],
        selected: Array.isArray(refreshed?.selected) ? refreshed.selected : [],
        limit: Number(refreshed?.limit || 0),
      });
    } catch (error) {
      setElectiveStatus(error?.response?.data?.detail || "Failed to save electives.");
    }
  };

  if (loading) return <LoadingSkeleton height={280} />;

  if (currentSection === "profile") {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        <h2>Dashboard</h2>
        <ProfileSection />
      </motion.div>
    );
  }

  if (currentSection === "view-results") {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        <div style={{ maxWidth: "1400px", margin: "0 auto", padding: "1rem 0.85rem" }}>
          <div className="card" style={{ marginBottom: "1rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
              <div>
                <h2 style={{ marginTop: 0, marginBottom: "0.25rem" }}>Published Results</h2>
                  <p style={{ color: "#64748b", margin: 0 }}>
                    {profileSummary?.student?.cgpa != null ? ` • CGPA ${Number(profileSummary.student.cgpa || 0).toFixed(2)}` : ""}
                  </p>
              </div>
                <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                  <button className="btn" type="button" onClick={refreshPublishedResults}>Refresh</button>
                  <button className="btn btn-primary" type="button" onClick={downloadResultsPdf} disabled={!semesterResults.length}>
                    Download PDF
                  </button>
                </div>
            </div>
          </div>

          {semesterResults.length === 0 ? (
            <div className="card">
              <h3>No Published Results</h3>
              <p>Your results have not been published yet. Please check back later.</p>
            </div>
          ) : (
            <div style={{ display: "grid", gap: "1rem" }}>
              {semesterResults.map((result) => (
                <div key={result.semester} className="card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem", flexWrap: "wrap", gap: "1rem" }}>
                    <div>
                      <h3 style={{ marginTop: 0, marginBottom: "0.25rem" }}>Semester {result.semester}</h3>
                      <p style={{ color: "#64748b", margin: 0 }}>{result.records.length} subjects</p>
                    </div>
                    <div style={{ display: "flex", gap: "1.5rem", flexWrap: "wrap" }}>
                      <div style={{ textAlign: "center" }}>
                        <div style={{ color: "#64748b", fontSize: "0.85rem" }}>Total Marks</div>
                        <div style={{ fontWeight: 800, fontSize: "1.1rem" }}>{result.totalObtained.toFixed(2)} / {result.totalMax.toFixed(2)}</div>
                      </div>
                      <div style={{ textAlign: "center" }}>
                        <div style={{ color: "#64748b", fontSize: "0.85rem" }}>Avg Attendance</div>
                        <div style={{ fontWeight: 800, fontSize: "1.1rem" }}>{result.avgAttendance.toFixed(1)}%</div>
                      </div>
                      <div style={{ textAlign: "center" }}>
                        <div style={{ color: "#64748b", fontSize: "0.85rem" }}>SGPA </div>
                        <div style={{ fontWeight: 800, fontSize: "1.1rem" }}>{result.sgpa}</div>
                      </div>
                    </div>
                  </div>

                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th align="left">Subject</th>
                          <th align="center">Marks</th>
                          <th align="center">Percentage</th>
                          <th align="center">Attendance</th>
                          <th align="center">Grade</th>
                          <th align="left">Remarks</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.records.map((record) => {
                          const maxMarks = Number(record.max_marks || 100);
                          const marks = Number(record.marks_obtained || 0);
                          const pct = maxMarks > 0 ? ((marks / maxMarks) * 100) : 0;

                          return (
                            <tr key={record.id}>
                              <td>
                                <div style={{ fontWeight: 700 }}>{record.course_title || record.course}</div>
                                <div style={{ color: "#64748b", fontSize: "0.82rem", marginTop: "0.1rem" }}>
                                  {record.exam_date || "Date not set"}
                                </div>
                              </td>
                              <td align="center"><strong>{record.__pendingPublication ? "-" : `${marks.toFixed(2)} / ${maxMarks.toFixed(2)}`}</strong></td>
                              <td align="center"><strong>{record.__pendingPublication ? "-" : `${pct.toFixed(1)}%`}</strong></td>
                              <td align="center">{record.__pendingPublication ? "-" : `${Number(record.attendance_percentage || 0).toFixed(1)}%`}</td>
                              <td align="center"><strong>{record.__pendingPublication ? "Pending" : (record.grade || "-")}</strong></td>
                              <td>{record.__pendingPublication ? "Result not published yet" : (record.remarks || "-")}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </motion.div>
    );
  }

  if (currentSection === "electives") {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        <h2>Elective Selection</h2>
        <div className="card mb-1">
          <h3>Section Electives</h3>
          <p>Choose your open electives from the approved section pool. The selection limit is enforced by the backend.</p>
          <p><strong>Limit:</strong> {electiveLimit || "Not set"}</p>
          {electiveStatus ? <AlertMessage type={electiveStatus.includes("saved") ? "success" : "info"} text={electiveStatus} /> : null}
        </div>
        <div className="grid">
          <div className="card span-7">
            <h3>Available Electives</h3>
            {electivePool.length === 0 ? (
              <p>No elective pool has been assigned yet.</p>
            ) : (
              <div style={{ display: "grid", gap: "0.75rem" }}>
                {electivePool.map((course) => (
                  <label key={course.id} style={{ display: "flex", justifyContent: "space-between", gap: "1rem", alignItems: "center", border: "1px solid #e5ebf5", borderRadius: "12px", padding: "0.85rem 1rem" }}>
                    <div>
                      <div style={{ fontWeight: 700 }}>{course.course_id || course.code} - {course.title}</div>
                      <div style={{ color: "#64748b", fontSize: "0.9rem" }}>{course.credits} credit(s)</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={selectedElectives.includes(String(course.id))}
                      onChange={() => toggleElective(String(course.id))}
                    />
                  </label>
                ))}
              </div>
            )}
            <div style={{ marginTop: "1rem" }}>
              <button className="btn btn-primary" type="button" onClick={saveElectives}>Save Electives</button>
            </div>
          </div>
          <div className="card span-5">
            <h3>Selected Electives</h3>
            {electiveData.selected.length === 0 ? (
              <p>No electives selected yet.</p>
            ) : (
              <ul>
                {electiveData.selected.map((item) => (
                  <li key={item.id}>{item.course_title || item.course_code}</li>
                ))}
              </ul>
            )}
            <p style={{ marginTop: "1rem" }}><strong>Selected:</strong> {selectedElectives.length}</p>
          </div>
        </div>
      </motion.div>
    );
  }
  if (["results", "add-courses"].includes(currentSection)) {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        <h2>Results</h2>
        {semesterResults.length === 0 ? (
          <div className="card">
            <h3>Semester Results</h3>
            <p>No results available yet.</p>
          </div>
        ) : (
          <div className="results-semester-list">
            {semesterResults.map((result) => (
              <div key={result.semester} className="card results-semester-card mb-1">
                <h3>Semester {result.semester}</h3>
                <div className="results-summary-row">
                  <div className="results-summary-chip">
                    <small>Total Marks</small>
                    <strong>{result.totalObtained.toFixed(2)} / {result.totalMax.toFixed(2)}</strong>
                  </div>
                  <div className="results-summary-chip">
                    <small>Avg Attendance</small>
                    <strong>{result.avgAttendance.toFixed(1)}%</strong>
                  </div>
                  <div className="results-summary-chip">
                    <small>SGPA</small>
                    <strong>{result.sgpa}</strong>
                  </div>
                </div>

                <div className="results-mark-card-grid">
                  {result.records.map((record) => {
                    const maxMarks = Number(record.max_marks || 0);
                    const marks = Number(record.marks_obtained || 0);
                    const pct = maxMarks > 0 ? ((marks / maxMarks) * 100).toFixed(1) : "0.0";

                    return (
                      <article key={record.id} className="results-mark-card">
                        <h4>{record.course_title || record.course}</h4>
                        <p><strong>Marks:</strong> {marks.toFixed(2)} / {maxMarks.toFixed(2)}</p>
                        <p><strong>Score:</strong> {pct}%</p>
                        <p><strong>Attendance:</strong> {Number(record.attendance_percentage || 0).toFixed(1)}%</p>
                        <p><strong>Remarks:</strong> {record.remarks || "-"}</p>
                        <small>Exam Date: {record.exam_date || "-"}</small>
                      </article>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </motion.div>
    );
  }

  if (["add-students", "add-faculty", "add-department"].includes(currentSection)) {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        <h2>Dashboard</h2>
        <div className="card">
          <h3>Section Access</h3>
          <p>This section is not available for this account role.</p>
        </div>
      </motion.div>
    );
  }

  if (currentSection === "pending-approvals") {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        <h2>Dashboard</h2>
        <div className="card">
          <h3>Update Student</h3>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <h2>Dashboard</h2>
      <div className="grid mb-1">
        <div className="span-4"><DashboardCard title="CGPA" value={stats.cgpaProxy} /></div>
        <div className="span-4"><DashboardCard title="Avg Attendance" value={`${stats.attendance}%`} /></div>
        <div className="span-4"><DashboardCard title="Subjects" value={stats.subjects} /></div>
      </div>

      <div style={{ marginBottom: "1rem" }}>
        <AIInsights
          role="student"
          semester={profile?.semester || 1}
          studentId={profile?.id}
          studentData={aiStudentData}
          title="AI Academic Insights"
          description="Hybrid rule + Gemini analysis for your own performance."
          autoLoad={Boolean(profile?.id)}
        />
      </div>

      <div className="grid">
        <div className="card span-7" style={{ minHeight: 320 }}>
          <h3>Marks Trend</h3>
          <ResponsiveContainer width="100%" height={250}>
            <LineChart data={records}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="course_title" />
              <YAxis />
              <Tooltip />
              <Line type="monotone" dataKey="marks_obtained" stroke="#1e3a8a" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="card span-5" style={{ minHeight: 320 }}>
          <h3>Attendance Breakdown</h3>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={records}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="course_title" />
              <YAxis />
              <Tooltip />
              <Bar dataKey="attendance_percentage" fill="#f97316" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid mt-1">
        <div className="card span-5">
          <h3>Risk Distribution</h3>
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie
                data={["HIGH", "MEDIUM", "LOW"].map((risk) => ({
                  name: risk,
                  value: predictions.filter((p) => p.risk_level === risk).length,
                }))}
                dataKey="value"
                nameKey="name"
                outerRadius={90}
                label
              >
                <Cell fill="#ef4444" />
                <Cell fill="#f59e0b" />
                <Cell fill="#22c55e" />
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="span-7">
          <PredictionResultPanel prediction={predictions[0]} />
        </div>
      </div>
    </motion.div>
  );
}
