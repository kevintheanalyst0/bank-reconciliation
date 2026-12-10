// Reconciliation of bank deposits against the collections in the books.
// Pure logic: no DOM, runs in the browser and in Node. Money is in integer cents, dates are day numbers.
//
// Order of passes (stricter first, so a loose rule never steals what a strict rule would have matched):
//   1. one deposit = one collection: same amount, the customer's name appears in the bank description
//   2. one deposit = several collections of the same customer (or the same branch's cash sales): the sum is exact
//   3. same amount and a close date, but the description does not name anyone: matched, flagged "review"
//   4. the name and the date fit but the amount differs a little: matched with the difference, flagged "review"
// What is left on the bank side is "no record"; what is left on the books side is "in transit" (too recent to be
// in the bank yet), "missing" (should be there and is not) or "before" (older than the bank statement).
import { normText } from "./prepare.js";

export const DEFAULTS = {
  maxDays: 10,       // a deposit may arrive up to this many days after the collection was recorded
  earlyDays: 2,      // ...or be recorded in the books up to this many days after it reached the bank
  tolCents: 0,       // exact passes accept a difference up to this many cents
  diffPct: 0.10,     // pass 4 considers a difference up to this share of the recorded amount
  transitDays: 7,    // collections this close to the last bank day are "in transit", not "missing"
  maxGroup: 4,       // most collections one deposit may settle
};

const FEE_WORDS = ["COMISION", "COM MANEJO"];
const DOUBLE_WINDOW = 5;

function whoPrefix(who) {
  return normText(who).replace(/^SUCURSAL /, "").slice(0, 20).trim();
}
const nameHit = (line, book) => book.prefix.length >= 4 && line.norm.includes(book.prefix);

/** Best subset (2..maxK rows) whose sum equals the target within tol; prefers the tightest span of dates. */
function findGroup(cands, target, tol, maxK, depositDay) {
  const rows = cands.slice().sort((a, b) => b.day - a.day).slice(0, 14);
  let best = null;
  const pick = [];
  const walk = (start, k, sum) => {
    if (pick.length === k) {
      if (Math.abs(sum - target) <= tol) {
        const span = Math.max(...pick.map((r) => r.day)) - Math.min(...pick.map((r) => r.day));
        const gaps = pick.reduce((s, r) => s + Math.abs(depositDay - r.day), 0);
        if (!best || span < best.span || (span === best.span && gaps < best.gaps)) best = { rows: pick.slice(), span, gaps };
      }
      return;
    }
    for (let i = start; i < rows.length; i++) {
      if (sum + rows[i].amountC > target + tol) continue;
      pick.push(rows[i]);
      walk(i + 1, k, sum + rows[i].amountC);
      pick.pop();
    }
  };
  for (let k = 2; k <= maxK && !best; k++) walk(0, k, 0);
  return best ? best.rows : null;
}

export function reconcile(bankLines, bookRows, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const deposits = bankLines.filter((l) => l.depositC > 0).sort((a, b) => a.day - b.day || a.row - b.row);
  const books = bookRows.map((b) => ({ ...b, prefix: whoPrefix(b.who), used: false }));
  const byDay = new Map();
  for (const b of books) { if (!byDay.has(b.day)) byDay.set(b.day, []); byDay.get(b.day).push(b); }

  const candidates = (d) => {
    const out = [];
    for (let gap = -o.earlyDays; gap <= o.maxDays; gap++) for (const b of byDay.get(d.day - gap) || []) if (!b.used) out.push(b);
    return out;
  };
  const matches = [];
  const matched = new Set();
  const take = (d, rows, status, kind, reason) => {
    rows.forEach((r) => { r.used = true; });
    matched.add(d.id);
    const booksC = rows.reduce((s, r) => s + r.amountC, 0);
    matches.push({ id: `M${matches.length + 1}`, status, kind, bank: d, books: rows, bankC: d.depositC, booksC, diffC: d.depositC - booksC,
      gapDays: d.day - Math.max(...rows.map((r) => r.day)), reason });
  };

  // pass 1: one deposit, one collection, name confirmed
  for (const d of deposits) {
    const cs = candidates(d).filter((b) => nameHit(d, b) && Math.abs(b.amountC - d.depositC) <= o.tolCents);
    if (!cs.length) continue;
    cs.sort((a, b) => Math.abs(d.day - a.day) - Math.abs(d.day - b.day) || a.day - b.day);
    take(d, [cs[0]], "ok", "single", { code: "single", name: cs[0].who });
  }
  // pass 2: one deposit settles several collections of the same name
  for (const d of deposits) {
    if (matched.has(d.id)) continue;
    const named = candidates(d).filter((b) => nameHit(d, b));
    if (named.length < 2) continue;
    const group = findGroup(named, d.depositC, o.tolCents, o.maxGroup, d.day);
    if (group) take(d, group, "ok", "group", { code: "group", n: group.length, name: group[0].who });
  }
  // pass 3: same amount, close date, nobody named: only when there is exactly one candidate
  for (const d of deposits) {
    if (matched.has(d.id)) continue;
    const cs = candidates(d).filter((b) => Math.abs(b.amountC - d.depositC) <= o.tolCents);
    if (cs.length === 1) take(d, [cs[0]], "review", "no_name", { code: "no_name" });
  }
  // pass 4: name and date fit, the amount differs a little
  for (const d of deposits) {
    if (matched.has(d.id)) continue;
    const cs = candidates(d).filter((b) => nameHit(d, b) && Math.abs(b.amountC - d.depositC) <= b.amountC * o.diffPct);
    if (!cs.length) continue;
    cs.sort((a, b) => Math.abs(a.amountC - d.depositC) - Math.abs(b.amountC - d.depositC) || Math.abs(d.day - a.day) - Math.abs(d.day - b.day));
    take(d, [cs[0]], "review", "difference", { code: "difference", name: cs[0].who });
  }

  const days = bankLines.map((l) => l.day);
  const firstDay = days.length ? Math.min(...days) : null;
  const lastDay = days.length ? Math.max(...days) : null;

  const unmatchedDeposits = deposits.filter((d) => !matched.has(d.id)).map((d) => ({ bank: d, reason: { code: "no_record" } }));
  const unmatchedBooks = books.filter((b) => !b.used).map((b) => {
    const state = lastDay !== null && b.day >= lastDay - o.transitDays ? "transit" : firstDay !== null && b.day < firstDay ? "before" : "missing";
    return { book: b, state, reason: { code: state } };
  });

  // withdrawals: no books to match them against, so they are listed and checked for repeats
  const withdrawals = bankLines.filter((l) => l.withdrawalC > 0).sort((a, b) => a.day - b.day || a.row - b.row)
    .map((w) => ({ bank: w, flag: FEE_WORDS.some((k) => w.norm.includes(k)) ? "fee" : null, ofId: null, gapDays: null }));
  const seen = [];
  for (const w of withdrawals) {
    if (w.flag === "fee") continue;
    const twin = seen.find((e) => e.bank.withdrawalC === w.bank.withdrawalC && e.bank.norm === w.bank.norm && w.bank.day - e.bank.day <= DOUBLE_WINDOW);
    if (twin) { w.flag = "double"; w.ofId = twin.bank.id; w.gapDays = w.bank.day - twin.bank.day; }
    seen.push(w);
  }

  const sum = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
  const ok = matches.filter((m) => m.status === "ok"), review = matches.filter((m) => m.status === "review");
  const totals = {
    depositsC: sum(deposits, (d) => d.depositC), depositCount: deposits.length,
    okC: sum(ok, (m) => m.bankC), okCount: ok.length,
    reviewC: sum(review, (m) => m.bankC), reviewCount: review.length, reviewDiffC: sum(review, (m) => Math.abs(m.diffC)),
    unmatchedC: sum(unmatchedDeposits, (u) => u.bank.depositC), unmatchedCount: unmatchedDeposits.length,
    transitC: sum(unmatchedBooks.filter((u) => u.state === "transit"), (u) => u.book.amountC), transitCount: unmatchedBooks.filter((u) => u.state === "transit").length,
    missingC: sum(unmatchedBooks.filter((u) => u.state === "missing"), (u) => u.book.amountC), missingCount: unmatchedBooks.filter((u) => u.state === "missing").length,
    beforeCount: unmatchedBooks.filter((u) => u.state === "before").length,
    withdrawalsC: sum(withdrawals, (w) => w.bank.withdrawalC), withdrawalCount: withdrawals.length,
    doubleCount: withdrawals.filter((w) => w.flag === "double").length,
    booksC: sum(books, (b) => b.amountC), bookCount: books.length,
  };
  return { options: o, firstDay, lastDay, matches, unmatchedDeposits, unmatchedBooks, withdrawals, totals };
}
