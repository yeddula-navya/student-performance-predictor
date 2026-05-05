import { analyzePerformance, buildCourseCode, calculateCgpa, calculateSgpa, getGradeInfo } from "./academicUtils";
import { parseCsv } from "./csvUtils";

const DEFAULT_DEPARTMENT = "CSE";
const DEFAULT_SECTION = "1";

const DEPARTMENT_SHORTCUT_WORDS = new Set(["and", "of", "the", "for", "in", "on", "to", "&"]);

export const normalizeApiList = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

export const getStudentName = (profile) => {
  const firstName = profile?.user?.first_name || profile?.first_name || "";
  const lastName = profile?.user?.last_name || profile?.last_name || "";
  const username = profile?.user?.username || profile?.username || "Student";
  return `${firstName} ${lastName}`.trim() || username;
};

export const getDepartmentShortcut = (departmentName = DEFAULT_DEPARTMENT) => {
  const shortcut = String(departmentName)
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .filter((word) => !DEPARTMENT_SHORTCUT_WORDS.has(word.toLowerCase()))
    .map((word) => word[0])
    .join("")
    .toUpperCase();

  return shortcut || "UN";
};

export const getSectionLabel = (section) => {
  if (!section) return `${DEFAULT_DEPARTMENT} / ${DEFAULT_SECTION}`;
  const departmentName = section.department_name || section.department?.name || section.departmentName || DEFAULT_DEPARTMENT;
  const sectionName = section.name || section.section_name || section.sectionName || DEFAULT_SECTION;
  const departmentShortcut = getDepartmentShortcut(departmentName);
  return `${departmentName} / ${departmentShortcut} - ${sectionName}`;
};

export const getSectionKey = (section) => String(section?.id ?? section?.section ?? section?.section_id ?? getSectionLabel(section));

export const groupProfilesBySection = (profiles = [], sections = []) => {
  const sectionMap = new Map();

  sections.forEach((section) => {
    const key = getSectionKey(section);
    sectionMap.set(key, {
      key,
      id: section.id,
      sectionName: section.name || section.section_name || section.sectionName || DEFAULT_SECTION,
      departmentName: section.department_name || section.department?.name || section.departmentName || DEFAULT_DEPARTMENT,
      section,
      students: [],
    });
  });

  profiles.forEach((profile) => {
    const sectionKey = String(profile?.section?.id ?? profile?.section ?? "");
    const existing = sectionMap.get(sectionKey);
    if (existing) {
      existing.students.push(profile);
      return;
    }

    const fallbackKey = `${profile.department_name || profile.department?.name || DEFAULT_DEPARTMENT}::${profile.section_name || profile.section?.name || DEFAULT_SECTION}`;
    if (!sectionMap.has(fallbackKey)) {
      sectionMap.set(fallbackKey, {
        key: fallbackKey,
        sectionName: profile.section_name || profile.section?.name || DEFAULT_SECTION,
        departmentName: profile.department_name || profile.department?.name || DEFAULT_DEPARTMENT,
        section: profile.section || null,
        students: [],
      });
    }
    sectionMap.get(fallbackKey).students.push(profile);
  });

  return Array.from(sectionMap.values())
    .map((group) => ({
      ...group,
      avgCgpa: group.students.length
        ? Number(group.students.reduce((sum, student) => sum + Number(student.cgpa || 0), 0) / group.students.length).toFixed(2)
        : null,
      studentCount: group.students.length,
    }))
    .sort((left, right) => {
      const departmentCompare = left.departmentName.localeCompare(right.departmentName);
      return departmentCompare !== 0 ? departmentCompare : left.sectionName.localeCompare(right.sectionName);
    });
};

export const buildSectionSummary = (groups = []) => ({
  totalSections: groups.length,
  totalStudents: groups.reduce((sum, group) => sum + group.students.length, 0),
  studentsPerSection: groups.map((group) => ({
    key: group.key,
    title: `${getDepartmentShortcut(group.departmentName)} - ${group.sectionName}`,
    subtitle: "",
    count: group.students.length,
    avgCgpa: group.avgCgpa,
    students: group.students,
  })),
});

export const buildCoursePayload = ({
  course_id,
  name,
  title,
  credits,
  course_nature,
  course_category,
  credit_mode,
}) => {
  const finalTitle = title || name;
  const normalizedNature = String(course_nature || "THEORY").toUpperCase() === "LAB" ? "LAB" : "THEORY";
  const normalizedCategory = String(course_category || "CORE").toUpperCase() === "OPEN_ELECTIVE" ? "OPEN_ELECTIVE" : "CORE";
  const normalizedCreditMode = String(credit_mode || "CREDIT").toUpperCase() === "NON_CREDIT" ? "NON_CREDIT" : "CREDIT";

  return {
    course_id: String(course_id || "").trim() || buildCourseCode(finalTitle),
    code: String(course_id || "").trim() || buildCourseCode(finalTitle),
    title: finalTitle,
    credits: normalizedCreditMode === "NON_CREDIT" ? 0 : Number(credits || 0),
    assessment_type: "EXTERNAL",
    course_nature: normalizedNature,
    course_category: normalizedCategory,
    credit_mode: normalizedCreditMode,
  };
};

export const createSampleCourses = () => [
  { course_id: "CS101", title: "Mathematics for Computing", course_nature: "THEORY", course_category: "CORE", credit_mode: "CREDIT", credits: 3 },
  { course_id: "CS102L", title: "Physics Laboratory", course_nature: "LAB", course_category: "CORE", credit_mode: "CREDIT", credits: 2 },
  { course_id: "CS201", title: "Data Structures", course_nature: "THEORY", course_category: "CORE", credit_mode: "CREDIT", credits: 3 },
  { course_id: "CS202", title: "Digital Logic Design", course_nature: "THEORY", course_category: "CORE", credit_mode: "CREDIT", credits: 3 },
  { course_id: "CS203", title: "Communication Skills", course_nature: "THEORY", course_category: "CORE", credit_mode: "NON_CREDIT", credits: 0 },
  { course_id: "CS204L", title: "Programming Lab", course_nature: "LAB", course_category: "CORE", credit_mode: "CREDIT", credits: 2 },
  { course_id: "CS301", title: "Database Management Systems", course_nature: "THEORY", course_category: "CORE", credit_mode: "CREDIT", credits: 3 },
  { course_id: "CS302", title: "Operating Systems", course_nature: "THEORY", course_category: "CORE", credit_mode: "CREDIT", credits: 3 },
  { course_id: "CS303", title: "Computer Networks", course_nature: "THEORY", course_category: "CORE", credit_mode: "CREDIT", credits: 3 },
  { course_id: "CS304", title: "Web Technologies", course_nature: "THEORY", course_category: "CORE", credit_mode: "CREDIT", credits: 3 },
  { course_id: "CS401", title: "Machine Learning Basics", course_nature: "THEORY", course_category: "CORE", credit_mode: "CREDIT", credits: 3 },
  { course_id: "CS402", title: "Artificial Intelligence", course_nature: "THEORY", course_category: "CORE", credit_mode: "CREDIT", credits: 3 },
  { course_id: "OE501", title: "Design Thinking", course_nature: "THEORY", course_category: "OPEN_ELECTIVE", credit_mode: "CREDIT", credits: 2 },
  { course_id: "OE502", title: "Entrepreneurship", course_nature: "THEORY", course_category: "OPEN_ELECTIVE", credit_mode: "CREDIT", credits: 2 },
  { course_id: "OE503", title: "Financial Literacy", course_nature: "THEORY", course_category: "OPEN_ELECTIVE", credit_mode: "NON_CREDIT", credits: 0 },
  { course_id: "CS405L", title: "IoT Systems", course_nature: "LAB", course_category: "CORE", credit_mode: "CREDIT", credits: 2 },
  { course_id: "CS406", title: "Cyber Security", course_nature: "THEORY", course_category: "CORE", credit_mode: "CREDIT", credits: 3 },
];

export const buildCourseCsv = (courses = createSampleCourses()) => {
  const header = "course_id,title,course_nature,course_category,credit_mode,credits";
  const rows = courses.map(
    (course) =>
      `${course.course_id},${course.title},${course.course_nature},${course.course_category},${course.credit_mode},${course.credits}`
  );
  return [header, ...rows].join("\n");
};

export const downloadTextFile = (fileName, content, mimeType = "text/csv") => {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
};

export const parseCourseUploadRows = (text) =>
  parseCsv(text)
    .map((row) => ({
      course_id: row.course_id || row.code || "",
      title: row.title || row.name || row.course || "",
      course_nature: String(row.course_nature || row.type || "THEORY").toUpperCase().replace(/\s+/g, "_"),
      course_category: String(row.course_category || "CORE").toUpperCase().replace(/\s+/g, "_"),
      credit_mode: String(row.credit_mode || "CREDIT").toUpperCase().replace(/\s+/g, "_"),
      credits: Number(row.credits || 0),
    }))
    .filter((row) => row.title);

export const buildPerformanceReport = ({ records = [], attendanceAverage = null, remarks = "" }) => {
  const enrichedRecords = records.map((record) => ({
    ...record,
    gradeInfo: getGradeInfo({ marks: record.marks_obtained, maxMarks: record.max_marks, isAbsent: record.is_absent }),
  }));

  const gradeEntries = enrichedRecords.map((record) => ({
    credits: Number(record.course?.credits || record.credits || 0),
    gradePoints: Number(record.gradeInfo?.points || 0),
  }));

  const sgpa = calculateSgpa(gradeEntries);

  return {
    records: enrichedRecords,
    sgpa,
    cgpa: calculateCgpa([sgpa]),
    report: analyzePerformance({
      entries: enrichedRecords.map((record) => ({
        ...record,
        gradePoints: record.gradeInfo?.points || 0,
      })),
      attendanceAverage,
      remarks,
    }),
  };
};