import { motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { API_ORIGIN } from "../services/api";

function resolveAvatarUrl(avatar) {
  if (!avatar) return "/images/default-avatar.svg";
  if (avatar.startsWith("http")) return avatar;
  const normalized = avatar.startsWith("/") ? avatar : `/${avatar}`;
  try {
    return new URL(normalized, `${API_ORIGIN}/`).toString();
  } catch {
    return "/images/default-avatar.svg";
  }
}

export default function Navbar({ onMenuToggle, sidebarOpen }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [openMenu, setOpenMenu] = useState(false);
  const menuRef = useRef(null);

  const basePath = useMemo(() => {
    if (user?.role === "PRINCIPAL" || user?.role === "ADMIN") return "/principal";
    if (user?.role === "FACULTY") return "/faculty";
    return "/student";
  }, [user?.role]);

  useEffect(() => {
    if (!openMenu) return;

    const handleOutsideMenuClick = (event) => {
      if (!menuRef.current) return;
      if (menuRef.current.contains(event.target)) return;
      setOpenMenu(false);
    };

    window.addEventListener("pointerdown", handleOutsideMenuClick);
    return () => window.removeEventListener("pointerdown", handleOutsideMenuClick);
  }, [openMenu]);

  return (
    <motion.header className="topbar" initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
      <div className={`topbar-left ${sidebarOpen ? "shifted" : ""}`}>
        <button className="btn" onClick={onMenuToggle}>
          ☰
        </button>
        <strong>Hybrid AI Student Analytics</strong>
      </div>
      <div className="navbar-user-box" ref={menuRef}>
        <button className="navbar-user-trigger" onClick={() => setOpenMenu((s) => !s)}>
          <img
            className="navbar-user-avatar"
            src={resolveAvatarUrl(user?.avatar)}
            alt="Profile"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = "/images/default-avatar.svg";
            }}
          />
          <span>{user?.first_name || user?.username}</span>
        </button>
        {openMenu && (
          <div className="navbar-menu">
            <button className="btn navbar-menu-btn" onClick={() => { navigate(`${basePath}?section=profile`); setOpenMenu(false); }}>
              Profile
            </button>
            <button className="btn btn-accent navbar-menu-btn" onClick={logout}>
              Logout
            </button>
          </div>
        )}
      </div>
    </motion.header>
  );
}
