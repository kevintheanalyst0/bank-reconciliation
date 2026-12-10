// Keep a dashboard view (page, filters, drill state) in the URL hash so it can be shared or reloaded.

const PREFIX = "v1.";

function toBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** state: {page, filters, drill}. Returns a string without the leading "#". */
export function encodeState(state) {
  return PREFIX + toBase64Url(JSON.stringify(state));
}

/** Returns the state, or null if the text is empty or not valid (never throws). */
export function decodeState(text) {
  try {
    const t = String(text || "").replace(/^#/, "");
    if (!t.startsWith(PREFIX)) return null;
    const obj = JSON.parse(fromBase64Url(t.slice(PREFIX.length)));
    return obj && typeof obj === "object" ? obj : null;
  } catch {
    return null;
  }
}
