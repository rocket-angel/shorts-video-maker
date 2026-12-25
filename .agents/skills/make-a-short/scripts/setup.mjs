// Setup. The user installs Node.js and FFmpeg; everything else is fetched here, once, without asking them for anything:
// HyperFrames (its browser and, on the first transcript, the Parakeet speech model) and the library that drives the browser.
// Usage: node setup.mjs      Exit 1 when something is missing, with the fix.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { run, HF, writeJSON } from "./lib.mjs";

const HOME = process.env.SHORTS_MAKER_HOME || path.join(os.homedir(), ".shorts-maker");
const mac = process.platform === "darwin", win = process.platform === "win32";
const install = { ffmpeg: mac ? "brew install ffmpeg" : win ? "winget install Gyan.FFmpeg  (then open a new terminal)" : "sudo apt install ffmpeg",
  node: mac ? "brew install node" : win ? "winget install OpenJS.NodeJS.LTS" : "install Node 22 or newer from nodejs.org" };
let missing = 0;
const say = (ok, name, fix) => { console.log(`${ok ? "OK  " : "MISS"}  ${name}`); if (!ok) { missing++; console.log(`      fix: ${fix}`); } };

say(Number(process.versions.node.split(".")[0]) >= 22, `Node.js ${process.versions.node}`, install.node);
for (const t of ["ffmpeg", "ffprobe"]) say(run(t, ["-version"], { allowFail: true }).ok, t, install.ffmpeg);
if (!missing) {
  const npx = (...a) => run("npx", ["--yes", HF, ...a], { allowFail: true });
  const lastLine = (r) => r.out.trim().split("\n").pop();
  npx("browser", "ensure");
  const browser = lastLine(npx("browser", "path"));
  say(!!browser && fs.existsSync(browser), "the browser that draws the graphics", "needs internet the first time: npx --yes " + HF + " browser ensure");
  const lib = path.join(HOME, "node_modules", "puppeteer-core");
  if (!fs.existsSync(lib)) { fs.mkdirSync(HOME, { recursive: true }); run(win ? "npm.cmd" : "npm", ["install", "--prefix", HOME, "--no-audit", "--no-fund", "puppeteer-core@24"], { allowFail: true }); }
  say(fs.existsSync(lib), "the library that drives it (puppeteer-core)", `needs internet the first time: npm install --prefix "${HOME}" puppeteer-core@24`);
  if (!missing) writeJSON(path.join(HOME, "setup.json"), { browser, modules: HOME });
}
console.log(missing ? `\n${missing} missing: fix, then run this again.` : "\nAll set. The speech model (about 640 MB) is fetched with the first transcript.");
process.exit(missing ? 1 : 0);
