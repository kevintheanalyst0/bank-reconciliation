// Screenshots of every screen at phone and desktop width (design review and demo assets).
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { startServer } from "../kit/tools/serve.mjs";
import { shot, freshProfile } from "../kit/tools/browse.mjs";

const out = new URL("../demo/screenshots/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const profile = freshProfile();
const server = await startServer(4201);
const base = "http://127.0.0.1:4201/index.html";
const frame = (url, w, h) => `http://127.0.0.1:4201/kit/tools/device.html?w=${w}&h=${h}&src=${encodeURIComponent(url)}`;
const views = [
  { name: "01-inicio", url: base },
  { name: "02-resumen", url: `${base}?sample` },
  { name: "03-detalle", url: `${base}?sample&open` },
  { name: "04-columnas", url: `${base}?sample&mapping=bank` },
];
const sizes = [{ tag: "desktop", width: 1280, height: 1000, scale: 1 }, { tag: "mobile", width: 390, height: 844, scale: 2 }];
for (const v of views) for (const s of sizes) {
  const mobile = s.tag === "mobile";
  await shot({ url: mobile ? frame(v.url, s.width, s.height) : v.url, outFile: join(out, `${v.name}-${s.tag}.png`), width: mobile ? 500 : s.width, height: s.height, scale: s.scale, profile });
  console.log("shot", `${v.name}-${s.tag}.png`);
}
server.close();
