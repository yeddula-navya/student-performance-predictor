import api from "./api";

export const studentService = {
  async getProfiles(params = {}) {
    const { data } = await api.get("/students/", { params });
    // Handle pagination: if results is paginated, fetch all pages
    let allResults = Array.isArray(data) ? data : (data.results || []);

    if (data.next) {
      let nextUrl = data.next;
      while (nextUrl) {
        // api.get accepts absolute next URLs returned by DRF
        const nextData = await api.get(nextUrl).then((res) => res.data);
        allResults = allResults.concat(nextData.results || []);
        nextUrl = nextData.next;
      }
    }

    return allResults;
  },
  async getProfileSummary(id) {
    const { data } = await api.get(`/students/${id}/performance_summary/`);
    return data;
  },
  async getElectives(id) {
    const { data } = await api.get(`/students/${id}/electives/`);
    return data;
  },
  async selectElectives(id, payload) {
    const { data } = await api.post(`/students/${id}/electives/`, payload);
    return data;
  },
  async createProfile(payload) {
    const { data } = await api.post("/students/", payload);
    return data;
  },
  async createStudentWithLogin(payload) {
    const { data } = await api.post("/students/create_with_login/", payload);
    return data;
  },
  async deleteProfile(id) {
    const { data } = await api.delete(`/students/${id}/`);
    return data;
  },
  async getAcademicRecords(params = {}) {
    const { data } = await api.get("/academic-records/", { params });
    return data;
  },
  async createAcademicRecord(payload) {
    const { data } = await api.post("/academic-records/", payload);
    return data;
  },
  async updateAcademicRecord(id, payload) {
    const { data } = await api.patch(`/academic-records/${id}/`, payload);
    return data;
  },
  async updateProfile(id, payload) {
    const { data } = await api.patch(`/students/${id}/`, payload);
    return data;
  },
  async getCourses() {
    const { data } = await api.get("/courses/");
    // Handle pagination for course catalog lists.
    let allResults = Array.isArray(data) ? data : (data.results || []);

    if (data.next) {
      let nextUrl = data.next;
      while (nextUrl) {
        const nextData = await api.get(nextUrl).then((res) => res.data);
        allResults = allResults.concat(nextData.results || []);
        nextUrl = nextData.next;
      }
    }

    return allResults;
  },
  async createCourse(payload) {
    const { data } = await api.post("/courses/", payload);
    return data;
  },
  async getDepartments(params = {}) {
    const { data } = await api.get("/departments/", { params });
    return data;
  },
  async createDepartment(payload) {
    const { data } = await api.post("/departments/", payload);
    return data;
  },
  async updateDepartment(id, payload) {
    const { data } = await api.patch(`/departments/${id}/`, payload);
    return data;
  },
  async getSections(params = {}) {
    const { data } = await api.get("/sections/", { params });
    return data;
  },
  async assignCoursesToSection(sectionId, payload) {
    const { data } = await api.post(`/sections/${sectionId}/assign_courses/`, payload);
    return data;
  },
  async assignOpenElectives(sectionId, payload) {
    const { data } = await api.post(`/sections/${sectionId}/assign_open_electives/`, payload);
    return data;
  },
  async setSectionCoursePolicy(sectionId, payload) {
    const { data } = await api.patch(`/sections/${sectionId}/set_course_policy/`, payload);
    return data;
  },
  async bulkUploadCourses(payload) {
    const { data } = await api.post("/courses/bulk_upload/", payload);
    return data;
  },
  async createSection(payload) {
    const { data } = await api.post("/sections/", payload);
    return data;
  },
  async updateSection(id, payload) {
    const { data } = await api.patch(`/sections/${id}/`, payload);
    return data;
  },
  async deleteDepartment(id) {
    const { data } = await api.delete(`/departments/${id}/`);
    return data;
  },
  async deleteSection(id) {
    const { data } = await api.delete(`/sections/${id}/`);
    return data;
  },
  async bulkUploadStudents(formData) {
    const { data } = await api.post("/students/bulk_upload/", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data;
  },
  async requestStudentProfileUpdate(studentId, payload) {
    const { data } = await api.post(`/students/${studentId}/request_update/`, payload);
    return data;
  },
  async reviewStudentProfileUpdate(studentId, request_id, approve) {
    const { data } = await api.post(`/students/${studentId}/review_change_request/`, {
      request_id,
      approve,
    });
    return data;
  },
  async listStudentProfileChangeRequests(params = {}) {
    const { data } = await api.get("/students/change_requests/", { params });
    return data;
  },
  async publishResults(studentIds) {
    const { data } = await api.post("/academic-records/publish_results/", {
      student_ids: studentIds,
    });
    return data;
  },
};
