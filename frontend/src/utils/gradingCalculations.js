// Grading and calculation utilities
export const GRADING_SCALE = [
  { min: 90, max: 100, grade: "S", points: 10, label: "Superior" },
  { min: 80, max: 89, grade: "A", points: 9, label: "Excellent" },
  { min: 70, max: 79, grade: "B", points: 8, label: "Very Good" },
  { min: 60, max: 69, grade: "C", points: 7, label: "Good" },
  { min: 55, max: 59, grade: "D", points: 6, label: "Average" },
  { min: 50, max: 54, grade: "E", points: 5, label: "Below Average" },
  { min: 0, max: 49, grade: "F", points: 0, label: "Fail" },
];

/**
 * Calculate grade and points from marks
 * @param {number} marks - Marks obtained (0-100)
 * @returns {Object|null} { grade, points, label } or null if invalid
 */
export function calculateGradeFromMarks(marks) {
  const m = Number(marks);
  if (isNaN(m) || m < 0 || m > 100) return null;
  
  const gradeInfo = GRADING_SCALE.find((g) => m >= g.min && m <= g.max);
  return gradeInfo || null;
}

/**
 * Calculate SGPA (Semester Grade Point Average)
 * @param {Array} records - Array of academic records for a semester
 * @returns {number} SGPA rounded to 2 decimals
 */
export function calculateSGPA(records) {
  if (!records || records.length === 0) return 0.0;

  let totalQualityPoints = 0;
  let totalCredits = 0;

  records.forEach((record) => {
    const marks = Number(record.marks_obtained || 0);
    const credits = Number(record.course?.credits || 3);
    const gradeInfo = calculateGradeFromMarks(marks);
    
    if (gradeInfo && credits > 0) {
      totalQualityPoints += gradeInfo.points * credits;
      totalCredits += credits;
    }
  });

  if (totalCredits === 0) return 0.0;
  return Number((totalQualityPoints / totalCredits).toFixed(2));
}

/**
 * Calculate CGPA (Cumulative Grade Point Average)
 * @param {Array} semesterPerformances - Array of semester performances
 * @returns {number} CGPA rounded to 2 decimals
 */
export function calculateCGPA(semesterPerformances) {
  if (!semesterPerformances || semesterPerformances.length === 0) return 0.0;

  const totalQualityPoints = semesterPerformances.reduce((sum, sem) => {
    return sum + (Number(sem.sgpa || 0) * Number(sem.total_credits || 0));
  }, 0);

  const totalCredits = semesterPerformances.reduce((sum, sem) => {
    return sum + Number(sem.total_credits || 0);
  }, 0);

  if (totalCredits === 0) return 0.0;
  return Number((totalQualityPoints / totalCredits).toFixed(2));
}

/**
 * Group records by semester
 * @param {Array} records - Academic records
 * @returns {Object} Grouped by semester
 */
export function groupRecordsBySemester(records) {
  return records.reduce((acc, record) => {
    const sem = record.semester || 1;
    if (!acc[sem]) acc[sem] = [];
    acc[sem].push(record);
    return acc;
  }, {});
}

/**
 * Get color based on SGPA/CGPA value
 * @param {number} gpa - GPA value
 * @returns {string} Color code
 */
export function getGPAColor(gpa) {
  if (gpa >= 8.0) return "#22c55e"; // green
  if (gpa >= 7.0) return "#3b82f6"; // blue
  if (gpa >= 6.0) return "#f59e0b"; // amber
  return "#ef4444"; // red
}
