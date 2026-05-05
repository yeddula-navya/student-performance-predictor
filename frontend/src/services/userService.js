import api from "./api";

export const userService = {
  async list(params = {}) {
    const { data } = await api.get("/users/", { params });
    // Handle pagination: if results is paginated, fetch all pages
    let allResults = Array.isArray(data) ? data : (data.results || []);
    
    if (data.next) {
      // If there are more pages, fetch them all
      let nextUrl = data.next;
      while (nextUrl) {
        const nextData = await api.get(nextUrl).then(res => res.data);
        allResults = allResults.concat(nextData.results || []);
        nextUrl = nextData.next;
      }
    }
    
    return allResults;
  },
  async create(payload) {
    const { data } = await api.post("/users/", payload);
    return data;
  },
  async update(id, payload) {
    const { data } = await api.patch(`/users/${id}/`, payload);
    return data;
  },
  async requestLoginChange(payload) {
    const { data } = await api.post("/users/request_login_change/", payload);
    return data;
  },
  async listLoginChangeRequests(params = {}) {
    const { data } = await api.get("/login-change-requests/", { params });
    return data;
  },
  async reviewLoginChangeRequest(id, approve) {
    const { data } = await api.post(`/login-change-requests/${id}/review/`, { approve });
    return data;
  },
  async delete(id) {
    const { data } = await api.delete(`/users/${id}/`);
    return data;
  },
  async bulkUploadFaculty(formData) {
    const { data } = await api.post(`/users/bulk_upload/`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data;
  },
};
