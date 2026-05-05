import { motion } from "framer-motion";

export default function DashboardCard({ title, value, subtitle }) {
  return (
    <motion.div
      className="card card-hover"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
    >
      <p style={{ margin: 0, color: "#6b7280" }}>{title}</p>
      <h2 style={{ margin: "0.4rem 0" }}>{value}</h2>
      <small>{subtitle}</small>
    </motion.div>
  );
}
