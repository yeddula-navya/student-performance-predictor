import api from "./api";

export const analyticsService = {
  async getFacultyDashboard(params = {}) {
    const { data } = await api.get("/sections/dashboard_summary/", { params });
    return data;
  },
};

export default analyticsService;