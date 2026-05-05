import api from "./api";

export const authService = {
  async login(payload) {
    const { data } = await api.post("/auth/login/", payload);
    return data;
  },
  async me() {
    const { data } = await api.get("/auth/me/");
    return data;
  },
  async logout(refresh) {
    const { data } = await api.post("/auth/logout/", { refresh });
    return data;
  },
  async changePassword(old_password, new_password) {
    const { data } = await api.post("/auth/change_password/", { old_password, new_password });
    return data;
  },
  async updateProfile(payload) {
    const { data } = await api.patch("/auth/update_profile/", payload, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data;
  },
};
