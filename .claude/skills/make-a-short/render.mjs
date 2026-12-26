// Stills first, then the video.
//   node render.mjs <plan.json> --stills      one picture for every spoken word
//   node render.mjs <plan.json> <out.mp4>     half size; refuses unless the stills were made for this exact plan
//   node render.mjs <plan.json> <out.mp4> --full     1080 x 1920, only when the user asks; refuses unless a preview was made of this exact plan
// Run scripts/setup.mjs once first: it says where the browser is.
// plan: { video, words, speaker_crop "w:h:x:y", film (scene page, for parts and new), segments: [{ from, to, layout "split" | "full",
//   beats, and: library + fill, or parts [..] and/or new "what" + scene }] }
// The storyboard check runs first. Preview size only: 540 x 960.
import "./scripts/ff.mjs"; import { fileURLToPath } from "node:url"; import { check, FIRST, STRIP } from "./storyboard.mjs"; import { energy, voicedFrames } from "./scripts/align.mjs"; import { stillness, MAX_STILL } from "./still.mjs"; import { kitFor, colorsFor, unreadable, choose } from "./brand.mjs"; import { createRequire } from "node:module"; import fs from "node:fs"; import path from "node:path"; import { spawn, spawnSync } from "node:child_process"; import os from "node:os"; import crypto from "node:crypto";
const [planFile, what, flag] = process.argv.slice(2);
if (planFile === "--how") { process.stdout.write(fs.readFileSync(new URL("./how.txt", import.meta.url), "utf8")); process.exit(0); }
if (!planFile || !what) { console.error("usage: node render.mjs <plan.json> --stills | <out.mp4>"); process.exit(2); }
const setupFile = path.join(process.env.SHORTS_MAKER_HOME || path.join(os.homedir(), ".shorts-maker"), "setup.json");
if (!fs.existsSync(setupFile)) { console.error("run scripts/setup.mjs first"); process.exit(1); }
const setup = JSON.parse(fs.readFileSync(setupFile, "utf8"));
const here = path.dirname(fileURLToPath(import.meta.url)), dir = path.dirname(path.resolve(planFile)), plan = JSON.parse(fs.readFileSync(planFile, "utf8"));
const stop = (m) => { console.error(m); process.exit(1); };
// a wide recording is never shown alone: filling a tall screen with it would blow the face up
const shape = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", path.resolve(dir, plan.video)], { encoding: "utf8" }).stdout.trim().split(",").map(Number);
if (!(shape[0] > 0 && shape[1] > 0)) stop("the video in the plan could not be read");
if (shape[0] >= shape[1]) { if (plan.segments.some((s) => s.layout === "speaker")) stop("this recording is wide: the speaker is never shown alone, only in a split screen"); plan.layouts = (plan.layouts || ["split", "full"]).filter((l) => l !== "speaker"); }
const kit = kitFor(dir), FULL = flag === "--full";
// the size is one number: 0.5 for stills and previews, 1 for the full video. SHORTS_TEST_SCALE makes a smaller one, for testing
const Z = FULL ? Math.min(1, Number(process.env.SHORTS_TEST_SCALE) || 1) : 0.5, W = 1080 * Z, H = 1920 * Z, CRF = FULL ? "18" : "20";
const wordsFile = path.resolve(dir, plan.words || "cut_words.json"), faults = check(plan, JSON.parse(fs.readFileSync(wordsFile, "utf8")));
if (faults.length) stop(faults.join("\n") + `\n${faults.length} fault(s). Nothing was drawn.`);
const film = plan.film ? path.resolve(dir, plan.film) : null, page_of = (name) => path.join(here, "library", name, "index.html");
const inputs = [path.resolve(planFile), wordsFile, film, ...["parts.js", "render.mjs", "storyboard.mjs", "still.mjs", "brand.mjs", "scripts/align.mjs"].map((f) => path.join(here, f)), ...plan.segments.filter((s) => s.library).map((s) => page_of(s.library))].filter(Boolean);
const stamp = crypto.createHash("sha1").update(Buffer.concat([...inputs.map((f) => fs.readFileSync(f)), Buffer.from(JSON.stringify(kit))])).digest("hex"), stills = path.join(dir, "stills"), made = path.join(stills, "made.json"), STILLS = what === "--stills";
if (!STILLS && !(fs.existsSync(made) && JSON.parse(fs.readFileSync(made)).stamp === stamp)) stop("No stills for this exact plan. Run with --stills, show them, then render.");
const previewed = path.join(stills, "preview.json");
if (FULL && !(fs.existsSync(previewed) && JSON.parse(fs.readFileSync(previewed)).stamp === stamp)) stop("No preview of this exact plan. Make the preview, show it, then render the full video.");

// line 4, "start on the first word", read on the SOUND of the video that will be used, whichever way it was cut: word times
// from a transcript can start too early, the sound cannot
const spoken = voicedFrames(energy(path.resolve(dir, plan.video))).v.indexOf(true) * 0.01 - plan.segments[0].from;
if (spoken < 0 || spoken > FIRST) stop(spoken < 0 ? "the sound of this video could not be read as speech" : `the Short opens on ${spoken.toFixed(2)} s without a word: it has to start on the first word. Run scripts/cut.mjs; if the cut still opens quiet, drop the word the transcript heard there (cut.json "drops")`);
// neighboring phrases that continue one scene are one scene
const scenes = []; for (const s of plan.segments) { const last = scenes.at(-1); if (s.scene && last && last.scene === s.scene && last.layout === s.layout) { last.to = s.to; last.beats.push(...s.beats); (s.parts || []).forEach((p) => last.parts.add(p)); } else scenes.push({ ...s, beats: [...(s.beats || [])], parts: new Set(s.parts || []) }); }
const puppeteer = createRequire(setup.modules + "/x.js")("puppeteer-core"), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "short-")), FPS = 30, video = path.resolve(dir, plan.video), start = scenes[0].from;
const ff = (a) => { const r = spawnSync("ffmpeg", ["-nostdin", "-v", "error", "-y", ...a], { stdio: ["ignore", "inherit", "inherit"] }); if (r.status) throw new Error("ffmpeg failed: " + a.join(" ")); };
// the reading of a scene at one moment: painted boxes that show nothing (no words, picture or icon)
const blanks = () => { const out = [], shown = (e) => { let o = 1; for (let n = e; n && n !== document.body; n = n.parentElement) o *= +getComputedStyle(n).opacity; return o; };
  for (const e of document.body.querySelectorAll("div, i, span")) {
    if (e.closest('[data-part="hardware"]')) continue;
    const c = getComputedStyle(e), r = e.getBoundingClientRect(), painted = !/rgba\(.*, 0\)$/.test(c.backgroundColor) || c.backgroundImage !== "none" || parseFloat(c.borderTopWidth) > 0;
    if (!painted || !r.width || !r.height || r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight || shown(e) < 0.5 || e.id === "s") continue;
    if (!e.textContent.trim() && !e.querySelector("img, svg, canvas") && !e.matches("img, svg, canvas")) out.push(`${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)}`);
  }
  return out; };
// line 34, "thin lines and soft shadows", read on the drawn frame: the OUTLINES of objects. The limit comes from measuring the
// library (node lines.mjs): 8 in 10 of its outlines are 3 px or thinner. Arrows and chart lines are free, a hairline one
// would not be seen. A phone keeps its body. A shadow with an offset and no blur is hard.
const THIN = 3;
const heavy = (THIN) => { const out = [], shown = (e) => { let o = 1; for (let n = e; n && n !== document.body; n = n.parentElement) o *= +getComputedStyle(n).opacity; return o; };
  for (const e of document.body.querySelectorAll("*")) {
    if (e.closest('[data-part="hardware"]') || e.matches("defs *")) continue;
    const c = getComputedStyle(e), r = e.getBoundingClientRect(); if ((!r.width && !r.height) || r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight || shown(e) < 0.5) continue;
    const where = `at ${Math.round(r.left)},${Math.round(r.top)}`;
    if (e instanceof SVGElement) continue;
    if (e.dataset.part !== "body") { const b = Math.max(...["Top", "Right", "Bottom", "Left"].map((k) => c["border" + k + "Style"] === "none" ? 0 : parseFloat(c["border" + k + "Width"])), c.outlineStyle === "none" ? 0 : parseFloat(c.outlineWidth)); if (b > THIN) out.push(`a border ${Math.round(b)} wide ${where}`); }
    for (const one of c.boxShadow === "none" ? [] : c.boxShadow.split(/,(?![^(]*\))/)) { const [x = 0, y = 0, blur = 0, spread = 0] = (one.replace(/rgba?\([^)]*\)/, "").match(/-?[\d.]+px/g) || []).map(parseFloat); if (blur) continue; if ((x || y) && !spread) out.push(`a hard shadow ${where}`); else if (spread > THIN && e.dataset.part !== "body") out.push(`a ring ${Math.round(spread)} wide ${where}`); }
  }
  return out; };
// line 36, "leave the strip where the captions stand empty", read on the drawn picture: hard edges are words, icons and lines;
// a ground, a soft shadow or a faint grid has none
const inStrip = (shot, layout) => { const [a, b] = STRIP[layout].map((y) => y / 2), h = b - a;
  const g = spawnSync("ffmpeg", ["-nostdin", "-v", "error", "-i", shot, "-vf", `crop=540:${h}:0:${a},format=gray`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 26 }).stdout;
  let n = 0; for (let y = 0; y < h - 1; y++) for (let x = 0; x < 539; x++) { const i = y * 540 + x; if (Math.abs(g[i] - g[i + 1]) > 30 || Math.abs(g[i] - g[i + 540]) > 30) n++; } return n > 20; };
const crowded = new Map();
const browser = await puppeteer.launch({ executablePath: setup.browser, headless: true, args: ["--allow-file-access-from-files"] });
const parts = [], found = [], pictures = [], moving = [];      // moving: the drawn graphics 5 times a second, for the movement reading
if (STILLS) { fs.mkdirSync(stills, { recursive: true }); fs.rmSync(made, { force: true }); }
for (const [n, sc] of scenes.entries()) {
  const tall = sc.layout === "full", h = tall ? 1920 : 1056, f0 = Math.round((sc.from - start) * FPS), frames = Math.round((sc.to - start) * FPS) - f0, t0 = f0 / FPS + start, name = sc.library || sc.scene;
  if (sc.layout === "speaker") {      // the recording alone: full height, the sides trimmed, never zoomed further
    const alone = `fps=${FPS},scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1`;
    if (STILLS) {
      for (let i = moving.length; (i + 0.5) / 5 < (f0 + frames) / FPS; i++) { ff(["-f", "lavfi", "-i", "color=c=black:s=540x960", "-frames:v", "1", "-update", "1", "-s", "540x960", path.join(tmp, `m${String(i).padStart(5, "0")}.png`)]); moving.push(h); }
      for (const [at, word] of sc.beats) { const file = `${String(pictures.length + 1).padStart(3, "0")}.jpg`; ff(["-ss", at.toFixed(3), "-i", video, "-vf", alone, "-frames:v", "1", "-update", "1", "-s", `${W}x${H}`, path.join(stills, file)]); pictures.push({ file, word, name: "the speaker", at }); }
      continue;
    }
    const part = path.join(tmp, `p${n}.mp4`); ff(["-ss", t0.toFixed(3), "-i", video, "-vf", alone, "-frames:v", String(frames), "-s", `${W}x${H}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", CRF, "-an", part]);
    parts.push(part); console.log(`${n + 1}/${scenes.length} speaker ${(frames / FPS).toFixed(1)}s`); continue;
  }
  const page = await browser.newPage(), errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewport({ width: 1080, height: h, deviceScaleFactor: Z });
  const colors = kit ? colorsFor(kit, n) : null;
  if (colors) await page.evaluateOnNewDocument((b) => { window.BRAND = b; }, colors);
  if (sc.library) {
    // the kit's surfaces go on only where the words stay readable: read on the finished page against the same page in its own colors
    const worst = async (given) => { const p = await browser.newPage(); await p.setViewport({ width: 1080, height: 1056 }); await p.evaluateOnNewDocument((f) => { window.FILL = f; }, given ? { ...sc.fill, colors: { ...given, ...(sc.fill.colors || {}) } } : sc.fill); await p.goto("file://" + page_of(sc.library), { waitUntil: "load" }); await new Promise((r) => setTimeout(r, 300)); await p.evaluate(() => window.__hf?.seek(window.__player?.getDuration?.() - 0.2)); const bad = await p.evaluate(unreadable); await p.close(); return bad; };
    const give = await choose(colors, worst);
    if (give !== colors) console.log(`${sc.library}: its words would be lost in the kit's colors, so it ${give ? "keeps its own backgrounds and takes the accent colors" : "keeps its own colors"}`);
    await page.evaluateOnNewDocument((fill) => { window.FILL = fill; }, give ? { ...sc.fill, colors: { ...give, ...(sc.fill.colors || {}) } } : sc.fill); await page.goto("file://" + page_of(sc.library), { waitUntil: "load" }); await new Promise((r) => setTimeout(r, 300));
    // a library page is drawn 1056 high: it is fitted above the captions' strip (shrunk in a split, placed there in a full
    // screen), and its own ground carries on around it
    await page.evaluate((top, tall) => { const s = document.getElementById("stage"); if (!s || s.offsetHeight !== 1056) return; document.documentElement.style.background = document.body.style.background = getComputedStyle(s).background; document.body.style.margin = "0"; document.body.style.minHeight = tall ? "1920px" : "1056px"; const w = document.createElement("div"); w.style.cssText = `position:relative;width:1080px;height:1056px;transform-origin:50% 0;transform:${tall ? `translateY(${top - 1056}px)` : `scale(${top / 1056})`}`; for (const e of [...document.body.children]) if (e.tagName !== "SCRIPT") w.appendChild(e); document.body.appendChild(w); }, STRIP[sc.layout][0], tall); }
  else { await page.goto("file://" + film, { waitUntil: "load" }); if (!(await page.evaluate(() => !!window.Parts))) await page.addScriptTag({ url: "file://" + path.join(here, "parts.js") }); await page.evaluate((a, b, c) => window.build(a, b, c), sc.scene, h, sc.beats.map((b) => Math.max(0, +(b[0] - t0).toFixed(3)))); }
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
  if (errors.length || !(await page.evaluate(() => !!window.__hf))) stop(`${name}: ${errors[0] || "the page cannot be asked for a moment"}`);
  if (STILLS) {
    for (let i = moving.length; (i + 0.5) / 5 < (f0 + frames) / FPS; i++) {
      await page.evaluate((t) => window.__hf.seek(t), Math.max(0, i / 5 - f0 / FPS));
      const shot = path.join(tmp, `m${String(i).padStart(5, "0")}.png`); await page.screenshot({ path: shot }); if (h === 1056) ff(["-i", shot, "-vf", "pad=540:960:0:0:black", "-s", "540x960", "-frames:v", "1", "-update", "1", shot + ".p.png"]), fs.renameSync(shot + ".p.png", shot); moving.push(h);
      if (inStrip(shot, sc.layout)) { const c = crowded.get(n) || { name, layout: sc.layout, at: start + i / 5, times: 0 }; c.times++; crowded.set(n, c); }
    }
    for (const [at, word] of sc.beats) {
      await page.evaluate((t) => window.__hf.seek(t), Math.min(frames / FPS - 0.04, Math.max(0, at - t0 + 0.3)));
      const file = `${String(pictures.length + 1).padStart(3, "0")}.jpg`; await page.screenshot({ path: path.join(stills, file), type: "jpeg", quality: 85 });
      pictures.push({ file, word, name, at });
      if (!sc.library) { const b = await page.evaluate(blanks); if (b.length) found.push(`"${word}" (${name}, ${at} s): ${b.length} box(es) with nothing in them, e.g. ${b.slice(0, 2).join("; ")}`);
        const t = await page.evaluate(heavy, THIN); if (t.length) found.push(`"${word}" (${name}, ${at} s): ${t.length} thick line(s) or hard shadow(s), e.g. ${t.slice(0, 2).join("; ")}`); }
    }
    if (sc.parts.size) { const used = await page.evaluate(() => [...(window.Parts?.used || [])]); const unused = [...sc.parts].filter((p) => !fs.existsSync(page_of(p)) && !used.includes(p)); if (unused.length) found.push(`${name}: the plan names the part(s) ${unused.join(", ")} and the scene does not use them`); }
    await page.close(); continue;
  }
  const graphic = path.join(tmp, `g${n}.mp4`), enc = spawn("ffmpeg", ["-nostdin", "-v", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-", "-s", `${W}x${h * Z}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", FULL ? "16" : "18", graphic], { stdio: ["pipe", "inherit", "inherit"] });
  // an encoder that dies is reported, never waited for
  let gone = null; const ended = new Promise((r) => enc.on("close", (c) => { gone = c; r(c); })); enc.stdin.on("error", () => {});
  for (let i = 0; i < frames && gone === null; i++) { await page.evaluate((t) => window.__hf.seek(t), i / FPS); const shot = await page.screenshot({ type: "jpeg", quality: 90 }); if (!enc.stdin.write(shot)) await Promise.race([new Promise((r) => enc.stdin.once("drain", r)), ended]); }
  enc.stdin.end(); if (await ended) stop(`${name}: the video encoder failed`); await page.close();
  if (errors.length) stop(`${name}: ${errors[0]}`);
  const part = path.join(tmp, `p${n}.mp4`);
  if (tall) ff(["-i", graphic, "-frames:v", String(frames), "-s", `${W}x${H}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", CRF, "-an", part]);
  else ff(["-i", graphic, "-ss", t0.toFixed(3), "-i", video, "-filter_complex", `[1:v]fps=${FPS},crop=${plan.speaker_crop},scale=${W}:${864 * Z},setsar=1[s];[0:v]setsar=1[g];[g][s]vstack=inputs=2[v]`, "-map", "[v]", "-frames:v", String(frames), "-s", `${W}x${H}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", CRF, "-an", part]);
  parts.push(part); console.log(`${n + 1}/${scenes.length} ${name} ${(frames / FPS).toFixed(1)}s`);
}
await browser.close();
if (STILLS) {
  // lines 38 and 39 on the picture itself: how long each phrase goes with nothing new on screen
  const clip = path.join(tmp, "moving.mp4");
  ff(["-framerate", "5", "-i", path.join(tmp, "m%05d.png"), "-s", "540x960", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "16", clip]);
  for (const c of crowded.values()) found.push(`${c.name} (${c.layout}, from ${c.at.toFixed(1)} s): something stands in the captions' strip, y ${STRIP[c.layout].join(" to ")}. Move it up or make it smaller`);
  const read = stillness(clip, { graphics: plan.segments.map((s, i) => ({ n: i + 1, place: s.layout, t0: s.from - start, t1: s.to - start })).filter((g) => g.place !== "speaker") });
  if (!read) found.push("the movement could not be read");
  for (const g of read || []) if (g.wait > MAX_STILL + 0.15) found.push(`graphic ${g.n} (${plan.segments[g.n - 1].from} s): nothing new on screen for ${g.wait} s, from ${(start + g.at).toFixed(1)} s`);
  if (read) console.log(`movement: the longest wait for something new is ${Math.max(...read.map((g) => g.wait))} s`);
  // the user's page: one graphic at a time, moving, with the words said over it. words.html (a picture for every word) is for line 41
  const cards = scenes.map((sc, n) => {
    const f0 = Math.round((sc.from - start) * FPS) / FPS, f1 = Math.round((sc.to - start) * FPS) / FPS, t0 = f0 + start, first = Math.max(0, Math.ceil(f0 * 5 - 0.5)), count = Math.max(1, Math.ceil(f1 * 5 - 0.5) - first), file = `graphic-${String(n + 1).padStart(2, "0")}.mp4`;
    const picture = sc.layout === "speaker" ? ["-ss", t0.toFixed(3), "-t", (f1 - f0).toFixed(3), "-i", video] : ["-framerate", "5", "-start_number", String(first), "-i", path.join(tmp, "m%05d.png")];
    const look = sc.layout === "speaker" ? "scale=540:960:force_original_aspect_ratio=increase,crop=540:960,fps=5" : sc.layout === "split" ? "crop=540:528:0:0" : "null";
    ff([...picture, "-ss", t0.toFixed(3), "-t", (f1 - f0).toFixed(3), "-i", video, "-map", "0:v", "-map", "1:a", "-vf", look, ...(sc.layout === "speaker" ? [] : ["-frames:v", String(count)]), "-s", sc.layout === "split" ? "540x528" : "540x960", "-r", "5", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", path.join(stills, file)]);
    const said = sc.beats.map((b) => b[1]).join(" ").replace(/</g, "&lt;");
    return `<figure style="margin:0;width:300px"><video src="${file}" controls loop autoplay muted playsinline style="width:300px;display:block"></video><figcaption style="padding:8px 0"><b>${n + 1}.</b> “${said}”<br><small style="color:#aaa">${sc.layout === "split" ? "split screen" : sc.layout === "full" ? "full screen" : "you alone"}${sc.layout === "speaker" ? "" : sc.library ? " · from the library" : " · drawn new"}</small></figcaption></figure>`;
  });
  const top = (title) => `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="background:#222;color:#fff;font:16px sans-serif;display:flex;flex-wrap:wrap;align-items:flex-start;gap:20px;padding:20px"><h2 style="width:100%;margin:0">${title}</h2>`;
  fs.writeFileSync(path.join(stills, "index.html"), top(`Your Short, graphic by graphic (${cards.length}). Click the speaker to hear it.`) + cards.join(""));
  fs.writeFileSync(path.join(stills, "words.html"), `<!doctype html><meta charset="utf-8"><title>Stills: one for every word</title><body style="background:#222;color:#fff;font:16px sans-serif;display:flex;flex-wrap:wrap;gap:14px">` + pictures.map((p) => `<figure style="margin:0"><img src="${p.file}" style="width:270px;display:block"><figcaption>${p.word.replace(/</g, "&lt;")} · ${p.name} · ${p.at.toFixed(1)} s</figcaption></figure>`).join(""));
  fs.rmSync(tmp, { recursive: true, force: true });
  if (found.length) stop(found.join("\n") + `\n${found.length} fault(s). Stills are in ${stills}; no video until these are fixed.`);
  fs.writeFileSync(made, JSON.stringify({ stamp })); console.log(`To show the user: ${path.join(stills, "index.html")}\nA picture for every word, for your own check: ${path.join(stills, "words.html")}`); process.exit(0);
}
const list = path.join(tmp, "list.txt"); fs.writeFileSync(list, parts.map((p) => `file '${p}'`).join("\n"));
ff(["-f", "concat", "-safe", "0", "-i", list, "-ss", String(start), "-i", video, "-map", "0:v", "-map", "1:a", "-af", "loudnorm=I=-14:TP=-1:LRA=11", "-c:v", "copy", "-c:a", "aac", "-ar", "48000", "-s", `${W}x${H}`, "-shortest", what]);
const loud = () => Number(spawnSync("ffmpeg", ["-nostdin", "-i", what, "-af", "ebur128", "-f", "null", "-"], { encoding: "utf8" }).stderr.match(/I:\s+(-?[\d.]+) LUFS/g).at(-1).match(/-?[\d.]+/)[0]);
for (let i = 0; i < 3 && Math.abs(-14 - loud()) > 0.5; i++) { ff(["-i", what, "-c:v", "copy", "-af", `volume=${(-14 - loud()).toFixed(2)}dB,alimiter=limit=0.89:level=false`, "-c:a", "aac", "-ar", "48000", "-s", `${W}x${H}`, what + ".l.mp4"]); fs.renameSync(what + ".l.mp4", what); }
fs.rmSync(tmp, { recursive: true, force: true }); console.log("made", what, `${W}x${H}`, loud(), "LUFS");
if (!FULL) fs.writeFileSync(previewed, JSON.stringify({ stamp }));
const captioned = what.replace(/(\.\w+)?$/, "-captions$1");
if (spawnSync("node", [path.join(here, "captions.mjs"), path.resolve(planFile), what, captioned], { stdio: "inherit" }).status) stop("the captioned copy could not be made");
