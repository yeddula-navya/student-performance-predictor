import axios from "axios";

const normalizeApiBaseUrl = (value) => {
  const raw = (value || "").trim();
  if (!raw) return "/api";
  return raw.replace(/\/$/, "");
};

export const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL);
export const API_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, "");

if (import.meta.env.DEV) {
  // Debug helper for forwarded ports / dev tunnels.
  console.info("[API CONFIG] VITE_API_BASE_URL=", import.meta.env.VITE_API_BASE_URL);
  console.info("[API CONFIG] Effective API_BASE_URL=", API_BASE_URL);
}

const api = axios.create({
  baseURL: API_BASE_URL,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("access");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;
      const refresh = localStorage.getItem("refresh");
      if (!refresh) return Promise.reject(error);

      try {
        const res = await axios.post(`${API_BASE_URL}/auth/refresh/`, { refresh });
        localStorage.setItem("access", res.data.access);
        originalRequest.headers.Authorization = `Bearer ${res.data.access}`;
        return api(originalRequest);
      } catch (refreshError) {
        localStorage.removeItem("access");
        localStorage.removeItem("refresh");
      }
    }
    return Promise.reject(error);
  }
);

export default api;
