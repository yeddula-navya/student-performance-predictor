export default function FormField({ label, children, hint, error, fullWidth = false, required = false, className = "" }) {
  return (
    <div className={className} style={{ gridColumn: fullWidth ? "1 / -1" : "auto" }}>
      <label style={{ display: "block", marginBottom: "0.35rem", fontWeight: 700, color: "#0f172a" }}>
        {label}
        {required ? <span style={{ color: "#dc2626" }}> *</span> : null}
      </label>
      {children}
      {hint ? <div style={{ marginTop: "0.35rem", color: "#64748b", fontSize: "0.85rem" }}>{hint}</div> : null}
      {error ? <div style={{ marginTop: "0.35rem", color: "#b91c1c", fontSize: "0.85rem" }}>{error}</div> : null}
    </div>
  );
}