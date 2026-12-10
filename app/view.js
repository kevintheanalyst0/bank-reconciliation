// Screens for the reconciliation. Built from the kit's components; the numbers come from ../src.
import { h, clear, Button, Banner, Dropzone } from "../kit/src/ui/index.js";
import { fmt } from "../kit/src/core/index.js";
import { explainMatch, explainUnmatchedDeposit, explainUnmatchedBook, explainWithdrawal } from "../src/index.js";

const money = (c) => fmt.money(c / 100);
const money2 = (c) => fmt.money(c / 100, true);
const plural = (n, one, many) => (n === 1 ? one : many);
const norm = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const PAGE = 40;

export const COLORS = { ok: "#1f9d55", review: "#d98a00", bad: "#d92d20", info: "#0071e3", mute: "#6e6e73" };
const PILLS = {
  ok: ["Cuadrado", COLORS.ok], review: ["Revisar", COLORS.review], nobook: ["Sin registro", COLORS.bad],
  missing: ["Sin depósito", COLORS.bad], transit: ["En camino", COLORS.info], before: ["Antes del periodo", COLORS.mute],
  double: ["Posible cobro doble", COLORS.bad], fee: ["Comisión", COLORS.mute], charge: ["Cargo", COLORS.mute],
};
function pill(key) { const [label, c] = PILLS[key]; return h("span", { class: "rc-pill", style: `background:${c}1f;color:${c}` }, label); }

/** Every line of the result as one list of "cases" the table can show, filter and sort. */
export function buildCases(result) {
  const cases = [];
  for (const m of result.matches) {
    cases.push({ key: m.id, kind: m.status, tab: m.status === "ok" ? "ok" : "review", day: m.bank.day, title: m.bank.description, bankC: m.bankC, booksC: m.booksC, diffC: m.diffC,
      why: explainMatch(m), bankLines: [m.bank], bookLines: m.books });
  }
  for (const u of result.unmatchedDeposits) {
    cases.push({ key: `U${u.bank.id}`, kind: "nobook", tab: "review", day: u.bank.day, title: u.bank.description, bankC: u.bank.depositC, booksC: null, diffC: null,
      why: explainUnmatchedDeposit(), bankLines: [u.bank], bookLines: [] });
  }
  for (const u of result.unmatchedBooks) {
    cases.push({ key: `K${u.book.id}`, kind: u.state, tab: u.state === "transit" ? "transit" : "review", day: u.book.day,
      title: [u.book.who, u.book.ref].filter(Boolean).join(" · "), bankC: null, booksC: u.book.amountC, diffC: null, why: explainUnmatchedBook(u.state), bankLines: [], bookLines: [u.book] });
  }
  for (const w of result.withdrawals) {
    cases.push({ key: `W${w.bank.id}`, kind: w.flag || "charge", tab: "out", day: w.bank.day, title: w.bank.description, bankC: w.bank.withdrawalC, booksC: null, diffC: null,
      why: explainWithdrawal(w), bankLines: [w.bank], bookLines: [], withdrawal: true, alert: w.flag === "double" });
  }
  return cases;
}

function linesTable(title, lines, kind) {
  if (!lines.length) return null;
  const rows = lines.map((l) => kind === "bank"
    ? h("tr", {}, h("td", {}, fmt.date(l.day)), h("td", {}, l.description), h("td", { class: "num" }, money2(l.depositC || l.withdrawalC)))
    : h("tr", {}, h("td", {}, fmt.date(l.day)), h("td", {}, [l.who, l.ref].filter(Boolean).join(" · ") || "—"), h("td", { class: "num" }, money2(l.amountC))));
  return h("div", { class: "rc-lines" }, h("h4", {}, title), h("table", {}, h("tbody", {}, rows)));
}

function detailRow(c, colSpan) {
  const cols = [linesTable("En el banco", c.bankLines, "bank"), linesTable(`En tus libros (${c.bookLines.length})`, c.bookLines, "book")].filter(Boolean);
  return h("tr", { class: "rc-detail" }, h("td", { colspan: String(colSpan) }, h("div", { class: "rc-detail-body" },
    h("p", { class: "rc-why" }, c.why), h("div", { class: `rc-cols ${cols.length === 2 ? "two" : ""}` }, cols))));
}

const TABS = [
  { key: "review", label: "Por revisar" }, { key: "ok", label: "Cuadrados" },
  { key: "transit", label: "En camino" }, { key: "out", label: "Cargos" },
];

/** Results screen. ctx: {result, notes, brand, ui, fileNames, onOptions, onReset, onExcel}. Returns {refresh}. */
export function renderResults(root, ctx) {
  const { result, notes, brand, ui } = ctx;
  const T = result.totals;
  clear(root);
  const cases = buildCases(result);
  const count = (tab) => cases.filter((c) => c.tab === tab).length;

  const header = h("header", { class: "kit-header" }, h("div", { class: "kit-header-inner" },
    h("span", { class: "kit-brand" }, brand), h("span", { class: "kit-title" }, "Cuadre de bancos"), h("span", { class: "kit-spacer" }),
    Button({ label: "Cambiar archivos", small: true, onClick: ctx.onReset })));

  const numInput = (id, value, step, onchange) => h("input", { class: "rc-input", id, type: "number", min: "0", step, value: String(value), onchange: (e) => onchange(Math.max(0, Number(e.target.value) || 0)) });
  const top = h("div", { class: "rc-top" }, h("h1", {}, "¿Cuadró el banco con tus cobros?"),
    h("span", { class: "rc-period" }, `Banco del ${fmt.date(result.firstDay)} al ${fmt.date(result.lastDay)}`),
    h("label", { class: "rc-field", for: "rc-days" }, "Días de espera", numInput("rc-days", result.options.maxDays, "1", (v) => ctx.onOptions({ maxDays: Math.round(v) }))),
    h("label", { class: "rc-field", for: "rc-tol" }, "Tolerancia en pesos", numInput("rc-tol", result.options.tolCents / 100, "0.01", (v) => ctx.onOptions({ tolCents: Math.round(v * 100) }))),
    h("div", { class: "rc-actions" }, Button({ label: "Descargar Excel", small: true, onClick: ctx.onExcel })));

  const notesBox = h("div", { class: "rc-notes" }, notes.map((n) => h("div", { class: `kit-banner ${n.kind}` }, h("span", {}, n.text), n.action ? Button({ label: n.action.label, small: true, onClick: n.action.run }) : null)));

  const attentionC = T.reviewC + T.unmatchedC;
  const unbankedN = T.missingCount + T.beforeCount;
  const attentionN = T.reviewCount + T.unmatchedCount + unbankedN;
  const tile = (label, value, sub, cls = "") => h("section", { class: "kit-card kit-kpi span-3" }, h("div", { class: "kit-kpi-label" }, label), h("div", { class: `kit-kpi-value ${cls}` }, value), h("div", { class: "rc-sub" }, sub));
  const share = (c) => (T.depositsC ? (c * 100) / T.depositsC : 0);
  const bar = h("div", { class: "rc-bar", role: "img", "aria-label": "Cómo quedaron los depósitos" },
    h("span", { style: `width:${share(T.okC)}%;background:${COLORS.ok}` }), h("span", { style: `width:${share(T.reviewC)}%;background:${COLORS.review}` }), h("span", { style: `width:${share(T.unmatchedC)}%;background:${COLORS.bad}` }));
  const legend = h("div", { class: "rc-legend" },
    h("span", {}, h("i", { class: "rc-dot", style: `background:${COLORS.ok}` }), `Cuadrados ${money(T.okC)}`),
    h("span", {}, h("i", { class: "rc-dot", style: `background:${COLORS.review}` }), `Para revisar ${money(T.reviewC)}`),
    h("span", {}, h("i", { class: "rc-dot", style: `background:${COLORS.bad}` }), `Sin registro ${money(T.unmatchedC)}`));
  const grid = h("div", { class: "kit-grid" },
    tile("Depósitos del banco", money(T.depositsC), `${fmt.int(T.depositCount)} ${plural(T.depositCount, "depósito", "depósitos")}`),
    tile("Cuadrado", fmt.percent(T.depositsC ? T.okC / T.depositsC : 0), `${money(T.okC)} en ${fmt.int(T.okCount)} depósitos`, "rc-ok"),
    tile("Por revisar", fmt.int(attentionN), attentionN ? `${money(attentionC)} en depósitos${unbankedN ? ` y ${fmt.int(unbankedN)} ${plural(unbankedN, "cobro registrado", "cobros registrados")} sin depósito en este archivo` : ""}` : "Nada pendiente", attentionN ? "rc-bad" : "rc-ok"),
    tile("En camino", money(T.transitC), `${fmt.int(T.transitCount)} ${plural(T.transitCount, "cobro registrado", "cobros registrados")} que aún no llegan al banco`));
  grid.append(h("section", { class: "kit-card span-12" }, h("div", { class: "kit-card-head" }, h("span", { class: "kit-card-title" }, "Cómo quedaron los depósitos"), h("span", { class: "kit-card-sub" }, "por importe")), bar, legend));

  const tableCard = h("section", { class: "kit-card span-12", id: "rc-list" });
  grid.append(tableCard);

  function renderTable() {
    const q = norm(ui.search.trim());
    let list = cases.filter((c) => c.tab === ui.tab && (!q || norm(c.title).includes(q)));
    const key = ui.sort.key;
    const val = (c) => (key === "day" ? c.day : Math.abs(c.diffC ?? c.bankC ?? c.booksC ?? 0));
    const alertFirst = ui.tab === "out" && key === "day" ? (c) => (c.alert ? 0 : 1) : () => 0;
    list = list.slice().sort((a, b) => alertFirst(a) - alertFirst(b) || (val(a) - val(b)) * (ui.sort.desc ? -1 : 1) || a.key.localeCompare(b.key));
    const shown = list.slice(0, ui.shown);

    const tabs = TABS.map((t) => h("button", { type: "button", class: "kit-tab", "aria-selected": String(ui.tab === t.key), onclick: () => { ui.tab = t.key; ui.shown = PAGE; ui.expanded = null; renderTable(); } },
      t.label, h("span", { class: "rc-tab-n" }, fmt.int(count(t.key)))));
    const search = h("input", { class: "rc-input rc-search", type: "search", placeholder: "Buscar por descripción o nombre…", "aria-label": "Buscar", value: ui.search, oninput: (e) => { ui.search = e.target.value; ui.shown = PAGE; const pos = e.target.selectionStart; renderTable(); const el = tableCard.querySelector("input[type=search]"); el.focus(); el.setSelectionRange(pos, pos); } });
    const sortBtn = (label, k) => h("button", { type: "button", onclick: () => { ui.sort = { key: k, desc: ui.sort.key === k ? !ui.sort.desc : true }; renderTable(); } }, label + (ui.sort.key === k ? (ui.sort.desc ? " ▼" : " ▲") : ""));
    const out = ui.tab === "out";
    const head = h("tr", {}, h("th", { class: "rc-state" }, "Estado"), h("th", { "aria-sort": ui.sort.key === "day" ? (ui.sort.desc ? "descending" : "ascending") : "none" }, sortBtn("Fecha", "day")), h("th", {}, "Descripción"),
      h("th", { class: "num", "aria-sort": ui.sort.key === "amount" ? (ui.sort.desc ? "descending" : "ascending") : "none" }, sortBtn(out ? "Cargo" : "Banco", "amount")),
      out ? null : h("th", { class: "num rc-hide-sm" }, "Tus libros"), out ? null : h("th", { class: "num rc-hide-sm" }, "Diferencia"));
    const cols = out ? 4 : 6;
    const body = [];
    for (const c of shown) {
      const open = ui.expanded === c.key;
      const toggle = () => { ui.expanded = open ? null : c.key; renderTable(); };
      body.push(h("tr", { class: `row ${open ? "open" : ""}`.trim(), tabindex: "0", "aria-expanded": String(open), dataset: { case: c.key, kind: c.kind }, onclick: toggle, onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } } },
        h("td", { class: "rc-state" }, pill(c.kind)), h("td", {}, fmt.date(c.day)), h("td", { class: "desc", title: c.title }, h("span", { class: "rc-only-sm" }, pill(c.kind)), h("span", { class: "rc-desc-text" }, c.title)),
        h("td", { class: "num" }, c.bankC === null ? "—" : money2(c.bankC)),
        out ? null : h("td", { class: "num rc-hide-sm" }, c.booksC === null ? "—" : money2(c.booksC)),
        out ? null : h("td", { class: `num rc-hide-sm ${c.diffC ? "rc-review" : ""}` }, c.diffC === null ? "—" : c.diffC === 0 ? "—" : money2(c.diffC))));
      if (open) body.push(detailRow(c, cols));
    }
    const more = list.length > shown.length ? h("div", { class: "rc-more" }, Button({ label: `Mostrar ${Math.min(PAGE, list.length - shown.length)} más`, onClick: () => { ui.shown += PAGE; renderTable(); } })) : null;
    const empty = list.length === 0 ? h("p", { class: "kit-hint", style: "padding:14px 4px" }, ui.tab === "review" && !q ? "Nada por revisar: todo lo que había quedó cuadrado." : "No hay nada que mostrar aquí.") : null;
    tableCard.replaceChildren(
      h("div", { class: "kit-card-head" }, h("span", { class: "kit-card-title" }, "Detalle"), h("span", { class: "kit-card-sub" }, "toca una línea para ver por qué")),
      h("div", { class: "kit-tabs", role: "group", "aria-label": "Ver" }, tabs),
      h("div", { class: "rc-tools" }, search, h("span", { class: "rc-count" }, `${fmt.int(list.length)} ${plural(list.length, "línea", "líneas")}`)),
      h("div", { class: "rc-scroll" }, h("table", { class: "rc-table" }, h("thead", {}, head), h("tbody", {}, body))), empty || "", more || "");
  }

  const foot = h("div", { class: "rc-foot" }, `${ctx.fileNames.join(" y ")}. Los archivos se procesan en tu navegador y no se suben a ningún servidor.`);
  root.append(header, h("main", { class: "kit-main" }, top, notesBox, grid, foot));
  renderTable();
  // ?open expands the first line of the current list (used by the screenshot tool)
  if (ctx.openFirst) { const r = tableCard.querySelector("tr.row"); if (r) { ui.expanded = r.dataset.case; renderTable(); setTimeout(() => tableCard.scrollIntoView(), 700); } }
  return { refresh: renderTable };
}

export function renderIntake(root, ctx) {
  const { brand, message, bank, books, onFile, onGo, onSample, onClear } = ctx;
  clear(root);
  const step = (n, title, zone, got, which, hint) => h("section", { class: "rc-step" },
    h("h2", { class: "rc-step-title" }, h("span", { class: `rc-num ${got ? "done" : ""}` }, got ? "✓" : String(n)), title),
    got ? h("div", { class: "rc-file" }, h("span", {}, h("b", {}, got.name), ` · ${fmt.int(got.rows)} ${plural(got.rows, "fila", "filas")}`), Button({ label: "Cambiar", small: true, onClick: () => onClear(which) }))
      : Dropzone({ title: zone, hint, onFile: (f) => onFile(which, f), privacy: "Se procesa en tu navegador y no se sube a ningún servidor." }));
  root.append(
    h("header", { class: "kit-header" }, h("div", { class: "kit-header-inner" }, h("span", { class: "kit-brand" }, brand), h("span", { class: "kit-title" }, "Cuadre de bancos"))),
    h("main", { class: "kit-main rc-narrow" },
      h("div", { class: "rc-hero" }, h("h1", {}, "Que el banco y tus cobros digan lo mismo"), h("p", {}, "Suelta los movimientos de tu banco y la lista de lo que tus libros dicen que cobraste. Verás qué cuadró y qué hay que revisar, con la razón de cada caso.")),
      message ? Banner({ kind: message.kind, text: message.text }) : null,
      h("div", { class: "rc-steps" },
        step(1, "Movimientos del banco", "Arrastra el archivo del banco", bank, "bank", "Excel (.xlsx) o CSV con fecha, descripción y depósitos o retiros"),
        step(2, "Cobros de tus libros", "Arrastra tus cobros", books, "books", "Excel (.xlsx) o CSV con fecha, importe y, si puedes, cliente y referencia")),
      h("div", { class: "rc-go" }, bank && books ? Button({ label: "Cuadrar", kind: "primary", onClick: onGo }) : null, Button({ label: "Probar con datos de ejemplo", onClick: onSample }))));
}

export function renderMapping(root, { brand, title, intro, headers, mapping, fields, requiredKeys, isValid, hintText, previewRows, onConfirm, onCancel, message }) {
  clear(root);
  const selects = new Map();
  const confirm = Button({ label: "Continuar", kind: "primary", onClick: () => onConfirm(Object.fromEntries([...selects].map(([k, el]) => [k, el.value || null]).filter(([, v]) => v))) });
  const hint = h("p", { class: "kit-hint", role: "status" });
  const current = () => Object.fromEntries([...selects].map(([k, el]) => [k, el.value || null]));
  const validate = () => {
    const m = current();
    const used = Object.values(m).filter(Boolean);
    const ok = isValid({ ...m });
    confirm.disabled = !ok;
    hint.textContent = !ok ? (new Set(used).size !== used.length ? "Cada columna solo puede usarse una vez." : hintText) : "";
  };
  const rows = fields.map((f) => {
    const select = h("select", { class: "rc-select", id: `map-${f.key}`, onchange: validate },
      h("option", { value: "" }, requiredKeys.includes(f.key) ? "— elige una columna —" : "— no tengo esta columna —"),
      headers.map((hd) => h("option", { value: hd, selected: mapping[f.key] === hd }, hd)));
    selects.set(f.key, select);
    return h("div", { class: "rc-map-row" }, h("label", { for: `map-${f.key}` }, f.label, requiredKeys.includes(f.key) ? h("span", { class: "req" }, "*") : null), select);
  });
  const preview = h("div", { class: "rc-preview kit-card" }, h("div", { class: "kit-card-title", style: "margin-bottom:8px" }, "Así se ve tu archivo"),
    h("table", {}, h("thead", {}, h("tr", {}, headers.map((x) => h("th", {}, x)))), h("tbody", {}, previewRows.map((r) => h("tr", {}, r.map((v) => h("td", {}, v === null || v === undefined ? "" : String(v))))))));
  root.append(
    h("header", { class: "kit-header" }, h("div", { class: "kit-header-inner" }, h("span", { class: "kit-brand" }, brand), h("span", { class: "kit-title" }, "Cuadre de bancos"))),
    h("main", { class: "kit-main rc-narrow" },
      h("div", { class: "rc-hero" }, h("h1", {}, title), h("p", {}, intro)),
      message ? Banner({ kind: message.kind, text: message.text }) : null,
      h("div", { class: "rc-map" }, rows), hint,
      h("div", { style: "display:flex;gap:10px;flex-wrap:wrap" }, confirm, Button({ label: "Volver", onClick: onCancel })), preview));
  validate();
}

export function renderNothing(root, { brand, onReset }) {
  clear(root);
  root.append(
    h("header", { class: "kit-header" }, h("div", { class: "kit-header-inner" }, h("span", { class: "kit-brand" }, brand), h("span", { class: "kit-title" }, "Cuadre de bancos"), h("span", { class: "kit-spacer" }), Button({ label: "Cambiar archivos", small: true, onClick: onReset }))),
    h("main", { class: "kit-main rc-narrow" }, h("div", { class: "rc-hero" }, h("h1", {}, "No encontramos depósitos"), h("p", {}, "El archivo del banco no trae depósitos que cuadrar. Revisa que sea el archivo correcto y que las columnas de depósitos y retiros estén bien elegidas."))));
}
