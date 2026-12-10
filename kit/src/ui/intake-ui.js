import { parseBuffer, IntakeError } from "../core/intake.js";
import { loadScript } from "./dom.js";

/**
 * Read a user's file locally. Uses a worker when possible (smooth UI), otherwise the main thread.
 * Resolves {fileName, tables}; rejects with an IntakeError whose message is safe to show to the user.
 */
export async function parseFile(file, { vendorBase = "" } = {}) {
  const buffer = await file.arrayBuffer();
  let worker = null;
  try { worker = new Worker(new URL("./parse.worker.js", import.meta.url)); } catch { worker = null; }
  if (worker) {
    return new Promise((resolve, reject) => {
      worker.onmessage = (e) => {
        worker.terminate();
        if (e.data.ok) resolve(e.data.result); else reject(new IntakeError(e.data.code, e.data.message));
      };
      worker.onerror = () => { worker.terminate(); reject(new IntakeError("ERROR", "No se pudo leer el archivo.")); };
      worker.postMessage({ buffer, name: file.name }, [buffer]);
    });
  }
  if (/\.(xlsx|xls|xlsm)$/i.test(file.name)) await loadScript(`${vendorBase}sheetjs/xlsx.full.min.js`);
  return parseBuffer(new Uint8Array(buffer), file.name, { XLSX: window.XLSX });
}
