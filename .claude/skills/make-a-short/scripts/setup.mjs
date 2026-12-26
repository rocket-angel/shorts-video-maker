// Setup. The user installs Node.js; everything else is fetched here, once, without asking them for anything:
// FFmpeg when the computer has none, HyperFrames (its browser and, on the first transcript, the Parakeet speech model) and the library that drives the browser.
// Usage: node setup.mjs      Exit 1 when something is missing, with the fix.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { run, HF, writeJSON } from "./lib.mjs";
import { FF_DIR } from "./ff.mjs";

const HOME = process.env.SHORTS_MAKER_HOME || path.join(os.homedir(), ".shorts-maker");
const mac = process.platform === "darwin", win = process.platform === "win32";
const install = { ffmpeg: "needs internet the first time: check the connection and run this again", node: "install Node 22 or newer from nodejs.org" };
const npm = (...a) => run(win ? "npm.cmd" : "npm", ["install", "--prefix", HOME, "--no-audit", "--no-fund", ...a], { allowFail: true });
const works = (t) => run(t, ["-version"], { allowFail: true }).ok;

// Its install script is run by name: newer versions of npm do not run install scripts by themselves.
function fetchFfmpeg() {
  console.log("FFmpeg is not on this computer: fetching a copy for the plugin.");
  fs.mkdirSync(FF_DIR, { recursive: true });
  npm("--ignore-scripts", "ffmpeg-static@5", "@ffprobe-installer/ffprobe@2", "puppeteer-core@24");
  const need = createRequire(path.join(HOME, "package.json")), exe = win ? ".exe" : "";
  const put = (from, name) => { if (from && fs.existsSync(from)) { fs.copyFileSync(from, path.join(FF_DIR, name + exe)); fs.chmodSync(path.join(FF_DIR, name + exe), 0o755); } };
  try {
    run(process.execPath, [path.join(HOME, "node_modules", "ffmpeg-static", "install.js")], { allowFail: true });
    put(need("ffmpeg-static"), "ffmpeg");
    put(need("@ffprobe-installer/ffprobe").path, "ffprobe");
  } catch { /* said below as missing */ }
}
let missing = 0;
const say = (ok, name, fix) => { console.log(`${ok ? "OK  " : "MISS"}  ${name}`); if (!ok) { missing++; console.log(`      fix: ${fix}`); } };

say(Number(process.versions.node.split(".")[0]) >= 22, `Node.js ${process.versions.node}`, install.node);
if (!works("ffmpeg") || !works("ffprobe")) fetchFfmpeg();
for (const t of ["ffmpeg", "ffprobe"]) say(works(t), t, install.ffmpeg);
if (!missing) {
  const npx = (...a) => run("npx", ["--yes", HF, ...a], { allowFail: true });
  const lastLine = (r) => r.out.trim().split("\n").pop();
  npx("browser", "ensure");
  const browser = lastLine(npx("browser", "path"));
  say(!!browser && fs.existsSync(browser), "the browser that draws the graphics", "needs internet the first time: npx --yes " + HF + " browser ensure");
  const lib = path.join(HOME, "node_modules", "puppeteer-core");
  if (!fs.existsSync(lib)) { fs.mkdirSync(HOME, { recursive: true }); npm("puppeteer-core@24"); }
  say(fs.existsSync(lib), "the library that drives it (puppeteer-core)", `needs internet the first time: npm install --prefix "${HOME}" puppeteer-core@24`);
  if (!missing) writeJSON(path.join(HOME, "setup.json"), { browser, modules: HOME });
}
console.log(missing ? `\n${missing} missing: fix, then run this again.` : "\nAll set. The speech model (about 640 MB) is fetched with the first transcript.");
process.exit(missing ? 1 : 0);
