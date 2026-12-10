// Headless Edge/Chrome helpers (Windows browser launched from WSL). Used for screenshots and in-browser self-tests.
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { join } from "node:path";

const CANDIDATES = [
  process.env.EDGE_PATH,
  "/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/mnt/c/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/mnt/c/Program Files/Google/Chrome/Application/chrome.exe",
].filter(Boolean);

export function browserPath() {
  const p = CANDIDATES.find((c) => existsSync(c));
  if (!p) throw new Error("No se encontró Edge ni Chrome (usa EDGE_PATH).");
  return p;
}

export const toWin = (p) => execFileSync("wslpath", ["-w", p]).toString().trim();

/** A fresh browser profile folder on the Windows side (Edge cannot keep its databases on a WSL network path). */
export function freshProfile(prefix = "kit-browser-") {
  const winTemp = execFileSync("cmd.exe", ["/c", "echo %TEMP%"], { cwd: "/mnt/c" }).toString().trim();
  const dir = mkdtempSync(join(execFileSync("wslpath", ["-u", winTemp]).toString().trim(), prefix));
  return toWin(dir);
}

function run(args, { timeout = 90000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(browserPath(), args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    const timer = setTimeout(() => { child.kill(); reject(new Error("El navegador tardó demasiado")); }, timeout);
    child.on("close", () => { clearTimeout(timer); resolve({ out, err }); });
    child.on("error", reject);
  });
}

const base = (profile) => ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--disable-extensions", `--user-data-dir=${profile}`];

/** Screenshot of `url` into `outFile` (a WSL path). */
export async function shot({ url, outFile, width = 1280, height = 860, scale = 1, budget = 7000, profile }) {
  await run([...base(profile), `--window-size=${width},${height}`, `--force-device-scale-factor=${scale}`, `--virtual-time-budget=${budget}`, `--screenshot=${toWin(outFile)}`, url]);
}

/** Final DOM of `url` after the page ran for `budget` virtual milliseconds. */
export async function dumpDom({ url, budget = 8000, width = 1280, height = 860, profile }) {
  const { out } = await run([...base(profile), `--window-size=${width},${height}`, `--virtual-time-budget=${budget}`, "--dump-dom", url]);
  return out;
}

/** Stop every headless browser process that was started with the given profile folder. */
export function killByProfile(profileWinPath) {
  const name = profileWinPath.split("\\").pop();
  try {
    execFileSync("powershell.exe", ["-NoProfile", "-Command",
      `Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${name}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`]);
  } catch { /* nothing to stop */ }
}

/** Launch a headless browser on `url` in real time (not detached). Returns {profile, stop()}. */
export function openPage(url, { width = 1280, height = 900 } = {}) {
  const profile = freshProfile("kit-run-");
  const child = spawn(browserPath(), [...base(profile), `--window-size=${width},${height}`, url], { stdio: "ignore" });
  return { profile, stop() { try { child.kill(); } catch { /* ignore */ } killByProfile(profile); } };
}
