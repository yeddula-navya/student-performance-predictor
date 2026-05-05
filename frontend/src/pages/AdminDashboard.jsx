import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useForm } from "react-hook-form";
import { useLocation } from "react-router-dom";
import AlertMessage from "../components/AlertMessage";
import ProfileSection from "../components/ProfileSection";
import Modal from "../components/Modal";
import AIInsights from "../components/AIInsights";
import { analyticsService } from "../services/analyticsService";
import { studentService } from "../services/studentService";
import { predictionService } from "../services/predictionService";
import { userService } from "../services/userService";

export default function AdminDashboard() {
  const location = useLocation();
  const currentSection = new URLSearchParams(location.search).get("section") || "dashboard";

  const [profiles, setProfiles] = useState([]);
  const [records, setRecords] = useState([]);
  const [predictions, setPredictions] = useState([]);
  const [users, setUsers] = useState([]);
  const [requests, setRequests] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [sections, setSections] = useState([]);
  const [courses, setCourses] = useState([]);
  const [studentChangeRequests, setStudentChangeRequests] = useState([]);
  const [dashboardAnalytics, setDashboardAnalytics] = useState(null);
  const [message, setMessage] = useState("");
  const [editingDepartment, setEditingDepartment] = useState(null);
  const [sectionForm, setSectionForm] = useState({ id: null, department: "", name: "" });
  const [confirmUploadOpen, setConfirmUploadOpen] = useState(false);
  const [pendingUploadFile, setPendingUploadFile] = useState(null);
  const [facultyUploadStatus, setFacultyUploadStatus] = useState("");
  const [facultySearchTerm, setFacultySearchTerm] = useState("");
  const [hodSearchTerm, setHodSearchTerm] = useState("");
  const facultyCsvInputRef = useRef(null);

  const getStudentRemarkText = (studentId) => {
    const text = records
      .filter((record) => String(record.student?.id || record.student) === String(studentId))
      .map((record) => String(record.remarks || "").trim())
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return text;
  };

  const classifyStudentRisk = (attendance, cgpa, remarkText) => {
    const negativeKeywords = [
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
    ];
    const hasNegativeRemark = negativeKeywords.some((word) => remarkText.includes(word));
    const criteriaMet = [attendance < 75, cgpa < 7, hasNegativeRemark].filter(Boolean).length;
    if (criteriaMet === 3) return "Critical";
    if (criteriaMet === 2) return "Medium";
    if (criteriaMet === 1) return "Low";
    return "Low";
  };

  const {
    register: registerFaculty,
    handleSubmit: handleSubmitFaculty,
    reset: resetFaculty,
  } = useForm();
  const {
    register: registerDept,
    handleSubmit: handleSubmitDept,
    reset: resetDept,
  } = useForm();
  const {
    register: registerCourse,
    handleSubmit: handleSubmitCourse,
    reset: resetCourse,
  } = useForm();

  const load = async () => {
    try {
      const [profilesRes, recordsRes, predictionsRes, analyticsRes] = await Promise.all([
        studentService.getProfiles().catch(e => { console.error("Error loading profiles:", e); return []; }),
        studentService.getAcademicRecords().catch(e => { console.error("Error loading records:", e); return []; }),
        predictionService.list().catch(e => { console.error("Error loading predictions:", e); return []; }),
        analyticsService.getFacultyDashboard().catch(e => { console.error("Error loading analytics:", e); return null; }),
      ]);
      const [usersRes, requestsRes] = await Promise.all([
        userService.list().catch(e => { console.error("Error loading users:", e); return []; }),
        userService.listLoginChangeRequests({ status: "PENDING" }).catch(e => { console.error("Error loading requests:", e); return []; }),
      ]);
      const [departmentsRes, sectionsRes, coursesRes] = await Promise.all([
        studentService.getDepartments().catch(e => { console.error("Error loading departments:", e); return []; }),
        studentService.getSections().catch(e => { console.error("Error loading sections:", e); return []; }),
        studentService.getCourses().catch(e => { console.error("Error loading courses:", e); return []; }),
      ]);
      const studentReqRes = await studentService.listStudentProfileChangeRequests({ status: "PENDING" }).catch(e => { console.error("Error loading student requests:", e); return []; });

      // userService.list() now returns an array directly (handles pagination internally)
      setProfiles(Array.isArray(profilesRes) ? profilesRes : (profilesRes?.results || []));
      setRecords(Array.isArray(recordsRes) ? recordsRes : (recordsRes?.results || []));
      setPredictions(Array.isArray(predictionsRes) ? predictionsRes : (predictionsRes?.results || []));
      setDashboardAnalytics(analyticsRes);
      setUsers(Array.isArray(usersRes) ? usersRes : []);
      setRequests(Array.isArray(requestsRes) ? requestsRes : (requestsRes?.results || []));
      setDepartments(Array.isArray(departmentsRes) ? departmentsRes : (departmentsRes?.results || []));
      setSections(Array.isArray(sectionsRes) ? sectionsRes : (sectionsRes?.results || []));
      setCourses(Array.isArray(coursesRes) ? coursesRes : (coursesRes?.results || []));
      setStudentChangeRequests(Array.isArray(studentReqRes) ? studentReqRes : (studentReqRes?.results || []));
    } catch (error) {
      console.error("Error in load():", error);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const onCreateFaculty = async (payload) => {
    setMessage("");
    try {
      // normalize empty strings to null for select fields
      const body = { ...payload, role: "FACULTY" };
      if (body.designation === "") body.designation = null;
      if (body.first_name === "") body.first_name = null;
      if (body.last_name === "") body.last_name = null;
      if (body.employee_id === "") body.employee_id = null;
      if (body.qualification === "") body.qualification = null;
      if (body.email === "") body.email = null;
      
      console.log("Creating faculty with payload:", body);
      const result = await userService.create(body);
      console.log("Faculty creation response:", result);
      
      setMessage("Faculty login created successfully. Refreshing faculty list...");
      resetFaculty();
      
      // Small delay to ensure backend has committed the transaction
      setTimeout(async () => {
        try {
          const usersData = await userService.list();
          console.log("Updated users list:", usersData);
          setUsers(usersData);
          setMessage("Faculty login created and list updated successfully.");
        } catch (err) {
          console.error("Error refreshing users list:", err);
          setMessage("Faculty created but error refreshing list. Please refresh the page.");
        }
      }, 500);
    } catch (error) {
      const errorMsg = error?.response?.data ? JSON.stringify(error.response.data) : "Failed to create faculty login.";
      setMessage(errorMsg);
      console.error("Faculty creation error:", error);
    }
  };

  const onDeleteFaculty = async (id) => {
    setMessage("");
    try {
      await userService.delete(id);
      setMessage("Faculty removed.");
      const usersData = await userService.list();
      setUsers(usersData);
    } catch (error) {
      const errorMsg = error?.response?.data ? JSON.stringify(error.response.data) : "Failed to remove faculty.";
      setMessage(errorMsg);
      console.error("Faculty deletion error:", error);
    }
  };

  const confirmAndUploadFaculty = async () => {
    if (!pendingUploadFile) return;
    setConfirmUploadOpen(false);
    const form = new FormData();
    form.append('file', pendingUploadFile);
    setFacultyUploadStatus('Uploading CSV...');
    try {
      const result = await userService.bulkUploadFaculty(form);
      const created = Number(result?.created || 0);
      const errors = Array.isArray(result?.errors) ? result.errors : [];
      setFacultyUploadStatus(`Upload complete: ${created} created${errors.length ? `, ${errors.length} row errors` : ''}.`);
      const usersData = await userService.list();
      setUsers(usersData);
      setPendingUploadFile(null);
      if (facultyCsvInputRef.current) {
        facultyCsvInputRef.current.value = '';
      }
    } catch (error) {
      const errorMsg = error?.response?.data ? JSON.stringify(error.response.data) : 'Bulk upload failed.';
      setFacultyUploadStatus(errorMsg);
      console.error("Bulk upload error:", error);
    }
  };

  const onCreateCourse = async (payload) => {
    setMessage("");
    try {
      await studentService.createCourse(payload);
      setMessage("Course created successfully.");
      resetCourse();
      const coursesRes = await studentService.getCourses();
      setCourses(coursesRes.results || coursesRes);
    } catch {
      setMessage("Failed to create course.");
    }
  };

  const onSaveDepartment = async (payload) => {
    setMessage("");
    try {
      const body = { ...payload };
      // normalize empty HOD selection to null so DRF accepts it for FK
      if (body.hod === "") body.hod = null;

      if (editingDepartment) {
        await studentService.updateDepartment(editingDepartment.id, body);
        setMessage("Department updated successfully.");
      } else {
        await studentService.createDepartment(body);
        setMessage("Department created successfully.");
      }
      resetDept();
      setEditingDepartment(null);
      setHodSearchTerm("");
      const departmentsRes = await studentService.getDepartments();
      setDepartments(departmentsRes.results || departmentsRes);
    } catch {
      setMessage(editingDepartment ? "Failed to update department." : "Failed to create department.");
    }
  };

  const onEditDepartment = (d) => {
    setEditingDepartment(d);
    const hodUser = d.hod ? users.find(u => u.id === d.hod) : null;
    setHodSearchTerm(hodUser ? `${hodUser.username} - ${hodUser.first_name} ${hodUser.last_name}` : "");
    resetDept({ name: d.name, code: d.code, hod: d.hod || "" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const onDeleteDepartment = async (id) => {
    setMessage("");
    try {
      await studentService.deleteDepartment(id);
      setMessage("Department removed.");
      const departmentsRes = await studentService.getDepartments();
      setDepartments(departmentsRes.results || departmentsRes);
    } catch {
      setMessage("Failed to remove department.");
    }
  };

  const onCreateSection = async (payload) => {
    setMessage("");
    try {
      if (sectionForm.id) {
        await studentService.updateSection(sectionForm.id, payload);
        setMessage("Section updated.");
      } else {
        await studentService.createSection(payload);
        setMessage("Section created.");
      }
      setSectionForm({ id: null, department: "", name: "" });
      const sectionsRes = await studentService.getSections();
      setSections(sectionsRes.results || sectionsRes);
    } catch {
      setMessage(sectionForm.id ? "Failed to update section." : "Failed to create section.");
    }
  };

  const onDeleteSection = async (id) => {
    setMessage("");
    try {
      await studentService.deleteSection(id);
      setMessage("Section removed.");
      const sectionsRes = await studentService.getSections();
      setSections(sectionsRes.results || sectionsRes);
    } catch {
      setMessage("Failed to remove section.");
    }
  };

  const onEditSection = (s) => {
    setSectionForm({ id: s.id, department: s.department || "", name: s.name });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const onReview = async (id, approve) => {
    setMessage("");
    try {
      await userService.reviewLoginChangeRequest(id, approve);
      setMessage(approve ? "Request approved and login updated." : "Request rejected.");
      const requestsRes = await userService.listLoginChangeRequests({ status: "PENDING" });
      setRequests(requestsRes.results || requestsRes);
    } catch {
      setMessage("Failed to review request.");
    }
  };

  const onReviewStudentRequest = async (req, approve) => {
    setMessage("");
    try {
      await studentService.reviewStudentProfileUpdate(req.student, req.id, approve);
      setMessage(approve ? "Student update request approved." : "Student update request rejected.");
      const studentReqRes = await studentService.listStudentProfileChangeRequests({ status: "PENDING" });
      setStudentChangeRequests(studentReqRes.results || studentReqRes);
    } catch {
      setMessage("Failed to review student profile request.");
    }
  };

  const highRiskCount = useMemo(
    () => profiles.filter((profile) => {
      const profileRecords = records.filter((record) => String(record.student?.id || record.student) === String(profile.id));
      const averageAttendance = profileRecords.length
        ? profileRecords.reduce((sum, record) => sum + Number(record.attendance_percentage || 0), 0) / profileRecords.length
        : Number(profile.attendance_percentage || profile.attendance || 0);
      const cgpa = Number(profile.cgpa || 0);
      const remarks = getStudentRemarkText(profile.id);
      return classifyStudentRisk(averageAttendance, cgpa, remarks) === "Critical";
    }).length,
    [profiles, records]
  );

  const principalStats = useMemo(() => {
    const facultyCount = users.filter((u) => u.role === "FACULTY").length;
    const avgCgpa = profiles.length
      ? (profiles.reduce((sum, p) => sum + Number(p.cgpa || 0), 0) / profiles.length).toFixed(2)
      : "0.00";
    const avgAttendance = records.length
      ? (records.reduce((sum, r) => sum + Number(r.attendance_percentage || 0), 0) / records.length).toFixed(1)
      : "0.0";
    const highRiskRate = profiles.length ? ((highRiskCount / profiles.length) * 100).toFixed(1) : "0.0";
    const departmentsWithoutHod = departments.filter((d) => !d.hod).length;

    return {
      facultyCount,
      avgCgpa,
      avgAttendance,
      highRiskRate,
      departmentsWithoutHod,
    };
  }, [users, profiles, records, highRiskCount, departments]);

  const principalKpiTone = useMemo(() => {
    const highRiskRate = Number(principalStats.highRiskRate || 0);
    const avgCgpa = Number(principalStats.avgCgpa || 0);
    const avgAttendance = Number(principalStats.avgAttendance || 0);

    return {
      highRisk: highRiskRate >= 25 ? "negative" : highRiskRate >= 10 ? "average" : "positive",
      facultyStrength: principalStats.facultyCount === 0 ? "negative" : principalStats.facultyCount < departments.length ? "average" : "positive",
      attendance: avgAttendance < 70 ? "negative" : avgAttendance < 85 ? "average" : "positive",
    };
  }, [principalStats, departments.length]);

  const sectionHealthCards = dashboardAnalytics?.section_stats || [];
  const attentionAreas = dashboardAnalytics?.weak_subjects || [];
  const aiTargetStudent = useMemo(() => {
    const candidate = (dashboardAnalytics?.at_risk_students || [])[0];
    const candidateId = candidate?.id || candidate?.student_id || candidate;
    if (candidateId != null) {
      const matched = profiles.find((profile) => String(profile.id) === String(candidateId));
      if (matched) return matched;
    }
    return profiles[0] || null;
  }, [dashboardAnalytics, profiles]);

  const principalDepartmentData = useMemo(() => {
    const departmentMap = new Map(
      departments.map((department) => [
        String(department.id),
        {
          department_id: department.id,
          department_code: department.code,
          department_name: department.name,
          student_count: 0,
          critical_count: 0,
          good_count: 0,
        },
      ])
    );

    profiles.forEach((profile) => {
      const departmentId = String(profile.department?.id || profile.department || "");
      if (!departmentMap.has(departmentId)) return;
      departmentMap.get(departmentId).student_count += 1;
    });

    sectionHealthCards.forEach((section) => {
      const department = Array.from(departmentMap.values()).find(
        (item) => String(item.department_code || "").toUpperCase() === String(section.department_code || "").toUpperCase()
      );
      if (!department) return;
      department.critical_count += Number(section.at_risk_count || 0);
    });

    departmentMap.forEach((entry) => {
      entry.good_count = Math.max(entry.student_count - entry.critical_count, 0);
    });

    const sectionBreakdown = sectionHealthCards.map((section) => ({
      section_id: section.id,
      section_name: section.name,
      department_code: section.department_code,
      student_count: Number(section.student_count || 0),
      critical_count: Number(section.at_risk_count || 0),
      good_count: Math.max(Number(section.student_count || 0) - Number(section.at_risk_count || 0), 0),
      avg_cgpa: Number(section.avg_cgpa || 0),
      avg_attendance: Number(section.avg_attendance || 0),
      pass_rate: Number(section.pass_rate || 0),
    }));

    return {
      total_students: profiles.length,
      total_departments: departments.length,
      total_sections: sections.length,
      total_courses: courses.length,
      risk_counts: {
        critical: predictions.filter((prediction) => {
          const risk = String(prediction?.risk_level || "").trim().toUpperCase();
          return risk === "HIGH" || risk === "CRITICAL";
        }).length,
        moderate: predictions.filter((prediction) => String(prediction?.risk_level || "").trim().toUpperCase() === "MEDIUM").length,
        good: predictions.filter((prediction) => String(prediction?.risk_level || "").trim().toUpperCase() === "LOW").length,
      },
      department_breakdown: Array.from(departmentMap.values()),
      section_breakdown: sectionBreakdown,
      weak_subjects: attentionAreas,
    };
  }, [attentionAreas, courses.length, departments, highRiskCount, predictions, profiles, sectionHealthCards, sections.length]);

  const aiStudentRecords = useMemo(() => {
    if (!aiTargetStudent?.id) return [];
    return records.filter((record) => String(record.student?.id || record.student) === String(aiTargetStudent.id));
  }, [aiTargetStudent?.id, records]);

  const aiStudentRemarks = useMemo(
    () => aiStudentRecords.map((record) => String(record.remarks || "").trim()).filter(Boolean).slice(-10),
    [aiStudentRecords]
  );

  const aiStudentAverages = useMemo(() => {
    if (!aiStudentRecords.length) {
      return { attendance: 0, marks: 0 };
    }
    return {
      attendance: aiStudentRecords.reduce((sum, record) => sum + Number(record.attendance_percentage || 0), 0) / aiStudentRecords.length,
      marks: aiStudentRecords.reduce((sum, record) => sum + Number(record.marks_obtained || 0), 0) / aiStudentRecords.length,
    };
  }, [aiStudentRecords]);

  const aiStudentData = useMemo(() => {
    if (!aiTargetStudent) return {};
    const attendance = aiStudentAverages.attendance || Number(aiTargetStudent.attendance_percentage || aiTargetStudent.attendance || 0);
    const rawMarksAverage = aiStudentAverages.marks || Number(aiTargetStudent.marks_average || 0);
    const marksAverage = rawMarksAverage > 0 ? rawMarksAverage : Number(aiTargetStudent.cgpa || 0) * 10;

    return {
      ...aiTargetStudent,
      student_id: aiTargetStudent.id,
      attendance_percentage: attendance,
      marks_average: marksAverage,
      internal_average: marksAverage,
      remarks: aiStudentRemarks,
    };
  }, [aiStudentAverages.attendance, aiStudentAverages.marks, aiStudentRemarks, aiTargetStudent]);

  const principalAiPayload = useMemo(() => {
    const allStudents = profiles.map((profile) => {
      const profileRecords = records.filter((record) => String(record.student?.id || record.student) === String(profile.id));
      const averageAttendance = profileRecords.length
        ? profileRecords.reduce((sum, record) => sum + Number(record.attendance_percentage || 0), 0) / profileRecords.length
        : Number(profile.attendance_percentage || profile.attendance || 0);
      const averageMarks = profileRecords.length
        ? profileRecords.reduce((sum, record) => sum + Number(record.marks_obtained || 0), 0) / profileRecords.length
        : Number(profile.marks_average || profile.cgpa || 0) * 10;
      const remarks = profileRecords.map((record) => String(record.remarks || "").trim()).filter(Boolean);
      const departmentName = profile.department?.name || profile.department_name || profile.department || "Unknown Department";
      const sectionName = profile.section?.name || profile.section_name || profile.section || "Unknown Section";
      const userFullName = [profile.user?.first_name, profile.user?.last_name].filter(Boolean).join(" ").trim();
      const userName = profile.user?.username || profile.username || "";
      const displayName = userFullName || userName || [profile.first_name, profile.last_name].filter(Boolean).join(" ").trim() || `Student ${profile.id}`;

      return {
        id: profile.id,
        name: displayName,
        full_name: displayName,
        student_name: displayName,
        username: userName,
        user: profile.user || null,
        department: departmentName,
        department_name: departmentName,
        department_code: profile.department?.code || profile.department_code || profile.department || "",
        section: sectionName,
        section_name: sectionName,
        section_code: profile.section?.name || profile.section_code || profile.section || "",
        attendance: Number(averageAttendance.toFixed(1)),
        marks: Number(averageMarks.toFixed(1)),
        cgpa: Number(profile.cgpa || 0),
        remarks,
        risk_level: predictions.find((prediction) => String(prediction.student_id || prediction.student || prediction.id) === String(profile.id))?.risk_level || "UNKNOWN",
        subjects: profileRecords.map((record) => ({
          subject: record.course_title || record.course?.title || record.course || `Record ${record.id}`,
          marks: Number(record.marks_obtained || 0),
          attendance: Number(record.attendance_percentage || 0),
        })),
      };
    });

    const subjectMap = new Map();
    records.forEach((record) => {
      const subjectName = [
        record.course_title,
        record.course?.title,
        record.course?.name,
        record.subject_name,
        record.subject,
      ].find((value) => String(value || '').trim());
      if (!subjectName) return;

      const key = String(subjectName).trim().toLowerCase();
      const current = subjectMap.get(key) || {
        name: String(subjectName).trim(),
        marks_total: 0,
        attendance_total: 0,
        count: 0,
      };

      current.marks_total += Number(record.marks_obtained || 0);
      current.attendance_total += Number(record.attendance_percentage || 0);
      current.count += 1;
      subjectMap.set(key, current);
    });

    const subjectBreakdown = Array.from(subjectMap.values())
      .map((item) => ({
        name: item.name,
        subject_name: item.name,
        marks: Number((item.marks_total / item.count).toFixed(1)),
        attendance: Number((item.attendance_total / item.count).toFixed(1)),
        student_count: item.count,
      }))
      .sort((a, b) => b.marks - a.marks);

    const allSections = sectionHealthCards.map((section) => ({
      id: section.id,
      name: section.name || section.section_name || section.label || `Section ${section.id}`,
      section_name: section.name || section.section_name || section.label || `Section ${section.id}`,
      department_code: section.department_code,
      department_name: departments.find((department) => String(department.code || "").toUpperCase() === String(section.department_code || "").toUpperCase())?.name || section.department_name || section.department || "Unknown Department",
      student_count: Number(section.student_count || 0),
      critical_count: Number(section.at_risk_count || 0),
      good_count: Math.max(Number(section.student_count || 0) - Number(section.at_risk_count || 0), 0),
      avg_cgpa: Number(section.avg_cgpa || 0),
      avg_attendance: Number(section.avg_attendance || 0),
      pass_rate: Number(section.pass_rate || 0),
    }));

    return {
      student_data: {
        all_students: allStudents,
        total_students: allStudents.length,
        subject_breakdown: subjectBreakdown,
        risk_counts: {
          critical: allStudents.filter((student) => String(student.risk_level).toUpperCase() === "HIGH" || String(student.risk_level).toUpperCase() === "CRITICAL").length,
          moderate: allStudents.filter((student) => String(student.risk_level).toUpperCase() === "MEDIUM").length,
          good: allStudents.filter((student) => String(student.risk_level).toUpperCase() === "LOW").length,
        },
      },
      section_data: {
        section_breakdown: allSections,
        all_sections: allSections,
        section_stats: sectionHealthCards,
      },
      department_data: principalDepartmentData,
    };
  }, [departments, predictions, principalDepartmentData, profiles, records, sectionHealthCards]);

  const facultyUsers = useMemo(() => users.filter((u) => u.role === "FACULTY"), [users]);
  const filteredFacultyUsers = useMemo(() => {
    const query = facultySearchTerm.trim().toLowerCase();
    if (!query) return facultyUsers;
    return facultyUsers.filter((u) => {
      const haystack = [
        u.username,
        u.first_name,
        u.last_name,
        u.employee_id,
        u.email,
        u.designation,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [facultyUsers, facultySearchTerm]);

  const renderSection = () => {
    if (currentSection === "add-faculty") {
      return (
        <div className="card">
          <h3>Add Faculty</h3>
          <form onSubmit={handleSubmitFaculty(onCreateFaculty)}>
            <div className="form-group"><label>Username</label><input className="input" {...registerFaculty("username", { required: true })} /></div>
            <div className="form-group"><label>First Name</label><input className="input" {...registerFaculty("first_name")} /></div>
            <div className="form-group"><label>Last Name</label><input className="input" {...registerFaculty("last_name")} /></div>
            <div className="form-group"><label>Employee ID</label><input className="input" {...registerFaculty("employee_id")} /></div>
            <div className="form-group">
              <label>Designation</label>
              <select {...registerFaculty("designation")}>
                <option value="">Select Designation</option>
                <option value="PROFESSOR">Professor</option>
                <option value="ASSISTANT_PROFESSOR">Assistant Professor</option>
                <option value="ASSOCIATE_PROFESSOR">Associate Professor</option>
                <option value="HOD">HOD</option>
                <option value="LAB_INCHARGE">Lab Incharge</option>
              </select>
            </div>
            <div className="form-group"><label>Qualification</label><input className="input" {...registerFaculty("qualification")} /></div>
            <div className="form-group"><label>Email</label><input className="input" type="email" {...registerFaculty("email")} /></div>
            <div className="form-group"><label>Password</label><input className="input" type="password" {...registerFaculty("password", { required: true })} /></div>
            <button className="btn btn-primary" type="submit">Create Faculty Login</button>
          </form>
          <hr />
          <div className="mb-1">
            <h4>Bulk Upload Faculties (CSV)</h4>
            <p className="muted">Upload a CSV with columns: username,first_name,last_name,email,employee_id,designation,qualification,department</p>
            <div style={{ display: "flex", gap: "0.6rem", alignItems: "center", marginTop: "0.5rem" }}>
              <input
                ref={facultyCsvInputRef}
                type="file"
                accept=".csv"
                id="facultyCsvInput"
                onChange={() => setFacultyUploadStatus("")}
              />
              <button type="button" className="btn btn-primary" onClick={async () => {
                const input = facultyCsvInputRef.current;
                if (!input || !input.files || input.files.length === 0) { setMessage('Please choose a CSV file to upload.'); return; }
                const file = input.files[0];
                // Client-side header validation
                try {
                  const text = await file.text();
                  const firstLine = text.split(/\r?\n/)[0] || "";
                  const headers = firstLine.split(',').map(h => h.trim().toLowerCase());
                  const expected = ['username','first_name','last_name','email','employee_id','designation','qualification','department'];
                  const missing = expected.filter(h => !headers.includes(h));
                  if (missing.length > 0) {
                    setMessage(`CSV missing required headers: ${missing.join(', ')}`);
                    return;
                  }
                  // show confirmation modal
                  setPendingUploadFile(file);
                  setConfirmUploadOpen(true);
                } catch (err) {
                  setMessage('Failed to read CSV file.');
                }
              }}>Upload</button>
              <a className="btn" href="/sample_faculty_upload.csv" download>Download sample CSV</a>
            </div>
            {facultyUploadStatus ? <p className="muted" style={{ marginTop: "0.6rem" }}>{facultyUploadStatus}</p> : null}
          </div>
          <h4>Existing Faculty</h4>
          <div className="form-group" style={{ maxWidth: 420 }}>
            <input
              className="input"
              placeholder="Search faculty by name, username, email..."
              value={facultySearchTerm}
              onChange={(e) => setFacultySearchTerm(e.target.value)}
            />
          </div>
          {facultyUsers.length === 0 ? (
            <p>No faculty found.</p>
          ) : (
            <>
              <Modal isOpen={confirmUploadOpen} onClose={() => setConfirmUploadOpen(false)} title="Confirm bulk upload" description={`Upload ${pendingUploadFile ? pendingUploadFile.name : ''}? This will create faculty accounts and set initial passwords to the provided employee IDs (if present).`} footer={(
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button className="btn" onClick={() => setConfirmUploadOpen(false)}>Cancel</button>
                  <button className="btn btn-primary" onClick={confirmAndUploadFaculty}>Confirm Upload</button>
                </div>
              )}>
                <p style={{ marginTop: 0 }}>Make sure you have the correct CSV format. A sample CSV is available for download.</p>
              </Modal>
              {filteredFacultyUsers.length === 0 ? (
                <p>No faculty matches your search.</p>
              ) : (
                <div
                  style={{
                    maxHeight: 280,
                    overflowY: "auto",
                    border: "1px solid #e5e7eb",
                    borderRadius: 12,
                    padding: "0.5rem 0.75rem",
                    background: "#fff",
                  }}
                >
                  <ul className="list-tight" style={{ margin: 0 }}>
                    {filteredFacultyUsers.map((u) => (
                      <li key={u.id} className="faculty-item">
                        {u.username} - {u.first_name} {u.last_name} <button className="btn btn-danger btn-sm" onClick={() => onDeleteFaculty(u.id)}>Delete</button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      );
    }

    if (currentSection === "add-courses") {
      return (
        <div className="grid">
          <div className="card span-6">
            <h3>Add Courses</h3>
            <form onSubmit={handleSubmitCourse(onCreateCourse)}>
              <div className="form-group"><label>Course Code</label><input className="input" {...registerCourse("code", { required: true })} /></div>
              <div className="form-group"><label>Title</label><input className="input" {...registerCourse("title", { required: true })} /></div>
              <div className="form-group"><label>Credits</label><input className="input" type="number" {...registerCourse("credits", { required: true })} /></div>
              <div className="form-group">
                <label>Assessment Type</label>
                <select {...registerCourse("assessment_type")}>
                  <option value="EXTERNAL">External</option>
                  <option value="INTERNAL">Internal</option>
                </select>
              </div>
              <div className="form-group">
                <label>Course Nature</label>
                <select {...registerCourse("course_nature")}>
                  <option value="THEORY">Theory</option>
                  <option value="LAB">Lab</option>
                </select>
              </div>
              <div className="form-group">
                <label>Course Category</label>
                <select {...registerCourse("course_category")}>
                  <option value="CORE">Core</option>
                  <option value="OPEN_ELECTIVE">Open Elective</option>
                  <option value="NON_CREDIT">Non-credit</option>
                </select>
              </div>
              <button className="btn btn-primary" type="submit">Create Course</button>
            </form>
          </div>
          <div className="card span-6">
            <h3>Course Catalog</h3>
            {courses.length === 0 ? <p>No courses found.</p> : (
              <ul className="list-tight">
                {courses.map((c) => (
                  <li key={c.id}>
                    {c.code} - {c.title} ({c.credits} credits) [{c.assessment_type} | {c.course_nature} | {c.course_category}]
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      );
    }

    if (currentSection === "add-department") {
      return (
        <div className="grid">
          <div className="card span-7">
            <h3>{editingDepartment ? "Edit Department" : "Add Department"}</h3>
            <form onSubmit={handleSubmitDept(onSaveDepartment)}>
              <div className="form-group"><label>Name</label><input className="input" {...registerDept("name", { required: true })} /></div>
              <div className="form-group"><label>Code</label><input className="input" {...registerDept("code", { required: true })} /></div>
              <div className="form-group">
                <label>HOD</label>
                <input 
                  type="text" 
                  className="input" 
                  placeholder="Search HOD..." 
                  value={hodSearchTerm} 
                  onChange={(e) => setHodSearchTerm(e.target.value)}
                  style={{ marginBottom: "0.5rem" }}
                />
                <select {...registerDept("hod")}>
                  <option value="">Select HOD</option>
                  {users
                    .filter((u) => u.role === "FACULTY" && (hodSearchTerm === "" || u.username.toLowerCase().includes(hodSearchTerm.toLowerCase()) || (u.first_name + " " + u.last_name).toLowerCase().includes(hodSearchTerm.toLowerCase())))
                    .map((u) => <option key={u.id} value={u.id}>{u.username} - {u.first_name} {u.last_name}</option>)}
                </select>
              </div>
              <button className="btn btn-primary" type="submit">{editingDepartment ? "Update Department" : "Create Department"}</button>
              {editingDepartment ? <button type="button" className="btn btn-secondary ml-1" onClick={() => { setEditingDepartment(null); resetDept(); setHodSearchTerm(""); }}>Cancel</button> : null}
            </form>
          </div>

          <div className="card span-5">
            <h3>Department Governance Snapshot</h3>
            <p><strong>Total Departments:</strong> {departments.length}</p>
            <p><strong>Departments Without HOD:</strong> {principalStats.departmentsWithoutHod}</p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th align="left">Code</th>
                    <th align="left">Department</th>
                    <th align="left">HOD</th>
                    <th align="left">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {departments.slice(0, 8).map((d) => (
                    <tr key={d.id}>
                      <td>{d.code}</td>
                      <td>{d.name}</td>
                      <td>{d.hod_name || "Not assigned"}</td>
                      <td>
                        <button className="btn btn-outline btn-sm" onClick={() => onEditDepartment(d)}>Edit</button>
                        <button className="btn btn-danger btn-sm ml-1" onClick={() => onDeleteDepartment(d.id)}>Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card mt-1">
              <h4>{sectionForm.id ? "Edit Section" : "Create Section"}</h4>
              <form onSubmit={(e) => { e.preventDefault(); const payload = { name: sectionForm.name, department: sectionForm.department }; onCreateSection(payload); }}>
                <div className="form-group">
                  <label>Department</label>
                  <select name="department" value={sectionForm.department} onChange={(e) => setSectionForm((s) => ({ ...s, department: e.target.value }))} required>
                    <option value="">Select department</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
                <div className="form-group"><label>Section Name</label><input name="name" className="input" value={sectionForm.name} onChange={(e) => setSectionForm((s) => ({ ...s, name: e.target.value }))} required /></div>
                <button className="btn btn-primary" type="submit">{sectionForm.id ? "Update Section" : "Create Section"}</button>
                {sectionForm.id ? <button type="button" className="btn btn-secondary ml-1" onClick={() => setSectionForm({ id: null, department: "", name: "" })}>Cancel</button> : null}
              </form>

              <h4 className="mt-1">Sections</h4>
              {sections.length === 0 ? <p>No sections found.</p> : (
                <ul className="list-tight">
                  {sections.map((s) => (
                    <li key={s.id}>{s.name} ({s.code || "-"}) - {s.department_name || "-"} <button className="btn btn-outline btn-sm" onClick={() => onEditSection(s)}>Edit</button> <button className="btn btn-danger btn-sm ml-1" onClick={() => onDeleteSection(s.id)}>Delete</button></li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (currentSection === "pending-approvals") {
      return (
        <>
          <div className="card mb-1">
            <h3>Faculty Login Change Requests</h3>
            {requests.length === 0 ? <p>No pending requests.</p> : requests.map((req) => (
              <div key={req.id} className="request-item">
                <p><strong>{req.requested_by_name}</strong> requested change for <strong>{req.target_user_name}</strong></p>
                <p>Note: {req.note || "-"}</p>
                <div className="action-row">
                  <button type="button" className="btn btn-primary" onClick={() => onReview(req.id, true)}>Approve</button>
                  <button type="button" className="btn" onClick={() => onReview(req.id, false)}>Reject</button>
                </div>
              </div>
            ))}
          </div>

          <div className="card">
            <h3>Student Profile Update Requests</h3>
            {studentChangeRequests.length === 0 ? <p>No pending student profile requests.</p> : studentChangeRequests.map((req) => (
              <div key={req.id} className="request-item">
                <p><strong>{req.requested_by_name}</strong> requested update for <strong>{req.student_roll}</strong></p>
                <p>Payload: {JSON.stringify(req.payload)}</p>
                <p>Note: {req.note || "-"}</p>
                <div className="action-row">
                  <button type="button" className="btn btn-primary" onClick={() => onReviewStudentRequest(req, true)}>Approve</button>
                  <button type="button" className="btn" onClick={() => onReviewStudentRequest(req, false)}>Reject</button>
                </div>
              </div>
            ))}
          </div>
        </>
      );
    }

    if (currentSection === "profile") {
      return <ProfileSection />;
    }

    return (
      <>
        <div className="grid mb-1 principal-kpi-grid">
          <div className="span-4">
            <div className={`card card-hover principal-kpi principal-kpi-${principalKpiTone.highRisk}`}>
              <p className="principal-kpi-label">High-Risk Students</p>
              <h2>{highRiskCount}</h2>
              <small>{principalStats.highRiskRate}% of total students need immediate intervention</small>
            </div>
          </div>
          <div className="span-4">
            <div className={`card card-hover principal-kpi principal-kpi-${principalKpiTone.facultyStrength}`}>
              <p className="principal-kpi-label">Faculty Strength</p>
              <h2>{principalStats.facultyCount}</h2>
              <small>Active faculty accounts across all departments</small>
            </div>
          </div>
          <div className="span-4">
            <div className={`card card-hover principal-kpi principal-kpi-${principalKpiTone.attendance}`}>
              <p className="principal-kpi-label">Avg Attendance</p>
              <h2>{principalStats.avgAttendance}%</h2>
              <small>Overall attendance trend from recorded subjects</small>
            </div>
          </div>
        </div>

        <div className="mb-1">
          <AIInsights
            role="principal"
            semester={1}
            studentData={principalAiPayload.student_data}
            sectionData={principalAiPayload.section_data}
            departmentData={principalAiPayload.department_data}
            title="AI Analysis"
            autoLoad={Boolean(profiles.length || departments.length || sections.length || records.length)}
          />
        </div>

        <div className="card mb-1 principal-overview">
          <h3>System Analytics Overview</h3>
          <div className="principal-overview-grid">
            <div>
              <p><strong>Students:</strong> {profiles.length}</p>
              <p><strong>Departments:</strong> {departments.length}</p>
              <p><strong>Sections:</strong> {sections.length}</p>
              <p><strong>Subjects:</strong> {courses.length}</p>
            </div>
            <div>
              <p><strong>High Risk:</strong> {predictions.filter((p) => p.risk_level === "HIGH").length}</p>
              <p><strong>High Risk:</strong> {predictions.filter((p) => {
                const risk = String(p?.risk_level || "").trim().toUpperCase();
                return risk === "HIGH" || risk === "CRITICAL";
              }).length}</p>
              <p><strong>Medium Risk:</strong> {predictions.filter((p) => String(p?.risk_level || "").trim().toUpperCase() === "MEDIUM").length}</p>
              <p><strong>Low Risk:</strong> {predictions.filter((p) => String(p?.risk_level || "").trim().toUpperCase() === "LOW").length}</p>
              <p><strong>Departments Without HOD:</strong> {principalStats.departmentsWithoutHod}</p>
            </div>
          </div>
        </div>

        {sectionHealthCards.length ? (
          <div className="card mb-1">
            <h3>Section Health</h3>
            <div style={{ display: "grid", gap: "0.85rem" }}>
              {sectionHealthCards.slice(0, 6).map((section) => (
                <div key={section.id} style={{ border: "1px solid #e5ebf5", borderRadius: "14px", padding: "0.95rem 1rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap", alignItems: "center" }}>
                    <div>
                      <div style={{ fontWeight: 800 }}>{section.department_code} - {section.name}</div>
                      <div style={{ color: "#64748b", fontSize: "0.9rem", marginTop: "0.2rem" }}>{section.student_count} students</div>
                    </div>
                    <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                      <span className="btn" style={{ pointerEvents: "none" }}>Avg CGPA: {Number(section.avg_cgpa || 0).toFixed(2)}</span>
                      <span className="btn" style={{ pointerEvents: "none" }}>Attendance: {Number(section.avg_attendance || 0).toFixed(1)}%</span>
                      <span className="btn" style={{ pointerEvents: "none" }}>Pass: {Number(section.pass_rate || 0).toFixed(1)}%</span>
                      <span className="btn" style={{ pointerEvents: "none" }}>At risk: {section.at_risk_count || 0}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {attentionAreas.length ? (
          <div className="card mb-1">
            <h3>AI Attention Areas</h3>
            <div style={{ display: "grid", gap: "0.65rem" }}>
              {attentionAreas.slice(0, 5).map((subject) => (
                <div key={subject.course} style={{ display: "flex", justifyContent: "space-between", gap: "1rem", alignItems: "center", borderBottom: "1px solid #eef2f7", paddingBottom: "0.55rem" }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{subject.course}</div>
                    <div style={{ color: "#64748b", fontSize: "0.9rem" }}>{subject.students} record(s) analyzed</div>
                  </div>
                  <div style={{ color: "#b45309", fontWeight: 700 }}>Avg marks {Number(subject.avg_marks || 0).toFixed(2)}</div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

      </>
    );
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <h2>Dashboard</h2>
      {message && <AlertMessage type="info" text={message} />}
      {renderSection()}
    </motion.div>
  );
}
