import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { authService } from "../services/authService";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const bootstrap = async () => {
      const access = localStorage.getItem("access");
      if (!access) {
        setLoading(false);
        return;
      }

      try {
        const me = await authService.me();
        setUser(me);
        if (!localStorage.getItem("sessionStart")) {
          localStorage.setItem("sessionStart", String(Date.now()));
        }
      } catch {
        localStorage.removeItem("access");
        localStorage.removeItem("refresh");
      } finally {
        setLoading(false);
      }
    };

    bootstrap();
  }, []);

  const login = async (payload) => {
    const data = await authService.login(payload);
    localStorage.setItem("access", data.access);
    localStorage.setItem("refresh", data.refresh);
    localStorage.setItem("sessionStart", String(Date.now()));
    setUser(data.user);

    if (data.user.must_change_password) {
      navigate("/change-password");
      return;
    }

    if (data.user.role === "PRINCIPAL" || data.user.role === "ADMIN") navigate("/principal");
    else if (data.user.role === "FACULTY") navigate("/faculty");
    else navigate("/student");
  };

  const changePassword = async ({ old_password, new_password }) => {
    await authService.changePassword(old_password, new_password);
    setUser((prev) => (prev ? { ...prev, must_change_password: false } : prev));
  };

  const logout = async () => {
    const refresh = localStorage.getItem("refresh");
    try {
      if (refresh) await authService.logout(refresh);
    } catch {
      // Ignore logout API errors and clear local state.
    }
    localStorage.removeItem("access");
    localStorage.removeItem("refresh");
    localStorage.removeItem("sessionStart");
    setUser(null);
    navigate("/login");
  };

  const updateProfile = async (payload) => {
    const updated = await authService.updateProfile(payload);
    setUser(updated);
    return updated;
  };

  const value = useMemo(() => ({ user, loading, login, logout, changePassword, updateProfile }), [user, loading]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
