import { calculateGradeFromMarks } from "../utils/gradingCalculations";

/**
 * Analyze student performance and generate insights
 */
export const performanceAnalytics = {
  /**
   * Identify weak subjects based on marks
   */
  getWeakSubjects: (records, threshold = 60) => {
    if (!records || records.length === 0) return [];

    const weak = records
      .filter((r) => Number(r.marks_obtained || 0) < threshold)
      .map((r) => ({
        subject: r.course?.title || r.course?.code || "Unknown",
        marks: Number(r.marks_obtained || 0),
        threshold,
        gap: threshold - Number(r.marks_obtained || 0),
      }))
      .sort((a, b) => b.gap - a.gap);

    return weak;
  },

  /**
   * Check attendance issues
   */
  getAttendanceIssues: (records, minAttendance = 75) => {
    if (!records || records.length === 0) return [];

    return records
      .filter((r) => Number(r.attendance_percentage || 0) < minAttendance)
      .map((r) => ({
        subject: r.course?.title || r.course?.code || "Unknown",
        attendance: Number(r.attendance_percentage || 0),
        minRequired: minAttendance,
        shortfall: minAttendance - Number(r.attendance_percentage || 0),
      }))
      .sort((a, b) => a.attendance - b.attendance);
  },

  /**
   * Identify failing subjects
   */
  getFailingSubjects: (records) => {
    if (!records || records.length === 0) return [];

    return records
      .filter((r) => {
        const marks = Number(r.marks_obtained || 0);
        const grade = calculateGradeFromMarks(marks);
        return grade && grade.grade === "F";
      })
      .map((r) => ({
        subject: r.course?.title || r.course?.code || "Unknown",
        marks: Number(r.marks_obtained || 0),
        credits: r.course?.credits || 3,
      }));
  },

  /**
   * Get performance summary and recommendations
   */
  generateReport: (records, studentName = "Student") => {
    const weakSubjects = performanceAnalytics.getWeakSubjects(records, 60);
    const attendanceIssues = performanceAnalytics.getAttendanceIssues(records, 75);
    const failingSubjects = performanceAnalytics.getFailingSubjects(records);

    const insights = [];
    const recommendations = [];

    // Failing subjects analysis
    if (failingSubjects.length > 0) {
      insights.push({
        type: "critical",
        title: "⚠️ Failing Subjects",
        message: `${studentName} is failing ${failingSubjects.length} subject(s). Immediate intervention required.`,
        details: failingSubjects,
      });
      recommendations.push(
        "Schedule one-on-one mentoring sessions",
        "Provide additional study materials and resources",
        "Consider remedial classes for failing subjects"
      );
    }

    // Weak subjects analysis
    if (weakSubjects.length > 0) {
      insights.push({
        type: "warning",
        title: "📚 Weak Subjects",
        message: `${studentName} needs improvement in ${weakSubjects.length} subject(s).`,
        details: weakSubjects,
      });
      recommendations.push(
        "Focus on understanding fundamental concepts",
        "Practice problem-solving regularly",
        "Attend tutoring sessions for weak areas"
      );
    }

    // Attendance issues
    if (attendanceIssues.length > 0) {
      insights.push({
        type: "warning",
        title: "📍 Attendance Concern",
        message: `Attendance is below 75% in ${attendanceIssues.length} subject(s).`,
        details: attendanceIssues,
      });
      recommendations.push(
        "Ensure regular class attendance",
        "Communicate any issues affecting attendance",
        "Make up missed classes/material"
      );
    }

    // Strong performance
    const strongSubjects = records.filter((r) => {
      const marks = Number(r.marks_obtained || 0);
      return marks >= 80;
    });

    if (strongSubjects.length > 0 && failingSubjects.length === 0 && weakSubjects.length === 0) {
      insights.push({
        type: "success",
        title: "✨ Strong Performance",
        message: `${studentName} is performing well. Maintain consistency and explore advanced topics.`,
        details: [],
      });
      recommendations.push(
        "Continue current study approach",
        "Help peers by peer tutoring",
        "Explore advanced topics in areas of strength"
      );
    }

    return {
      summary: {
        totalSubjects: records.length,
        passingSubjects: records.length - failingSubjects.length,
        failingSubjects: failingSubjects.length,
        averageMarks: (records.reduce((sum, r) => sum + Number(r.marks_obtained || 0), 0) / records.length).toFixed(2),
      },
      insights,
      recommendations,
      generatedAt: new Date().toISOString(),
    };
  },
};

export default performanceAnalytics;
