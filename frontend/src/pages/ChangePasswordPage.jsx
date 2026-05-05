import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import AlertMessage from "../components/AlertMessage";
import { useAuth } from "../context/AuthContext";

const schema = z
  .object({
    old_password: z.string().min(1, "Current password is required"),
    new_password: z.string().min(8, "New password must be at least 8 characters"),
    confirm_password: z.string().min(8, "Please confirm your new password"),
  })
  .refine((data) => data.new_password === data.confirm_password, {
    path: ["confirm_password"],
    message: "Passwords do not match",
  });

export default function ChangePasswordPage() {
  const { user, changePassword } = useAuth();
  const navigate = useNavigate();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema) });

  const onSubmit = async (values) => {
    setMessage("");
    setError("");
    try {
      await changePassword({ old_password: values.old_password, new_password: values.new_password });
      setMessage("Password changed successfully. Redirecting...");
      if (user?.role === "PRINCIPAL" || user?.role === "ADMIN") navigate("/principal");
      else if (user?.role === "FACULTY") navigate("/faculty");
      else navigate("/student");
    } catch {
      setError("Unable to change password. Check your current password and try again.");
    }
  };

  return (
    <div className="auth-page">
      <motion.div className="auth-card" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <h2>Change Password</h2>
        <p style={{ color: "#475569" }}>
          For security, you must update your password before continuing.
        </p>
        {message && <AlertMessage type="success" text={message} />}
        {error && <AlertMessage type="error" text={error} />}

        <form onSubmit={handleSubmit(onSubmit)}>
          <div className="form-group">
            <label>Current Password</label>
            <input className="input" type="password" {...register("old_password")} />
            {errors.old_password && <small style={{ color: "#b91c1c" }}>{errors.old_password.message}</small>}
          </div>

          <div className="form-group">
            <label>New Password</label>
            <input className="input" type="password" {...register("new_password")} />
            {errors.new_password && <small style={{ color: "#b91c1c" }}>{errors.new_password.message}</small>}
          </div>

          <div className="form-group">
            <label>Confirm New Password</label>
            <input className="input" type="password" {...register("confirm_password")} />
            {errors.confirm_password && <small style={{ color: "#b91c1c" }}>{errors.confirm_password.message}</small>}
          </div>

          <button className="btn btn-primary w-full" type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Updating..." : "Update Password"}
          </button>
        </form>
      </motion.div>
    </div>
  );
}
