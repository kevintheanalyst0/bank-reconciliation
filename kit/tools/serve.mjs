// Minimal static file server for local development and tests. Serves the repo root on 127.0.0.1.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, normalize, extname, resolve, sep } from "node:path";

// Serves the web-kit root by default; set KIT_SERVE_ROOT to serve another folder (a service repo that uses the kit).
const DEFAULT_ROOT = process.env.KIT_SERVE_ROOT ? resolve(process.env.KIT_SERVE_ROOT) + sep : fileURLToPath(new URL("../", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".csv": "text/csv; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".woff2": "font/woff2", ".json5": "application/json" };

export function startServer(port = 4173, host = "127.0.0.1", { onResult, root = DEFAULT_ROOT } = {}) {
  const server = createServer(async (req, res) => {
    try {
      if (req.method === "POST" && req.url === "/__result" && onResult) {
        let body = "";
        for await (const chunk of req) body += chunk;
        onResult(body);
        res.writeHead(204).end();
        return;
      }
      const url = new URL(req.url, "http://x");
      let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
      let file = join(root, path);
      if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
      if ((await stat(file).catch(() => null))?.isDirectory()) file = join(file, "index.html");
      const data = await readFile(file);
      res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
      res.end(data);
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
    }
  });
  return new Promise((resolve) => server.listen(port, host, () => resolve(server)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.argv[2] || 4173);
  await startServer(port);
  console.log(`web-kit demo: http://127.0.0.1:${port}/demo/index.html`);
}
