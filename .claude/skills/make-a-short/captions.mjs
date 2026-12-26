// Captions, on their own layer: they are never part of a graphic. render.mjs makes the clean video; this writes a captioned COPY,
// so a change to the captions never redoes a graphic.
//   node captions.mjs <plan.json> <clean.mp4> <captioned.mp4>
// Optional captions.json beside the plan: { "words": 3, "css": "<how they look>", "fixes": { "<word number>": "the right spelling" } }
// Every word said is shown. They stand in the middle in a split screen and in the lower third over a full-screen graphic.
import "./scripts/ff.mjs"; import { STRIP } from "./storyboard.mjs"; import { createRequire } from "node:module"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { spawnSync, execFile } from "node:child_process";
const [planFile, clean, out] = process.argv.slice(2);
if (!out) { console.error("usage: node captions.mjs <plan.json> <clean.mp4> <captioned.mp4>"); process.exit(2); }
if (path.resolve(clean) === path.resolve(out)) { console.error("the captioned copy needs its own name: the clean video is kept"); process.exit(2); }
const setup = JSON.parse(fs.readFileSync(path.join(process.env.SHORTS_MAKER_HOME || path.join(os.homedir(), ".shorts-maker"), "setup.json"), "utf8"));
const dir = path.dirname(path.resolve(planFile)), plan = JSON.parse(fs.readFileSync(planFile, "utf8")), own = path.join(dir, "captions.json");
const set = fs.existsSync(own) ? JSON.parse(fs.readFileSync(own, "utf8")) : {}, MAX = set.words || 3, start = plan.segments[0].from;
const words = JSON.parse(fs.readFileSync(path.resolve(dir, plan.words || "cut_words.json"), "utf8")).map((w, i) => ({ text: String(set.fixes?.[i] ?? w.word ?? w.text).trim(), start: w.start, end: w.end }));
const layoutAt = (t) => (plan.segments.find((s) => t >= s.from && t < s.to) || plan.segments.at(-1)).layout;
const groups = [];
for (const w of words) {
  const g = groups.at(-1), prev = g?.at(-1);
  if (!g || g.length >= MAX || /[.,?!;:]$/.test(prev.text) || w.start - prev.end > 0.35 || layoutAt(w.start) !== layoutAt(g[0].start)) groups.push([w]); else g.push(w);
}
// drawn at 540 wide and scaled to the video it goes on, so a look written once holds at any size
const [vw, vh] = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", clean], { encoding: "utf8" }).stdout.trim().split(",").map(Number), k = vw / 540;
const W = 540, H = 960, BAND = 90, tmp = fs.mkdtempSync(path.join(os.tmpdir(), "captions-"));
const css = `html,body{margin:0;background:transparent}#b{position:absolute;left:0;width:${W}px;height:${BAND}px;display:flex;align-items:center;justify-content:center}
.cap{white-space:nowrap;font:800 38px -apple-system,BlinkMacSystemFont,Roboto,Arial,sans-serif;color:#fff;-webkit-text-stroke:7px #16161A;paint-order:stroke fill;text-shadow:0 3px 10px rgba(0,0,0,.35)}` + (set.css || "");
const browser = await createRequire(setup.modules + "/x.js")("puppeteer-core").launch({ executablePath: setup.browser, headless: true });
const page = await browser.newPage(); await page.setViewport({ width: W, height: H, deviceScaleFactor: k });
// one see-through picture the size of the video for each caption, played in turn as one track laid over the video
const draw = async (text, y, name) => {
  await page.setContent(`<style>${css}</style><div id="b" style="top:${y}px"><div class="cap"></div></div>`);
  await page.evaluate((t) => { const c = document.querySelector(".cap"); c.textContent = t; const k = 500 / c.offsetWidth; if (k < 1) c.style.transform = `scale(${k})`; }, text);
  const file = path.join(tmp, name); await page.screenshot({ path: file, omitBackground: true }); return file;
};
// (one picture for every frame of the video, so nothing is left to the player's own timing)
const FPS = 30, blank = await draw("", 0, "blank.png"); let at = 0;
const hold = (file, to) => { for (; at < Math.round(to * FPS); at++) fs.linkSync(file, path.join(tmp, `f${String(at).padStart(6, "0")}.png`)); };
const said = [];
for (const [n, g] of groups.entries()) {
  const t0 = g[0].start - start, next = groups[n + 1] ? groups[n + 1][0].start - start : Infinity;
  const y = (layoutAt(g[0].start) !== "split" ? (STRIP.full[0] + STRIP.full[1]) / 4 : STRIP.split[1] / 2) - BAND / 2;      // the strip is measured at 1080, this page is 540
  const file = await draw(g.map((w) => w.text).join(" "), y, `c${n}.png`);
  const t1 = Math.min(next, g.at(-1).end - start + 0.4);
  hold(blank, t0); hold(file, t1); said.push({ text: g.map((w) => w.text).join(" "), t: (t0 + t1) / 2, y });
}
await browser.close();
const r = spawnSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-i", clean, "-framerate", String(FPS), "-i", path.join(tmp, "f%06d.png"), "-filter_complex", "[0:v][1:v]overlay=0:0:eof_action=pass[v]", "-map", "[v]", "-map", "0:a", "-s", `${vw}x${vh}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", k > 1 ? "18" : "20", "-c:a", "copy", out], { stdio: ["ignore", "inherit", "inherit"] });
fs.rmSync(tmp, { recursive: true, force: true });
// every caption is looked for on the finished copy: the clean and the captioned frame must differ where it stands
// the same look at every caption, several at a time (as many as the computer has cores): the answer does not depend on the order
const band = (file, t, y) => new Promise((done) => execFile("ffmpeg", ["-nostdin", "-v", "error", "-ss", t.toFixed(3), "-i", file, "-frames:v", "1", "-vf", `scale=540:960,crop=540:${BAND}:0:${Math.round(y)},format=gray`, "-f", "rawvideo", "-"], { encoding: "buffer", maxBuffer: 1 << 24 }, (e, stdout) => done(stdout)));
const unseen = async (c) => { const [a, b] = await Promise.all([band(clean, c.t, c.y), band(out, c.t, c.y)]); let n = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 60) n++; return n < 100; };
const looked = new Array(said.length); let nextOne = 0;
if (!r.status) await Promise.all(Array.from({ length: Math.min(os.cpus().length, said.length) }, async () => { while (nextOne < said.length) { const k = nextOne++; looked[k] = await unseen(said[k]); } }));
const missing = said.filter((c, k) => looked[k]);
if (missing.length) { console.error(`${missing.length} caption(s) are not on the video: ${missing.map((c) => c.text).join(" | ")}`); process.exit(1); }
if (r.status) process.exit(1);
console.log(`${groups.length} captions, each seen on ${out}; the clean video is unchanged`);
