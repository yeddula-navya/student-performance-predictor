export default function LoadingSkeleton({ height = 120 }) {
  return (
    <div
      className="card"
      style={{
        height,
        background: "linear-gradient(90deg, #f3f4f6 25%, #e5e7eb 37%, #f3f4f6 63%)",
        backgroundSize: "400% 100%",
        animation: "pulse 1.4s ease infinite",
      }}
    />
  );
}
