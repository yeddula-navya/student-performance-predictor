import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { motion } from "framer-motion";
import { useAuth } from "../context/AuthContext";
import AlertMessage from "../components/AlertMessage";

const loginSchema = z.object({
  username: z.string().min(1, "Username is required"),
  password: z.string().min(1, "Password is required"),
});

export default function LoginPage() {
  const { login } = useAuth();
  const [error, setError] = useState("");
  const [portal, setPortal] = useState("PRINCIPAL");

  const portals = [
    {
      key: "PRINCIPAL",
      label: "Principal",
      title: "Principal Sign In",
      subtitle: "Access principal dashboard",
      icon: "https://cdn.jsdelivr.net/gh/hfg-gmuend/openmoji/color/svg/1F451.svg",
      heroImage: "/images/principal.jpg",
      heroTitle: "Principal Control Center",
      heroTagline: "Monitor approvals, users, and institution performance.",
      themeClass: "theme-principal",
    },
    {
      key: "FACULTY",
      label: "Faculty",
      title: "Faculty Sign In",
      subtitle: "Access faculty dashboard",
      icon: "https://cdn.jsdelivr.net/gh/hfg-gmuend/openmoji/color/svg/1F469-200D-1F3EB.svg",
      heroImage: "/images/faculty.jpg",
      heroTitle: "Faculty Workspace",
      heroTagline: "Add subjects, marks, attendance, and real-time remarks.",
      themeClass: "theme-faculty",
    },
    {
      key: "STUDENT",
      label: "Student",
      title: "Student Sign In",
      subtitle: "Access learning dashboard",
      icon: "https://cdn.jsdelivr.net/gh/hfg-gmuend/openmoji/color/svg/1F393.svg",
      heroImage: "/images/student.jpg",
      heroTitle: "Student Success Hub",
      heroTagline: "Track performance and AI-based progress insights.",
      themeClass: "theme-student",
    },
  ];

  const selectedPortal = portals.find((item) => item.key === portal) || portals[0];

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(loginSchema) });

  const onSubmit = async (values) => {
    setError("");
    try {
      await login(values);
    } catch {
      setError("Invalid credentials. Please try again.");
    }
  };

  return (
    <div className="login-v2-page">
      <div className={`login-v2-topbar ${selectedPortal.themeClass}`}>
        <img
          src="https://cdn.jsdelivr.net/gh/hfg-gmuend/openmoji/color/svg/1F393.svg"
          alt="Academy logo"
          className="login-v2-logo"
        />
        <span className="login-v2-college-name">Madanapalle Institute of Technology and Science, Angallu</span>
      </div>

      <motion.div className="login-v2-shell" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <section className={`login-v2-left ${selectedPortal.themeClass}`}>
          <div className="login-v2-decor-layer" aria-hidden="true">
            <div className="bg-orb orb-purple animate-pulse-slow" />
            <div className="bg-orb orb-blue animate-pulse-slow" />
            <div className="bg-orb orb-sky animate-float-slow" />
            <div className="bg-dot dot-a animate-float" />
            <div className="bg-dot dot-b animate-float-slow" />
            <div className="bg-dot dot-c animate-float" />
          </div>

          <motion.div className="float-chip chip-trend" animate={{ y: [0, -10, -16, -8, 0], x: [0, 10, 22, 12, 0], rotate: [0, 2, 4, 2, 0] }} transition={{ repeat: Infinity, duration: 2.9, ease: "easeInOut" }}>
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="lucide lucide-book-open login-float-book-icon"
              aria-hidden="true"
            >
              <path d="M12 7v14" />
              <path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-5a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
            </svg>
          </motion.div>
          <motion.div className="float-chip chip-people" animate={{ y: [0, -12, -18, -8, 0], x: [0, -8, -18, -10, 0], rotate: [0, -2, -4, -2, 0] }} transition={{ repeat: Infinity, duration: 3.1, ease: "easeInOut" }}>
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="lucide lucide-users login-float-users-icon"
              aria-hidden="true"
            >
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <path d="M16 3.128a4 4 0 0 1 0 7.744" />
              <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
              <circle cx="9" cy="7" r="4" />
            </svg>
          </motion.div>
          <motion.div className="float-chip chip-achieve" animate={{ y: [0, -9, -14, -7, 0], x: [0, 7, 16, 8, 0], rotate: [0, 1, 3, 1, 0] }} transition={{ repeat: Infinity, duration: 2.7, ease: "easeInOut" }}>
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="lucide lucide-award login-float-badge-icon"
              aria-hidden="true"
            >
              <path d="m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.471l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526" />
              <circle cx="12" cy="8" r="6" />
            </svg>
          </motion.div>

          <h1 className="login-v2-title">
            <span className="title-line">Study Right.</span>
            <span className="title-line">Shine Bright.</span>
          </h1>
          <h2 className="login-v2-subtitle">One Stop Solution</h2>

          <div className="login-v2-hero-illustration">
            <img src={selectedPortal.heroImage} alt={`${selectedPortal.label} portal illustration`} />
          </div>
        </section>

        <motion.form
          onSubmit={handleSubmit(onSubmit)}
          className={`login-v2-card ${selectedPortal.themeClass}`}
          initial={{ opacity: 0, x: 30 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.4 }}
        >
          <div className="login-role-switch" role="tablist" aria-label="Login role switcher">
            {portals.map((item) => (
              <button
                key={item.key}
                type="button"
                className={`role-switch-btn ${portal === item.key ? "active" : ""}`}
                onClick={() => setPortal(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <img
            src={selectedPortal.icon}
            alt="Sign in logo"
            className="login-v2-card-logo"
          />
          <h3>{selectedPortal.title}</h3>

          {error && <AlertMessage type="error" text={error} />}

          <div className="login-v2-fields">
            <div className="form-group">
              <label>Username / Email</label>
              <input className="input" placeholder="Enter username" {...register("username")} />
              {errors.username && <small style={{ color: "#b91c1c" }}>{errors.username.message}</small>}
            </div>

            <div className="form-group">
              <label>Password</label>
              <input className="input" type="password" placeholder="Enter password" {...register("password")} />
              {errors.password && <small style={{ color: "#b91c1c" }}>{errors.password.message}</small>}
            </div>

            <button className="btn btn-primary w-full" disabled={isSubmitting}>
              {isSubmitting ? "Signing in..." : `Sign In as ${selectedPortal.label}`}
            </button>
          </div>
        </motion.form>
      </motion.div>
    </div>
  );
}
