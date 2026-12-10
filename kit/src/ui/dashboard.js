// Interactive dashboard, Power BI/Tableau style: slicers, cross-filtering, drill-down, pages,
// filter chips, shareable view in the URL hash, phone-friendly filter drawer.
import { h, clear, raf } from "./dom.js";
import { Button, Card, KpiTile, Chip, Slicer, DateRangeSlicer, DataTable, formatter } from "./components.js";
import { createChart } from "./charts.js";
import { DrillPath } from "../core/drill.js";
import { encodeState, decodeState } from "../core/hashstate.js";
import { fmt } from "../core/format.js";

const SPAN = { 3: "span-3", 4: "span-4", 6: "span-6", 8: "span-8", 12: "span-12" };

export class Dashboard {
  /**
   * @param root        element to render into
   * @param engine      Engine over the dataset
   * @param slicers     [{column, label, format?} | {type:"dateRange", column, label}]
   * @param pages       [{id, title, widgets:[{type:"kpi"|"chart"|"table"|"custom", span, ...}]}]
   * @param vendorBase  URL prefix of the vendored libraries (for lazy Excel export)
   */
  constructor({ root, engine, title = "", brand = "", slicers = [], pages, vendorBase = "", onChangeFile, exportName = "datos", syncHash = true }) {
    this.root = root; this.engine = engine; this.title = title; this.brand = brand;
    this.slicerSpecs = slicers; this.pages = pages; this.vendorBase = vendorBase;
    this.onChangeFile = onChangeFile; this.exportName = exportName; this.syncHash = syncHash;
    this.pageId = pages[0].id;
    this.slicerViews = [];
    this.widgetsByPage = new Map();
    this.scheduled = false;
    this.labels = Object.fromEntries(slicers.map((s) => [s.column, s.label]));
  }

  mount() {
    const restored = this.syncHash ? decodeState(location.hash) : null;
    if (restored) {
      if (restored.page && this.pages.some((p) => p.id === restored.page)) this.pageId = restored.page;
      if (restored.filters) this.engine.restore(restored.filters);
    }
    this.root.classList.add("kit");
    document.body.classList.add("kit");
    clear(this.root);

    this.filterCount = h("span", {});
    this.filtersBtn = Button({ label: "Filtros", small: true, kind: "kit-only-mobile", onClick: () => this.openDrawer(true) });
    this.header = h("header", { class: "kit-header" }, h("div", { class: "kit-header-inner" },
      this.brand && h("span", { class: "kit-brand" }, this.brand), this.title && h("span", { class: "kit-title" }, this.title), h("span", { class: "kit-spacer" }),
      this.filtersBtn,
      Button({ label: "Compartir", small: true, title: "Copiar un enlace a esta vista con sus filtros", onClick: () => this.shareView() }),
      this.onChangeFile && Button({ label: "Cambiar archivo", small: true, kind: "kit-hide-mobile", onClick: this.onChangeFile })));

    this.tabs = h("div", { class: "kit-tabs", role: "tablist" }, this.pages.map((p) => h("button", { class: "kit-tab", role: "tab", type: "button", dataset: { page: p.id }, onclick: () => this.showPage(p.id) }, p.title)));
    this.filterbar = h("div", { class: "kit-filterbar", "aria-live": "polite" });
    this.content = h("div", {});
    this.side = h("aside", { class: "kit-side", "aria-label": "Filtros" });
    this.toast = h("div", { style: "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:60;pointer-events:none" });

    this.backdrop = h("div", { class: "kit-drawer-backdrop", onclick: () => this.openDrawer(false) });
    this.drawerBody = h("div", {});
    this.drawer = h("div", { class: "kit-drawer", role: "dialog", "aria-label": "Filtros" },
      h("div", { class: "kit-drawer-grip" }),
      h("div", { class: "kit-drawer-head" }, h("h3", {}, "Filtros"), h("span", { class: "kit-spacer", style: "flex:1" }),
        Button({ label: "Limpiar", kind: "quiet", small: true, onClick: () => this.engine.clearAll() }),
        Button({ label: "Listo", kind: "primary", small: true, onClick: () => this.openDrawer(false) })),
      this.drawerBody,
      this.onChangeFile && h("div", { style: "margin-top:12px" }, Button({ label: "Cambiar archivo", onClick: () => { this.openDrawer(false); this.onChangeFile(); } })));

    for (const [container] of [[this.side], [this.drawerBody]]) {
      for (const spec of this.slicerSpecs) {
        const view = spec.type === "dateRange"
          ? DateRangeSlicer({ engine: this.engine, column: spec.column, label: spec.label })
          : Slicer({ engine: this.engine, column: spec.column, label: spec.label, format: spec.format });
        this.slicerViews.push(view);
        container.append(view.el);
      }
    }
    this.side.prepend(h("div", { class: "kit-drawer-head" }, h("h3", { style: "font-size:15px" }, "Filtros"), h("span", { style: "flex:1" }),
      Button({ label: "Limpiar", kind: "quiet", small: true, onClick: () => this.engine.clearAll() })));

    const layout = h("div", { class: "kit-layout" }, this.side, h("div", { style: "min-width:0" }, this.tabs, this.filterbar, this.content));
    this.root.append(this.header, h("main", { class: "kit-main" }, layout), this.backdrop, this.drawer, this.toast);

    this.unsubscribe = this.engine.subscribe(() => this.schedule());
    if (this.syncHash) window.addEventListener("hashchange", this.onHash = () => {
      const st = decodeState(location.hash);
      if (st && st.filters) { this.engine.restore(st.filters); if (st.page) this.showPage(st.page, false); }
    });
    this.showPage(this.pageId, false);
    this.update();
    return this;
  }

  destroy() {
    if (this.unsubscribe) this.unsubscribe();
    if (this.onHash) window.removeEventListener("hashchange", this.onHash);
    for (const list of this.widgetsByPage.values()) for (const w of list) w.dispose && w.dispose();
    clear(this.root);
  }

  // ---------- pages ----------
  showPage(id, push = true) {
    this.pageId = id;
    this.tabs.querySelectorAll(".kit-tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.page === id)));
    clear(this.content);
    let widgets = this.widgetsByPage.get(id);
    if (!widgets) {
      const page = this.pages.find((p) => p.id === id);
      widgets = page.widgets.map((spec) => this.createWidget(spec));
      this.widgetsByPage.set(id, widgets);
      widgets.grid = h("div", { class: "kit-grid" }, widgets.map((w) => w.el));
    }
    this.content.append(widgets.grid);
    this.update();
    raf(() => widgets.forEach((w) => w.resize && w.resize()));
    if (push) this.writeHash();
  }

  // ---------- widgets ----------
  createWidget(spec) {
    const span = SPAN[spec.span] || "span-12";
    if (spec.type === "kpi") return this.kpiWidget(spec, span);
    if (spec.type === "chart") return this.chartWidget(spec, span);
    if (spec.type === "table") return this.tableWidget(spec, span);
    if (spec.type === "custom") { const w = spec.build({ engine: this.engine, dashboard: this }); w.el.classList.add(span); return w; }
    throw new Error(`Tipo de widget desconocido: ${spec.type}`);
  }

  kpiWidget(spec, span) {
    const tile = KpiTile({ label: spec.label, className: span });
    const f = formatter(spec.format);
    return {
      el: tile.el,
      update: () => {
        const v = spec.compute ? spec.compute(this.engine) : this.engine.totals([{ name: "v", ...spec.measure }]).v;
        tile.update(f(v), spec.hint ? spec.hint(this.engine) : "", spec.tone ? spec.tone(this.engine, v) : "");
      },
    };
  }

  chartWidget(spec, span) {
    const engine = this.engine;
    const drill = spec.drill ? new DrillPath(engine, spec.drill) : null;
    const f = formatter(spec.format);
    const labelFns = (Array.isArray(spec.labelFormat) ? spec.labelFormat : [spec.labelFormat || "text"]).map(formatter);
    const labelAt = (level) => labelFns[Math.min(level, labelFns.length - 1)];
    const host = h("div", { class: "kit-chart", role: "img", "aria-label": spec.title });
    const crumbs = h("div", { class: "kit-crumbs", style: "display:none" });
    const card = Card({ title: spec.title, sub: spec.sub, className: span, children: [crumbs, host] });
    const dimension = () => (drill ? drill.dimension : spec.dim);
    const chart = createChart(host, {
      onPick: (value, evt) => {
        const dim = dimension();
        if (drill && drill.canDrillDown) { drill.down(value); return; }
        if (evt && (evt.ctrlKey || evt.metaKey || evt.shiftKey)) engine.toggle(dim, value); else engine.select(dim, value);
      },
    });
    return {
      el: card,
      resize: () => chart.resize(),
      dispose: () => chart.dispose(),
      update: () => {
        if (drill) drill.syncFromEngine();
        const dim = dimension();
        const byDim = spec.sort === "dim" || (drill && spec.sort !== "value");
        const rows = engine.query({ dims: [dim], measures: [{ name: "v", ...spec.measure }], exclude: [dim], sort: byDim ? { by: dim } : { by: "v", desc: true }, limit: spec.limit });
        chart.setData({
          kind: spec.kind, labels: rows.map((r) => labelAt(drill ? drill.level : 0)(r[dim])), raw: rows.map((r) => r[dim]), values: rows.map((r) => r.v),
          selected: new Set(engine.selected(dim)), formatFn: f, formatName: spec.format,
        });
        if (drill) this.renderCrumbs(crumbs, drill, labelAt);
      },
    };
  }

  renderCrumbs(el, drill, labelAt) {
    if (!drill.canDrillUp && !drill.canDrillDown) { el.style.display = "none"; return; }
    el.style.display = "";
    clear(el);
    el.append(h("button", { type: "button", onclick: () => drill.reset(), disabled: !drill.canDrillUp }, "Todo"));
    drill.breadcrumb().forEach((c, i) => {
      el.append("›", h("button", { type: "button", onclick: () => { while (drill.level > i + 1) drill.up(); } }, labelAt(i)(c.value)));
    });
    if (drill.canDrillDown) el.append(h("span", { class: "kit-hint", style: "margin-left:auto" }, "Toca para ver el detalle"));
  }

  tableWidget(spec, span) {
    const table = DataTable({ engine: this.engine, columns: spec.columns, pageSize: spec.pageSize, exportName: this.exportName, vendorBase: this.vendorBase });
    const card = Card({ title: spec.title, className: span, children: [table.el] });
    return { el: card, update: () => table.update() };
  }

  // ---------- updating ----------
  schedule() {
    if (this.scheduled) return;
    this.scheduled = true;
    raf(() => { this.scheduled = false; this.update(); });
  }

  update() {
    for (const s of this.slicerViews) s.update();
    this.renderFilterBar();
    const widgets = this.widgetsByPage.get(this.pageId) || [];
    for (const w of widgets) w.update && w.update();
    const n = this.engine.snapshot().length;
    this.filtersBtn.textContent = n ? `Filtros (${n})` : "Filtros";
    this.writeHash();
  }

  describe(f) {
    const label = this.labels[f.column] || f.column;
    const show = (v) => (typeof v === "string" && /^\d{4}-\d{2}$/.test(v) ? fmt.month(v) : String(v));
    if (f.kind === "range") {
      const a = f.min > -Infinity ? fmt.date(f.min) : "…";
      const b = f.max < Infinity ? fmt.date(f.max) : "…";
      return `${label}: ${a} – ${b}`;
    }
    const vals = f.values.map(show);
    return `${label}: ${vals.length > 2 ? `${vals.slice(0, 2).join(", ")} +${vals.length - 2}` : vals.join(", ")}`;
  }

  renderFilterBar() {
    clear(this.filterbar);
    const filters = this.engine.snapshot();
    if (filters.length === 0) {
      this.filterbar.append(h("span", { class: "kit-hint" }, "Toca una gráfica o usa los filtros para explorar los datos."));
      return;
    }
    for (const f of filters) this.filterbar.append(Chip({ label: this.describe(f), onRemove: () => this.engine.clear(f.column) }));
    this.filterbar.append(Button({ label: "Limpiar todo", kind: "quiet", small: true, onClick: () => this.engine.clearAll() }));
  }

  // ---------- view sharing ----------
  writeHash() {
    if (!this.syncHash) return;
    const hash = "#" + encodeState({ page: this.pageId, filters: this.engine.snapshot() });
    if (location.hash !== hash) history.replaceState(null, "", hash);
  }

  async shareView() {
    this.writeHash();
    let ok = false;
    try { await navigator.clipboard.writeText(location.href); ok = true; } catch { /* clipboard may be blocked */ }
    this.flash(ok ? "Enlace copiado" : "Copia el enlace de la barra de direcciones");
  }

  flash(text) {
    clear(this.toast);
    this.toast.append(h("div", { class: "kit-banner ok", style: "box-shadow:var(--kit-shadow);margin:0" }, text));
    setTimeout(() => clear(this.toast), 2200);
  }

  openDrawer(open) {
    this.drawer.classList.toggle("open", open);
    this.backdrop.classList.toggle("open", open);
  }
}
