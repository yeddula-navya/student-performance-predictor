export default function AlertMessage({ type = "info", text }) {
  const colorMap = {
    info: "#1d4ed8",
    success: "#15803d",
    error: "#b91c1c",
  };

  return (
    <div
      style={{
        borderLeft: `4px solid ${colorMap[type]}`,
        padding: "0.8rem",
        borderRadius: "8px",
        background: "#fff",
        marginBottom: "1rem",
      }}
    >
      {text}
    </div>
  );
}
