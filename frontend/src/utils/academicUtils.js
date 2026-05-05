export const gradeScale = [
  { min: 90, max: 100, grade: "S", points: 10 },
  { min: 80, max: 89, grade: "A", points: 9 },
  { min: 70, max: 79, grade: "B", points: 8 },
  { min: 60, max: 69, grade: "C", points: 7 },
  { min: 55, max: 59, grade: "D", points: 6 },
  { min: 50, max: 54, grade: "E", points: 5 },
  { min: 0, max: 49, grade: "F", points: 0 },
];

export const getGradeInfo = ({ marks, maxMarks = 100, isAbsent = false }) => {
  if (isAbsent) {
    return { grade: "Ab", points: 0, percent: 0 };
  }
  const numericMarks = Number(marks);
  const numericMax = Number(maxMarks || 100);
  if (Number.isNaN(numericMarks) || Number.isNaN(numericMax) || numericMax <= 0) {
    return null;
  }
  const percent = Math.min(Math.max((numericMarks / numericMax) * 100, 0), 100);
  const bucket = gradeScale.find((scale) => percent >= scale.min && percent <= scale.max) || gradeScale[gradeScale.length - 1];
  return { grade: bucket.grade, points: bucket.points, percent: Number(percent.toFixed(2)) };
};

export const calculateSgpa = (entries = []) => {
  const totals = entries.reduce(
    (acc, entry) => {
      const credits = Number(entry.credits || 0);
      const points = Number(entry.gradePoints || 0);
      if (!credits) return acc;
      acc.totalCredits += credits;
      acc.totalPoints += credits * points;
      return acc;
    },
    { totalCredits: 0, totalPoints: 0 }
  );

  if (!totals.totalCredits) return 0;
  return Number((totals.totalPoints / totals.totalCredits).toFixed(2));
};

export const calculateCgpa = (sgpas = []) => {
  if (!sgpas.length) return 0;
  const sum = sgpas.reduce((acc, val) => acc + Number(val || 0), 0);
  return Number((sum / sgpas.length).toFixed(2));
};

export const analyzePerformance = ({ entries = [], attendanceAverage = null, remarks = "" }) => {
  const weakSubjects = entries.filter((entry) => Number(entry.gradePoints || 0) <= 6);
  const lowAttendance = attendanceAverage !== null && Number(attendanceAverage) < 75;
  const suggestions = [];

  if (weakSubjects.length) {
    suggestions.push("Create a revision schedule focused on weak subjects with weekly checkpoints.");
  }
  if (lowAttendance) {
    suggestions.push("Monitor attendance weekly and set a minimum 85% target for the next month.");
  }
  if (!weakSubjects.length && !lowAttendance) {
    suggestions.push("Maintain current study rhythm and set stretch goals for the next internal test.");
  }
  if (remarks.trim()) {
    suggestions.push("Follow up on the remarks to address specific gaps highlighted by the faculty.");
  }

  return {
    weakSubjects,
    lowAttendance,
    suggestions,
  };
};

export const buildCourseCode = (name) => {
  const cleaned = String(name || "").replace(/[^a-zA-Z0-9 ]/g, " ").trim();
  if (!cleaned) return "CRS-NEW";
  const words = cleaned.split(/\s+/).filter(Boolean);
  const prefix = words.slice(0, 3).map((word) => word[0]?.toUpperCase() || "").join("");
  const hash = words.join("").length.toString().padStart(2, "0");
  return `${prefix || "CRS"}-${hash}`;
};
