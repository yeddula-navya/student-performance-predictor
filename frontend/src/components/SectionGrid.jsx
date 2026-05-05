// Reusable section picker for faculty flows.
export default function SectionGrid({
  sections,
  selectedKey,
  onSelectSection,
  loading = false,
  emptyMessage = "No sections available.",
  compact = false,
}) {
  if (loading) {
    return (
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "1rem" }}>
        {[...Array(3)].map((_, i) => (
          <div
            key={i}
            className="card"
            style={{ background: "linear-gradient(90deg, #f8fafc 25%, #eef2ff 37%, #f8fafc 63%)", backgroundSize: "400% 100%", minHeight: compact ? 120 : 156 }}
          />
        ))}
      </div>
    );
  }

  if (!sections || sections.length === 0) {
    return <div className="card" style={{ textAlign: "center", color: "#64748b" }}>{emptyMessage}</div>;
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "1rem" }}>
      {sections.map((section) => {
        const sectionKey = section.key ?? String(section.id ?? section.section_id ?? section.sectionKey ?? section.sectionName ?? section.name);
        const isSelected = selectedKey === sectionKey;
        const title = section.sectionName || section.name || section.title || "Section";
        const subtitle = section.departmentName || section.department_name || section.department?.name || "";
        const studentCount = Array.isArray(section.students) ? section.students.length : Number(section.studentCount || section.count || 0);
        const secondary = section.avgCgpa ? `Avg CGPA ${section.avgCgpa}` : "";
        return (
          <button
            key={sectionKey}
            type="button"
            onClick={() => onSelectSection(sectionKey)}
            className="card card-hover"
            style={{
              textAlign: "left",
              border: isSelected ? "2px solid #1e3a8a" : "1px solid #e5e7eb",
              background: isSelected ? "#eff6ff" : "#fff",
              minHeight: compact ? 120 : 156,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <div>
              <div style={{ fontWeight: 800, color: "#0f172a", fontSize: compact ? "1rem" : "1.05rem" }}>{title}</div>
              {subtitle ? <div style={{ color: "#64748b", marginTop: "0.35rem", fontSize: "0.92rem" }}>{subtitle}</div> : null}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem", alignItems: "center", marginTop: "0.8rem" }}>
              <div style={{ color: "#1e3a8a", fontSize: "0.95rem", fontWeight: 700 }}>
                {studentCount} student{studentCount !== 1 ? "s" : ""}
              </div>
              {secondary ? <div style={{ color: "#475569", fontSize: "0.85rem" }}>{secondary}</div> : null}
            </div>
          </button>
        );
      })}
    </div>
  );
}
