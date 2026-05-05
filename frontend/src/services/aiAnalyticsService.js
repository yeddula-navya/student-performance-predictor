import api from "./api";

export const aiAnalyticsService = {
  // Create a new hybrid analysis request.
  async analyze(payload) {
    const { data } = await api.post("/ai/analyze/", payload);
    return data;
  },

  // Fetch stored analyses for a student.
  async history(studentId) {
    const { data } = await api.get(`/ai/history/${studentId}/`);
    return data;
  },
};

export default aiAnalyticsService;
