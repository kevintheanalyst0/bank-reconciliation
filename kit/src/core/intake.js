// Reading a user's file (CSV or Excel) into tables. Everything happens locally; nothing is uploaded.
import { decodeText, parseCsv } from "./csv.js";
import { cleanHeaders, inferSchema } from "./schema.js";
import { Dataset } from "./dataset.js";

export const MAX_ROWS = 300000;

export class IntakeError extends Error {
  constructor(code, message) { super(message); this.name = "IntakeError"; this.code = code; }
}

const isEmptyRow = (row) => row.every((v) => v === null || v === undefined || String(v).trim() === "");

function tableFromRows(name, rawRows) {
  const rows = rawRows.filter((r) => !isEmptyRow(r));
  if (rows.length === 0) return null;
  const width = Math.max(...rows.slice(0, 50).map((r) => r.length));
  const headers = cleanHeaders(Array.from({ length: width }, (_, i) => rows[0][i]));
  const body = rows.slice(1).map((r) => Array.from({ length: width }, (_, i) => (r[i] === undefined ? null : r[i])));
  return { name, headers, rows: body };
}

/**
 * Parse a file's bytes. Returns {fileName, tables: [{name, headers, rows}]}.
 * `XLSX` is the vendored SheetJS object, needed only for Excel files.
 * Throws IntakeError with a Spanish message that is safe to show to the user.
 */
export function parseBuffer(buffer, fileName, { XLSX } = {}) {
  const ext = (/\.([a-z0-9]+)$/i.exec(fileName || "") || [])[1]?.toLowerCase();
  let tables = [];
  if (ext === "csv" || ext === "txt" || ext === "tsv") {
    const t = tableFromRows(fileName, parseCsv(decodeText(buffer), ext === "tsv" ? { delimiter: "\t" } : {}));
    if (t) tables.push(t);
  } else if (ext === "xlsx" || ext === "xls" || ext === "xlsm") {
    if (!XLSX) throw new IntakeError("NO_EXCEL_SUPPORT", "No se pudo preparar la lectura de Excel.");
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b; // .xlsx / .xlsm
    const isOle = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0; // legacy .xls
    if (!isZip && !isOle) throw new IntakeError("CORRUPT", "No pudimos abrir el archivo de Excel. Revisa que no esté dañado ni protegido con contraseña.");
    let wb;
    try {
      wb = XLSX.read(bytes, { type: "array", cellDates: true });
    } catch {
      throw new IntakeError("CORRUPT", "No pudimos abrir el archivo de Excel. Revisa que no esté dañado ni protegido con contraseña.");
    }
    for (const sheetName of wb.SheetNames) {
      const raw = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, raw: true, defval: null, blankrows: false });
      const t = tableFromRows(sheetName, raw);
      if (t) tables.push(t);
    }
  } else {
    throw new IntakeError("UNSUPPORTED", "Ese tipo de archivo no es compatible. Usa un archivo de Excel (.xlsx) o CSV.");
  }
  if (tables.length === 0) throw new IntakeError("EMPTY", "El archivo no tiene datos.");
  for (const t of tables) {
    if (t.rows.length > MAX_ROWS) {
      throw new IntakeError("TOO_BIG", `El archivo tiene ${t.rows.length.toLocaleString("es-MX")} filas y el límite cómodo es ${MAX_ROWS.toLocaleString("es-MX")}. Para volúmenes mayores hay una versión en servidor.`);
    }
  }
  return { fileName, tables };
}

/** Turn a parsed table into plain records (objects keyed by header). */
export function toRecords(table) {
  return table.rows.map((r) => {
    const o = {};
    table.headers.forEach((h, i) => { o[h] = r[i]; });
    return o;
  });
}

/** Parsed table -> typed Dataset. `schema` can override the inferred types: [{name, type}]. */
export function toDataset(table, schema) {
  const inferred = inferSchema(table.headers, table.rows);
  const finalSchema = schema
    ? inferred.map((c) => schema.find((s) => s.name === c.name) || c)
    : inferred;
  return { dataset: Dataset.fromRecords(toRecords(table), finalSchema), schema: finalSchema };
}

/**
 * Check that a table has the columns a service needs.
 * required: [{key, label, aliases?: [..]}]. Returns {mapping: {key: headerName}, missing: [labels]}.
 */
export function matchColumns(headers, required) {
  const norm = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
  const byNorm = new Map(headers.map((h) => [norm(h), h]));
  const mapping = {}, missing = [];
  for (const req of required) {
    const names = [req.key, req.label, ...(req.aliases || [])].filter(Boolean).map(norm);
    const hit = names.find((n) => byNorm.has(n));
    if (hit) mapping[req.key] = byNorm.get(hit); else missing.push(req.label || req.key);
  }
  return { mapping, missing };
}
