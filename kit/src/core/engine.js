// Filtering and aggregation engine: the Power BI/Tableau-style behaviour (slicers, cross-filtering, drill-down)
// without any screen dependency, so it can be tested alone and reused on a server.

export class Engine {
  constructor(dataset) {
    this.ds = dataset;
    this.filterMap = new Map(); // column -> {kind: "in", values: Set} | {kind: "range", min, max}
    this.version = 0;
    this.listeners = new Set();
    this.maskCache = new Map();
  }

  // ---------- filter state ----------
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  _changed() {
    this.version++;
    this.maskCache.clear();
    for (const fn of this.listeners) fn(this);
  }

  has(column) { return this.filterMap.has(column); }

  /** Keep only rows whose value is one of `values` (labels for text columns, numbers otherwise). Empty clears. */
  setIn(column, values) {
    this.ds.column(column);
    if (!values || values.length === 0) { if (this.filterMap.delete(column)) this._changed(); return; }
    this.filterMap.set(column, { kind: "in", values: new Set(values) });
    this._changed();
  }

  /** Select/unselect one value, as when clicking a bar or a slicer item. */
  toggle(column, value) {
    const cur = this.filterMap.get(column);
    const set = new Set(cur && cur.kind === "in" ? cur.values : []);
    if (set.has(value)) set.delete(value); else set.add(value);
    this.setIn(column, [...set]);
  }

  /** Replace the selection with a single value (a plain click), or clear it if it was the only one selected. */
  select(column, value) {
    const cur = this.filterMap.get(column);
    if (cur && cur.kind === "in" && cur.values.size === 1 && cur.values.has(value)) this.setIn(column, []);
    else this.setIn(column, [value]);
  }

  setRange(column, min, max) {
    this.ds.column(column);
    const lo = Number.isFinite(min) ? min : -Infinity;
    const hi = Number.isFinite(max) ? max : Infinity;
    if (lo === -Infinity && hi === Infinity) { if (this.filterMap.delete(column)) this._changed(); return; }
    this.filterMap.set(column, { kind: "range", min: lo, max: hi });
    this._changed();
  }

  clear(column) { if (this.filterMap.delete(column)) this._changed(); }
  clearAll() { if (this.filterMap.size) { this.filterMap.clear(); this._changed(); } }

  selected(column) {
    const f = this.filterMap.get(column);
    return f && f.kind === "in" ? [...f.values] : [];
  }

  /** Serializable copy of the filters (for the URL hash or for saving a view). */
  snapshot() {
    return [...this.filterMap].map(([column, f]) =>
      f.kind === "in" ? { column, kind: "in", values: [...f.values] } : { column, kind: "range", min: f.min, max: f.max });
  }

  restore(snapshot) {
    this.filterMap.clear();
    for (const f of snapshot || []) {
      if (!this.ds.has(f.column)) continue;
      if (f.kind === "in" && Array.isArray(f.values) && f.values.length) this.filterMap.set(f.column, { kind: "in", values: new Set(f.values) });
      else if (f.kind === "range") this.filterMap.set(f.column, { kind: "range", min: f.min ?? -Infinity, max: f.max ?? Infinity });
    }
    this._changed();
  }

  // ---------- row selection ----------
  /** 1 for rows that pass every filter except those on the columns in `exclude`. */
  mask(exclude = []) {
    const key = exclude.length ? [...exclude].sort().join("\u0001") : "";
    const cached = this.maskCache.get(key);
    if (cached) return cached;
    const n = this.ds.rowCount;
    const m = new Uint8Array(n).fill(1);
    for (const [column, f] of this.filterMap) {
      if (exclude.includes(column)) continue;
      const col = this.ds.column(column);
      if (f.kind === "in") {
        if (col.type === "text") {
          const codes = new Set();
          for (const v of f.values) { const c = col.index.get(v); if (c !== undefined) codes.add(c); }
          for (let i = 0; i < n; i++) if (m[i] && !codes.has(col.codes[i])) m[i] = 0;
        } else {
          for (let i = 0; i < n; i++) if (m[i] && !f.values.has(col.data[i])) m[i] = 0;
        }
      } else {
        const data = col.data;
        if (!data) continue;
        for (let i = 0; i < n; i++) { const v = data[i]; if (m[i] && !(v >= f.min && v <= f.max)) m[i] = 0; }
      }
    }
    this.maskCache.set(key, m);
    return m;
  }

  count(exclude = []) {
    const m = this.mask(exclude);
    let c = 0;
    for (let i = 0; i < m.length; i++) c += m[i];
    return c;
  }

  // ---------- aggregation ----------
  /**
   * Group and aggregate. dims: column names (0, 1 or 2). measures: [{name, op, column}] with op in
   * sum|count|avg|min|max|distinct. `exclude` lists columns whose own filter is ignored (so a chart keeps showing
   * the options of the slicer it belongs to). Returns rows [{<dim>: value, <measure>: number}].
   */
  query({ dims = [], measures, exclude = [], sort, limit } = {}) {
    const ds = this.ds;
    const m = this.mask(exclude);
    const n = ds.rowCount;
    const dimCols = dims.map((d) => ds.column(d));
    const mCols = measures.map((s) => (s.column ? ds.column(s.column) : null));
    const groups = new Map();
    const nm = measures.length;

    const keyOf = (i) => {
      if (dimCols.length === 0) return "";
      let k = "";
      for (let d = 0; d < dimCols.length; d++) {
        const c = dimCols[d];
        const v = c.type === "text" ? c.codes[i] : c.data[i];
        k += (d ? "\u0001" : "") + v;
      }
      return k;
    };

    for (let i = 0; i < n; i++) {
      if (!m[i]) continue;
      let skip = false;
      for (const c of dimCols) {
        if (c.type === "text" ? c.codes[i] < 0 : Number.isNaN(c.data[i])) { skip = true; break; }
      }
      if (skip) continue;
      const k = keyOf(i);
      let g = groups.get(k);
      if (!g) {
        g = { row: i, acc: new Array(nm).fill(0), cnt: new Array(nm).fill(0), min: new Array(nm).fill(Infinity), max: new Array(nm).fill(-Infinity), sets: new Array(nm).fill(null) };
        groups.set(k, g);
      }
      for (let s = 0; s < nm; s++) {
        const { op } = measures[s];
        const col = mCols[s];
        if (op === "count" && !col) { g.cnt[s]++; continue; }
        let v;
        if (col.type === "text") {
          const c = col.codes[i];
          if (c < 0) continue;
          if (op === "distinct") { (g.sets[s] ||= new Set()).add(c); }
          else if (op === "count") g.cnt[s]++;
          continue;
        }
        v = col.data[i];
        if (Number.isNaN(v)) continue;
        if (op === "sum" || op === "avg") { g.acc[s] += v; g.cnt[s]++; }
        else if (op === "count") g.cnt[s]++;
        else if (op === "min") { if (v < g.min[s]) g.min[s] = v; }
        else if (op === "max") { if (v > g.max[s]) g.max[s] = v; }
        else if (op === "distinct") (g.sets[s] ||= new Set()).add(v);
      }
    }

    const rows = [];
    for (const g of groups.values()) {
      const out = {};
      dimCols.forEach((c, d) => { out[dims[d]] = ds.valueAt(c.name, g.row); });
      measures.forEach((s, idx) => {
        let v;
        switch (s.op) {
          case "sum": v = g.acc[idx]; break;
          case "avg": v = g.cnt[idx] ? g.acc[idx] / g.cnt[idx] : null; break;
          case "count": v = g.cnt[idx]; break;
          case "min": v = g.min[idx] === Infinity ? null : g.min[idx]; break;
          case "max": v = g.max[idx] === -Infinity ? null : g.max[idx]; break;
          case "distinct": v = g.sets[idx] ? g.sets[idx].size : 0; break;
          default: throw new Error(`Operación desconocida: ${s.op}`);
        }
        out[s.name] = v;
      });
      rows.push(out);
    }
    if (dimCols.length === 0 && rows.length === 0) {
      const out = {};
      measures.forEach((s) => { out[s.name] = s.op === "avg" || s.op === "min" || s.op === "max" ? null : 0; });
      rows.push(out);
    }
    if (sort) {
      const { by, desc } = sort;
      rows.sort((a, b) => {
        const x = a[by], y = b[by];
        const cmp = typeof x === "string" || typeof y === "string" ? String(x).localeCompare(String(y), "es") : x - y;
        return desc ? -cmp : cmp;
      });
    }
    return limit ? rows.slice(0, limit) : rows;
  }

  /** Aggregate with no grouping: returns one object of measure values. */
  totals(measures, exclude = []) { return this.query({ measures, exclude })[0]; }

  /** Distinct values of a column with their row counts under the current filters (for slicer lists). */
  distinct(column, { exclude = [column] } = {}) {
    return this.query({ dims: [column], measures: [{ name: "n", op: "count" }], exclude, sort: { by: "n", desc: true } })
      .map((r) => ({ value: r[column], count: r.n }));
  }

  /** Min and max of a numeric/date column among the filtered rows (ignoring the column's own filter). */
  extent(column, exclude = [column]) {
    const col = this.ds.column(column);
    const m = this.mask(exclude);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < m.length; i++) {
      if (!m[i]) continue;
      const v = col.data[i];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    return lo === Infinity ? null : { min: lo, max: hi };
  }

  /**
   * Detail rows for a table: search across text columns, sort, paginate. Returns {total, rows}.
   * rows are plain objects with raw values (text, number, day number).
   */
  rows({ columns, search = "", sortBy, desc = false, offset = 0, limit = 50, exclude = [] } = {}) {
    const ds = this.ds;
    const cols = columns || ds.names();
    const m = this.mask(exclude);
    const q = search.trim().toLowerCase();
    const textCols = cols.filter((c) => ds.column(c).type === "text");
    let ids = [];
    for (let i = 0; i < ds.rowCount; i++) {
      if (!m[i]) continue;
      if (q) {
        let hit = false;
        for (const c of textCols) {
          const v = ds.valueAt(c, i);
          if (v && v.toLowerCase().includes(q)) { hit = true; break; }
        }
        if (!hit) continue;
      }
      ids.push(i);
    }
    if (sortBy) {
      const col = ds.column(sortBy);
      const val = col.type === "text" ? (i) => (col.codes[i] < 0 ? "" : col.dict[col.codes[i]]) : (i) => col.data[i];
      ids.sort((a, b) => {
        const x = val(a), y = val(b);
        const cmp = col.type === "text" ? x.localeCompare(y, "es") : (Number.isNaN(x) ? 1 : Number.isNaN(y) ? -1 : x - y);
        return desc ? -cmp : cmp;
      });
    }
    const total = ids.length;
    ids = ids.slice(offset, offset + limit);
    const rows = ids.map((i) => {
      const o = {};
      for (const c of cols) o[c] = ds.valueAt(c, i);
      return o;
    });
    return { total, rows };
  }
}
