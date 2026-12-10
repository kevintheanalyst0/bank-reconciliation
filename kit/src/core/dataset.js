import { parseDate, parseNumber, dayToYMD, weekStart, weekday } from "./values.js";

export const WEEKDAYS_ES = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];

/**
 * Columnar table. Numbers and dates live in Float64Array (NaN = missing; dates are day numbers).
 * Text is dictionary-encoded: codes (Int32Array, -1 = missing) plus a dictionary of distinct strings.
 */
export class Dataset {
  constructor(rowCount) {
    this.rowCount = rowCount;
    this.cols = new Map();
  }

  /** Build from an array of plain objects and a schema [{name, type}]. */
  static fromRecords(records, schema) {
    const ds = new Dataset(records.length);
    for (const { name, type } of schema) {
      if (type === "number" || type === "date") {
        const data = new Float64Array(records.length);
        const parse = type === "number" ? parseNumber : parseDate;
        for (let i = 0; i < records.length; i++) {
          const v = parse(records[i][name]);
          data[i] = v === null ? NaN : v;
        }
        ds.cols.set(name, { name, type, data });
      } else {
        const codes = new Int32Array(records.length);
        const dict = [];
        const index = new Map();
        for (let i = 0; i < records.length; i++) {
          const raw = records[i][name];
          if (raw === null || raw === undefined || String(raw).trim() === "") { codes[i] = -1; continue; }
          const s = String(raw).trim();
          let code = index.get(s);
          if (code === undefined) { code = dict.length; dict.push(s); index.set(s, code); }
          codes[i] = code;
        }
        ds.cols.set(name, { name, type: "text", codes, dict, index });
      }
    }
    return ds;
  }

  names() { return [...this.cols.keys()]; }
  has(name) { return this.cols.has(name); }

  column(name) {
    const col = this.cols.get(name);
    if (!col) throw new Error(`Columna desconocida: ${name}`);
    return col;
  }

  /** Raw value of a cell: string, number, day number, or null. */
  valueAt(name, row) {
    const col = this.column(name);
    if (col.type === "text") { const c = col.codes[row]; return c < 0 ? null : col.dict[c]; }
    const v = col.data[row];
    return Number.isNaN(v) ? null : v;
  }

  addColumn(col) { this.cols.set(col.name, col); return this; }

  /**
   * Add a text column derived from a date column: "year" (2026), "month" (2026-11), "quarter" (2026-T4),
   * "weekday" (lun..dom). Add a date column for "week" (Monday of that week).
   */
  derive(name, fromDate, unit) {
    const src = this.column(fromDate);
    if (src.type !== "date") throw new Error(`${fromDate} no es una columna de fechas`);
    const n = this.rowCount;
    if (unit === "week") {
      const data = new Float64Array(n);
      for (let i = 0; i < n; i++) { const d = src.data[i]; data[i] = Number.isNaN(d) ? NaN : weekStart(d); }
      return this.addColumn({ name, type: "date", data });
    }
    const codes = new Int32Array(n);
    const dict = [];
    const index = new Map();
    const label = (d) => {
      const { y, m } = dayToYMD(d);
      if (unit === "year") return String(y);
      if (unit === "month") return `${y}-${String(m).padStart(2, "0")}`;
      if (unit === "quarter") return `${y}-T${Math.ceil(m / 3)}`;
      if (unit === "weekday") return WEEKDAYS_ES[weekday(d)];
      throw new Error(`Unidad desconocida: ${unit}`);
    };
    if (unit === "weekday") WEEKDAYS_ES.forEach((w, i) => { dict.push(w); index.set(w, i); });
    for (let i = 0; i < n; i++) {
      const d = src.data[i];
      if (Number.isNaN(d)) { codes[i] = -1; continue; }
      const s = label(d);
      let code = index.get(s);
      if (code === undefined) { code = dict.length; dict.push(s); index.set(s, code); }
      codes[i] = code;
    }
    return this.addColumn({ name, type: "text", codes, dict, index });
  }
}
