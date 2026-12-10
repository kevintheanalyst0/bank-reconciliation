import { dayToYMD } from "./values.js";

const LOCALE = "es-MX";
const MONTHS_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const money0 = new Intl.NumberFormat(LOCALE, { style: "currency", currency: "MXN", maximumFractionDigits: 0 });
const money2 = new Intl.NumberFormat(LOCALE, { style: "currency", currency: "MXN", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const dec1 = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });
const pct = new Intl.NumberFormat(LOCALE, { style: "percent", maximumFractionDigits: 1 });

export const fmt = {
  money: (v, decimals = false) => (v === null || v === undefined || Number.isNaN(v) ? "—" : (decimals ? money2 : money0).format(v)),
  int: (v) => (v === null || v === undefined || Number.isNaN(v) ? "—" : int.format(v)),
  number: (v) => (v === null || v === undefined || Number.isNaN(v) ? "—" : dec1.format(v)),
  percent: (v) => (v === null || v === undefined || Number.isNaN(v) ? "—" : pct.format(v)),
  /** Compact money for chart axes: $1.2 M, $850 mil. */
  moneyCompact(v) {
    if (v === null || v === undefined || Number.isNaN(v)) return "—";
    const a = Math.abs(v);
    if (a >= 1e6) return `$${dec1.format(v / 1e6)} M`;
    if (a >= 1e3) return `$${int.format(v / 1e3)} mil`;
    return `$${int.format(v)}`;
  },
  date(day) {
    if (day === null || day === undefined || Number.isNaN(day)) return "—";
    const { y, m, d } = dayToYMD(day);
    return `${d} ${MONTHS_SHORT[m - 1]} ${y}`;
  },
  /** "2026-11" -> "nov 2026". */
  month(label) {
    const m = /^(\d{4})-(\d{2})$/.exec(label);
    return m ? `${MONTHS_SHORT[+m[2] - 1]} ${m[1]}` : String(label);
  },
};
