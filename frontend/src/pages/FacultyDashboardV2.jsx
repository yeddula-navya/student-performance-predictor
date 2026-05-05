import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useForm } from "react-hook-form";
import { useLocation } from "react-router-dom";
import AlertMessage from "../components/AlertMessage";
import Card from "../components/Card";
import DashboardCard from "../components/DashboardCard";
import FormField from "../components/FormField";
import Modal from "../components/Modal";
import SectionGrid from "../components/SectionGrid";
import Table from "../components/Table";
import ProfileSection from "../components/ProfileSection";
import AIInsights from "../components/AIInsights";
import { studentService } from "../services/studentService";
import { userService } from "../services/userService";
import { analyticsService } from "../services/analyticsService";
import { analyzePerformance, calculateCgpa, calculateSgpa, getGradeInfo } from "../utils/academicUtils";
import {
  buildCourseCsv,
  buildCoursePayload,
  buildPerformanceReport,
  buildSectionSummary,
  createSampleCourses,
  downloadTextFile,
  getDepartmentShortcut,
  getSectionLabel,
  getStudentName,
  groupProfilesBySection,
  normalizeApiList,
  parseCourseUploadRows,
} from "../utils/facultyDashboardUtils";

const getTodayISODate = () => new Date().toISOString().slice(0, 10);

const createEmptyMarksRow = ({ semester = 1, courseId = "", examDate = "" } = {}) => ({
  id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
  courseId,
  internal_marks: "",
  external_marks: "",
  marks_obtained: 0,
  max_marks: 100,
  attendance_percentage: "",
  remarks: "",
  semester,
  exam_date: examDate || getTodayISODate(),
  is_absent: false,
});

const createEmptyStudentForm = (student) => ({
  first_name: student?.user?.first_name || "",
  last_name: student?.user?.last_name || "",
  enrollment_no: student?.enrollment_no || "",
  email: student?.user?.email || "",
  semester: student?.semester || 1,
  section: String(student?.section?.id || student?.section || ""),
  age: student?.age || "",
  gender: student?.gender || "",
  date_of_birth: student?.date_of_birth || "",
  address: student?.address || "",
  father_name: student?.father_name || "",
  mother_name: student?.mother_name || "",
  mobile_number: student?.mobile_number || "",
  parent_mobile_number: student?.parent_mobile_number || "",
  admission_type: student?.admission_type || "COUNSELLING",
});

const formatTime = (value) => {
  if (!value) return "Not synced yet";
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  }).format(value);
};

const getCourseLabel = (course) => {
  if (!course) return "Unknown course";
  return `${course.code || ""}${course.code ? " - " : ""}${course.title || course.name || "Untitled course"}`;
};

const getStudentSectionKey = (profile) => String(profile?.section?.id || profile?.section || "");

const normalizeCourseList = (payload) => normalizeApiList(payload);

export default function FacultyDashboard() {
  const location = useLocation();
  const currentSection = new URLSearchParams(location.search).get("section") || "dashboard";
  const navigate = useNavigate();

  const [profiles, setProfiles] = useState([]);
  const [sections, setSections] = useState([]);
  const [courses, setCourses] = useState([]);
  const [loginRequests, setLoginRequests] = useState([]);
  const [changeRequests, setChangeRequests] = useState([]);
  const [message, setMessage] = useState("");
  const [courseMessage, setCourseMessage] = useState("");
  const [dashboardAnalytics, setDashboardAnalytics] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [manageSection, setManageSection] = useState("");
  const [progressSection, setProgressSection] = useState("");
  const [studentSearchDraft, setStudentSearchDraft] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const [bulkStudentFile, setBulkStudentFile] = useState(null);
  const [isUploadingBulk, setIsUploadingBulk] = useState(false);
  const [selectedStudentsForPublish, setSelectedStudentsForPublish] = useState([]);
  const [isPublishingResults, setIsPublishingResults] = useState(false);
  const [viewStudent, setViewStudent] = useState(null);
  const [viewStudentForm, setViewStudentForm] = useState(null);
  const [viewStudentErrors, setViewStudentErrors] = useState({});
  const [progressStudent, setProgressStudent] = useState(null);
  const [progressRecords, setProgressRecords] = useState([]);
  const [progressSummary, setProgressSummary] = useState(null);
  const [progressEditMode, setProgressEditMode] = useState(false);
  const [progressDraftRecords, setProgressDraftRecords] = useState([]);
  const [marksStudent, setMarksStudent] = useState(null);
  const [marksRows, setMarksRows] = useState([]);
  const [marksReport, setMarksReport] = useState(null);
  const [isSavingRecords, setIsSavingRecords] = useState(false);
  const [courseUploadFile, setCourseUploadFile] = useState(null);
  const [isUploadingCourses, setIsUploadingCourses] = useState(false);
  const [bulkStudentFileName, setBulkStudentFileName] = useState("");
  const bulkStudentFileInputRef = useRef(null);

  const {
    register: registerStudent,
    handleSubmit: handleSubmitStudent,
    reset: resetStudent,
    formState: { isSubmitting: isAddingStudent },
  } = useForm();
  const {
    register: registerCourse,
    handleSubmit: handleSubmitCourse,
    reset: resetCourse,
    formState: { isSubmitting: isAddingCourse },
  } = useForm();
  const {
    register: registerChange,
    handleSubmit: handleSubmitChange,
    reset: resetChange,
    formState: { isSubmitting: isRequestingChange },
  } = useForm();
  const {
    register: registerLogin,
    handleSubmit: handleSubmitLogin,
    reset: resetLogin,
    formState: { isSubmitting: isRequestingLogin },
  } = useForm();

  const loadData = async (showLoader = false) => {
    if (showLoader) setIsRefreshing(true);
    try {
      const [profilesRes, sectionsRes, coursesRes, loginReqRes, changeReqRes, analyticsRes] = await Promise.all([
        studentService.getProfiles(),
        studentService.getSections(),
        studentService.getCourses(),
        userService.listLoginChangeRequests(),
        studentService.listStudentProfileChangeRequests(),
        analyticsService.getFacultyDashboard().catch(() => null),
      ]);

      setProfiles(normalizeApiList(profilesRes));
      setSections(normalizeApiList(sectionsRes));
      setCourses(normalizeCourseList(coursesRes));
      setLoginRequests(normalizeApiList(loginReqRes));
      setChangeRequests(normalizeApiList(changeReqRes));
      setDashboardAnalytics(analyticsRes);
      setLastSyncedAt(new Date());
      setMessage("");
    } catch (error) {
      setMessage(error?.response?.data?.detail || "Unable to load faculty data.");
    } finally {
      if (showLoader) setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Live sync removed per faculty preference (disabled automatic polling)

  const sectionGroups = useMemo(() => groupProfilesBySection(profiles, sections), [profiles, sections]);
  const sectionSummary = useMemo(() => buildSectionSummary(sectionGroups), [sectionGroups]);
  const coursesById = useMemo(() => new Map(courses.map((course) => [String(course.id), course])), [courses]);
  const assignedCoursesBySection = useMemo(() => {
    const map = new Map();
    sections.forEach((section) => {
      const normalizedAssignments = Array.isArray(section.assigned_courses)
        ? section.assigned_courses.map((entry) => ({
            course: entry?.course || entry,
            semester: Number(entry?.semester || entry?.assigned_semester || 1),
          }))
        : [];
      map.set(String(section.id), normalizedAssignments);
    });
    return map;
  }, [sections]);
  const coursesByType = useMemo(() => {
    return {
      theory: courses.filter((course) => course.course_nature === "THEORY" && course.course_category === "CORE"),
      labs: courses.filter((course) => course.course_nature === "LAB"),
      openElectives: courses.filter((course) => course.course_category === "OPEN_ELECTIVE"),
      nonCredit: courses.filter((course) => course.credit_mode === "NON_CREDIT"),
    };
  }, [courses]);
  const manageGroup = useMemo(
    () => sectionGroups.find((group) => group.key === manageSection) || null,
    [sectionGroups, manageSection]
  );
  const progressGroup = useMemo(
    () => sectionGroups.find((group) => group.key === progressSection) || null,
    [sectionGroups, progressSection]
  );

  const filteredStudents = useMemo(() => {
    const source = manageGroup?.students || [];
    const term = studentSearch.trim().toLowerCase();
    if (!term) return source;
    return source.filter((profile) => {
      const fullName = getStudentName(profile).toLowerCase();
      const rollNumber = String(profile.enrollment_no || "").toLowerCase();
      return fullName.includes(term) || rollNumber.includes(term);
    });
  }, [manageGroup, studentSearch]);

  const dashboardStats = [
    { label: "Total Sections", value: dashboardAnalytics?.total_sections ?? sectionSummary.totalSections },
    { label: "Total Students", value: dashboardAnalytics?.total_students ?? sectionSummary.totalStudents },
    { label: "Avg CGPA", value: dashboardAnalytics?.average_cgpa ?? (profiles.length ? (profiles.reduce((sum, p) => sum + Number(p.cgpa || 0), 0) / profiles.length).toFixed(2) : "0.00") },
    { label: "At Risk", value: dashboardAnalytics?.at_risk_students?.length ?? 0 },
  ];

  const aiTargetStudent = useMemo(() => {
    if (progressStudent?.id) {
      return progressStudent;
    }
    const candidate = dashboardAnalytics?.at_risk_students?.[0];
    const candidateId = candidate?.id || candidate?.student_id || candidate;
    if (candidateId != null) {
      const matchedProfile = profiles.find((profile) => String(profile.id) === String(candidateId));
      if (matchedProfile) return matchedProfile;
    }
    return profiles[0] || null;
  }, [dashboardAnalytics, profiles, progressStudent]);

  const facultySectionData = useMemo(() => {
    const sectionBreakdown = sectionGroups.map((group) => {
      const sectionStats = (dashboardAnalytics?.section_stats || []).find(
        (item) => String(item.id) === String(group.sectionId)
      );
      return {
        section_id: group.sectionId,
        section_name: group.sectionName,
        department_name: group.departmentName,
        student_count: group.students.length,
        avg_cgpa: Number(sectionStats?.avg_cgpa || 0),
        avg_attendance: Number(sectionStats?.avg_attendance || 0),
        at_risk_count: Number(sectionStats?.at_risk_count || 0),
      };
    });

    const studentBreakdown = profiles.slice(0, 120).map((student) => ({
      id: student.id,
      name: getStudentName(student),
      full_name: getStudentName(student),
      student_name: getStudentName(student),
      username: student.user?.username || student.username || "",
      enrollment_no: student.enrollment_no,
      semester: student.semester,
      section: student.section_name || student.section?.name || "-",
      section_name: student.section_name || student.section?.name || "-",
      department: student.department_name || student.department?.name || "-",
      department_name: student.department_name || student.department?.name || "-",
      cgpa: Number(student.cgpa || 0),
      attendance_percentage: Number(student.attendance_percentage || student.attendance || 0),
      remarks: [],
      subjects: [],
    }));

    const studentRows = profiles.map((student) => {
      const profileRecords = progressStudent?.id && String(progressStudent.id) === String(student.id)
        ? progressRecords
        : [];
      const attendanceAverage = profileRecords.length
        ? profileRecords.reduce((sum, row) => sum + Number(row.attendance_percentage || 0), 0) / profileRecords.length
        : Number(student.attendance_percentage || student.attendance || 0);
      const marksAverage = profileRecords.length
        ? profileRecords.reduce((sum, row) => sum + Number(row.marks_obtained || 0), 0) / profileRecords.length
        : Number(student.cgpa || 0) * 10;
      return {
        id: student.id,
        name: getStudentName(student),
        full_name: getStudentName(student),
        student_name: getStudentName(student),
        username: student.user?.username || student.username || "",
        enrollment_no: student.enrollment_no,
        semester: student.semester,
        section: student.section_name || student.section?.name || "-",
        section_name: student.section_name || student.section?.name || "-",
        department: student.department_name || student.department?.name || "-",
        department_name: student.department_name || student.department?.name || "-",
        attendance: Number(attendanceAverage.toFixed(1)),
        marks: Number(marksAverage.toFixed(1)),
        cgpa: Number(student.cgpa || 0),
        remarks: profileRecords.map((row) => String(row.remarks || "").trim()).filter(Boolean).slice(-12),
        subjects: profileRecords.map((row) => ({
          subject: row.course?.title || row.course_title || row.course || `Record ${row.id}`,
          marks: Number(row.marks_obtained || 0),
          attendance: Number(row.attendance_percentage || 0),
        })),
      };
    });

    const topStudents = [...studentRows]
      .sort((left, right) => right.cgpa - left.cgpa || right.attendance_percentage - left.attendance_percentage)
      .slice(0, 8)
      .map((student) => ({
        id: student.id,
        name: student.name,
        full_name: student.full_name,
        student_name: student.student_name,
        marks: student.marks,
        attendance: student.attendance_percentage,
        cgpa: student.cgpa,
        section: student.section_name,
        department: student.department_name,
      }));

    const weakStudents = [...studentRows]
      .sort((left, right) => left.cgpa - right.cgpa || left.attendance_percentage - right.attendance_percentage)
      .slice(0, 8)
      .map((student) => ({
        id: student.id,
        name: student.name,
        full_name: student.full_name,
        student_name: student.student_name,
        marks: student.marks,
        attendance: student.attendance_percentage,
        cgpa: student.cgpa,
        section: student.section_name,
        department: student.department_name,
      }));

// Aggregate all subject performance across all students for faculty analysis
    const allSubjects = [];
    profiles.forEach((student) => {
      const studentRecords = progressStudent?.id && String(progressStudent.id) === String(student.id)
        ? progressRecords
        : [];
      studentRecords.forEach((record) => {
        if (record.course?.title || record.course_title || record.course) {
          const subjectName = record.course?.title || record.course_title || record.course;
          const existing = allSubjects.find((s) => s.subject === subjectName);
          if (existing) {
            existing.total_marks += Number(record.marks_obtained || 0);
            existing.total_attendance += Number(record.attendance_percentage || 0);
            existing.count += 1;
          } else {
            allSubjects.push({
              subject: subjectName,
              total_marks: Number(record.marks_obtained || 0),
              total_attendance: Number(record.attendance_percentage || 0),
              count: 1,
            });
          }
        }
      });
    });

    const subjectBreakdown = allSubjects
      .filter((s) => s.count > 0)
      .map((s) => ({
        name: s.subject,
        marks: Number((s.total_marks / s.count).toFixed(2)),
        attendance: Number((s.total_attendance / s.count).toFixed(2)),
        student_count: s.count,
      }))
      .sort((a, b) => b.marks - a.marks);

     return {
       section_breakdown: sectionBreakdown,
       student_breakdown: studentBreakdown,
       students: studentRows,
       top_students: topStudents,
       weak_students: weakStudents,
       subject_breakdown: subjectBreakdown,
       weak_subjects: dashboardAnalytics?.weak_subjects || [],
       at_risk_students: weakStudents,
       total_sections: sectionSummary.totalSections,
       total_students: sectionSummary.totalStudents,
     };
   }, [dashboardAnalytics, progressRecords, progressStudent?.id, profiles, sectionGroups, sectionSummary.totalSections, sectionSummary.totalStudents]);

  // Build faculty department data aggregated from all sections in the faculty's department
  const facultyDepartmentData = useMemo(() => {
    const allStudentsInDept = profiles;
    const departmentName = allStudentsInDept[0]?.department_name || allStudentsInDept[0]?.department?.name || "Unknown Department";
    const totalAttendance = allStudentsInDept.length ? allStudentsInDept.reduce((sum, s) => sum + Number(s.attendance_percentage || s.attendance || 0), 0) / allStudentsInDept.length : 0;
    const totalCgpa = allStudentsInDept.length ? allStudentsInDept.reduce((sum, s) => sum + Number(s.cgpa || 0), 0) / allStudentsInDept.length : 0;
    const atRiskCount = allStudentsInDept.filter((s) => Number(s.cgpa || 0) < 7 || Number(s.attendance_percentage || s.attendance || 0) < 75).length;

    return {
      id: allStudentsInDept[0]?.department_id || allStudentsInDept[0]?.department?.id || 1,
      name: departmentName,
      department_name: departmentName,
      students: allStudentsInDept.slice(0, 50),
      all_students: allStudentsInDept.slice(0, 120),
      student_count: allStudentsInDept.length,
      avg_attendance: Number(totalAttendance.toFixed(2)),
      avg_cgpa: Number(totalCgpa.toFixed(2)),
      at_risk_count: atRiskCount,
      pass_rate: ((allStudentsInDept.length - atRiskCount) / allStudentsInDept.length * 100) || 0,
    };
  }, [profiles]);

  const focusedProgressRecords = useMemo(() => {
    if (!aiTargetStudent?.id || !progressStudent?.id) {
      return [];
    }
    return String(aiTargetStudent.id) === String(progressStudent.id) ? progressRecords : [];
  }, [aiTargetStudent?.id, progressRecords, progressStudent?.id]);

  const aiStudentData = useMemo(() => {
    if (!aiTargetStudent) return {};
    const attendanceFromRecords = focusedProgressRecords.length
      ? focusedProgressRecords.reduce((sum, row) => sum + Number(row.attendance_percentage || 0), 0) / focusedProgressRecords.length
      : 0;
    const marksFromRecords = focusedProgressRecords.length
      ? focusedProgressRecords.reduce((sum, row) => sum + Number(row.marks_obtained || 0), 0) / focusedProgressRecords.length
      : 0;
    const attendance = attendanceFromRecords || Number(aiTargetStudent.attendance_percentage || aiTargetStudent.attendance || 0);
    const rawMarksAverage = marksFromRecords || Number(aiTargetStudent.marks_average || 0);
    const marksAverage = rawMarksAverage > 0 ? rawMarksAverage : Number(aiTargetStudent.cgpa || 0) * 10;
    const remarks = focusedProgressRecords
      .map((row) => String(row.remarks || "").trim())
      .filter(Boolean)
      .slice(-12);
    const weakSubjects = focusedProgressRecords
      .filter((row) => Number(row.marks_obtained || 0) < 50 || Number(row.attendance_percentage || 0) < 75)
      .map((row) => row.course?.title || row.course_title || row.course)
      .filter(Boolean);
    const strongSubjects = focusedProgressRecords
      .filter((row) => Number(row.marks_obtained || 0) >= 75 && Number(row.attendance_percentage || 0) >= 85)
      .map((row) => row.course?.title || row.course_title || row.course)
      .filter(Boolean);

    return {
      ...aiTargetStudent,
      name: getStudentName(aiTargetStudent),
      full_name: getStudentName(aiTargetStudent),
      student_name: getStudentName(aiTargetStudent),
      student_id: aiTargetStudent.id,
      department: aiTargetStudent.department_name || aiTargetStudent.department?.name || "Unknown Department",
      department_name: aiTargetStudent.department_name || aiTargetStudent.department?.name || "Unknown Department",
      section: aiTargetStudent.section_name || aiTargetStudent.section?.name || "Unknown Section",
      section_name: aiTargetStudent.section_name || aiTargetStudent.section?.name || "Unknown Section",
      attendance_percentage: attendance,
      marks_average: marksAverage,
      internal_average: marksAverage,
      remarks,
      weak_subjects: [...new Set(weakSubjects)].slice(0, 8),
      strong_subjects: [...new Set(strongSubjects)].slice(0, 8),
      subjects: focusedProgressRecords.map((row) => ({
        subject: row.course?.title || row.course_title || row.course || `Record ${row.id}`,
        marks: Number(row.marks_obtained || 0),
        attendance: Number(row.attendance_percentage || 0),
      })),
    };
  }, [aiTargetStudent, focusedProgressRecords]);

  const onAddStudent = async (payload) => {
    try {
      setMessage("");
      await studentService.createStudentWithLogin({
        username: payload.username || payload.enrollment_no,
        first_name: payload.first_name,
        last_name: payload.last_name,
        email: payload.email,
        enrollment_no: payload.enrollment_no,
        section: payload.section,
        semester: Number(payload.semester || 1),
        age: payload.age ? Number(payload.age) : null,
        gender: payload.gender || "",
        date_of_birth: payload.date_of_birth || null,
        address: payload.address || "",
        father_name: payload.father_name || "",
        mother_name: payload.mother_name || "",
        mobile_number: payload.mobile_number || "",
        parent_mobile_number: payload.parent_mobile_number || "",
        admission_type: payload.admission_type,
      });
      setMessage("Student added successfully.");
      resetStudent();
      await loadData();
    } catch (error) {
      setMessage(error?.response?.data?.detail || "Failed to add student.");
    }
  };

  const onBulkUploadStudents = async () => {
    const selectedFile = bulkStudentFileInputRef.current?.files?.[0] || bulkStudentFile;
    if (!selectedFile) {
      setMessage("Please choose a CSV file to upload.");
      return;
    }

    try {
      setMessage("");
      setIsUploadingBulk(true);
      const formData = new FormData();
      formData.append("file", selectedFile);
      const result = await studentService.bulkUploadStudents(formData);
      const created = Number(result?.created || 0);
      const errorCount = Array.isArray(result?.errors) ? result.errors.length : 0;
      setMessage(`Bulk upload complete. Created: ${created}, Errors: ${errorCount}`);
      setBulkStudentFile(null);
      setBulkStudentFileName("");
      if (bulkStudentFileInputRef.current) {
        bulkStudentFileInputRef.current.value = "";
      }
      await loadData();
    } catch (error) {
      setMessage(error?.response?.data?.detail || "Failed to upload CSV file.");
    } finally {
      setIsUploadingBulk(false);
    }
  };

  const onAddCourse = async (payload) => {
    try {
      setCourseMessage("");
      const coursePayload = buildCoursePayload(payload);
      await studentService.createCourse(coursePayload);
      setCourseMessage("Course added successfully.");
      resetCourse();
      const coursesRes = await studentService.getCourses();
      setCourses(normalizeCourseList(coursesRes));
    } catch (error) {
      setCourseMessage(error?.response?.data?.detail || "Failed to add course.");
    }
  };

  const onBulkUploadCourses = async () => {
    if (!courseUploadFile) {
      setCourseMessage("Please choose a CSV file.");
      return;
    }

    try {
      setIsUploadingCourses(true);
      setCourseMessage("");
      const text = await courseUploadFile.text();
      const rows = parseCourseUploadRows(text);
      const payloads = rows.map(buildCoursePayload);

      if (!payloads.length) {
        setCourseMessage("No valid course rows found in the CSV.");
        return;
      }

      try {
        await studentService.bulkUploadCourses({ courses: payloads });
      } catch {
        await Promise.all(payloads.map((course) => studentService.createCourse(course)));
      }

      setCourseMessage(`Uploaded ${payloads.length} courses successfully.`);
      setCourseUploadFile(null);
      const coursesRes = await studentService.getCourses();
      setCourses(normalizeCourseList(coursesRes));
    } catch (error) {
      setCourseMessage(error?.response?.data?.detail || "Failed to upload course CSV.");
    } finally {
      setIsUploadingCourses(false);
    }
  };

  const onAssignCourses = async (sectionId, courseIds, policy = null) => {
    try {
      setCourseMessage("");
      if (policy) {
        await studentService.setSectionCoursePolicy(sectionId, policy);
      }
      const payload = { course_ids: courseIds };
      if (policy && policy.semester) payload.semester = policy.semester;
      await studentService.assignCoursesToSection(sectionId, payload);
      setCourseMessage("Courses assigned to section.");
      const sectionsRes = await studentService.getSections();
      setSections(normalizeApiList(sectionsRes));
    } catch (error) {
      setCourseMessage(error?.response?.data?.detail || "Unable to assign courses.");
    }
  };

  const onAssignElectives = async (sectionId, courseIds, policy = null) => {
    try {
      setCourseMessage("");
      if (policy) {
        await studentService.setSectionCoursePolicy(sectionId, policy);
      }
      const payload = { course_ids: courseIds, max_selection: 2 };
      if (policy && policy.semester) payload.semester = policy.semester;
      await studentService.assignOpenElectives(sectionId, payload);
      setCourseMessage("Open electives configured.");
      const sectionsRes = await studentService.getSections();
      setSections(normalizeApiList(sectionsRes));
    } catch (error) {
      setCourseMessage(error?.response?.data?.detail || "Unable to assign open electives.");
    }
  };

  const onRequestProfileChange = async (payload) => {
    try {
      setMessage("");
      const requestPayload = {
        payload: {
          semester: payload.semester ? Number(payload.semester) : undefined,
          cgpa: payload.cgpa ? Number(payload.cgpa) : undefined,
          department: payload.department || undefined,
          section: payload.section || undefined,
        },
        note: payload.note || "",
      };

      Object.keys(requestPayload.payload).forEach((key) => {
        if (requestPayload.payload[key] === undefined) delete requestPayload.payload[key];
      });

      await studentService.requestStudentProfileUpdate(payload.student_id, requestPayload);
      setMessage("Student profile change request sent.");
      resetChange();
      const changeReqRes = await studentService.listStudentProfileChangeRequests();
      setChangeRequests(normalizeApiList(changeReqRes));
    } catch (error) {
      setMessage(error?.response?.data?.detail || "Failed to request profile change.");
    }
  };

  const onRequestLoginChange = async (payload) => {
    try {
      setMessage("");
      await userService.requestLoginChange(payload);
      setMessage("Login change request sent.");
      resetLogin();
      const loginReqRes = await userService.listLoginChangeRequests();
      setLoginRequests(normalizeApiList(loginReqRes));
    } catch (error) {
      setMessage(error?.response?.data?.detail || "Failed to request login change.");
    }
  };

  const onDeleteStudent = async (studentId) => {
    try {
      setMessage("");
      await studentService.deleteProfile(studentId);
      setMessage("Student removed successfully.");
      await loadData();
    } catch (error) {
      setMessage(error?.response?.data?.detail || "Failed to delete student.");
    }
  };

  const onPublishResults = async (studentIds = selectedStudentsForPublish) => {
    const targetIds = Array.isArray(studentIds) ? studentIds : [];

    if (targetIds.length === 0) {
      setMessage("Please select at least one student.");
      return;
    }

    try {
      setIsPublishingResults(true);
      setMessage("");
      const response = await studentService.publishResults(targetIds);
      if (Number(response?.published_count || 0) === 0) {
        setMessage("No unpublished results were found for the selected student(s).");
      } else {
        setMessage(`Success! ${response.published_count} result(s) published for ${response.student_count} student(s).`);
      }
      setSelectedStudentsForPublish([]);
      await loadData();
    } catch (error) {
      setMessage(error?.response?.data?.detail || "Failed to publish results.");
    } finally {
      setIsPublishingResults(false);
    }
  };

  const openViewStudent = (student) => {
    setViewStudent(student);
    setViewStudentForm(createEmptyStudentForm(student));
    setViewStudentErrors({});
  };

  const closeViewStudent = () => {
    setViewStudent(null);
    setViewStudentForm(null);
    setViewStudentErrors({});
  };

  const saveViewedStudent = async () => {
    if (!viewStudent || !viewStudentForm) return;

    const nextErrors = {};
    if (!String(viewStudentForm.first_name || "").trim()) nextErrors.first_name = "First name is required.";
    if (!String(viewStudentForm.last_name || "").trim()) nextErrors.last_name = "Last name is required.";
    if (!String(viewStudentForm.enrollment_no || "").trim()) nextErrors.enrollment_no = "Roll number is required.";
    if (!String(viewStudentForm.email || "").trim()) nextErrors.email = "Email is required.";
    if (!String(viewStudentForm.section || "").trim()) nextErrors.section = "Section is required.";

    setViewStudentErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    try {
      setMessage("");
      await studentService.updateProfile(viewStudent.id, {
        first_name: viewStudentForm.first_name,
        last_name: viewStudentForm.last_name,
        enrollment_no: viewStudentForm.enrollment_no,
        email: viewStudentForm.email,
        semester: Number(viewStudentForm.semester || 1),
        section: viewStudentForm.section,
        age: viewStudentForm.age ? Number(viewStudentForm.age) : null,
        gender: viewStudentForm.gender || "",
        date_of_birth: viewStudentForm.date_of_birth || null,
        address: viewStudentForm.address || "",
        father_name: viewStudentForm.father_name || "",
        mother_name: viewStudentForm.mother_name || "",
        mobile_number: viewStudentForm.mobile_number || "",
        parent_mobile_number: viewStudentForm.parent_mobile_number || "",
        admission_type: viewStudentForm.admission_type,
      });
      setMessage("Student updated successfully.");
      closeViewStudent();
      await loadData();
    } catch (error) {
      setMessage(error?.response?.data?.detail || "Failed to update student.");
    }
  };

  const openProgress = async (student) => {
    try {
      setProgressStudent(student);
      setProgressEditMode(false);
      const [recordsRes, summaryRes] = await Promise.all([
        studentService.getAcademicRecords({ student: student.id }),
        studentService.getProfileSummary(student.id),
      ]);
      const records = normalizeApiList(recordsRes);
      const sectionKey = String(student?.section?.id || student?.section || "");
      const assigned = assignedCoursesBySection.get(sectionKey) || [];
      const existingKeys = new Set(
        records.map((record) => {
          const courseId = String(record.course?.id || record.course || "");
          const sem = Number(record.semester || student?.semester || 1) || 1;
          return `${courseId}::${sem}`;
        })
      );
      const missingRows = assigned
        .filter((entry) => entry?.course?.id)
        .filter((entry) => {
          const sem = Number(entry.semester || student?.semester || 1) || 1;
          const key = `${String(entry.course.id)}::${sem}`;
          return !existingKeys.has(key);
        })
        .map((entry) => {
          const sem = Number(entry.semester || student?.semester || 1) || 1;
          return {
            id: `missing-${student.id}-${entry.course.id}-${sem}`,
            student: student.id,
            course: entry.course,
            marks_obtained: 0,
            max_marks: 100,
            internal_marks: 0,
            external_marks: 0,
            attendance_percentage: 0,
            is_absent: false,
            grade: "",
            grade_point: 0,
            is_failed: false,
            remarks: "",
            semester: sem,
            exam_date: getTodayISODate(),
            __isMissingRecord: true,
          };
        });

      const mergedRecords = [...records, ...missingRows].sort((left, right) => {
        const semDiff = Number(left.semester || 0) - Number(right.semester || 0);
        if (semDiff !== 0) return semDiff;
        return String(left.course?.code || left.course?.course_id || "").localeCompare(
          String(right.course?.code || right.course?.course_id || "")
        );
      });

      setProgressRecords(mergedRecords);
      setProgressDraftRecords(mergedRecords.map((record) => ({ ...record })));
      setProgressSummary(summaryRes || null);
    } catch (error) {
      setMessage(error?.response?.data?.detail || "Unable to load records.");
    }
  };

  const openAddMarks = async (student) => {
    const sectionKey = String(student?.section?.id || student?.section || "");
    const assigned = assignedCoursesBySection.get(sectionKey) || [];
    if (!assigned.length) {
      setMessage("No subjects are assigned to this section yet. Assign subjects before adding marks.");
      return;
    }

    setMarksStudent(student);
    setMarksRows(
      assigned.map((assignment) =>
        createEmptyMarksRow({
          semester: Number(assignment.semester || student?.semester || 1) || 1,
          courseId: String(assignment.course?.id || assignment.course?.course_id || assignment.course?.code || ""),
          examDate: getTodayISODate(),
        })
      )
    );
    setMarksReport(null);
  };

  const updateMarksRow = (rowId, key, value) => {
    setMarksRows((prev) => prev.map((row) => (row.id === rowId ? { ...row, [key]: value } : row)));
  };

  const closeAllModals = () => {
    setViewStudent(null);
    setViewStudentForm(null);
    setViewStudentErrors({});
    setProgressStudent(null);
    setProgressRecords([]);
    setProgressDraftRecords([]);
    setProgressSummary(null);
    setProgressEditMode(false);
    setMarksStudent(null);
    setMarksRows([]);
    setMarksReport(null);
  };

  const saveProgressRecords = async () => {
    if (!progressStudent) return false;

    try {
      setIsSavingRecords(true);
      const payloads = progressDraftRecords
        .filter((record) => record.course)
        .map((record) => ({
          id: record.id,
          student: record.student?.id || record.student || progressStudent.id,
          course: record.course?.id || record.course,
          internal_marks: record.is_absent ? 0 : Number(record.internal_marks || 0),
          external_marks: record.is_absent ? 0 : Number(record.external_marks || 0),
          marks_obtained: record.is_absent
            ? 0
            : Number(record.internal_marks || 0) + Number(record.external_marks || 0),
          max_marks: Number(record.max_marks || 100),
          attendance_percentage: Number(record.attendance_percentage || 0),
          remarks: record.remarks || "",
          semester: Number(record.semester || 1),
          exam_date: record.exam_date || null,
          is_absent: Boolean(record.is_absent),
        }));

      await Promise.all(payloads.map((payload) => {
        const hasPersistentId = Number.isInteger(payload.id) || /^\d+$/.test(String(payload.id || ""));
        if (hasPersistentId) {
          return studentService.updateAcademicRecord(payload.id, payload);
        }
        const createPayload = { ...payload };
        delete createPayload.id;
        return studentService.createAcademicRecord(createPayload);
      }));
      const [recordsRes, summaryRes] = await Promise.all([
        studentService.getAcademicRecords({ student: progressStudent.id }),
        studentService.getProfileSummary(progressStudent.id),
      ]);
      const records = normalizeApiList(recordsRes);
      const sectionKey = String(progressStudent?.section?.id || progressStudent?.section || "");
      const assigned = assignedCoursesBySection.get(sectionKey) || [];
      const existingKeys = new Set(
        records.map((record) => {
          const courseId = String(record.course?.id || record.course || "");
          const sem = Number(record.semester || progressStudent?.semester || 1) || 1;
          return `${courseId}::${sem}`;
        })
      );
      const missingRows = assigned
        .filter((entry) => entry?.course?.id)
        .filter((entry) => {
          const sem = Number(entry.semester || progressStudent?.semester || 1) || 1;
          const key = `${String(entry.course.id)}::${sem}`;
          return !existingKeys.has(key);
        })
        .map((entry) => {
          const sem = Number(entry.semester || progressStudent?.semester || 1) || 1;
          return {
            id: `missing-${progressStudent.id}-${entry.course.id}-${sem}`,
            student: progressStudent.id,
            course: entry.course,
            marks_obtained: 0,
            max_marks: 100,
            internal_marks: 0,
            external_marks: 0,
            attendance_percentage: 0,
            is_absent: false,
            grade: "",
            grade_point: 0,
            is_failed: false,
            remarks: "",
            semester: sem,
            exam_date: getTodayISODate(),
            __isMissingRecord: true,
          };
        });

      const mergedRecords = [...records, ...missingRows].sort((left, right) => {
        const semDiff = Number(left.semester || 0) - Number(right.semester || 0);
        if (semDiff !== 0) return semDiff;
        return String(left.course?.code || left.course?.course_id || "").localeCompare(
          String(right.course?.code || right.course?.course_id || "")
        );
      });

      setProgressRecords(mergedRecords);
      setProgressDraftRecords(mergedRecords.map((record) => ({ ...record })));
      setProgressSummary(summaryRes || null);
      setProgressEditMode(false);
      setMessage("Progress updated successfully.");
      return true;
    } catch (error) {
      setMessage(error?.response?.data?.detail || "Failed to update progress.");
      return false;
    } finally {
      setIsSavingRecords(false);
    }
  };

  const saveMarks = async () => {
    if (!marksStudent) return false;

    const validRows = marksRows.filter((row) => row.courseId);
    if (!validRows.length) {
      setCourseMessage("Select at least one subject before saving marks.");
      return false;
    }

    try {
      setIsSavingRecords(true);
      const existingRecords = normalizeApiList(await studentService.getAcademicRecords({ student: marksStudent.id }));
      const payloads = validRows.map((row) => ({
        internal_marks: row.is_absent ? 0 : Number(row.internal_marks || 0),
        external_marks: row.is_absent ? 0 : Number(row.external_marks || 0),
        student: marksStudent.id,
        course: row.courseId,
        marks_obtained: row.is_absent ? 0 : Number(row.internal_marks || 0) + Number(row.external_marks || 0),
        max_marks: 100,
        attendance_percentage: Number(row.attendance_percentage || 0),
        remarks: row.remarks || "",
        semester: Number(row.semester || marksStudent.semester || 1),
        exam_date: row.exam_date || null,
        is_absent: Boolean(row.is_absent),
      }));

      await Promise.all(payloads.map((payload) => {
        const existingRecord = existingRecords.find((record) => {
          const recordCourseId = String(record.course?.id || record.course || "");
          return recordCourseId === String(payload.course)
            && Number(record.semester || 0) === Number(payload.semester || 0)
            && String(record.exam_date || "") === String(payload.exam_date || "");
        });

        if (existingRecord?.id) {
          return studentService.updateAcademicRecord(existingRecord.id, payload);
        }

        return studentService.createAcademicRecord(payload);
      }));

      const report = buildPerformanceReport({
        records: validRows.map((row) => {
          const course = coursesById.get(String(row.courseId));
          return {
            course,
            marks_obtained: row.is_absent ? 0 : Number(row.internal_marks || 0) + Number(row.external_marks || 0),
            max_marks: 100,
            attendance_percentage: Number(row.attendance_percentage || 0),
            remarks: row.remarks || "",
            semester: Number(row.semester || marksStudent.semester || 1),
            is_absent: row.is_absent,
          };
        }),
        attendanceAverage: validRows.length
          ? validRows.reduce((sum, row) => sum + Number(row.attendance_percentage || 0), 0) / validRows.length
          : null,
        remarks: validRows.map((row) => row.remarks || "").filter(Boolean).join(" "),
      });

      setMarksReport(report);
      setCourseMessage("Marks saved successfully.");
      setMarksRows(
        validRows.map((row) =>
          createEmptyMarksRow({
            semester: Number(row.semester || marksStudent.semester || 1),
            courseId: String(row.courseId),
            examDate: getTodayISODate(),
          })
        )
      );
      await loadData();
      return true;
    } catch (error) {
      setCourseMessage(error?.response?.data?.detail || "Failed to save marks.");
      return false;
    } finally {
      setIsSavingRecords(false);
    }
  };

  const progressMetrics = useMemo(() => {
    if (!progressDraftRecords.length && !progressRecords.length) {
      return { sgpa: 0, cgpa: 0, semesters: [] };
    }

    const source = progressEditMode ? progressDraftRecords : progressRecords;
    const semesterMap = new Map();

    source.forEach((record) => {
      const semester = Number(record.semester || 0) || 0;
      if (!semesterMap.has(semester)) semesterMap.set(semester, []);
      semesterMap.get(semester).push(record);
    });

    const semesters = Array.from(semesterMap.entries())
      .sort((left, right) => left[0] - right[0])
      .map(([semester, semesterRecords]) => {
        const gradedEntries = semesterRecords.map((record) => {
          const course = coursesById.get(String(record.course?.id || record.course || ""));
          const gradeInfo = getGradeInfo({ marks: record.marks_obtained, maxMarks: record.max_marks, isAbsent: record.is_absent });
          return {
            credits: Number(course?.credits || record.course?.credits || record.credits || 0),
            gradePoints: Number(gradeInfo?.points || 0),
          };
        });

        return {
          semester,
          sgpa: calculateSgpa(gradedEntries),
        };
      });

    return {
      sgpa: semesters.length ? semesters[semesters.length - 1].sgpa : 0,
      cgpa: calculateCgpa(semesters.map((semester) => semester.sgpa)),
      semesters,
    };
  }, [progressDraftRecords, progressEditMode, progressRecords, coursesById]);

  const renderDashboard = () => (
    <div style={{ maxWidth: "1600px", margin: "0 auto", padding: "1rem 0.85rem" }}>
      <Card style={{ marginBottom: "1rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap", alignItems: "center" }}>
          <div>
            <p style={{ margin: 0, textTransform: "uppercase", letterSpacing: "0.06em", fontSize: "0.75rem", fontWeight: 700, color: "#64748b" }}>
              Faculty dashboard
            </p>
            <h1 style={{ margin: "0.35rem 0 0.2rem", fontSize: "1.7rem" }}>Live student snapshot</h1>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={() => loadData(true)}
                disabled={isRefreshing}
                className="btn btn-primary"
              >
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
              <button
                type="button"
                onClick={() => navigate('/faculty?section=add-students')}
                className="btn"
              >
                Add Students
              </button>
            </div>
          </div>
        </div>

        <div style={{ marginTop: "1rem", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "0.75rem" }}>
          {dashboardStats.map((stat) => (
            <DashboardCard key={stat.label} title={stat.label} value={stat.value} subtitle="Dynamic realtime count" />
          ))}
        </div>
      </Card>

      <div style={{ marginBottom: "1rem" }}>
        <AIInsights
          role="faculty"
          semester={aiTargetStudent?.semester || 1}
          studentId={aiTargetStudent?.id}
          studentData={aiStudentData}
          sectionData={facultySectionData}
          departmentData={facultyDepartmentData}
          title="AI ANALYSIS"
          description="Department, section, subject, and student analysis with performance insights and improvement suggestions."
          autoLoad={Boolean(facultyDepartmentData && facultyDepartmentData.student_count)}
        />
      </div>

      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem", flexWrap: "wrap" }}>
          <h2 style={{ margin: 0 }}>Students per section</h2>
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={isRefreshing}
            className="btn btn-primary"
          >
            {isRefreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
        <SectionGrid sections={sectionSummary.studentsPerSection} selectedKey={null} onSelectSection={() => {}} />
      </Card>

      {dashboardAnalytics?.section_stats?.length ? (
        <Card style={{ marginTop: "1rem" }}>
          <h2 style={{ marginTop: 0 }}>Section Health</h2>
          <div style={{ display: "grid", gap: "0.85rem" }}>
            {dashboardAnalytics.section_stats.map((section) => (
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
        </Card>
      ) : null}

      {dashboardAnalytics?.weak_subjects?.length ? (
        <Card style={{ marginTop: "1rem" }}>
          <h2 style={{ marginTop: 0 }}>AI Attention Areas</h2>
          <div style={{ display: "grid", gap: "0.6rem" }}>
            {dashboardAnalytics.weak_subjects.slice(0, 5).map((subject) => (
              <div key={subject.course} style={{ display: "flex", justifyContent: "space-between", gap: "1rem", alignItems: "center", borderBottom: "1px solid #eef2f7", paddingBottom: "0.55rem" }}>
                <div>
                  <div style={{ fontWeight: 700 }}>{subject.course}</div>
                  <div style={{ color: "#64748b", fontSize: "0.9rem" }}>{subject.students} record(s) analyzed</div>
                </div>
                <div style={{ color: "#b45309", fontWeight: 700 }}>Avg marks {Number(subject.avg_marks || 0).toFixed(2)}</div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );

  const renderStudentProgress = () => (
    <div style={{ maxWidth: "1600px", margin: "0 auto", padding: "1rem 0.85rem" }}>
      <Card style={{ marginBottom: "1rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}>
          <div>
            <h2 style={{ marginTop: 0, marginBottom: "0.25rem" }}>{progressSection ? progressGroup?.departmentName : "Student Progress"}</h2>
            <div style={{ color: "#64748b", fontSize: "0.95rem" }}>{progressSection ? `${progressGroup?.students.length || 0} students` : ""}</div>
          </div>
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
            <button className="btn" type="button" onClick={() => navigate('/faculty?section=manage-students')}>Manage Students</button>
            <button className="btn" type="button" onClick={() => loadData(true)} disabled={isRefreshing}>{isRefreshing ? "Refreshing..." : "Refresh"}</button>
          </div>
        </div>
        {!progressSection ? (
          <SectionGrid sections={sectionSummary.studentsPerSection} selectedKey={progressSection} onSelectSection={setProgressSection} />
        ) : (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", marginBottom: "0.75rem", flexWrap: "wrap" }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: "1.05rem" }}>{progressGroup ? `${getDepartmentShortcut(progressGroup.departmentName)} - ${progressGroup.sectionName}` : "Students"}</div>
                <div style={{ color: "#64748b", marginTop: "0.3rem" }}>{progressGroup?.students.length || 0} students</div>
              </div>
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <button className="btn" type="button" onClick={() => navigate('/faculty?section=manage-students')}>Manage Students</button>
                <button className="btn" type="button" onClick={() => setProgressSection("")}> 
                  ← Back to sections
                </button>
              </div>
            </div>
            <div style={{ display: "grid", gap: "0.75rem" }}>
              {(progressGroup?.students || []).map((student) => (
                <Card key={student.id} style={{ display: "flex", justifyContent: "space-between", gap: "1rem", alignItems: "center" }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{getStudentName(student)}</div>
                    <div style={{ color: "#64748b", marginTop: "0.2rem" }}>{student.enrollment_no}</div>
                  </div>
                  <button className="btn btn-primary" type="button" onClick={() => openProgress(student)}>
                    View Progress
                  </button>
                </Card>
              ))}
            </div>
          </div>
        )}
      </Card>
    </div>
  );

  const renderManageStudents = () => (
    <div style={{ maxWidth: "1600px", margin: "0 auto", padding: "1rem 0.85rem" }}>
      {!manageSection ? (
        <Card>
          <h2 style={{ marginTop: 0 }}>Manage Students</h2>
          <SectionGrid sections={sectionSummary.studentsPerSection} selectedKey={manageSection} onSelectSection={setManageSection} />
        </Card>
      ) : (
        <>
          <Card style={{ marginBottom: "1rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}>
              <div>
                <h2 style={{ marginTop: 0, marginBottom: "0.35rem" }}>{manageGroup ? getSectionLabel(manageGroup) : "Manage Students"}</h2>
                <p style={{ margin: 0, color: "#64748b", fontSize: "0.9rem" }}>{manageGroup?.students.length || 0} total students</p>
              </div>
              <button className="btn" type="button" onClick={() => setManageSection("")}>← Back to sections</button>
            </div>
          </Card>

          <Card style={{ marginBottom: "1rem" }}>
            <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
              <input
                className="input"
                value={studentSearchDraft}
                onChange={(event) => setStudentSearchDraft(event.target.value)}
                placeholder="Search by name or roll number"
                style={{ flex: 1, minWidth: 220 }}
              />
              <button className="btn btn-accent" type="button" onClick={() => setStudentSearch(studentSearchDraft)}>Search</button>
              <button
                className="btn"
                type="button"
                onClick={() => {
                  setStudentSearchDraft("");
                  setStudentSearch("");
                }}
              >
                Reset
              </button>
            </div>
          </Card>

          {selectedStudentsForPublish.length > 0 && (
            <Card style={{ marginBottom: "1rem", background: "#eff6ff", borderColor: "#1d4ed8" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}>
                <div>
                  <strong>{selectedStudentsForPublish.length} student(s) selected for publishing</strong>
                </div>
                <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
                  <button
                    className="btn btn-accent"
                    type="button"
                    onClick={onPublishResults}
                    disabled={isPublishingResults}
                  >
                    {isPublishingResults ? "Publishing..." : "Publish Results"}
                  </button>
                  <button
                    className="btn"
                    type="button"
                    onClick={() => setSelectedStudentsForPublish([])}
                    disabled={isPublishingResults}
                  >
                    Clear Selection
                  </button>
                </div>
              </div>
            </Card>
          )}

          <Card>
            <div style={{ display: "grid", gap: "0.75rem" }}>
              {filteredStudents.length ? filteredStudents.map((student) => (
                <div key={student.id} style={{ border: "1px solid #e5ebf5", borderRadius: "14px", padding: "1rem", display: "grid", gridTemplateColumns: "auto 1fr auto", gap: "1rem", alignItems: "center" }}>
                  <div>
                    <input
                      type="checkbox"
                      checked={selectedStudentsForPublish.includes(student.id)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedStudentsForPublish([...selectedStudentsForPublish, student.id]);
                        } else {
                          setSelectedStudentsForPublish(selectedStudentsForPublish.filter((id) => id !== student.id));
                        }
                      }}
                      aria-label={`Select ${getStudentName(student)}`}
                    />
                  </div>
                  <div>
                    <div style={{ display: "flex", gap: "0.6rem", alignItems: "center", flexWrap: "wrap" }}>
                      <div style={{ fontWeight: 700, color: "#0f172a", fontSize: "1rem" }}>{getStudentName(student)}</div>
                      <span style={{ padding: "0.2rem 0.55rem", borderRadius: "999px", background: "#eff6ff", color: "#1d4ed8", fontSize: "0.78rem", fontWeight: 700 }}>
                        {student.enrollment_no || "No roll"}
                      </span>
                    </div>
                    <div style={{ marginTop: "0.35rem", color: "#64748b", fontSize: "0.92rem" }}>
                      CGPA: {Number(student.cgpa || 0).toFixed(2)}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "0.45rem", alignItems: "center", flexWrap: "wrap" }}>
                    <button
                      className="btn btn-accent"
                      type="button"
                      onClick={() => onPublishResults([student.id])}
                      disabled={isPublishingResults}
                      style={{ padding: "0.38rem 0.72rem" }}
                    >
                      Publish
                    </button>
                    <IconButton title="View" onClick={() => openViewStudent(student)}>
                      <EyeIcon />
                    </IconButton>
                    <IconButton title="Add Marks" onClick={() => openAddMarks(student)}>
                      <PlusIcon />
                    </IconButton>
                    <IconButton title="Delete" danger onClick={() => onDeleteStudent(student.id)}>
                      <TrashIcon />
                    </IconButton>
                  </div>
                </div>
              )) : (
                <div style={{ padding: "1.5rem", textAlign: "center", color: "#64748b" }}>No students found.</div>
              )}
            </div>
          </Card>
        </>
      )}
    </div>
  );

  const renderAddStudents = () => (
    <div style={{ maxWidth: "1600px", margin: "0 auto", padding: "1rem 0.85rem" }}>
      <Card>
        <h2 style={{ marginTop: 0 }}>Add Students</h2>
        {message ? <AlertMessage type="info" text={message} /> : null}

        <form onSubmit={handleSubmitStudent(onAddStudent)} style={{ display: "grid", gap: "0.9rem", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
          <FormField label="First Name" required><input className="input" {...registerStudent("first_name", { required: true })} /></FormField>
          <FormField label="Last Name" required><input className="input" {...registerStudent("last_name", { required: true })} /></FormField>
          <FormField label="Roll Number" required><input className="input" {...registerStudent("enrollment_no", { required: true })} /></FormField>
          <FormField label="Username"><input className="input" {...registerStudent("username")} placeholder="Defaults to roll number" /></FormField>
          <FormField label="Email" required><input className="input" type="email" {...registerStudent("email", { required: true })} /></FormField>
          <FormField label="Section" required>
            <select className="input" {...registerStudent("section", { required: true })}>
              <option value="">Select section</option>
              {sections.map((section) => (
                <option key={section.id} value={section.id}>
                  {section.department_name || section.department?.name} - {section.name}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Semester" required><input className="input" type="number" defaultValue="1" {...registerStudent("semester", { required: true })} /></FormField>
          <FormField label="Admission Type" required>
            <select className="input" {...registerStudent("admission_type", { required: true })}>
              <option value="COUNSELLING">Counselling</option>
              <option value="MANAGEMENT">Management</option>
            </select>
          </FormField>
          <FormField label="Age"><input className="input" type="number" {...registerStudent("age")} /></FormField>
          <FormField label="Gender">
            <select className="input" {...registerStudent("gender")}>
              <option value="">Select gender</option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
              <option value="OTHER">Other</option>
            </select>
          </FormField>
          <FormField label="Date of Birth"><input className="input" type="date" {...registerStudent("date_of_birth")} /></FormField>
          <FormField label="Mobile Number"><input className="input" {...registerStudent("mobile_number")} /></FormField>
          <FormField label="Parent Mobile Number"><input className="input" {...registerStudent("parent_mobile_number")} /></FormField>
          <FormField label="Father Name"><input className="input" {...registerStudent("father_name")} /></FormField>
          <FormField label="Mother Name"><input className="input" {...registerStudent("mother_name")} /></FormField>
          <FormField label="Address" fullWidth><textarea className="input" rows="3" {...registerStudent("address")} /></FormField>

          <div style={{ gridColumn: "1 / -1" }}>
            <button className="btn btn-primary" type="submit" disabled={isAddingStudent}>{isAddingStudent ? "Adding..." : "Add Student"}</button>
          </div>
        </form>

        <div style={{ marginTop: "1.25rem", borderTop: "1px solid #e5ebf5", paddingTop: "1rem" }}>
          <h3 style={{ margin: "0 0 0.5rem" }}>Bulk Add Students (CSV)</h3>
          <div style={{ marginTop: "0.85rem", display: "flex", gap: "0.7rem", flexWrap: "wrap", alignItems: "center" }}>
            <input
              ref={bulkStudentFileInputRef}
              className="input"
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(event) => {
                const file = event.target.files?.[0] || null;
                setBulkStudentFile(file);
                setBulkStudentFileName(file ? file.name : "");
              }}
              style={{ maxWidth: "360px" }}
            />
            <button className="btn btn-accent" type="button" onClick={onBulkUploadStudents} disabled={isUploadingBulk}>
              {isUploadingBulk ? "Uploading..." : "Upload CSV"}
            </button>
            <a className="btn btn-primary" href="/student_bulk_sample.csv" download>
              Download Sample CSV
            </a>
          </div>
          <div style={{ marginTop: "0.5rem", color: "#64748b", fontSize: "0.9rem" }}>
            {bulkStudentFileName ? `Selected file: ${bulkStudentFileName}` : "No CSV selected."}
          </div>
        </div>
      </Card>
    </div>
  );

  const renderAddCourses = () => (
    <div style={{ maxWidth: "1600px", margin: "0 auto", padding: "1rem 0.85rem" }}>
      {courseMessage ? <AlertMessage type="info" text={courseMessage} /> : null}

      <div className="grid">
        <Card className="span-6">
          <h2 style={{ marginTop: 0 }}>Add Courses</h2>
          <form onSubmit={handleSubmitCourse(onAddCourse)} style={{ display: "grid", gap: "0.9rem", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
            <FormField label="Course ID" required><input className="input" placeholder="e.g. CS301" {...registerCourse("course_id", { required: true })} /></FormField>
            <FormField label="Course Name" required><input className="input" {...registerCourse("title", { required: true })} /></FormField>
            <FormField label="Credits" required><input className="input" type="number" defaultValue="3" min="0" {...registerCourse("credits", { required: true })} /></FormField>
            <FormField label="Course Nature" fullWidth>
              <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                  <input type="radio" value="THEORY" defaultChecked {...registerCourse("course_nature", { required: true })} />
                  <span>Theory</span>
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                  <input type="radio" value="LAB" {...registerCourse("course_nature", { required: true })} />
                  <span>Lab</span>
                </label>
              </div>
            </FormField>
            <FormField label="Course Category" fullWidth>
              <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                  <input type="radio" value="CORE" defaultChecked {...registerCourse("course_category", { required: true })} />
                  <span>Core Subject</span>
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                  <input type="radio" value="OPEN_ELECTIVE" {...registerCourse("course_category", { required: true })} />
                  <span>Open Elective</span>
                </label>
              </div>
            </FormField>
            <FormField label="Credit Mode" fullWidth>
              <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                  <input type="radio" value="CREDIT" defaultChecked {...registerCourse("credit_mode", { required: true })} />
                  <span>Credit Course</span>
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                  <input type="radio" value="NON_CREDIT" {...registerCourse("credit_mode", { required: true })} />
                  <span>Non-credit Course</span>
                </label>
              </div>
            </FormField>
            <div style={{ gridColumn: "1 / -1" }}>
              <button className="btn btn-primary" type="submit" disabled={isAddingCourse}>{isAddingCourse ? "Saving..." : "Add Course"}</button>
            </div>
          </form>
        </Card>

        <Card className="span-6">
          <h3 style={{ marginTop: 0 }}>Available Courses (By Type)</h3>
          {courses.length === 0 ? (
            <div style={{ color: "#64748b" }}>No courses added yet.</div>
          ) : (
            <div style={{ display: "grid", gap: "0.75rem", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))" }}>
              <CourseTypeList title="Theory" courses={coursesByType.theory} />
              <CourseTypeList title="Lab" courses={coursesByType.labs} />
              <CourseTypeList title="Open Elective" courses={coursesByType.openElectives} />
              <CourseTypeList title="Non-credit" courses={coursesByType.nonCredit} />
            </div>
          )}
        </Card>

        <Card className="span-6">
          <h3 style={{ marginTop: 0 }}>Assign Courses to Sections</h3>
          <CourseAssignmentPanel
            sections={sections}
            courses={courses}
            onAssign={onAssignCourses}
            helperText="Set section policy limits (theory/lab/open elective), then assign subjects for the section."
            submitLabel="Save Section Subjects"
          />
        </Card>

        <Card className="span-6">
          <h3 style={{ marginTop: 0 }}>Open Electives</h3>
          <CourseAssignmentPanel
            sections={sections}
            courses={courses.filter((course) => course.course_category === "OPEN_ELECTIVE")}
            onAssign={onAssignElectives}
            helperText="Assign open elective subjects for the selected section."
            submitLabel="Save Electives"
          />
        </Card>

        <Card className="span-12">
          <h3 style={{ marginTop: 0 }}>Bulk Upload Courses (CSV)</h3>
          <div style={{ display: "flex", gap: "0.7rem", flexWrap: "wrap", alignItems: "center" }}>
            <input
              className="input"
              type="file"
              accept=".csv"
              onChange={(event) => setCourseUploadFile(event.target.files?.[0] || null)}
              style={{ maxWidth: "360px" }}
            />
            <button className="btn btn-accent" type="button" onClick={onBulkUploadCourses} disabled={isUploadingCourses}>
              {isUploadingCourses ? "Uploading..." : "Upload CSV"}
            </button>
            <button className="btn btn-primary" type="button" onClick={() => downloadTextFile("courses_sample.csv", buildCourseCsv(createSampleCourses()))}>
              Download Sample CSV
            </button>
          </div>
        </Card>
      </div>
    </div>
  );

  const renderProfileChanges = () => (
    <div style={{ maxWidth: "1400px", margin: "0 auto", padding: "1rem 0.85rem" }}>
      <Card>
        <h2 style={{ marginTop: 0 }}>Request Student Profile Changes</h2>
        <form onSubmit={handleSubmitChange(onRequestProfileChange)} style={{ display: "grid", gap: "0.9rem", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
          <FormField label="Student ID" required><input className="input" type="number" {...registerChange("student_id", { required: true })} /></FormField>
          <FormField label="Semester"><input className="input" type="number" {...registerChange("semester")} /></FormField>
          <FormField label="CGPA"><input className="input" type="number" step="0.01" {...registerChange("cgpa")} /></FormField>
          <FormField label="Department"><input className="input" {...registerChange("department")} /></FormField>
          <FormField label="Section"><input className="input" {...registerChange("section")} /></FormField>
          <FormField label="Note" fullWidth required><textarea className="input" rows="3" {...registerChange("note", { required: true })} /></FormField>
          <div style={{ gridColumn: "1 / -1" }}>
            <button className="btn btn-primary" type="submit" disabled={isRequestingChange}>{isRequestingChange ? "Sending..." : "Send Request"}</button>
          </div>
        </form>

        <div style={{ marginTop: "1.25rem" }}>
          <h3 style={{ marginTop: 0 }}>Recent requests</h3>
          <div style={{ display: "grid", gap: "0.65rem" }}>
            {changeRequests.map((request) => (
              <Card key={request.id} style={{ padding: "0.85rem 1rem" }}>
                <div style={{ fontWeight: 700 }}>Student roll: {request.student_roll || request.student}</div>
                <div style={{ color: "#64748b", marginTop: "0.2rem" }}>{request.note || "No note"}</div>
                <div style={{ marginTop: "0.35rem", fontSize: "0.9rem", color: "#1e3a8a", fontWeight: 700 }}>{request.status}</div>
              </Card>
            ))}
          </div>
        </div>
      </Card>
    </div>
  );

  const renderLoginRequests = () => (
    <div style={{ maxWidth: "1400px", margin: "0 auto", padding: "1rem 0.85rem" }}>
      <Card>
        <h2 style={{ marginTop: 0 }}>Login Change Requests & Status</h2>
        <form onSubmit={handleSubmitLogin(onRequestLoginChange)} style={{ display: "grid", gap: "0.9rem", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
          <FormField label="Username" required><input className="input" {...registerLogin("username", { required: true })} /></FormField>
          <FormField label="New Username" required><input className="input" {...registerLogin("new_username", { required: true })} /></FormField>
          <FormField label="Reason" fullWidth required><textarea className="input" rows="3" {...registerLogin("reason", { required: true })} /></FormField>
          <div style={{ gridColumn: "1 / -1" }}>
            <button className="btn btn-primary" type="submit" disabled={isRequestingLogin}>{isRequestingLogin ? "Sending..." : "Request Login Change"}</button>
          </div>
        </form>

        <div style={{ marginTop: "1.25rem" }}>
          <h3 style={{ marginTop: 0 }}>Request status</h3>
          <div style={{ display: "grid", gap: "0.65rem" }}>
            {loginRequests.map((request) => (
              <Card key={request.id} style={{ padding: "0.85rem 1rem" }}>
                <div style={{ fontWeight: 700 }}>{request.username || request.user?.username}</div>
                <div style={{ color: "#64748b", marginTop: "0.2rem" }}>{request.new_username || request.requested_username || "No new username"}</div>
                <div style={{ marginTop: "0.35rem", fontSize: "0.9rem", color: "#1e3a8a", fontWeight: 700 }}>{request.status}</div>
              </Card>
            ))}
          </div>
        </div>
      </Card>
    </div>
  );

  const renderProfile = () => (
    <div style={{ maxWidth: "1400px", margin: "0 auto", padding: "1rem 0.85rem" }}>
      <ProfileSection />
    </div>
  );

  const renderSection = () => {
    switch (currentSection) {
      case "student-progress":
        return renderStudentProgress();
      case "manage-students":
        return renderManageStudents();
      case "add-students":
        return renderAddStudents();
      case "add-courses":
        return renderAddCourses();
      case "add-department":
        return renderProfileChanges();
      case "pending-approvals":
        return renderLoginRequests();
      case "profile":
        return renderProfile();
      case "dashboard":
      default:
        return renderDashboard();
    }
  };

  return (
    <>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        {renderSection()}
      </motion.div>

      {message ? <AlertMessage type="error" text={message} /> : null}

      <StudentProfileModal
        isOpen={Boolean(viewStudent)}
        student={viewStudent}
        form={viewStudentForm}
        errors={viewStudentErrors}
        sections={sections}
        onClose={closeViewStudent}
        onChange={setViewStudentForm}
        onSave={saveViewedStudent}
      />

      <StudentProgressModal
        isOpen={Boolean(progressStudent)}
        student={progressStudent}
        records={progressRecords}
        draftRecords={progressDraftRecords}
        summary={progressSummary}
        progressMetrics={progressMetrics}
        coursesById={coursesById}
        editMode={progressEditMode}
        onClose={closeAllModals}
        onToggleEdit={() => setProgressEditMode((value) => !value)}
        onChangeDraft={setProgressDraftRecords}
        onSave={saveProgressRecords}
        isSaving={isSavingRecords}
      />

      <AddMarksModal
        isOpen={Boolean(marksStudent)}
        student={marksStudent}
        rows={marksRows}
        assignedCourses={
          marksStudent
            ? assignedCoursesBySection.get(String(marksStudent?.section?.id || marksStudent?.section || "")) || []
            : []
        }
        report={marksReport}
        onClose={closeAllModals}
        onChangeRow={updateMarksRow}
        onSave={saveMarks}
        isSaving={isSavingRecords}
      />
    </>
  );
}

function CourseAssignmentPanel({ sections, courses, onAssign, helperText = "", submitLabel = "Assign Selected Courses" }) {
  const [sectionId, setSectionId] = useState("");
  const [selectedCourseIds, setSelectedCourseIds] = useState([]);
  const [semester, setSemester] = useState(1);
  const [theoryLimit, setTheoryLimit] = useState("");
  const [labLimit, setLabLimit] = useState("");
  const [openElectiveLimit, setOpenElectiveLimit] = useState("");

  const toggleCourse = (courseId) => {
    setSelectedCourseIds((prev) => {
      if (prev.includes(courseId)) {
        return prev.filter((id) => id !== courseId);
      }
      return [...prev, courseId];
    });
  };

  const handleAssign = () => {
    if (!sectionId || !selectedCourseIds.length) return;
    onAssign(sectionId, selectedCourseIds, {
      theory_course_limit: Number(theoryLimit || 0),
      lab_course_limit: Number(labLimit || 0),
      open_elective_limit: Number(openElectiveLimit || 0),
      semester: semester ? Number(semester) : undefined,
    });
  };

  return (
    <div style={{ display: "grid", gap: "0.8rem" }}>
      <FormField label="Section">
        <select
          className="input"
          value={sectionId}
          onChange={(event) => {
            const nextSectionId = event.target.value;
            setSectionId(nextSectionId);
            const selected = sections.find((section) => String(section.id) === String(nextSectionId));
            setTheoryLimit(String(selected?.theory_course_limit ?? ""));
            setLabLimit(String(selected?.lab_course_limit ?? ""));
            setOpenElectiveLimit(String(selected?.open_elective_limit ?? ""));
          }}
        >
          <option value="">Select section</option>
          {sections.map((section) => (
            <option key={section.id} value={section.id}>
              {section.department_name || section.department?.name} - {section.name}
            </option>
          ))}
        </select>
      </FormField>
      <div style={{ display: "grid", gap: "0.6rem", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
        <FormField label="Theory Count"><input className="input" type="number" min="0" value={theoryLimit} onChange={(event) => setTheoryLimit(event.target.value)} /></FormField>
        <FormField label="Lab Count"><input className="input" type="number" min="0" value={labLimit} onChange={(event) => setLabLimit(event.target.value)} /></FormField>
        <FormField label="Open Elective Count"><input className="input" type="number" min="0" value={openElectiveLimit} onChange={(event) => setOpenElectiveLimit(event.target.value)} /></FormField>
        <FormField label="Semester"><input className="input" type="number" min="1" value={semester} onChange={(event) => setSemester(event.target.value)} /></FormField>
      </div>
      {helperText ? <div style={{ color: "#64748b", fontSize: "0.9rem" }}>{helperText}</div> : null}
      <div style={{ display: "grid", gap: "0.45rem", maxHeight: 280, overflow: "auto", paddingRight: 4 }}>
        {courses.length ? courses.map((course) => (
          <label key={course.id} style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
            <input
              type="checkbox"
              checked={selectedCourseIds.includes(String(course.id))}
              onChange={() => toggleCourse(String(course.id))}
            />
            <span>{getCourseLabel(course)}</span>
          </label>
        )) : <div style={{ color: "#64748b" }}>No courses available.</div>}
      </div>
      <button className="btn btn-primary" type="button" onClick={handleAssign} disabled={!sectionId || !selectedCourseIds.length}>
        {submitLabel}
      </button>
    </div>
  );
}

function CourseTypeList({ title, courses }) {
  const [searchTerm, setSearchTerm] = useState("");
  const filteredCourses = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return courses;
    return courses.filter((course) => {
      const haystack = [course.course_id, course.code, course.title, course.course_nature, course.course_category, course.credit_mode, course.credits]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [courses, searchTerm]);

  return (
    <Card style={{ padding: "0.85rem", minWidth: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem", alignItems: "center", marginBottom: "0.65rem", flexWrap: "wrap" }}>
        <div>
          <div style={{ fontWeight: 800 }}>{title}</div>
          <div style={{ color: "#64748b", fontSize: "0.85rem" }}>{filteredCourses.length} of {courses.length} courses</div>
        </div>
        <div style={{ minWidth: "180px", flex: "1 1 180px", maxWidth: "260px" }}>
          <input
            className="input"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder={`Search ${title.toLowerCase()}...`}
          />
        </div>
      </div>

      <div className="table-wrap" style={{ maxHeight: 320, overflow: "auto", borderRadius: "12px" }}>
        <table>
          <thead>
            <tr>
              <th align="left">Code</th>
              <th align="left">Subject</th>
              <th align="left">Type</th>
              <th align="center">Credit</th>
            </tr>
          </thead>
          <tbody>
            {filteredCourses.length ? filteredCourses.map((course) => (
              <tr key={course.id}>
                <td><strong>{course.course_id || course.code || "-"}</strong></td>
                <td>
                  <div style={{ fontWeight: 600 }}>{course.title || "Untitled course"}</div>
                  <div style={{ color: "#64748b", fontSize: "0.82rem", marginTop: "0.08rem" }}>
                    {String(course.assessment_type || "-").replace(/_/g, " ")}
                  </div>
                </td>
                <td>
                  <div style={{ display: "grid", gap: "0.2rem" }}>
                    <span>{String(course.course_nature || "THEORY").replace(/_/g, " ")}</span>
                    <span style={{ color: "#64748b", fontSize: "0.82rem" }}>{String(course.course_category || "CORE").replace(/_/g, " ")}</span>
                  </div>
                </td>
                <td align="center"><strong>{course.credits ?? 0}</strong></td>
              </tr>
            )) : (
              <tr>
                <td colSpan="4" style={{ color: "#64748b", textAlign: "center", padding: "1rem 0.75rem" }}>
                  No matching courses found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function StudentProfileModal({ isOpen, student, form, errors, sections, onClose, onChange, onSave }) {
  if (!isOpen || !student || !form) return null;

  const updateField = (key, value) => {
    onChange((previous) => ({ ...previous, [key]: value }));
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`View Student - ${student.enrollment_no}`}
      description="Edit profile fields and save changes to the student record."
      size="lg"
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
          <button className="btn" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="button" onClick={onSave}>Save</button>
        </div>
      }
    >
      <div style={{ display: "grid", gap: "0.9rem", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
        <FormField label="First Name" error={errors.first_name}><input className="input" value={form.first_name} onChange={(event) => updateField("first_name", event.target.value)} /></FormField>
        <FormField label="Last Name" error={errors.last_name}><input className="input" value={form.last_name} onChange={(event) => updateField("last_name", event.target.value)} /></FormField>
        <FormField label="Roll Number" error={errors.enrollment_no}><input className="input" value={form.enrollment_no} onChange={(event) => updateField("enrollment_no", event.target.value)} /></FormField>
        <FormField label="Email" error={errors.email}><input className="input" type="email" value={form.email} onChange={(event) => updateField("email", event.target.value)} /></FormField>
        <FormField label="Semester"><input className="input" type="number" value={form.semester} onChange={(event) => updateField("semester", event.target.value)} /></FormField>
        <FormField label="Section" error={errors.section}>
          <select className="input" value={form.section} onChange={(event) => updateField("section", event.target.value)}>
            <option value="">Select section</option>
            {sections.map((section) => (
              <option key={section.id} value={section.id}>
                {section.department_name || section.department?.name} - {section.name}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Age"><input className="input" type="number" value={form.age} onChange={(event) => updateField("age", event.target.value)} /></FormField>
        <FormField label="Gender">
          <select className="input" value={form.gender} onChange={(event) => updateField("gender", event.target.value)}>
            <option value="">Select</option>
            <option value="MALE">Male</option>
            <option value="FEMALE">Female</option>
            <option value="OTHER">Other</option>
          </select>
        </FormField>
        <FormField label="Mobile Number"><input className="input" value={form.mobile_number} onChange={(event) => updateField("mobile_number", event.target.value)} /></FormField>
        <FormField label="Parent Mobile Number"><input className="input" value={form.parent_mobile_number} onChange={(event) => updateField("parent_mobile_number", event.target.value)} /></FormField>
        <FormField label="Father Name"><input className="input" value={form.father_name} onChange={(event) => updateField("father_name", event.target.value)} /></FormField>
        <FormField label="Mother Name"><input className="input" value={form.mother_name} onChange={(event) => updateField("mother_name", event.target.value)} /></FormField>
        <FormField label="Date of Birth"><input className="input" type="date" value={form.date_of_birth} onChange={(event) => updateField("date_of_birth", event.target.value)} /></FormField>
        <FormField label="Admission Type">
          <select className="input" value={form.admission_type} onChange={(event) => updateField("admission_type", event.target.value)}>
            <option value="COUNSELLING">Counselling</option>
            <option value="MANAGEMENT">Management</option>
          </select>
        </FormField>
        <FormField label="Address" fullWidth><textarea className="input" rows="3" value={form.address} onChange={(event) => updateField("address", event.target.value)} /></FormField>
      </div>
    </Modal>
  );
}

function StudentProgressModal({
  isOpen,
  student,
  records,
  draftRecords,
  summary,
  progressMetrics,
  coursesById,
  editMode,
  onClose,
  onToggleEdit,
  onChangeDraft,
  onSave,
  isSaving,
}) {
  if (!isOpen || !student) return null;

  const source = editMode ? draftRecords : records;
  const rows = source.map((record) => {
    const course = coursesById.get(String(record.course?.id || record.course || "")) || record.course || null;
    const gradeInfo = getGradeInfo({ marks: record.marks_obtained, maxMarks: record.max_marks, isAbsent: record.is_absent });
    const internalMarks = Number(record.internal_marks || 0);
    const externalMarks = Number(record.external_marks || 0);
    return {
      ...record,
      course,
      courseLabel: getCourseLabel(course),
      internalMarks,
      externalMarks,
      totalMarks: Number(record.is_absent ? 0 : (record.marks_obtained ?? internalMarks + externalMarks)),
      grade: record.grade || gradeInfo?.grade || "-",
      gradePoints: Number(record.grade_point ?? gradeInfo?.points ?? 0),
    };
  });

  const updateDraftRecord = (recordId, key, value) => {
    onChangeDraft((previous) => previous.map((record) => (record.id === recordId ? { ...record, [key]: value } : record)));
  };

  const saveAndExit = async () => {
    const success = await onSave();
    if (success) {
      onToggleEdit();
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`${student.department_name || student.department?.name || "Student Progress"} - ${student.enrollment_no}`}
      size="xl"
      footer={
        <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem", flexWrap: "wrap" }}>
          <button className="btn" type="button" onClick={onToggleEdit}>{editMode ? "Cancel Update" : "Update"}</button>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button className="btn" type="button" onClick={onClose}>Close</button>
            <button className="btn btn-primary" type="button" onClick={saveAndExit} disabled={isSaving || !editMode}>
              {isSaving ? "Saving..." : "Save"}
            </button>
          </div>
        </div>
      }
    >
      <div style={{ display: "grid", gap: "0.9rem" }}>
        <Card variant="primary">
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.75rem" }}>
            <div>
              <div style={{ fontWeight: 800 }}>{getStudentName(student)}</div>
              <div style={{ color: "#475569", marginTop: "0.25rem" }}>{getSectionLabel(student.section || progressSummary?.section)}</div>
            </div>
            <div style={{ display: "flex", gap: "0.85rem", flexWrap: "wrap" }}>
              <div>
                <div style={{ color: "#64748b", fontSize: "0.85rem" }}>SGPA</div>
                <div style={{ fontWeight: 800 }}>{progressMetrics.sgpa.toFixed(2)}</div>
              </div>
              <div>
                <div style={{ color: "#64748b", fontSize: "0.85rem" }}>CGPA</div>
                <div style={{ fontWeight: 800 }}>{progressMetrics.cgpa.toFixed(2)}</div>
              </div>
            </div>
          </div>
        </Card>

        {/* Render semester-wise cards */}
        {(() => {
          const semesterMap = new Map();
          rows.forEach((r) => {
            const sem = Number(r.semester || 0) || 0;
            if (!semesterMap.has(sem)) semesterMap.set(sem, []);
            semesterMap.get(sem).push(r);
          });

          const semesterEntries = Array.from(semesterMap.entries()).sort((a, b) => a[0] - b[0]);

          return semesterEntries.map(([sem, semRows]) => {
            const semInfo = progressMetrics.semesters.find((s) => Number(s.semester) === Number(sem)) || { sgpa: 0 };
            return (
              <Card key={`sem-${sem}`} style={{ marginBottom: "0.6rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.6rem" }}>
                  <div>
                    <div style={{ fontWeight: 800 }}>Semester {sem}</div>
                    <div style={{ color: "#64748b", marginTop: "0.2rem" }}>Semester SGPA: { (semInfo.sgpa || 0).toFixed(2) }</div>
                  </div>
                </div>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th align="left">Subject</th>
                        <th align="center">Internal</th>
                        <th align="center">External</th>
                        <th align="center">Total</th>
                        <th align="center">Grade</th>
                        <th align="center">Points</th>
                        <th align="center">Attendance</th>
                        <th align="left">Remarks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {semRows.map((row) => (
                        <tr key={row.id}>
                          <td>
                            <div style={{ fontWeight: 700 }}>{row.courseLabel}</div>
                            <div style={{ color: "#64748b", fontSize: "0.82rem", marginTop: "0.1rem" }}>
                              {row.course?.course_id || row.course?.code || ""}
                            </div>
                          </td>
                          <td align="center">{editMode ? (
                            <input className="input" type="number" step="0.01" max="40" value={row.internalMarks} onChange={(event) => updateDraftRecord(row.id, "internal_marks", event.target.value)} style={{ width: 110 }} disabled={row.is_absent} />
                          ) : (Number(row.internalMarks || 0).toFixed(2))}</td>
                          <td align="center">{editMode ? (
                            <input className="input" type="number" step="0.01" max="60" value={row.externalMarks} onChange={(event) => updateDraftRecord(row.id, "external_marks", event.target.value)} style={{ width: 110 }} disabled={row.is_absent} />
                          ) : (Number(row.externalMarks || 0).toFixed(2))}</td>
                          <td align="center"><strong>{Number(row.totalMarks || 0).toFixed(2)}</strong></td>
                          <td align="center"><strong>{row.grade}</strong></td>
                          <td align="center"><strong>{Number(row.gradePoints || 0).toFixed(0)}</strong></td>
                          <td align="center">{editMode ? (
                            <input className="input" type="number" step="0.01" max="100" value={row.attendance_percentage} onChange={(event) => updateDraftRecord(row.id, "attendance_percentage", event.target.value)} style={{ width: 110 }} />
                          ) : (`${Number(row.attendance_percentage || 0).toFixed(1)}%`)}</td>
                          <td>{editMode ? (
                            <div style={{ display: "grid", gap: "0.35rem" }}>
                              <textarea className="input" rows="2" value={row.remarks || ""} onChange={(event) => updateDraftRecord(row.id, "remarks", event.target.value)} placeholder="Remarks" />
                              <label style={{ display: "flex", alignItems: "center", gap: "0.45rem", fontSize: "0.85rem", color: "#475569" }}>
                                <input type="checkbox" checked={Boolean(row.is_absent)} onChange={(event) => updateDraftRecord(row.id, "is_absent", event.target.checked)} />
                                Mark absent
                              </label>
                            </div>
                          ) : (row.remarks || "-")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            );
          });
        })()}

        {rows.length ? (
          <Card>
            <div style={{ display: "grid", gap: "0.65rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
                <div>
                  <div style={{ color: "#64748b", fontSize: "0.85rem" }}>Latest SGPA</div>
                  <div style={{ fontWeight: 800 }}>{progressMetrics.sgpa.toFixed(2)}</div>
                </div>
                <div>
                  <div style={{ color: "#64748b", fontSize: "0.85rem" }}>CGPA</div>
                  <div style={{ fontWeight: 800 }}>{progressMetrics.cgpa.toFixed(2)}</div>
                </div>
              </div>
              {summary?.performance_summary ? <div style={{ color: "#334155" }}>{summary.performance_summary}</div> : null}
            </div>
          </Card>
        ) : null}
      </div>
    </Modal>
  );
}

function AddMarksModal({
  isOpen,
  student,
  rows,
  assignedCourses,
  report,
  onClose,
  onChangeRow,
  onSave,
  isSaving,
}) {
  const semesters = Array.from(new Set(rows.map((r) => Number(r.semester || student?.semester || 1)))).sort((a, b) => a - b);
  const [selectedSemester, setSelectedSemester] = useState(Number(student?.semester || semesters[0] || 1));

  useEffect(() => {
    if (!isOpen) return;
    setSelectedSemester(Number(student?.semester || semesters[0] || 1));
  }, [isOpen, student?.semester, semesters]);

  if (!isOpen || !student) return null;

  const filteredRows = rows.filter((r) => Number(r.semester || student.semester || 1) === Number(selectedSemester));

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Add Marks - ${student.enrollment_no}`}
      description="Only subjects assigned to this section are shown. Enter Internal (40) + External (60) marks for each subject."
      size="xl"
      footer={
        <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem", flexWrap: "wrap" }}>
          <div style={{ color: "#475569", fontSize: "0.9rem", alignSelf: "center" }}>Total subjects: {rows.length}</div>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button className="btn" type="button" onClick={onClose}>Close</button>
            <button className="btn btn-primary" type="button" onClick={onSave} disabled={isSaving}>
              {isSaving ? "Saving..." : "Save"}
            </button>
          </div>
        </div>
      }
    >
      <div style={{ display: "grid", gap: "0.9rem" }}>
        <div style={{ display: "flex", gap: "0.6rem", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ color: "#475569" }}>Select semester:</div>
          <div>
            <select className="input" value={selectedSemester} onChange={(e) => setSelectedSemester(Number(e.target.value))}>
              {semesters.map((s) => (
                <option key={`semopt-${s}`} value={s}>Semester {s}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th align="left">Subject</th>
                <th align="center">Internal</th>
                <th align="center">External</th>
                <th align="center">Total</th>
                <th align="center">Grade</th>
                <th align="center">Points</th>
                <th align="center">Attendance</th>
                <th align="left">Remarks</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row, index) => {
                const assignedCourseEntry = assignedCourses.find((entry) => {
                  if (!entry) return false;
                  if (entry.course) return String(entry.course.id) === String(row.courseId || entry.course.id);
                  return String(entry.id || entry) === String(row.courseId);
                });
                const assignedCourse = assignedCourseEntry ? (assignedCourseEntry.course || assignedCourseEntry) : null;
                const liveGrade = getGradeInfo({
                  marks: row.is_absent ? 0 : Number(row.internal_marks || 0) + Number(row.external_marks || 0),
                  maxMarks: 100,
                  isAbsent: row.is_absent,
                });

                return (
                  <tr key={row.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{assignedCourse ? getCourseLabel(assignedCourse) : `Subject ${index + 1}`}</div>
                      <div style={{ color: "#64748b", fontSize: "0.82rem", marginTop: "0.1rem" }}>
                        {assignedCourse?.course_id || assignedCourse?.code || row.courseId || "Assigned subject"}
                      </div>
                    </td>
                    <td align="center">
                      <input
                        className="input"
                        type="number"
                        step="0.01"
                        max="40"
                        value={row.internal_marks}
                        disabled={row.is_absent}
                        onChange={(event) => onChangeRow(row.id, "internal_marks", event.target.value)}
                        style={{ width: 110 }}
                      />
                    </td>
                    <td align="center">
                      <input
                        className="input"
                        type="number"
                        step="0.01"
                        max="60"
                        value={row.external_marks}
                        disabled={row.is_absent}
                        onChange={(event) => onChangeRow(row.id, "external_marks", event.target.value)}
                        style={{ width: 110 }}
                      />
                    </td>
                    <td align="center"><strong>{Number(row.is_absent ? 0 : Number(row.internal_marks || 0) + Number(row.external_marks || 0)).toFixed(2)}</strong></td>
                    <td align="center"><strong>{liveGrade?.grade || "-"}</strong></td>
                    <td align="center"><strong>{Number(liveGrade?.points || 0).toFixed(0)}</strong></td>
                    <td align="center">
                      <input
                        className="input"
                        type="number"
                        step="0.01"
                        max="100"
                        value={row.attendance_percentage}
                        onChange={(event) => onChangeRow(row.id, "attendance_percentage", event.target.value)}
                        style={{ width: 110 }}
                      />
                    </td>
                    <td>
                      <div style={{ display: "grid", gap: "0.35rem" }}>
                        <textarea className="input" rows="2" value={row.remarks} onChange={(event) => onChangeRow(row.id, "remarks", event.target.value)} />
                        <label style={{ display: "flex", alignItems: "center", gap: "0.45rem", fontSize: "0.85rem", color: "#475569" }}>
                          <input type="checkbox" checked={row.is_absent} onChange={(event) => onChangeRow(row.id, "is_absent", event.target.checked)} />
                          Mark absent
                        </label>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {report ? (
          <Card variant="accent">
            <h3 style={{ marginTop: 0 }}>Performance Report</h3>
            <div style={{ display: "grid", gap: "0.65rem" }}>
              <div>
                <strong>Weak Subjects:</strong> {report.report.weakSubjects.length ? report.report.weakSubjects.map((entry) => getCourseLabel(entry.course)).join(", ") : "None"}
              </div>
              <div>
                <strong>Attendance:</strong> {report.report.lowAttendance ? "Low attendance flagged" : "Attendance within range"}
              </div>
              <div>
                <strong>Suggestions:</strong>
                <ul style={{ margin: "0.35rem 0 0", paddingLeft: "1.2rem" }}>
                  {report.report.suggestions.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </Card>
        ) : null}
      </div>
    </Modal>
  );
}

function IconButton({ children, title, danger = false, onClick }) {
  return (
    <button type="button" title={title} className={`student-icon-btn${danger ? " danger" : ""}`} onClick={onClick}>
      {children}
    </button>
  );
}

function EyeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
      <path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
    </svg>
  );
}
