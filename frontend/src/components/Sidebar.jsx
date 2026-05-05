import { NavLink } from "react-router-dom";
import { useMemo } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function Sidebar({ open, onClose, onLogout }) {
  const { user } = useAuth();
  const location = useLocation();

  const basePath = useMemo(() => {
    if (user?.role === "PRINCIPAL" || user?.role === "ADMIN") return "/principal";
    if (user?.role === "FACULTY") return "/faculty";
    return "/student";
  }, [user?.role]);

  const currentSection = new URLSearchParams(location.search).get("section") || "dashboard";

  const renderIcon = (key) => {
    const commonProps = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
    switch (key) {
      case "dashboard":
        return (
          <svg {...commonProps} className="icon icon-dashboard">
            <rect x="3" y="3" width="8" height="8" />
            <rect x="13" y="3" width="8" height="8" />
            <rect x="3" y="13" width="8" height="8" />
            <rect x="13" y="13" width="8" height="8" />
          </svg>
        );
      case "student-progress":
        return (
          <svg {...commonProps} className="icon icon-progress">
            <path d="M3 3v18h18" />
            <path d="M7 14l3-4 4 5 5-8" />
          </svg>
        );
      case "manage-students":
        return (
          <svg {...commonProps} className="icon icon-manage-students">
            <path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <circle cx="17" cy="7" r="3" />
          </svg>
        );
      case "add-students":
        return (
          <svg {...commonProps} className="icon icon-add-student">
            <path d="M12 12v6" />
            <path d="M9 15h6" />
            <circle cx="12" cy="7" r="3" />
          </svg>
        );
      case "add-faculty":
        return (
          <svg {...commonProps} className="icon icon-add-faculty">
            <path d="M12 12v6" />
            <path d="M9 15h6" />
            <circle cx="12" cy="7" r="3" />
          </svg>
        );
      case "add-courses":
        return (
          <svg {...commonProps} className="icon icon-courses">
            <path d="M12 20l9-5-9-5-9 5 9 5z" />
            <path d="M12 12v8" />
          </svg>
        );
      case "add-department":
        return (
          <svg {...commonProps} className="icon icon-requests">
            <path d="M3 7h18" />
            <rect x="5" y="7" width="14" height="12" />
            <path d="M9 7v-2h6v2" />
          </svg>
        );
      case "pending-approvals":
        return (
          <svg {...commonProps} className="icon icon-pending">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v6l4 2" />
          </svg>
        );
      case "profile":
        return (
          <svg {...commonProps} className="icon icon-profile">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
            <circle cx="12" cy="8" r="3" />
          </svg>
        );
      case "view-results":
        return (
          <svg {...commonProps} className="icon icon-results">
            <path d="M3 3h18v18H3z" />
            <path d="M8 8h2v8H8z" />
            <path d="M12 6h2v10h-2z" />
            <path d="M16 4h2v12h-2z" />
          </svg>
        );
      default:
        return null;
    }
  };

  const sections = useMemo(() => {
    const principalSections = [
      { key: "dashboard", label: "Dashboard" },
      { key: "add-faculty", label: "Manage Faculty" },
      { key: "add-department", label: "Manage Departments" },
      { key: "profile", label: "Profile" },
    ];

    const facultySections = [
      { key: "dashboard", label: "Dashboard" },
      // Move Add Students to the top for quick access
      { key: "add-students", label: "Add Students" },
      { key: "manage-students", label: "Manage Students" },
      { key: "student-progress", label: "Student Progress" },
      { key: "add-courses", label: "Add Courses" },
      // Removed: Request Profile Changes and Login Requests per faculty preference
      { key: "profile", label: "Profile" },
    ];

    const studentSections = [
      { key: "dashboard", label: "Dashboard" },
      { key: "view-results", label: "View Results" },
      { key: "profile", label: "Profile" },
    ];

    if (user?.role === "PRINCIPAL" || user?.role === "ADMIN") return principalSections;
    if (user?.role === "FACULTY") return facultySections;
    return studentSections;
  }, [user?.role]);

  return (
    <aside className={`sidebar ${open ? "open" : "closed"}`}>
      <div className="sidebar-header">
        <h3 className="sidebar-title">Navigation</h3>
        <button type="button" className="btn sidebar-close-btn" onClick={onClose} aria-label="Close sidebar">
          x
        </button>
      </div>
      <div className="sidebar-links">
        {sections.map((section) => (
          <NavLink
            key={section.key}
            to={`${basePath}?section=${section.key}`}
            className={currentSection === section.key ? "active" : ""}
          >
            <span className="sidebar-item">
              <span className="sidebar-icon">{renderIcon(section.key)}</span>
              <span className="sidebar-label">{section.label}</span>
            </span>
          </NavLink>
        ))}
      </div>
      <button className="btn btn-accent sidebar-logout" onClick={onLogout}>Logout</button>
    </aside>
  );
}
