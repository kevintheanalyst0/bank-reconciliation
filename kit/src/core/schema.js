import { parseDate, parseNumber } from "./values.js";

const ID_LIKE = /^0\d+$|^\d{9,}$/; // leading zeros or very long digit strings are identifiers, not quantities

function isEmpty(v) {
  return v === null || v === undefined || (typeof v === "string" && v.trim() === "");
}

/** Clean header names: trim, name empty ones, and make duplicates unique. */
export function cleanHeaders(rawHeaders) {
  const seen = new Map();
  return rawHeaders.map((h, i) => {
    let name = isEmpty(h) ? `Columna ${i + 1}` : String(h).trim().replace(/\s+/g, " ");
    const count = seen.get(name) || 0;
    seen.set(name, count + 1);
    return count ? `${name} (${count + 1})` : name;
  });
}

/** Guess the type of each column ("number", "date" or "text") from a sample of the rows. */
export function inferSchema(headers, rows, { sampleSize = 3000, threshold = 0.92 } = {}) {
  const step = Math.max(1, Math.floor(rows.length / sampleSize));
  return headers.map((name, c) => {
    let filled = 0, dates = 0, numbers = 0, idLike = 0;
    for (let r = 0; r < rows.length; r += step) {
      const v = rows[r][c];
      if (isEmpty(v)) continue;
      filled++;
      if (typeof v === "string" && ID_LIKE.test(v.trim())) { idLike++; continue; }
      if (v instanceof Date || (typeof v === "string" && parseDate(v) !== null)) dates++;
      else if (parseNumber(v) !== null) numbers++;
    }
    let type = "text";
    if (filled > 0 && idLike / filled < 0.5) {
      if (dates / filled >= threshold) type = "date";
      else if ((numbers + dates) / filled >= threshold && numbers > 0) type = "number";
    }
    return { name, type };
  });
}
