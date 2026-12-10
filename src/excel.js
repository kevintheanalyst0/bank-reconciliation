// Optional Excel download of the reconciliation. `XLSX` is the vendored SheetJS object.
import { dayToISO } from "../kit/src/core/index.js";
import { explainMatch, explainUnmatchedDeposit, explainUnmatchedBook, explainWithdrawal } from "./explain.js";

const peso = (c) => c / 100;
const label = (m) => (m.status === "ok" ? "Cuadrado" : "Revisar");

export function workbookBytes({ XLSX, result, title = "Cuadre de bancos" }) {
  const wb = XLSX.utils.book_new();
  const add = (name, aoa, widths) => {
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = widths.map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  const t = result.totals;
  add("Resumen", [
    [title], [`Periodo del banco: ${dayToISO(result.firstDay)} a ${dayToISO(result.lastDay)}`], [],
    ["Concepto", "Líneas", "Importe"],
    ["Depósitos del banco", t.depositCount, peso(t.depositsC)],
    ["Cuadrados", t.okCount, peso(t.okC)],
    ["Para revisar (coinciden con duda o diferencia)", t.reviewCount, peso(t.reviewC)],
    ["Depósitos sin cobro registrado", t.unmatchedCount, peso(t.unmatchedC)],
    ["Cobros registrados en camino", t.transitCount, peso(t.transitC)],
    ["Cobros registrados sin depósito", t.missingCount, peso(t.missingC)],
    ["Cargos del banco", t.withdrawalCount, peso(t.withdrawalsC)],
    ["Posibles cobros dobles", t.doubleCount, null],
  ], [48, 10, 18]);
  const matchRows = (list) => list.map((m) => [label(m), dayToISO(m.bank.day), m.bank.description, peso(m.bankC), m.books.map((b) => b.ref || b.who).join("; "), m.books.map((b) => b.who).filter((x, i, a) => x && a.indexOf(x) === i).join("; "), peso(m.booksC), peso(m.diffC), explainMatch(m)]);
  const head = ["Estado", "Fecha del banco", "Descripción del banco", "Depósito", "Cobros registrados", "Cliente u origen", "Suma en libros", "Diferencia", "Por qué"];
  const w = [12, 14, 52, 14, 30, 30, 14, 12, 90];
  add("Cuadrados", [head, ...matchRows(result.matches.filter((m) => m.status === "ok"))], w);
  add("Con diferencia o duda", [head, ...matchRows(result.matches.filter((m) => m.status === "review"))], w);
  add("Banco sin registro", [["Fecha", "Descripción", "Depósito", "Por qué"], ...result.unmatchedDeposits.map((u) => [dayToISO(u.bank.day), u.bank.description, peso(u.bank.depositC), explainUnmatchedDeposit()])], [14, 60, 14, 100]);
  add("Libros sin banco", [["Fecha", "Referencia", "Cliente u origen", "Importe", "Situación", "Por qué"], ...result.unmatchedBooks.map((u) => [dayToISO(u.book.day), u.book.ref, u.book.who, peso(u.book.amountC), u.state === "transit" ? "En camino" : u.state === "before" ? "Antes del periodo" : "Sin depósito", explainUnmatchedBook(u.state)])], [14, 22, 32, 14, 18, 100]);
  add("Cargos", [["Fecha", "Descripción", "Retiro", "Observación"], ...result.withdrawals.map((x) => [dayToISO(x.bank.day), x.bank.description, peso(x.bank.withdrawalC), explainWithdrawal(x)])], [14, 60, 14, 80]);
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
}
