import { h, clear, download, loadScript } from "./dom.js";
import { fmt } from "../core/format.js";
import { toCsv, toXlsx } from "../core/exporters.js";
import { dayToISO, isoToDay } from "../core/values.js";

const ICONS = {
  upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
};

function svg(name) {
  const t = document.createElement("template");
  t.innerHTML = ICONS[name];
  return t.content.firstChild;
}

export const FORMATS = {
  money: (v) => fmt.money(v),
  money2: (v) => fmt.money(v, true),
  int: fmt.int,
  number: fmt.number,
  percent: fmt.percent,
  date: fmt.date,
  month: fmt.month,
  text: (v) => (v === null || v === undefined ? "" : String(v)),
};

export function formatter(name) { return typeof name === "function" ? name : FORMATS[name || "text"] || FORMATS.text; }

export function Button({ label, kind = "", small = false, onClick, title, type = "button" }) {
  return h("button", { class: `kit-btn ${kind} ${small ? "small" : ""}`.trim(), type, title, onclick: onClick }, label);
}

export function Card({ title, sub, actions, className = "", children = [] }) {
  const head = title || actions
    ? h("div", { class: "kit-card-head" }, title && h("span", { class: "kit-card-title" }, title), sub && h("span", { class: "kit-card-sub" }, sub), actions && h("div", { class: "kit-card-actions" }, actions))
    : null;
  return h("section", { class: `kit-card ${className}`.trim() }, head, children);
}

/** KPI tile with update(value, hint). */
export function KpiTile({ label, className = "" }) {
  const value = h("div", { class: "kit-kpi-value" }, "—");
  const hint = h("div", { class: "kit-kpi-hint" });
  const el = h("section", { class: `kit-card kit-kpi ${className}`.trim() }, h("div", { class: "kit-kpi-label" }, label), value, hint);
  return {
    el,
    /** tone: "good" | "warn" | "bad" | "" colours the number (and the hint, unless hintTone says otherwise): colour means something, so it is only used where a number can be good or bad. */
    update(text, hintText = "", tone = "", hintTone = tone) {
      value.textContent = text; hint.textContent = hintText;
      value.className = `kit-kpi-value${tone ? ` tone-${tone}` : ""}`; hint.className = `kit-kpi-hint${hintTone ? ` tone-${hintTone}` : ""}`;
    },
  };
}

export function Chip({ label, onRemove }) {
  return h("span", { class: "kit-chip" }, h("span", { title: label }, label), h("button", { type: "button", "aria-label": `Quitar filtro ${label}`, onclick: onRemove }, "×"));
}

export function Banner({ kind = "info", text }) {
  return h("div", { class: `kit-banner ${kind}`, role: kind === "error" ? "alert" : "status" }, text);
}

export function Empty({ title, text, action }) {
  return h("div", { class: "kit-empty" }, h("h2", {}, title), h("p", {}, text), action);
}

export function Loading(text = "Procesando…") {
  return h("div", { class: "kit-loading", role: "status" }, h("div", { class: "kit-spinner" }), h("p", {}, text));
}

/** Drag-and-drop area. Calls onFile(File). `privacy` line states that files stay in the browser. */
export function Dropzone({ title = "Arrastra tu archivo aquí", hint = "Excel (.xlsx) o CSV", accept = ".xlsx,.xls,.csv,.txt", onFile, onSample, sampleLabel = "Probar con datos de ejemplo", privacy = "Tu archivo se procesa en tu navegador y no se sube a ningún servidor." }) {
  const input = h("input", { type: "file", accept, class: "kit-sr", "aria-label": "Elegir archivo" });
  const zone = h("div", { class: "kit-drop", role: "button", tabindex: "0", "aria-label": title }, svg("upload"), h("h2", {}, title), h("p", {}, hint));
  const choose = Button({ label: "Elegir archivo", kind: "primary", onClick: (e) => { e.stopPropagation(); input.click(); } });
  const actions = h("div", { class: "actions" }, choose, onSample && Button({ label: sampleLabel, onClick: (e) => { e.stopPropagation(); onSample(); } }));
  zone.append(actions, h("div", { class: "kit-privacy" }, svg("lock"), h("span", {}, privacy)));
  const pick = (files) => { if (files && files[0]) onFile(files[0]); };
  zone.addEventListener("click", () => input.click());
  zone.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
  input.addEventListener("change", () => { pick(input.files); input.value = ""; });
  for (const ev of ["dragenter", "dragover"]) zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add("over"); });
  for (const ev of ["dragleave", "drop"]) zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove("over"); });
  zone.addEventListener("drop", (e) => pick(e.dataTransfer && e.dataTransfer.files));
  return h("div", {}, zone, input);
}

/** Checkbox-style list for a text column. Click toggles a value; counts follow the other filters. */
export function Slicer({ engine, column, label, format = "text" }) {
  const f = formatter(format);
  const list = h("div", { class: "kit-slicer-list", role: "group", "aria-label": label });
  const search = h("input", { class: "kit-slicer-search", type: "search", placeholder: "Buscar…", "aria-label": `Buscar en ${label}`, oninput: () => render() });
  const el = h("div", { class: "kit-slicer" }, h("h4", {}, label), search, list);
  let items = [];
  function render() {
    const q = search.value.trim().toLowerCase();
    const selected = new Set(engine.selected(column));
    clear(list);
    for (const { value, count } of items) {
      const text = f(value);
      if (q && !text.toLowerCase().includes(q)) continue;
      list.append(h("button", { class: "kit-slicer-item", type: "button", "aria-pressed": String(selected.has(value)), onclick: () => engine.toggle(column, value) },
        h("span", { class: "name", title: text }, text), h("span", { class: "count" }, fmt.int(count))));
    }
  }
  return {
    el,
    update() {
      items = engine.distinct(column);
      if (format === "month" || format === "date") items.sort((a, b) => String(a.value).localeCompare(String(b.value)));
      search.style.display = items.length > 8 ? "" : "none";
      render();
    },
  };
}

/** Two date inputs bound to a date column. */
export function DateRangeSlicer({ engine, column, label }) {
  const from = h("input", { class: "kit-input", type: "date", "aria-label": `${label}: desde` });
  const to = h("input", { class: "kit-input", type: "date", "aria-label": `${label}: hasta` });
  const apply = () => {
    const a = from.value ? isoToDay(from.value) : -Infinity;
    const b = to.value ? isoToDay(to.value) : Infinity;
    engine.setRange(column, a, b);
  };
  from.addEventListener("change", apply);
  to.addEventListener("change", apply);
  const el = h("div", { class: "kit-slicer" }, h("h4", {}, label), h("div", { class: "kit-daterange" }, h("div", {}, h("label", {}, "Desde"), from), h("div", {}, h("label", {}, "Hasta"), to)));
  return {
    el,
    update() {
      const ext = engine.extent(column);
      if (ext) { from.min = to.min = dayToISO(ext.min); from.max = to.max = dayToISO(ext.max); }
      const cur = engine.filterMap.get(column);
      from.value = cur && cur.kind === "range" && cur.min > -Infinity ? dayToISO(cur.min) : "";
      to.value = cur && cur.kind === "range" && cur.max < Infinity ? dayToISO(cur.max) : "";
    },
  };
}

/** Detail table over the engine's filtered rows: search, sort, pagination, optional export. */
export function DataTable({ engine, columns, pageSize = 25, exportName = "datos", vendorBase = "" }) {
  const state = { search: "", sortBy: null, desc: false, page: 0 };
  const search = h("input", { class: "kit-input", type: "search", placeholder: "Buscar en la tabla…", "aria-label": "Buscar en la tabla", oninput: (e) => { state.search = e.target.value; state.page = 0; render(); } });
  const head = h("tr");
  const body = h("tbody");
  const info = h("span", {});
  const prev = Button({ label: "Anterior", small: true, onClick: () => { state.page--; render(); } });
  const next = Button({ label: "Siguiente", small: true, onClick: () => { state.page++; render(); } });
  const exportRows = () => engine.rows({ columns: columns.map((c) => c.key), search: state.search, sortBy: state.sortBy, desc: state.desc, limit: 300000 }).rows
    .map((r) => Object.fromEntries(columns.map((c) => [c.key, c.type === "date" && r[c.key] !== null ? dayToISO(r[c.key]) : r[c.key]])));
  const exportCols = columns.map((c) => ({ key: c.key, label: c.label }));
  const tools = h("div", { class: "kit-table-tools" }, search, h("span", { class: "kit-spacer", style: "flex:1" }),
    Button({ label: "Descargar CSV", small: true, onClick: () => download(`${exportName}.csv`, toCsv(exportCols, exportRows()), "text/csv;charset=utf-8") }),
    Button({ label: "Descargar Excel", small: true, onClick: async () => {
      await loadScript(`${vendorBase}sheetjs/xlsx.full.min.js`);
      download(`${exportName}.xlsx`, toXlsx({ XLSX: window.XLSX, sheetName: "Datos", columns: exportCols, rows: exportRows() }), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    } }));
  columns.forEach((c) => {
    const th = h("th", { class: c.align === "right" || c.type === "number" || c.type === "money" ? "num" : "", scope: "col", onclick: () => {
      if (state.sortBy === c.key) state.desc = !state.desc; else { state.sortBy = c.key; state.desc = c.type === "number" || c.type === "money"; }
      state.page = 0; render();
    } }, c.label);
    c._th = th;
    head.append(th);
  });
  const el = h("div", {}, tools, h("div", { class: "kit-table-wrap" }, h("table", { class: "kit-table" }, h("thead", {}, head), body)), h("div", { class: "kit-pager" }, info, h("span", { class: "kit-spacer" }), prev, next));

  function render() {
    const { total, rows } = engine.rows({ columns: columns.map((c) => c.key), search: state.search, sortBy: state.sortBy, desc: state.desc, offset: state.page * pageSize, limit: pageSize });
    const pages = Math.max(1, Math.ceil(total / pageSize));
    if (state.page > pages - 1) { state.page = pages - 1; return render(); }
    clear(body);
    for (const r of rows) {
      body.append(h("tr", {}, columns.map((c) => {
        const f = formatter(c.format || (c.type === "date" ? "date" : "text"));
        return h("td", { class: c.align === "right" || c.type === "number" || c.type === "money" ? "num" : "" }, f(r[c.key]));
      })));
    }
    if (rows.length === 0) body.append(h("tr", {}, h("td", { colspan: String(columns.length), style: "text-align:center;color:var(--kit-text-3);padding:28px" }, "Sin resultados con los filtros actuales")));
    columns.forEach((c) => { c._th.textContent = c.label + (state.sortBy === c.key ? (state.desc ? " ↓" : " ↑") : ""); });
    const from = total === 0 ? 0 : state.page * pageSize + 1;
    info.textContent = `${fmt.int(from)}–${fmt.int(Math.min(total, (state.page + 1) * pageSize))} de ${fmt.int(total)}`;
    prev.disabled = state.page === 0;
    next.disabled = state.page >= pages - 1;
  }
  return { el, update: render };
}
