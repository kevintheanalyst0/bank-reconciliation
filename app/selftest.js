// In-browser self-test: real file loading, numbers, tabs, explanations, options, other layouts, Excel, privacy.
// Run with `npm run browser-test`.
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = document.getElementById("result");
const publish = (extra = {}) => { const body = JSON.stringify({ results, ...extra }); out.textContent = body; fetch("/__result", { method: "POST", body }).catch(() => {}); };
async function test(name, fn) {
  publish({ partial: true, running: name });
  try { const detail = await fn(); results.push({ name, ok: true, detail: detail ?? "" }); }
  catch (e) { results.push({ name, ok: false, detail: String((e && e.message) || e) }); }
  publish({ partial: true });
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const waitFor = async (fn, what, ms = 10000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { const v = fn(); if (v) return v; await sleep(50); } throw new Error(`timeout: ${what}`); };

const frame = document.getElementById("app");
const win = frame.contentWindow;
await waitFor(() => frame.contentDocument.readyState === "complete" && win.__app, "app loaded", 15000);
const doc = frame.contentDocument;
const violations = [], errors = [];
win.addEventListener("securitypolicyviolation", (e) => violations.push(`${e.violatedDirective} ${e.blockedURI}`));
win.addEventListener("error", (e) => errors.push(e.message));

const q = (sel) => doc.querySelector(sel);
const qa = (sel) => [...doc.querySelectorAll(sel)];
const click = (el) => el.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
const setValue = (el, v, ev = "change") => { el.value = v; el.dispatchEvent(new win.Event(ev, { bubbles: true })); };
const kpi = (label) => qa(".kit-kpi").find((k) => k.textContent.startsWith(label))?.querySelector(".kit-kpi-value")?.textContent;
const money = (v) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(v);
const onResults = () => q(".rc-top h1");
const tab = (label) => qa(".kit-tab").find((t) => t.textContent.startsWith(label));
const tabCount = (label) => Number(tab(label).querySelector(".rc-tab-n").textContent.replace(/\D/g, ""));
const rows = () => qa("tr.row");
const csv = (name, text) => new File([text], name, { type: "text/csv" });
const num = (s) => Number(String(s).replace(/\D/g, ""));
const pillCount = (text) => qa(".rc-state .rc-pill").filter((p) => p.textContent === text).length;

// independent expectation: total deposits straight from the bank CSV text
const bankText = await (await fetch("../data/movimientos-banco-ejemplo.csv")).text();
const bankLines = bankText.replace(/^﻿/, "").trim().split("\n").slice(1).map((l) => l.split(","));
const depositsC = bankLines.reduce((s, r) => s + (r[2] ? Math.round(Number(r[2]) * 100) : 0), 0);
const depositCount = bankLines.filter((r) => r[2]).length;
const unknown = bankLines.filter((r) => /NO IDENTIFICADA/.test(r[1])).length;

await test("first screen asks for both files and promises privacy", async () => {
  assert(qa(".kit-drop").length === 2, "two dropzones");
  assert(/no se sube a ningún servidor/.test(doc.body.textContent), "privacy line present");
  return "two dropzones + privacy line";
});

await test("sample data: deposits total, share matched and counts are right", async () => {
  qa(".rc-go .kit-btn").find((b) => b.textContent.includes("ejemplo")).click();
  await waitFor(onResults, "results shown");
  assert(kpi("Depósitos del banco") === money(depositsC / 100), `Depósitos ${kpi("Depósitos del banco")} vs ${money(depositsC / 100)}`);
  assert(/99/.test(kpi("Cuadrado")), `Cuadrado ${kpi("Cuadrado")}`);
  assert(kpi("Por revisar") === String(unknown + 1), `Por revisar ${kpi("Por revisar")}`);
  assert(tabCount("Cuadrados") === depositCount - unknown - 1, `Cuadrados tab ${tabCount("Cuadrados")}`);
  return `${kpi("Depósitos del banco")}, ${kpi("Cuadrado")} cuadrado, ${kpi("Por revisar")} por revisar`;
});

await test("'Por revisar' shows the three unknown deposits and the short one, with their reasons", async () => {
  assert(rows().length === unknown + 1, `rows ${rows().length}`);
  assert(pillCount("Sin registro") === unknown && pillCount("Revisar") === 1, "pills");
  const short = rows().find((r) => r.dataset.kind === "review");
  click(short);
  await waitFor(() => q(".rc-why"), "detail open");
  assert(/150\.00 menos/.test(q(".rc-why").textContent), `reason: ${q(".rc-why").textContent}`);
  assert(qa(".rc-lines").length === 2, "bank and books lines shown");
  const reason = q(".rc-why").textContent;
  click(rows().find((r) => r.dataset.kind === "nobook"));
  await waitFor(() => /Ningún cobro registrado/.test(q(".rc-why").textContent), "unmatched reason");
  return reason.slice(0, 90);
});

await test("a grouped deposit explains itself in 'Cuadrados'", async () => {
  click(tab("Cuadrados"));
  await waitFor(() => rows().length > 0 && rows()[0].dataset.kind === "ok", "ok rows");
  setValue(q('input[type="search"]'), "SPEI", "input");
  await waitFor(() => rows().length > 0, "search results");
  const groupRow = rows().find((r) => true);
  click(groupRow);
  await waitFor(() => /Mismo importe|Un solo depósito/.test(q(".rc-why")?.textContent || ""), "explanation");
  return q(".rc-why").textContent.slice(0, 100);
});

await test("'En camino' lists collections not yet in the bank and 'Cargos' flags the repeated charge", async () => {
  setValue(q('input[type="search"]'), "", "input");
  click(tab("En camino"));
  await waitFor(() => rows().length > 0 && rows()[0].dataset.kind === "transit", "transit rows");
  assert(tabCount("En camino") > 60, `En camino ${tabCount("En camino")}`);
  click(tab("Cargos"));
  await waitFor(() => rows().length > 0 && rows()[0].dataset.kind !== "transit", "charges");
  assert(pillCount("Posible cobro doble") === 1, `doubles ${pillCount("Posible cobro doble")}`);
  assert(rows()[0].dataset.kind === "double", "the repeated charge is listed first");
  return `${tabCount("Cargos")} cargos, 1 posible cobro doble`;
});

await test("fewer days of waiting leaves more to review", async () => {
  const before = num(kpi("Por revisar"));
  setValue(q("#rc-days"), "0");
  await waitFor(() => num(kpi("Por revisar")) > before, "more to review");
  const after = kpi("Por revisar");
  setValue(q("#rc-days"), "10");
  await waitFor(() => num(kpi("Por revisar")) === before, "back to normal");
  return `${before} -> ${after} -> ${before}`;
});

await test("Excel download has the six sheets", async () => {
  const bytes = await win.__app.buildBytes();
  const wb = window.XLSX.read(bytes, { type: "array" });
  assert(wb.SheetNames.join() === "Resumen,Cuadrados,Con diferencia o duda,Banco sin registro,Libros sin banco,Cargos", `sheets: ${wb.SheetNames.join()}`);
  return `${wb.SheetNames.length} sheets, ${bytes.length} bytes`;
});

const smallBank = "Fecha operación,Concepto,Abono,Cargo,Saldo\n04/11/2026,SPEI RECIBIDO ALFA SA REF 1,\"$1,000.00\",,5000\n10/11/2026,PAGO PROVEEDOR,,40,4960\n20/11/2026,SPEI DESCONOCIDO,77,,5037\n";
const smallBooks = "Fecha de cobro,Factura,Cliente,Monto\n02/11/2026,A1,Alfa SA,1000\n05/11/2026,A2,Beta SA,500\n";

await test("another bank layout and another books layout work", async () => {
  await win.__app.setFiles(csv("banco.csv", smallBank), csv("cobros.csv", smallBooks));
  await waitFor(() => /banco\.csv/.test(doc.body.textContent) && qa(".rc-go .kit-btn").some((b) => b.textContent === "Cuadrar"), "both files in");
  qa(".rc-go .kit-btn").find((b) => b.textContent === "Cuadrar").click();
  await waitFor(onResults, "results");
  assert(kpi("Depósitos del banco") === money(1077), `Depósitos ${kpi("Depósitos del banco")}`);
  assert(kpi("Por revisar") === "2", `Por revisar ${kpi("Por revisar")} (the unknown deposit and the collection that never arrived)`);
  click(tab("Por revisar"));
  await waitFor(() => rows().length === 2, "two rows to review");
  assert(pillCount("Sin registro") === 1 && pillCount("Sin depósito") === 1, "pills");
  return "Fecha operación/Concepto/Abono/Cargo + Fecha de cobro/Factura/Cliente/Monto";
});

await test("unknown columns open the column screen and the user can finish", async () => {
  await win.__app.setFiles(csv("raro.csv", "colA,colB,colC\n04/11/2026,SPEI ALFA SA,1000\n05/11/2026,CARGO,-40\n"), null);
  await win.__app.setFiles(null, csv("cobros.csv", smallBooks));
  win.__app.go();
  await waitFor(() => q("#map-date"), "bank column screen");
  const go = () => qa(".kit-btn").find((b) => b.textContent === "Continuar");
  assert(go().disabled, "Continuar starts disabled");
  setValue(q("#map-date"), "colA"); setValue(q("#map-description"), "colB"); setValue(q("#map-amount"), "colC");
  assert(!go().disabled, "enabled once date and amount are chosen");
  go().click();
  await waitFor(onResults, "results after mapping");
  assert(kpi("Depósitos del banco") === money(1000), `Depósitos ${kpi("Depósitos del banco")}`);
  assert(kpi("Cuadrado") === "100%", `Cuadrado ${kpi("Cuadrado")}`);
  return "signed amount column: +1000 deposit matched, -40 is a charge";
});

await test("repeated collections are flagged and can be removed", async () => {
  await win.__app.setFiles(csv("banco.csv", smallBank), csv("cobros-doble.csv", smallBooks + "02/11/2026,A1,Alfa SA,1000\n"));
  win.__app.go();
  await waitFor(() => /cobros repetidos/.test(doc.body.textContent), "duplicates note");
  qa(".rc-notes .kit-btn").find((b) => b.textContent === "Quitar repetidos").click();
  await waitFor(() => /Se quitaron 1 cobros repetidos/.test(doc.body.textContent), "removed");
  return "1 repeated collection removed";
});

await test("an unsupported file shows a clear message", async () => {
  await win.__app.setFiles(new File([new Uint8Array([1, 2, 3])], "foto.png"), null);
  await waitFor(() => /no es compatible/.test(doc.body.textContent), "error banner");
  assert(q(".kit-banner.error"), "error banner styled");
  return q(".kit-banner.error").textContent;
});

await test("nothing leaves the browser", async () => {
  const external = win.performance.getEntriesByType("resource").map((e) => new URL(e.name).origin).filter((o) => o !== win.location.origin);
  assert(external.length === 0, `third-party requests made by the app: ${external.join(", ")}`);
  let fetchBlocked = false, imgBlocked = false;
  try { await win.fetch("https://example.com/leak?data=1"); } catch { fetchBlocked = true; }
  await new Promise((resolve) => { const i = new win.Image(); i.onerror = () => { imgBlocked = true; resolve(); }; i.onload = resolve; i.src = "https://example.com/beacon.png"; setTimeout(resolve, 2000); });
  assert(fetchBlocked && imgBlocked, "probes to a third-party site were not blocked");
  assert(violations.length >= 2, `CSP reports: ${violations.length}`);
  return `blocked: ${violations.slice(0, 2).join(" | ")}`;
});

await test("no script errors happened during the whole run", async () => {
  assert(errors.length === 0, errors.join(" | "));
  return "clean";
});

publish({ partial: false });
document.title = "DONE";
