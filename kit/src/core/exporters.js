// Optional downloads. Excel/CSV is an export button, never the interface.

function csvCell(v) {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** columns: [{key, label}], rows: array of objects. Returns CSV text with a BOM so Excel reads accents correctly. */
export function toCsv(columns, rows) {
  const lines = [columns.map((c) => csvCell(c.label ?? c.key)).join(",")];
  for (const r of rows) lines.push(columns.map((c) => csvCell(r[c.key])).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}

/** Build an .xlsx as bytes. `XLSX` is the vendored SheetJS object (passed in so the core stays testable). */
export function toXlsx({ XLSX, sheetName = "Datos", columns, rows }) {
  const data = [columns.map((c) => c.label ?? c.key), ...rows.map((r) => columns.map((c) => r[c.key] ?? null))];
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws["!cols"] = columns.map((c) => ({ wch: Math.max(10, String(c.label ?? c.key).length + 2) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
}
