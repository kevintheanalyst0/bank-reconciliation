// Parsing of numbers and dates as they appear in Mexican spreadsheets and bank/ERP exports.
// Dates are represented as "day numbers": whole days since 1970-01-01 (UTC).

const MS_PER_DAY = 86400000;

const MONTHS = {
  ene: 1, enero: 1, feb: 2, febrero: 2, mar: 3, marzo: 3, abr: 4, abril: 4, may: 5, mayo: 5,
  jun: 6, junio: 6, jul: 7, julio: 7, ago: 8, agosto: 8, sep: 9, sept: 9, septiembre: 9, set: 9,
  oct: 10, octubre: 10, nov: 11, noviembre: 11, dic: 12, diciembre: 12,
  jan: 1, apr: 4, aug: 8, dec: 12,
};

export function dayFromYMD(y, m, d) {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const ms = Date.UTC(y, m - 1, d);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return Math.round(ms / MS_PER_DAY);
}

export function dayToYMD(day) {
  const dt = new Date(day * MS_PER_DAY);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

export function dayToISO(day) {
  const { y, m, d } = dayToYMD(day);
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function isoToDay(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? dayFromYMD(+m[1], +m[2], +m[3]) : null;
}

/** Number from a cell: handles "$1,234.50", "1 234,50", "(123.00)", "12%", plain numbers. Returns null if not numeric. */
export function parseNumber(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return null;
  if (value instanceof Date) return null;
  let s = String(value).trim();
  if (s === "") return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1).trim(); }
  if (/-$/.test(s)) { negative = true; s = s.slice(0, -1); }
  let percent = false;
  if (/%$/.test(s)) { percent = true; s = s.slice(0, -1).trim(); }
  s = s.replace(/^(MXN|USD|MN|M\.N\.|\$|US\$)\s*/i, "").replace(/\s*(MXN|USD|MN)$/i, "").trim();
  if (s.startsWith("-")) { negative = !negative; s = s.slice(1).trim(); }
  else if (s.startsWith("+")) s = s.slice(1).trim();
  s = s.replace(/[\s ']/g, "");
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;

  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  let normalized;
  if (lastComma !== -1 && lastDot !== -1) {
    const decimalSep = lastComma > lastDot ? "," : ".";
    const thousandSep = decimalSep === "," ? "." : ",";
    normalized = s.split(thousandSep).join("").replace(decimalSep, ".");
  } else if (lastComma !== -1) {
    const parts = s.split(",");
    if (parts.length > 2 || (parts.length === 2 && /^\d{3}$/.test(parts[1]) && /^\d{1,3}$/.test(parts[0]))) {
      normalized = parts.join("");            // "1,234" or "1,234,567" -> thousands
    } else {
      normalized = parts[0] + "." + parts[1]; // "12,5" -> decimal comma
    }
  } else if (lastDot !== -1) {
    const parts = s.split(".");
    normalized = parts.length > 2 ? parts.join("") : s; // "1.234.567" -> thousands; "1.234" stays decimal
  } else {
    normalized = s;
  }
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  let n = Number(normalized);
  if (!Number.isFinite(n)) return null;
  if (percent) n /= 100;
  return negative ? -n : n;
}

function expandYear(y) {
  if (y >= 100) return y;
  return y < 70 ? 2000 + y : 1900 + y;
}

/** Day number from a Date, an ISO string, dd/mm/yyyy, "15 nov 2026", or an Excel serial number. Null if not a date. */
export function parseDate(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    // SheetJS returns local-time dates; use the local calendar day.
    return dayFromYMD(value.getFullYear(), value.getMonth() + 1, value.getDate());
  }
  if (typeof value === "number") {
    if (value > 20000 && value < 80000) return Math.floor(value) - 25569; // Excel serial (1900 system)
    return null;
  }
  const s = String(value).trim();
  if (s === "") return null;

  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (m) return dayFromYMD(+m[1], +m[2], +m[3]);

  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:[\s,T].*)?$/.exec(s);
  if (m) {
    const a = +m[1], b = +m[2], y = expandYear(+m[3]);
    if (a > 12 || b <= 12) return dayFromYMD(y, b, a); // day-first (Mexico) unless clearly month-first
    return dayFromYMD(y, a, b);
  }

  m = /^(\d{1,2})\s*(?:de\s+)?([a-záéíóú]+)\.?\s*(?:de\s+|,?\s*)(\d{2}|\d{4})$/i.exec(s);
  if (m) {
    const mon = MONTHS[m[2].toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")];
    if (mon) return dayFromYMD(expandYear(+m[3]), mon, +m[1]);
  }
  return null;
}

/** ISO week start (Monday) for a day number. */
export function weekStart(day) {
  const dow = (((day + 3) % 7) + 7) % 7; // 0 = Monday (1970-01-01 was a Thursday)
  return day - dow;
}

export function weekday(day) {
  return (((day + 3) % 7) + 7) % 7; // 0 = Monday ... 6 = Sunday
}
