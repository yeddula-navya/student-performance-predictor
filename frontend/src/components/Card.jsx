const variantStyles = {
  default: { backgroundColor: "#ffffff", borderColor: "#e5e7eb" },
  primary: { backgroundColor: "#eff6ff", borderColor: "#bfdbfe" },
  accent: { backgroundColor: "#fff7ed", borderColor: "#fed7aa" },
  success: { backgroundColor: "#f0fdf4", borderColor: "#bbf7d0" },
  danger: { backgroundColor: "#fef2f2", borderColor: "#fecaca" },
};

export default function Card({
  children,
  className = "",
  variant = "default",
  hover = false,
  onClick,
  as: Component = "div",
  style = {},
}) {
  const resolvedVariant = variantStyles[variant] || variantStyles.default;

  return (
    <Component
      className={[
        "card",
        hover ? "card-hover" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      onClick={onClick}
      style={{
        borderColor: resolvedVariant.borderColor,
        background: resolvedVariant.backgroundColor,
        cursor: onClick ? "pointer" : style.cursor,
        ...style,
      }}
    >
      {children}
    </Component>
  );
}
