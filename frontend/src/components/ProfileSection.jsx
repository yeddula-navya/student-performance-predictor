import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import AlertMessage from "./AlertMessage";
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

export default function ProfileSection() {
  const { user, updateProfile } = useAuth();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm({
    defaultValues: {
      username: user?.username || "",
      first_name: user?.first_name || "",
      last_name: user?.last_name || "",
      email: user?.email || "",
    },
  });

  const avatarUrl = useMemo(() => resolveAvatarUrl(user?.avatar), [user?.avatar]);

  const onSubmit = async (values) => {
    setMessage("");
    setError("");
    try {
      const formData = new FormData();
      formData.append("username", values.username || "");
      formData.append("first_name", values.first_name || "");
      formData.append("last_name", values.last_name || "");
      formData.append("email", values.email || "");
      if (values.avatar?.[0]) {
        formData.append("avatar", values.avatar[0]);
      }
      await updateProfile(formData);
      setMessage("Profile updated successfully.");
    } catch {
      setError("Failed to update profile.");
    }
  };

  return (
    <div className="card">
      <h3>Profile</h3>
      {message && <AlertMessage type="success" text={message} />}
      {error && <AlertMessage type="error" text={error} />}

      <div className="profile-editor-top">
        <img
          className="profile-editor-avatar"
          src={avatarUrl}
          alt="Profile"
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = "/images/default-avatar.svg";
          }}
        />
        <div>
          <p style={{ margin: 0, fontWeight: 600 }}>{user?.first_name || user?.username}</p>
          <p style={{ margin: "0.2rem 0 0", color: "#64748b" }}>{user?.role}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)}>
        <div className="form-group">
          <label>Username</label>
          <input className="input" {...register("username", { required: true })} />
        </div>
        <div className="form-group">
          <label>First Name</label>
          <input className="input" {...register("first_name")} />
        </div>
        <div className="form-group">
          <label>Last Name</label>
          <input className="input" {...register("last_name")} />
        </div>
        <div className="form-group">
          <label>Email</label>
          <input className="input" type="email" {...register("email")} />
        </div>
        <div className="form-group">
          <label>Profile Picture</label>
          <input className="input" type="file" accept="image/*" {...register("avatar")} />
        </div>
        <button className="btn btn-primary" type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving..." : "Update Profile"}
        </button>
      </form>
    </div>
  );
}
