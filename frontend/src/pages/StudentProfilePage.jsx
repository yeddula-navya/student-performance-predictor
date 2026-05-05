import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useAuth } from "../context/AuthContext";
import { studentService } from "../services/studentService";

export default function StudentProfilePage() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);

  useEffect(() => {
    const load = async () => {
      const data = await studentService.getProfiles();
      const list = data.results || data;
      setProfile(list.find((p) => p.user?.id === user.id) || null);
    };
    load();
  }, [user.id, user.role]);

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <h2>Student Profile</h2>
      <div className="card">
        <p><strong>Name:</strong> {user.first_name} {user.last_name}</p>
        <p><strong>Username:</strong> {user.username}</p>
        <p><strong>Email:</strong> {user.email}</p>
        <p><strong>Department:</strong> {profile?.department || "-"}</p>
        <p><strong>Enrollment No:</strong> {profile?.enrollment_no || "-"}</p>
        <p><strong>Semester:</strong> {profile?.semester || "-"}</p>
        <p><strong>CGPA:</strong> {profile?.cgpa || "-"}</p>
      </div>
    </motion.div>
  );
}
