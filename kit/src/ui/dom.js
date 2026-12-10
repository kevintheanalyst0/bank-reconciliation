// Tiny DOM helpers. No framework, no build step.

/** h("div", {class: "x", onclick: fn, "aria-label": "y"}, "text", childNode, ...) */
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, v);
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) { el.replaceChildren(); return el; }

const loaded = new Map();
/** Load a same-origin script once (for example the Excel library only when the user asks for an export). */
export function loadScript(src) {
  if (loaded.has(src)) return loaded.get(src);
  const p = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error(`No se pudo cargar ${src}`));
    document.head.append(s);
  });
  loaded.set(src, p);
  return p;
}

/** Trigger a browser download of bytes or text. */
export function download(filename, data, mime) {
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const raf = (fn) => requestAnimationFrame(fn);

/**
 * For single-file copies of a page: swaps the font files a stylesheet points to for data URIs, so the saved page keeps its typeface and
 * still loads nothing from anywhere. `base` is the folder that holds kit/ (empty when the page sits at the root).
 */
export async function inlineFonts(css, base = "") {
  const files = [...new Set([...css.matchAll(/url\("\.\.\/fonts\/([^"]+)"\)/g)].map((m) => m[1]))];
  for (const f of files) {
    const bytes = new Uint8Array(await (await fetch(`${base}kit/src/fonts/${f}`)).arrayBuffer());
    let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    css = css.split(`../fonts/${f}`).join(`data:font/woff2;base64,${btoa(bin)}`);
  }
  return css;
}
