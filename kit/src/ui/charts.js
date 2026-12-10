// Chart wrapper over the vendored Apache ECharts. Consistent look, click events for cross-filtering.
import { fmt } from "../core/format.js";

// Charts take their colours from the page: one accent, drawn as a ramp of tints, so every chart looks like part of the page and not like a rainbow.
const FONT = '"Hanken Grotesk", -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif';
const hex = (h) => { const s = h.replace("#", "").trim(); const f = s.length === 3 ? s.split("").map((c) => c + c).join("") : s; return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16)); };
const toHex = (a) => "#" + a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const mix = (a, b, t) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t));
/** The page's accent as a hex colour (`--kit-accent`), with its tints and the neutrals used around it. */
export function theme() {
  let accent = "#4a5ba6";
  try { const v = getComputedStyle(document.documentElement).getPropertyValue("--kit-accent").trim(); if (/^#[0-9a-f]{3,6}$/i.test(v)) accent = v; } catch { /* no document: keep the default */ }
  const dark = mix(accent, "#000000", 0.18);
  return { accent, dark, dim: mix(accent, "#ffffff", 0.78), ramp: [dark, accent, mix(accent, "#ffffff", 0.3), mix(accent, "#ffffff", 0.52), mix(accent, "#ffffff", 0.7), "#b8c0cc", "#d4d9e1"], soft: mix(accent, "#ffffff", 0.9) };
}
export const PALETTE = theme().ramp;

function valueAxisFormatter(format) {
  return format === "money" || format === "money2" ? (v) => fmt.moneyCompact(v) : (v) => fmt.int(v);
}

function tooltipBase(valueFormatter) {
  return {
    confine: true,
    backgroundColor: "rgba(27,34,54,0.92)",
    borderColor: "rgba(27,34,54,0.92)",
    padding: [9, 13],
    textStyle: { color: "#ffffff", fontFamily: FONT, fontSize: 13 },
    extraCssText: "border-radius:12px;box-shadow:0 12px 32px rgba(10,16,28,.28);backdrop-filter:blur(6px);",
    valueFormatter,
  };
}

/** Build an ECharts option. spec: {kind, labels, raw, values, selected:Set, format(fn), formatName, seriesName} */
export function buildOption(spec) {
  const { kind, labels, values, selected, formatFn, formatName, raw } = spec;
  const hasSel = selected && selected.size > 0;
  const isSel = (i) => !hasSel || selected.has(raw[i]);
  const T = theme(), ACCENT = T.accent, DIM = T.dim, RAMP = T.ramp;
  const common = { animationDuration: 420, animationEasing: "cubicOut", animationDurationUpdate: 260, textStyle: { fontFamily: FONT }, color: RAMP };

  if (kind === "donut") {
    return {
      ...common,
      tooltip: { ...tooltipBase(formatFn), trigger: "item" },
      legend: { bottom: 0, icon: "circle", itemWidth: 8, itemHeight: 8, textStyle: { color: "#4d5772", fontSize: 12, fontFamily: FONT }, type: "plain", itemGap: 14 },
      series: [{
        type: "pie", radius: ["62%", "80%"], center: ["50%", "44%"], label: { show: false }, labelLine: { show: false }, padAngle: 2,
        itemStyle: { borderColor: "rgba(255,255,255,0.9)", borderWidth: 3, borderRadius: 10 },
        emphasis: { scaleSize: 5 },
        data: labels.map((name, i) => ({ name, value: values[i], itemStyle: { color: RAMP[i % RAMP.length], opacity: isSel(i) ? 1 : 0.25 } })),
      }],
    };
  }

  const horizontal = kind === "hbar";
  const category = { type: "category", data: labels, inverse: horizontal, axisTick: { show: false }, axisLine: { lineStyle: { color: "rgba(58,74,128,0.22)" } }, axisLabel: { color: "#4d5772", fontSize: 12, fontFamily: FONT, hideOverlap: true, interval: 0, width: horizontal ? 110 : undefined, overflow: "truncate" } };
  const value = { type: "value", axisLabel: { color: "#7b86a3", fontSize: 11, fontFamily: FONT, formatter: valueAxisFormatter(formatName) }, splitLine: { lineStyle: { color: "rgba(58,74,128,0.14)", type: "dashed" } } };
  const grid = { left: 8, right: horizontal ? 18 : kind === "line" ? 30 : 14, top: 18, bottom: 6, containLabel: true };
  const dataItems = values.map((v, i) => ({ value: v, itemStyle: { color: isSel(i) ? { type: "linear", x: 0, y: horizontal ? 0 : 0, x2: horizontal ? 1 : 0, y2: horizontal ? 0 : 1, colorStops: [{ offset: 0, color: horizontal ? mix(ACCENT, "#ffffff", 0.25) : ACCENT }, { offset: 1, color: horizontal ? ACCENT : mix(ACCENT, "#ffffff", 0.3) }] } : DIM } }));

  if (kind === "line") {
    const many = labels.length > 36;
    return {
      ...common, grid,
      tooltip: { ...tooltipBase(formatFn), trigger: "axis", axisPointer: { type: "line", lineStyle: { color: "#c3cad6", type: "dashed" } } },
      xAxis: { ...category, boundaryGap: false, axisLabel: { ...category.axisLabel, interval: "auto" } },
      yAxis: value,
      series: [{
        type: "line", smooth: 0.3, data: values, showSymbol: false, symbolSize: 10, emphasis: { focus: "series" },
        lineStyle: { width: 3, color: ACCENT, cap: "round" },
        itemStyle: { color: ACCENT, borderColor: "#fff", borderWidth: 3 },
        areaStyle: { color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: `rgba(${hex(ACCENT).join(",")},0.24)` }, { offset: 1, color: `rgba(${hex(ACCENT).join(",")},0)` }] } },
        markPoint: undefined,
      }],
    };
  }

  return {
    ...common, grid,
    tooltip: { ...tooltipBase(formatFn), trigger: "axis", axisPointer: { type: "shadow", shadowStyle: { color: "rgba(20,30,50,0.045)" } } },
    xAxis: horizontal ? value : category,
    yAxis: horizontal ? category : value,
    series: [{ type: "bar", data: dataItems, barMaxWidth: horizontal ? 18 : 36, itemStyle: { borderRadius: horizontal ? [0, 9, 9, 0] : [9, 9, 3, 3] }, emphasis: { itemStyle: { color: T.dark } } }],
  };
}

/** Create a chart in `el`. onPick(rawValue, domEvent) fires when the user clicks a bar, point or slice. */
export function createChart(el, { onPick } = {}) {
  if (!window.echarts) throw new Error("La librería de gráficas no está cargada.");
  const chart = window.echarts.init(el, null, { renderer: "canvas" });
  let raw = [];
  chart.on("click", (p) => { if (onPick && raw[p.dataIndex] !== undefined) onPick(raw[p.dataIndex], p.event && p.event.event); });
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => chart.resize()) : null;
  if (ro) ro.observe(el);
  return {
    chart,
    setData(spec) {
      raw = spec.raw;
      chart.setOption(buildOption(spec), true);
    },
    resize() { chart.resize(); },
    dispose() { if (ro) ro.disconnect(); chart.dispose(); },
  };
}
