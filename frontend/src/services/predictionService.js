import api from "./api";

export const predictionService = {
  async list(params = {}) {
    const { data } = await api.get("/predictions/", { params });
    return data;
  },
  async generate(student_id) {
    const { data } = await api.post("/predictions/generate/", { student_id });
    return data;
  },
  async facultyInsights() {
    const { data } = await api.get("/predictions/faculty_insights/");
    return data;
  },
};
