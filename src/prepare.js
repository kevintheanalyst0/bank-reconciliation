// From raw records to clean bank lines and clean book rows (money in integer cents, dates as day numbers).
import { parseDate, parseNumber } from "../kit/src/core/index.js";

const text = (v) => (v === null || v === undefined ? "" : String(v).trim());
const cents = (n) => Math.round(n * 100);

/** Upper case, no accents or punctuation, single spaces: the form used to compare names and descriptions. */
export function normText(s) {
  return String(s ?? "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z0-9]+/g, " ").trim();
}

/**
 * Bank lines. With Depósito/Retiro columns each line is one or the other; with a single signed Importe column,
 * positive is a deposit and negative a withdrawal. Rows without a valid date or amount are dropped and counted.
 */
export function prepareBank(records, mapping) {
  const lines = [];
  let dropped = 0;
  records.forEach((rec, i) => {
    const day = parseDate(rec[mapping.date]);
    let deposit = mapping.deposit ? parseNumber(rec[mapping.deposit]) : null;
    let withdrawal = mapping.withdrawal ? parseNumber(rec[mapping.withdrawal]) : null;
    if (mapping.amount && deposit === null && withdrawal === null) {
      const a = parseNumber(rec[mapping.amount]);
      if (a !== null) { if (a >= 0) deposit = a; else withdrawal = -a; }
    }
    deposit = deposit ? Math.abs(deposit) : 0;
    withdrawal = withdrawal ? Math.abs(withdrawal) : 0;
    if (day === null || (!deposit && !withdrawal)) { dropped++; return; }
    const description = mapping.description ? text(rec[mapping.description]) : "";
    lines.push({ id: `B${i + 1}`, row: i + 2, day, description, norm: normText(description), depositC: cents(deposit), withdrawalC: cents(withdrawal) });
  });
  return { lines, dropped };
}

/** Collections according to the books. Rows without a valid date or a positive amount are dropped and counted. */
export function prepareBooks(records, mapping) {
  const rows = [];
  let dropped = 0;
  records.forEach((rec, i) => {
    const day = parseDate(rec[mapping.date]);
    const amount = parseNumber(rec[mapping.amount]);
    if (day === null || amount === null || amount <= 0) { dropped++; return; }
    rows.push({
      id: `L${i + 1}`, row: i + 2, day, amountC: cents(amount),
      who: mapping.who ? text(rec[mapping.who]) : "", ref: mapping.ref ? text(rec[mapping.ref]) : "",
    });
  });
  return { rows, dropped };
}

const dupKey = (r) => [r.day, r.who, r.ref, r.amountC].join("|");
/** Exact repeats among book rows (the same file loaded twice). */
export function countBookDuplicates(rows) {
  const seen = new Set(); let n = 0;
  for (const r of rows) { const k = dupKey(r); if (seen.has(k)) n++; else seen.add(k); }
  return n;
}
export function removeBookDuplicates(rows) {
  const seen = new Set();
  return rows.filter((r) => { const k = dupKey(r); if (seen.has(k)) return false; seen.add(k); return true; });
}
