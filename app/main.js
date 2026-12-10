// Cuadre de bancos: drop the bank movements and the collections from the books, see what matched and what needs review.
import { clear, Loading, parseFile, loadScript, download } from "../kit/src/ui/index.js";
import { parseBuffer, toRecords, IntakeError, dayToISO } from "../kit/src/core/index.js";
import { BANK_FIELDS, BOOKS_FIELDS, autoMapBank, autoMapBooks, bankMappingIsValid, booksMappingIsValid, prepareBank, prepareBooks,
  countBookDuplicates, removeBookDuplicates, reconcile, workbookBytes } from "../src/index.js";
import { renderIntake, renderResults, renderMapping, renderNothing } from "./view.js";

const BRAND = "Cuadra"; // commercial brand (site and demos only), one line to change
const VENDOR = "kit/vendor/";
const app = document.getElementById("app");

const freshUi = () => ({ tab: "review", search: "", sort: { key: "day", desc: true }, expanded: null, shown: 40 });
const state = { bank: null, books: null, options: {}, dedupe: false, flash: null, ui: freshUi(), view: null, last: null };

const TABLES = { bank: { auto: autoMapBank, valid: bankMappingIsValid }, books: { auto: autoMapBooks, valid: booksMappingIsValid } };
function bestTable(tables, which) {
  const { auto, valid } = TABLES[which];
  return [...tables].sort((a, b) => Number(valid(auto(b.headers))) - Number(valid(auto(a.headers))) || b.rows.length - a.rows.length)[0];
}
function setSource(which, name, table) {
  state.ui = freshUi();
  state[which] = { name, headers: table.headers, records: toRecords(table), rows: table.rows.length, mapping: TABLES[which].auto(table.headers) };
}

function reset() { state.view = null; Object.assign(state, { bank: null, books: null, options: {}, dedupe: false, flash: null, ui: freshUi(), last: null }); }

function showIntake(message) {
  state.view = null;
  renderIntake(app, {
    brand: BRAND, message, bank: state.bank, books: state.books,
    onFile: (which, f) => loadFile(which, f), onGo: next, onSample: loadSample,
    onClear: (which) => { state[which] = null; showIntake(); },
  });
}

async function loadFile(which, file) {
  clear(app);
  app.append(Loading("Leyendo tu archivo…"));
  try {
    const parsed = await parseFile(file, { vendorBase: VENDOR });
    setSource(which, file.name, bestTable(parsed.tables, which));
    showIntake();
  } catch (err) {
    showIntake({ kind: "error", text: err instanceof IntakeError ? err.message : "No pudimos leer el archivo. Inténtalo con otro." });
  }
}

async function loadSample() {
  clear(app);
  app.append(Loading("Cargando datos de ejemplo…"));
  try {
    const get = async (f) => parseBuffer(new Uint8Array(await (await fetch(`data/${f}`)).arrayBuffer()), f).tables[0];
    setSource("bank", "movimientos de ejemplo", await get("movimientos-banco-ejemplo.csv"));
    setSource("books", "cobros de ejemplo", await get("cobros-ejemplo.csv"));
    next();
  } catch {
    showIntake({ kind: "error", text: "No se pudieron cargar los datos de ejemplo." });
  }
}

// ---------- flow: column checks, then results ----------
function next() {
  if (!state.bank || !state.books) { showIntake(); return; }
  const forceMap = new URLSearchParams(location.search).get("mapping");
  if (!bankMappingIsValid(state.bank.mapping) || forceMap === "bank") { showMapping("bank"); return; }
  if (!booksMappingIsValid(state.books.mapping) || forceMap === "books") { showMapping("books"); return; }
  showResults();
}

function showMapping(which, message) {
  const src = state[which];
  const bank = which === "bank";
  renderMapping(app, {
    brand: BRAND, headers: src.headers, mapping: src.mapping || {}, fields: bank ? BANK_FIELDS : BOOKS_FIELDS, message,
    title: bank ? "Revisemos las columnas del banco" : "Revisemos las columnas de tus cobros",
    intro: bank ? "No reconocimos todas las columnas por su nombre. Dinos cuál es cuál. Indispensables: la fecha y los depósitos (o un importe con signo, negativo en los retiros)."
      : "No reconocimos todas las columnas por su nombre. Dinos cuál es cuál. Indispensables: la fecha y el importe cobrado; el cliente y la referencia ayudan a cuadrar mejor.",
    requiredKeys: bank ? ["date"] : ["date", "amount"], isValid: TABLES[which].valid,
    hintText: bank ? "Elige la fecha y la columna de depósitos (o la de importe con signo)." : "Elige la fecha y el importe cobrado.",
    previewRows: src.records.slice(0, 4).map((r) => src.headers.map((hd) => r[hd])),
    onConfirm: (mapping) => { src.mapping = mapping; next(); },
    onCancel: () => showIntake(),
  });
}

function showResults() {
  const b = prepareBank(state.bank.records, state.bank.mapping);
  const k = prepareBooks(state.books.records, state.books.mapping);
  if (b.lines.length === 0) { showMapping("bank", { kind: "error", text: "No encontramos filas con fecha e importe válidos en el archivo del banco. Revisa las columnas." }); return; }
  if (k.rows.length === 0) { showMapping("books", { kind: "error", text: "No encontramos cobros con fecha e importe válidos. Revisa las columnas." }); return; }
  const dupes = countBookDuplicates(k.rows);
  const rows = state.dedupe ? removeBookDuplicates(k.rows) : k.rows;
  const result = reconcile(b.lines, rows, state.options);
  if (result.totals.depositCount === 0) { renderNothing(app, { brand: BRAND, onReset: () => { reset(); showIntake(); } }); return; }

  const notes = [];
  if (state.flash) { notes.push(state.flash); state.flash = null; }
  if (b.dropped > 0) notes.push({ kind: "info", text: `${b.dropped.toLocaleString("es-MX")} líneas del banco se omitieron porque no tenían fecha o importe válidos.` });
  if (k.dropped > 0) notes.push({ kind: "info", text: `${k.dropped.toLocaleString("es-MX")} filas de tus cobros se omitieron porque no tenían fecha o un importe positivo.` });
  if (dupes > 0 && !state.dedupe) notes.push({ kind: "info", text: `Hay ${dupes.toLocaleString("es-MX")} cobros repetidos en tu archivo. Si cargaste dos veces el mismo, parecerán cobros sin depósito.`, action: { label: "Quitar repetidos", run: () => { state.dedupe = true; showResults(); } } });
  if (state.dedupe && dupes > 0) notes.push({ kind: "ok", text: `Se quitaron ${dupes.toLocaleString("es-MX")} cobros repetidos.`, action: { label: "Volver a incluirlos", run: () => { state.dedupe = false; showResults(); } } });
  if (!state.bank.mapping.description) notes.push({ kind: "info", text: "Tu archivo del banco no trae descripción: sin el nombre del cliente, cuadrar depende solo del importe y la fecha.", action: { label: "Revisar columnas", run: () => showMapping("bank") } });

  const ctx = {
    result, notes, brand: BRAND, ui: state.ui, fileNames: [state.bank.name, state.books.name],
    onOptions: (opt) => { Object.assign(state.options, opt); state.ui.expanded = null; showResults(); },
    onReset: () => { reset(); showIntake(); }, onExcel: () => exportExcel(),
    openFirst: new URLSearchParams(location.search).has("open") && !state.openedOnce,
  };
  if (ctx.openFirst) state.openedOnce = true;
  state.last = ctx;
  state.view = renderResults(app, ctx);
}

async function exportExcel() {
  await loadScript(`${VENDOR}sheetjs/xlsx.full.min.js`);
  const { result } = state.last;
  const bytes = workbookBytes({ XLSX: window.XLSX, result, title: `Cuadre de bancos · ${BRAND}` });
  download(`cuadre-${dayToISO(result.lastDay)}.xlsx`, bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  return bytes;
}

// hooks for the browser self-test
window.__app = {
  state,
  async setFiles(bankFile, booksFile) { if (bankFile) await loadFile("bank", bankFile); if (booksFile) await loadFile("books", booksFile); },
  go: () => next(),
  buildBytes: async () => { await loadScript(`${VENDOR}sheetjs/xlsx.full.min.js`); return workbookBytes({ XLSX: window.XLSX, result: state.last.result }); },
};

showIntake();
if (new URLSearchParams(location.search).has("sample")) loadSample();
