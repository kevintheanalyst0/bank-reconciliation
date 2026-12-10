// CSV decoding and parsing (no dependencies).

/** Decode bytes as UTF-8, falling back to Windows-1252 (what older Mexican systems export). */
export function decodeText(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function detectDelimiter(text) {
  const head = text.split(/\r?\n/).slice(0, 8).join("\n");
  const candidates = [",", ";", "\t", "|"];
  let best = ",", bestScore = -1;
  for (const d of candidates) {
    let inQuotes = false, count = 0;
    for (let i = 0; i < head.length; i++) {
      const c = head[i];
      if (c === '"') inQuotes = !inQuotes;
      else if (!inQuotes && c === d) count++;
    }
    if (count > bestScore) { best = d; bestScore = count; }
  }
  return best;
}

/** Parse CSV text into an array of rows (arrays of strings). Handles quotes, escaped quotes and CRLF. */
export function parseCsv(text, { delimiter } = {}) {
  const sep = delimiter || detectDelimiter(text);
  const rows = [];
  let row = [], field = "", inQuotes = false;
  const pushField = () => { row.push(field); field = ""; };
  const pushRow = () => { pushField(); rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === sep) pushField();
    else if (c === "\r") { if (text[i + 1] === "\n") i++; pushRow(); }
    else if (c === "\n") pushRow();
    else field += c;
  }
  if (field !== "" || row.length) pushRow();
  while (rows.length && rows[rows.length - 1].every((v) => v === "")) rows.pop();
  return rows;
}
