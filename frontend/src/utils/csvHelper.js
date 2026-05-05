/**
 * CSV parsing and course upload utilities
 */

export const SAMPLE_COURSE_CSV = `code,title,credits,course_nature,course_category,assessment_type
CS101,Introduction to Programming,3,THEORY,CORE,EXTERNAL
CS102,Data Structures,3,THEORY,CORE,EXTERNAL
CS103,Web Development,4,THEORY,CORE,EXTERNAL
CS104,Database Management,3,THEORY,CORE,EXTERNAL
CS105,Operating Systems,3,THEORY,CORE,EXTERNAL
CS201,Advanced Algorithms,4,THEORY,CORE,EXTERNAL
CS202,System Design,3,THEORY,CORE,EXTERNAL
CS203,Cloud Computing,3,THEORY,OPEN_ELECTIVE,EXTERNAL
CS204,Machine Learning,4,THEORY,OPEN_ELECTIVE,EXTERNAL
CS205,Artificial Intelligence,4,THEORY,OPEN_ELECTIVE,EXTERNAL
CS301,Web Development Lab,2,LAB,CORE,INTERNAL
CS302,Database Lab,2,LAB,CORE,INTERNAL
CS303,Networking Lab,2,LAB,CORE,INTERNAL
EC101,Digital Electronics,3,THEORY,CORE,EXTERNAL
EC102,Circuit Analysis,3,THEORY,CORE,EXTERNAL
EC103,Microprocessors,3,THEORY,CORE,EXTERNAL
EC201,Signal Processing,4,THEORY,CORE,EXTERNAL
EC202,Control Systems,3,THEORY,CORE,EXTERNAL
EC301,Electronics Lab,2,LAB,CORE,INTERNAL
EC302,Microprocessor Lab,2,LAB,CORE,INTERNAL
MATH101,Calculus,4,THEORY,CORE,EXTERNAL
MATH102,Linear Algebra,3,THEORY,CORE,EXTERNAL
PHYS101,Physics Fundamentals,3,THEORY,CORE,EXTERNAL
ENG101,Professional Communication,3,THEORY,CORE,EXTERNAL
GEN101,Environmental Science,2,THEORY,NON_CREDIT,EXTERNAL`;

/**
 * Download sample CSV file
 */
export function downloadSampleCSV(filename = "courses_sample.csv") {
  const element = document.createElement("a");
  element.setAttribute("href", "data:text/csv;charset=utf-8," + encodeURIComponent(SAMPLE_COURSE_CSV));
  element.setAttribute("download", filename);
  element.style.display = "none";
  document.body.appendChild(element);
  element.click();
  document.body.removeChild(element);
}

/**
 * Parse CSV file and convert to JSON
 * @param {File} file - CSV file to parse
 * @returns {Promise<Array>} Array of parsed objects
 */
export async function parseCSV(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    
    reader.onload = (e) => {
      try {
        const csv = e.target.result;
        const lines = csv.trim().split("\n");
        
        if (lines.length < 2) {
          reject(new Error("CSV must contain header and at least one row"));
          return;
        }

        const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
        const data = [];

        for (let i = 1; i < lines.length; i++) {
          const values = lines[i].split(",").map((v) => v.trim());
          
          if (values.some((v) => v)) { // Skip empty rows
            const obj = {};
            headers.forEach((header, index) => {
              obj[header] = values[index] || "";
            });
            data.push(obj);
          }
        }

        resolve(data);
      } catch (error) {
        reject(new Error(`Failed to parse CSV: ${error.message}`));
      }
    };

    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsText(file);
  });
}

/**
 * Validate course data from CSV
 * @param {Array} courses - Array of course objects
 * @returns {Object} { valid: Array, errors: Array }
 */
export function validateCourses(courses) {
  const valid = [];
  const errors = [];

  courses.forEach((course, index) => {
    const rowNum = index + 2; // +1 for header, +1 for 1-based indexing
    const errors_ = [];

    if (!course.code) errors_.push("Missing course code");
    if (!course.title) errors_.push("Missing course title");
    if (!course.credits) errors_.push("Missing credits");
    if (course.credits && isNaN(Number(course.credits))) errors_.push("Credits must be a number");

    const validNatures = ["THEORY", "LAB"];
    if (course.course_nature && !validNatures.includes(course.course_nature)) {
      errors_.push(`Invalid nature. Use: ${validNatures.join(", ")}`);
    }

    const validCategories = ["CORE", "OPEN_ELECTIVE", "NON_CREDIT"];
    if (course.course_category && !validCategories.includes(course.course_category)) {
      errors_.push(`Invalid category. Use: ${validCategories.join(", ")}`);
    }

    if (errors_.length > 0) {
      errors.push({ row: rowNum, ...course, issues: errors_ });
    } else {
      valid.push({
        code: course.code,
        title: course.title,
        credits: Number(course.credits),
        course_nature: course.course_nature || "THEORY",
        course_category: course.course_category || "CORE",
        assessment_type: course.assessment_type || "EXTERNAL",
      });
    }
  });

  return { valid, errors };
}

/**
 * Export data to CSV
 * @param {Array} data - Data to export
 * @param {Array} headers - Column headers
 * @param {string} filename - Output filename
 */
export function exportToCSV(data, headers, filename = "export.csv") {
  const csv = [
    headers.join(","),
    ...data.map((row) =>
      headers.map((header) => {
        const value = row[header] || "";
        // Escape quotes in values
        return typeof value === "string" ? `"${value.replace(/"/g, '""')}"` : value;
      }).join(",")
    ),
  ].join("\n");

  const element = document.createElement("a");
  element.setAttribute("href", "data:text/csv;charset=utf-8," + encodeURIComponent(csv));
  element.setAttribute("download", filename);
  element.style.display = "none";
  document.body.appendChild(element);
  element.click();
  document.body.removeChild(element);
}
