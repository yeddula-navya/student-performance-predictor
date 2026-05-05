export default function Table({
  columns = [],
  rows = [],
  rowKey,
  renderRow,
  emptyMessage = "No records available.",
  className = "",
}) {
  if (!rows.length) {
    return <div className="card" style={{ textAlign: "center", color: "#64748b" }}>{emptyMessage}</div>;
  }

  return (
    <div className="table-wrap">
      <table className={className}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key || column.label} align={column.align || "left"}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => renderRow(row, index, rowKey ? rowKey(row) : row.id ?? index))}
        </tbody>
      </table>
    </div>
  );
}