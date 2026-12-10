// Runs demo/selftest.html in a headless Edge/Chrome in real time. The page posts its results back to this
// server, so no debugging port is needed (Windows' localhost is not reachable from WSL, the reverse is).
// Usage: node tools/browser-test.mjs [/path/to/selftest.html]  (set KIT_SERVE_ROOT to test a service repo).
// Exit code 1 if any check fails or the run does not finish.
import { startServer } from "./serve.mjs";
import { openPage } from "./browse.mjs";

let last = null;
let finish;
const finished = new Promise((r) => (finish = r));
const server = await startServer(4174, "127.0.0.1", {
  onResult(body) {
    try { last = JSON.parse(body); } catch { return; }
    if (last.partial === false) finish();
  },
});
const pagePath = process.argv[2] || "/demo/selftest.html";
const page = openPage(`http://127.0.0.1:4174${pagePath}`);
const timer = setTimeout(finish, 90000);
await finished;
clearTimeout(timer);
page.stop();
server.close();

if (!last) { console.error("The self-test never reported back."); process.exit(1); }
const complete = last.partial === false;
if (!complete) console.error(`The self-test did not finish${last.running ? ` (stuck on: ${last.running})` : ""}`);
let failed = 0;
for (const r of last.results) {
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? `  (${r.detail})` : ""}`);
  if (!r.ok) failed++;
}
console.log(`\n${last.results.length - failed}/${last.results.length} browser checks passed`);
process.exit(failed || !complete ? 1 : 0);
