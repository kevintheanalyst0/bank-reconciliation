import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseBuffer, toRecords, isoToDay, dayToISO } from "../kit/src/core/index.js";
import { autoMapBank, autoMapBooks, bankMappingIsValid, booksMappingIsValid, prepareBank, prepareBooks, countBookDuplicates, removeBookDuplicates, reconcile, explainMatch } from "../src/index.js";

const load = (url) => toRecords(parseBuffer(readFileSync(new URL(url, import.meta.url)), url).tables[0]);
const day = (iso) => isoToDay(iso);
const mbank = (n) => `M${String(n).padStart(6, "0")}`;

// ---------- the sample, checked against the answer key generated with the sample (never shown in a demo) ----------
const bankRecs = load("../data/movimientos-banco-ejemplo.csv");
const bookRecs = load("../data/cobros-ejemplo.csv");
const bank = prepareBank(bankRecs, autoMapBank(Object.keys(bankRecs[0])));
const books = prepareBooks(bookRecs, autoMapBooks(Object.keys(bookRecs[0])));
const truth = load("../../common/data/sample/answers/bank_truth.csv");
const truthById = new Map(truth.map((t) => [t.movement_id, t]));
const result = reconcile(bank.lines, books.rows);
const matchByMovement = new Map(result.matches.map((m) => [mbank(Number(m.bank.id.slice(1))), m]));

test("the sample files are read without dropping anything", () => {
  assert.equal(bank.dropped, 0); assert.equal(books.dropped, 0);
  assert.equal(bank.lines.length, 3031); assert.equal(books.rows.length, 3371);
});

test("every normal deposit is matched to exactly the collections the answer key says", () => {
  let checked = 0;
  for (const t of truth.filter((x) => x.kind === "invoice_payment")) {
    const m = matchByMovement.get(t.movement_id);
    assert.ok(m, `${t.movement_id} not matched`);
    assert.equal(m.status, "ok", t.movement_id);
    assert.deepEqual(m.books.map((b) => b.ref).sort(), t.invoice_ids.split(";").sort(), t.movement_id);
    checked++;
  }
  assert.equal(checked, 2172);
});

test("every cash deposit is matched to its branch's cash sales of the covered days", () => {
  const branchOf = { B01: "Morelia Centro", B02: "Uruapan", B03: "Zamora", B04: "Pátzcuaro" };
  let checked = 0;
  for (const t of truth.filter((x) => x.kind === "cash_sales")) {
    const m = matchByMovement.get(t.movement_id);
    assert.ok(m, `${t.movement_id} not matched`);
    assert.equal(m.status, "ok", t.movement_id);
    assert.ok(m.books.every((b) => b.who === `Sucursal ${branchOf[t.branch_id]}` && b.ref === "Venta de contado"), t.movement_id);
    assert.ok(m.books.every((b) => dayToISO(b.day) >= t.covers_from && dayToISO(b.day) <= t.covers_to), t.movement_id);
    assert.equal(m.booksC, Math.round(Number(t.expected_amount) * 100));
    checked++;
  }
  assert.equal(checked, 675);
});

test("the deposit that arrived 150.00 short is matched with its difference and flagged for review", () => {
  const t = truth.find((x) => x.kind === "amount_mismatch");
  const m = matchByMovement.get(t.movement_id);
  assert.equal(m.status, "review"); assert.equal(m.kind, "difference");
  assert.equal(m.diffC, -15000);
  assert.deepEqual(m.books.map((b) => b.ref), [t.invoice_ids]);
  assert.match(explainMatch(m), /150\.00 menos/);
  assert.equal(result.matches.filter((x) => x.status === "review").length, 1);
});

test("the three unexplained deposits are the only deposits left without a record", () => {
  const expected = truth.filter((x) => x.kind === "unmatched_deposit").map((x) => x.movement_id).sort();
  const actual = result.unmatchedDeposits.map((u) => mbank(Number(u.bank.id.slice(1)))).sort();
  assert.deepEqual(actual, expected);
  assert.equal(expected.length, 3);
});

test("collections without a deposit are exactly the ones whose deposit falls after the statement ends, and all are in transit", () => {
  assert.equal(result.totals.missingCount, 0);
  assert.equal(result.totals.beforeCount, 0);
  const paid = load("../../common/data/sample/receivables.csv").filter((r) => Number(r.paid_amount) > 0 && r.paid_date);
  const inBank = new Set(truth.filter((x) => ["invoice_payment", "amount_mismatch"].includes(x.kind)).flatMap((x) => x.invoice_ids.split(";")));
  const transitInvoices = paid.map((r) => r.invoice_id).filter((id) => !inBank.has(id)).sort();
  const leftoverInvoices = result.unmatchedBooks.filter((u) => u.book.ref !== "Venta de contado").map((u) => u.book.ref).sort();
  assert.deepEqual(leftoverInvoices, transitInvoices);
  assert.equal(transitInvoices.length, 65);
  assert.ok(result.unmatchedBooks.every((u) => u.state === "transit"));
});

test("withdrawals: the duplicated supplier payment is flagged, fees are recognized, nothing else is accused", () => {
  const dup = truth.find((x) => x.kind === "duplicate_charge");
  const doubles = result.withdrawals.filter((w) => w.flag === "double").map((w) => mbank(Number(w.bank.id.slice(1))));
  assert.deepEqual(doubles, [dup.movement_id]);
  const fees = result.withdrawals.filter((w) => w.flag === "fee").length;
  assert.equal(fees, truth.filter((x) => x.kind === "bank_fee").length);
  assert.equal(result.withdrawals.length, truth.filter((x) => ["bank_fee", "supplier_payment", "duplicate_charge", "unmatched_withdrawal"].includes(x.kind)).length);
});

test("totals add up: deposits = cuadrado + revisar + sin registro; books = matched + leftover", () => {
  const t = result.totals;
  assert.equal(t.okC + t.reviewC + t.unmatchedC, t.depositsC);
  assert.equal(t.okCount + t.reviewCount + t.unmatchedCount, t.depositCount);
  const matchedBooksC = result.matches.reduce((s, m) => s + m.booksC, 0);
  assert.equal(matchedBooksC + t.transitC + t.missingC + 0, t.booksC);
  assert.ok(t.okC / t.depositsC > 0.99);
});

// ---------- small hand-made cases ----------
const B = (rows) => prepareBank(rows.map(([date, description, deposit, withdrawal]) => ({ Fecha: date, Descripción: description, Depósito: deposit ?? "", Retiro: withdrawal ?? "" })), autoMapBank(["Fecha", "Descripción", "Depósito", "Retiro"])).lines;
const L = (rows) => prepareBooks(rows.map(([date, who, amount, ref]) => ({ Fecha: date, "Cliente u origen": who, "Importe cobrado": amount, Referencia: ref ?? "" })), autoMapBooks(["Fecha", "Cliente u origen", "Importe cobrado", "Referencia"])).rows;

test("a delayed deposit is matched, and one that is too late is not", () => {
  const books = L([["02/11/2026", "Abarrotes Pérez", 1000, "F1"], ["02/11/2026", "Tienda Gómez", 500, "F2"]]);
  const r = reconcile(B([["04/11/2026", "SPEI RECIBIDO ABARROTES PEREZ REF 1", 1000], ["20/11/2026", "SPEI RECIBIDO TIENDA GOMEZ REF 2", 500]]), books, { transitDays: 0 });
  assert.equal(r.matches.length, 1); assert.equal(r.matches[0].books[0].ref, "F1"); assert.equal(r.matches[0].gapDays, 2);
  assert.equal(r.unmatchedDeposits.length, 1);
  assert.equal(r.unmatchedBooks[0].book.ref, "F2");
});

test("accents and case do not matter when comparing names", () => {
  const r = reconcile(B([["05/11/2026", "SPEI PAPELERIA GUTIERREZ", 300]]), L([["04/11/2026", "Papelería Gutiérrez", 300]]));
  assert.equal(r.matches[0].status, "ok");
});

test("two customers with the same amount are told apart by name", () => {
  const books = L([["02/11/2026", "Alfa SA", 700, "A"], ["02/11/2026", "Beta SA", 700, "B"]]);
  const r = reconcile(B([["03/11/2026", "SPEI BETA SA", 700], ["03/11/2026", "SPEI ALFA SA", 700]]), books);
  const pair = Object.fromEntries(r.matches.map((m) => [m.bank.description, m.books[0].ref]));
  assert.deepEqual(pair, { "SPEI BETA SA": "B", "SPEI ALFA SA": "A" });
});

test("a grouped deposit adds up exactly; one cent off is not accepted unless the tolerance allows it", () => {
  const books = L([["01/11/2026", "Gamma", 100.10, "1"], ["03/11/2026", "Gamma", 200.20, "2"], ["04/11/2026", "Gamma", 50, "3"]]);
  const exact = reconcile(B([["05/11/2026", "SPEI GAMMA", 350.30]]), books, { transitDays: 0 });
  assert.equal(exact.matches[0].kind, "group"); assert.equal(exact.matches[0].books.length, 3);
  const off = reconcile(B([["05/11/2026", "SPEI GAMMA", 350.31]]), books, { transitDays: 0 });
  assert.equal(off.matches.length, 0, "a group that is one cent off is not guessed: the deposit stays without a record");
  assert.equal(off.unmatchedDeposits.length, 1);
  const tol = reconcile(B([["05/11/2026", "SPEI GAMMA", 350.31]]), books, { transitDays: 0, tolCents: 1 });
  assert.equal(tol.matches[0].kind, "group");
});

test("without a name, only a single candidate is accepted and it is flagged for review", () => {
  const one = reconcile(B([["05/11/2026", "DEPOSITO", 900]]), L([["04/11/2026", "Delta", 900, "D"]]));
  assert.equal(one.matches[0].status, "review"); assert.equal(one.matches[0].kind, "no_name");
  const two = reconcile(B([["05/11/2026", "DEPOSITO", 900]]), L([["04/11/2026", "Delta", 900, "D"], ["03/11/2026", "Epsilon", 900, "E"]]));
  assert.equal(two.matches.length, 0, "ambiguous: nothing is guessed");
  assert.equal(two.unmatchedDeposits.length, 1);
});

test("leftover collections are classified: in transit, missing, before the statement", () => {
  const bank = B([["10/11/2026", "SPEI OTRO", 5], ["20/11/2026", "SPEI OTRO", 6]]);
  const books = L([["19/11/2026", "Zeta", 111, "Z1"], ["12/11/2026", "Eta", 222, "E1"], ["01/10/2026", "Theta", 333, "T1"]]);
  const r = reconcile(bank, books);
  const state = Object.fromEntries(r.unmatchedBooks.map((u) => [u.book.ref, u.state]));
  assert.deepEqual(state, { Z1: "transit", E1: "missing", T1: "before" });
});

test("a repeated charge is flagged; the same fee twice is not", () => {
  const bank = B([["01/11/2026", "PAGO A PROVEEDOR UNO REF 55", null, 1000], ["02/11/2026", "PAGO A PROVEEDOR UNO REF 55", null, 1000], ["02/11/2026", "COMISION SPEI ENVIADO", null, 6.96], ["02/11/2026", "COMISION SPEI ENVIADO", null, 6.96], ["20/11/2026", "PAGO A PROVEEDOR UNO REF 55", null, 1000]]);
  const r = reconcile(bank, []);
  assert.deepEqual(r.withdrawals.map((w) => w.flag), [null, "double", "fee", "fee", null]);
});

test("a single signed amount column is understood", () => {
  const recs = [{ Fecha: "01/11/2026", Concepto: "ABONO X", Monto: "1,500.00" }, { Fecha: "02/11/2026", Concepto: "CARGO Y", Monto: "-300.00" }];
  const m = autoMapBank(Object.keys(recs[0]));
  assert.ok(bankMappingIsValid(m));
  const { lines } = prepareBank(recs, m);
  assert.equal(lines[0].depositC, 150000); assert.equal(lines[1].withdrawalC, 30000);
});

test("column recognition and validity rules", () => {
  assert.ok(bankMappingIsValid(autoMapBank(["Fecha operación", "Concepto", "Abono", "Cargo", "Saldo"])));
  assert.ok(!bankMappingIsValid(autoMapBank(["x", "y"])));
  assert.ok(booksMappingIsValid(autoMapBooks(["Fecha de cobro", "Factura", "Cliente", "Monto"])));
  assert.ok(!booksMappingIsValid(autoMapBooks(["Fecha"])));
});

test("rows without a valid date or amount are dropped and counted; exact repeated collections are detectable", () => {
  const b = prepareBank([{ Fecha: "mañana", Depósito: 5 }, { Fecha: "01/11/2026", Depósito: "" }, { Fecha: "01/11/2026", Depósito: 5 }], autoMapBank(["Fecha", "Depósito"]));
  assert.equal(b.lines.length, 1); assert.equal(b.dropped, 2);
  const rows = L([["01/11/2026", "A", 5, "1"], ["01/11/2026", "A", 5, "1"], ["01/11/2026", "A", 7, "2"]]);
  assert.equal(countBookDuplicates(rows), 1); assert.equal(removeBookDuplicates(rows).length, 2);
});
