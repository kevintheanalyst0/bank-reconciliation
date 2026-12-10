// Classic worker: parses a spreadsheet off the main thread so the page stays smooth. No network access.
// Layout assumption: this file lives in <kit>/src/ui/ and the vendored libraries in <kit>/vendor/.
importScripts("../../vendor/sheetjs/xlsx.full.min.js");
const core = import("../core/intake.js");

self.onmessage = async (event) => {
  try {
    const { parseBuffer } = await core;
    const result = parseBuffer(new Uint8Array(event.data.buffer), event.data.name, { XLSX: self.XLSX });
    self.postMessage({ ok: true, result });
  } catch (err) {
    self.postMessage({ ok: false, code: err.code || "ERROR", message: err.message || "No se pudo leer el archivo." });
  }
};
