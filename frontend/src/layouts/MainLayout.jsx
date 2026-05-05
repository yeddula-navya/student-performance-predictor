import { Outlet } from "react-router-dom";
import { useEffect, useState } from "react";
import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";
import { useAuth } from "../context/AuthContext";

export default function MainLayout() {
  const [open, setOpen] = useState(true);
  const { logout } = useAuth();

  return (
    <div className="app-shell">
      <Navbar onMenuToggle={() => setOpen(true)} sidebarOpen={open} />
      <div className={`layout ${open ? "with-sidebar" : "without-sidebar"}`}>
        <Sidebar open={open} onClose={() => setOpen(false)} onLogout={logout} />
        <main className="content">
          <Outlet context={{ onLogout: logout }} />
        </main>
      </div>
    </div>
  );
}
