// Builds the two sample files from the single source of sample data in ../common:
//   data/movimientos-banco-ejemplo.csv  what a bank export looks like (Fecha, Descripción, Depósito, Retiro, Saldo)
//   data/cobros-ejemplo.csv             what the business's books say it collected (invoice payments + cash sales)
// Re-run only if that sample changes. The bank-truth answer key stays in common and is used by the tests only.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseBuffer, toRecords, toCsv, dayToISO, isoToDay } from "../kit/src/core/index.js";

const SRC = fileURLToPath(new URL("../../common/data/sample/", import.meta.url));
const OUT = fileURLToPath(new URL("../data/", import.meta.url));
const load = (f) => toRecords(parseBuffer(readFileSync(SRC + f), f).tables[0]);
const ddmmyyyy = (iso) => { const d = dayToISO(isoToDay(iso)); return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`; };
const cents = (n) => Math.round(Number(n) * 100);

// bank export
const bank = load("bank_movements.csv").map((m) => ({
  Fecha: ddmmyyyy(m.date), Descripción: m.description,
  Depósito: Number(m.deposit) || "", Retiro: Number(m.withdrawal) || "", Saldo: Number(m.balance),
}));
const bankCols = ["Fecha", "Descripción", "Depósito", "Retiro", "Saldo"].map((k) => ({ key: k, label: k }));

// books: one row per invoice payment, one row per branch-day of cash sales
const customers = new Map(load("customers.csv").map((c) => [c.customer_id, c]));
const branches = new Map(load("branches.csv").map((b) => [b.branch_id, b.branch_name]));
const books = [];
for (const r of load("receivables.csv")) {
  if (!(Number(r.paid_amount) > 0) || !r.paid_date) continue;
  books.push({ day: r.paid_date, ref: r.invoice_id, who: customers.get(r.customer_id).customer_name, amount: Number(r.paid_amount) });
}
const cash = new Map();
for (const s of load("sales.csv")) {
  if (Number(customers.get(s.customer_id).credit_days) !== 0) continue;
  const k = `${s.date}|${s.branch_id}`;
  cash.set(k, (cash.get(k) || 0) + cents(s.total));
}
for (const [k, c] of cash) {
  const [day, b] = k.split("|");
  books.push({ day, ref: "Venta de contado", who: `Sucursal ${branches.get(b)}`, amount: c / 100 });
}
books.sort((a, b) => a.day.localeCompare(b.day) || a.ref.localeCompare(b.ref) || a.who.localeCompare(b.who));
const booksRows = books.map((b) => ({ Fecha: ddmmyyyy(b.day), Referencia: b.ref, "Cliente u origen": b.who, "Importe cobrado": b.amount }));
const booksCols = ["Fecha", "Referencia", "Cliente u origen", "Importe cobrado"].map((k) => ({ key: k, label: k }));

mkdirSync(OUT, { recursive: true });
writeFileSync(OUT + "movimientos-banco-ejemplo.csv", toCsv(bankCols, bank));
writeFileSync(OUT + "cobros-ejemplo.csv", toCsv(booksCols, booksRows));
console.log(`movimientos-banco-ejemplo.csv: ${bank.length} lines; cobros-ejemplo.csv: ${booksRows.length} rows`);
