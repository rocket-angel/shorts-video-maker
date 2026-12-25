// A picture of the public page of a tool, a site or a platform the user names.
// Usage: node material.mjs P page <address> --name <name> [--desktop]   -> P/assets/<name>.jpg
//        ... --find "the words of a line" [--find "other words"]          -> goes down to the first one, and says where each is in the picture
//        node material.mjs P grid assets/photo.jpg                        -> P/assets/photo-grid.jpg: the picture with its percents on it, to read positions from
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { run, project, arg, die, readJSON, writeJSON, exists, HF } from "./lib.mjs";
// a page as a visitor sees it, in its own colors. A cookie notice is taken off the picture without answering it; a page that does not let us in, or that
// lays a box over itself and asks for something first (a sign-in), gives no picture (instructions.md, 9)
async function pageShot(bin, url, wide, find = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "page-")), chrome = spawn(bin, ["--headless", "--hide-scrollbars", "--disable-gpu", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), closed = new Promise((r) => chrome.once("exit", r)); let ws;
  try {
    const at = await new Promise((ok, no) => { let t = ""; const late = setTimeout(() => no(new Error("the browser did not start")), 20000); chrome.stderr.on("data", (d) => { t += d; const m = /ws:\/\/\S+/.exec(t); if (m) { clearTimeout(late); ok(m[0]); } }); chrome.on("error", no); });
    ws = new WebSocket(at); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error("the browser did not answer")); });
    let id = 0, status = 0, loaded = false, session; const open = new Map();
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && open.has(m.id)) { const [ok, no] = open.get(m.id); open.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); } else if (m.method === "Network.responseReceived" && m.params.type === "Document" && m.params.frameId === main) status = m.params.response.status; else if (m.method === "Page.loadEventFired") loaded = true; };
    const send = (method, params = {}) => new Promise((ok, no) => { const n = ++id; open.set(n, [ok, no]); setTimeout(() => open.delete(n) && no(new Error("the page took too long")), 25000).unref(); ws.send(JSON.stringify({ id: n, method, params, ...(session ? { sessionId: session } : {}) })); });
    const { targetId: main } = await send("Target.createTarget", { url: "about:blank" }); session = (await send("Target.attachToTarget", { targetId: main, flatten: true })).sessionId;
    await send("Page.enable"); await send("Network.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: wide ? 1280 : 430, height: wide ? 1000 : find.length ? 1300 : 900, deviceScaleFactor: wide ? 1.6 : 2.5, mobile: !wide });
    if (!wide) await send("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });
    const went = await send("Page.navigate", { url }); if (went.errorText) return { why: `it did not open (${went.errorText})` };
    for (let i = 0; i < 100 && !loaded; i++) await wait(200);
    await wait(3500);   // a notice often comes a moment after the page
    if (status >= 400) return { why: `it does not let us in (${status})` };
    const { result } = await send("Runtime.evaluate", { returnByValue: true, expression: `(() => {
      const all = []; const walk = (r) => { for (const e of r.querySelectorAll("*")) { all.push(e); if (e.shadowRoot) walk(e.shadowRoot); } }; walk(document);
      const words = document.body.innerText.length;   // what floats over the page (a sign-in box, a chat bubble) is not the page
      const says = (e) => /cookie/i.test(e.innerText || (e.shadowRoot && e.shadowRoot.textContent) || "");
      for (const e of all) { const c = getComputedStyle(e); if (e === document.body || !["fixed", "sticky"].includes(c.position)) continue; const floats = c.position === "fixed" && e.getBoundingClientRect().top > 0 && (e.innerText || "").length < words / 2; if (says(e) || floats) e.style.setProperty("display", "none", "important"); }
      // the layer a sign-in box lies on: when one that can be seen covers the whole page, the page asks for something first
      let wall = false;
      for (const e of all) { const c = getComputedStyle(e); if (e === document.body || c.position !== "fixed") continue; const r = e.getBoundingClientRect(); if (r.width >= innerWidth * 0.98 && r.height >= innerHeight * 0.98 && (e.innerText || "").length < words / 2) { const p = c.backgroundColor.split(","), alpha = p.length === 4 ? parseFloat(p[3]) : c.backgroundColor === "transparent" ? 0 : 1; if (alpha > 0.2 && e.checkVisibility() && +c.opacity > 0.2) wall = true; e.style.setProperty("display", "none", "important"); } }
      if (wall) return 2;
      for (const e of [document.documentElement, document.body]) e.style.setProperty("overflow", "visible", "important");
      const seen = (e) => e.checkVisibility() && e.innerText.trim();
      return document.body.innerText.trim() && all.some((e) => e.matches("a[href], button") && seen(e)) ? 1 : 0; })()` });   // a real page has words and something to press; a check for robots has neither
    if (!result.value) return { why: "there is nothing to read on it (a check for robots, or an empty page)" };
    if (result.value === 2) return { why: "a layer covers the page and asks for something first, a sign-in as a rule (instructions.md, 9)" };
    await wait(300);
    let marks = null;
    if (find.length) {   // where the words are, in percent of the picture: each line of them, and the block they stand in
      const { result: got } = await send("Runtime.evaluate", { returnByValue: true, awaitPromise: true, expression: `(async () => {
        const want = ${JSON.stringify(find)}, flat = (t) => t.replace(/[\\u2018\\u2019]/g, "'").replace(/[\\u201c\\u201d]/g, '"').toLowerCase();
        const look = (phrase) => {
          const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), at = []; let all = "";
          for (let n; (n = w.nextNode());) { const e = n.parentElement; if (!e || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(e.tagName) || !e.checkVisibility()) continue;
            for (let i = 0; i < n.data.length; i++) { const c = /\\s/.test(n.data[i]) ? " " : flat(n.data[i]); if (c === " " && all.endsWith(" ")) continue; all += c; at.push([n, i]); } }
          const p = flat(phrase).replace(/\\s+/g, " ").trim(), k = all.indexOf(p); if (k < 0) return null;
          const g = document.createRange(); g.setStart(...at[k]); const z = at[k + p.length - 1]; g.setEnd(z[0], z[1] + 1);
          let b = at[k][0].parentElement; while (b.parentElement && /^inline/.test(getComputedStyle(b).display)) b = b.parentElement;
          return { g, b };
        };
        const f = want.map(look); if (!f[0]) return { missing: want[0] };
        const r0 = f[0].g.getBoundingClientRect(); window.scrollTo({ top: Math.max(0, r0.top + scrollY - innerHeight * 0.62), behavior: "instant" });
        await new Promise((q) => setTimeout(q, 900));   // pictures further down load when they are reached
        const pc = (q) => [100 * q.left / innerWidth, 100 * q.top / innerHeight, 100 * q.width / innerWidth, 100 * q.height / innerHeight].map((v) => +v.toFixed(2));
        return { marks: f.map((x, i) => { if (!x) return { words: want[i], missing: true }; const rows = [];
          for (const q of x.g.getClientRects()) { if (q.width < 1) continue; const l = rows.find((o) => Math.abs((o.top + o.bottom) / 2 - (q.top + q.bottom) / 2) < q.height / 2); if (l) { l.left = Math.min(l.left, q.left); l.right = Math.max(l.right, q.right); l.top = Math.min(l.top, q.top); l.bottom = Math.max(l.bottom, q.bottom); } else rows.push({ left: q.left, right: q.right, top: q.top, bottom: q.bottom }); }
          return { words: want[i], lines: rows.map((o) => pc({ left: o.left, top: o.top, width: o.right - o.left, height: o.bottom - o.top })), block: pc(x.b.getBoundingClientRect()) }; }) }; })()` });
      if (!got.value || got.value.missing) return { why: `the words "${got.value ? got.value.missing : find[0]}" are not on it: copy them exactly from the page` };
      marks = got.value.marks;
    }
    const { result: words } = await send("Runtime.evaluate", { returnByValue: true, expression: "document.body.innerText" });
    return { marks, words: words.value || "", png: Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64") };
  } catch (e) { return { why: e.message }; } finally { try { ws?.close(); } catch {} chrome.kill(); await closed; fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
}

const P = project(process.argv[2]), out = path.join(P, "assets");
fs.mkdirSync(out, { recursive: true });
const ff = (...a) => run("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", ...a]);
if (process.argv[3] === "grid") {
  const f = path.resolve(P, process.argv[4] || ""); if (!process.argv[4] || !exists(f)) die("usage: node material.mjs <project> grid assets/photo.jpg");
  const bin = run("npx", ["--yes", HF, "browser", "path"], { allowFail: true }).out.trim().split("\n").pop(); if (!bin || !exists(bin)) die("the browser is not installed yet: run doctor.mjs");
  const z = JSON.parse(run("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "json", f]).out).streams[0], k = 1400 / Math.max(z.width, z.height), w = Math.round(z.width * k), h = Math.round(z.height * k), dir = fs.mkdtempSync(path.join(os.tmpdir(), "grid-"));
  const lines = Array.from({ length: 19 }, (_, i) => (i + 1) * 5).map((p) => { const o = p % 10 ? .35 : .8, x = w * p / 100, y = h * p / 100; return `<path d="M${x} 0V${h}M0 ${y}H${w}" stroke="#fff" stroke-width="3" opacity="${o}"/><path d="M${x} 0V${h}M0 ${y}H${w}" stroke="#D0103A" stroke-width="1.2" opacity="${o}"/>${p % 10 ? "" : [[x, 22], [x, h - 8], [22, y + 7], [w - 24, y + 7]].map(([a, b]) => `<text x="${a}" y="${b}" text-anchor="middle" font-size="21" font-weight="700" font-family="Arial" fill="#D0103A" stroke="#fff" stroke-width="5" paint-order="stroke">${p}</text>`).join("")}`; }).join("");
  fs.copyFileSync(f, path.join(dir, `p${path.extname(f)}`)); fs.writeFileSync(path.join(dir, "g.html"), `<body style="margin:0"><img src="p${path.extname(f)}" style="position:absolute;width:${w}px;height:${h}px"><svg width="${w}" height="${h}" style="position:absolute">${lines}</svg>`);
  const png = path.join(dir, "g.png"), to = f.replace(/\.\w+$/, "-grid.jpg");
  run(bin, ["--headless", "--hide-scrollbars", "--disable-gpu", `--window-size=${w},${h}`, `--screenshot=${png}`, `file://${path.join(dir, "g.html")}`]);
  ff("-i", png, "-q:v", "3", to); fs.rmSync(dir, { recursive: true, force: true });
  console.log(`${to}: LOOK at it and read each position in percent, from the left and from the top. It is only for reading, never for a graphic.`); process.exit(0);
}
if (process.argv[3] !== "page") die("usage: node material.mjs <project> page https://example.com --name example [--desktop]. No picture is taken from the recording");
{
  const url = process.argv[4], name = arg("name");
  if (!/^https?:\/\//.test(url || "") || !/^[\w-]+$/.test(String(name))) die("usage: node material.mjs <project> page https://example.com --name example [--desktop]");
  const wide = arg("desktop", false) === true, bin = run("npx", ["--yes", HF, "browser", "path"], { allowFail: true }).out.trim().split("\n").pop();
  if (!bin || !exists(bin)) die("the browser is not installed yet: run doctor.mjs");
  const book = path.join(P, "pages.json"), note = (result) => { const l = exists(book) ? readJSON(book) : []; writeJSON(book, [...l.filter((x) => x.url !== url), { url, name, result }]); };   // every page that was tried
  const png = path.join(out, `.${name}.png`), find = process.argv.flatMap((a, i, l) => (a === "--find" && l[i + 1] ? [l[i + 1]] : [])), shot = await pageShot(bin, url, wide, find);
  if (!shot.png) { note(shot.why); die(`no picture of ${url}: ${shot.why}. Try the tool's other public page (its home page, a public example), else ask the user for a screenshot`); }
  fs.writeFileSync(png, shot.png);
  const to = path.join(out, `${name}.jpg`);
  ff("-i", png, "-q:v", "2", to); fs.rmSync(png);
  fs.writeFileSync(path.join(out, `${name}.page.txt`), shot.words);   // the words the real page uses (said.mjs)
  if (shot.marks) { const z = wide ? "1280x1000" : "430x1300"; writeJSON(path.join(out, `${name}.json`), { image: `assets/${name}.jpg`, size: z, marks: shot.marks }); console.log(`size ${z}`); for (const m of shot.marks) console.log(m.missing ? `"${m.words}": not on the page` : `"${m.words}"\n   places ${m.lines.map((l) => l.join(",")).join("|")}\n   block ${m.block.join(",")}`); }
  note("ok"); console.log(`${to}\nLOOK at it before using it: a cookie notice, a sign-in wall, an error page or anyone's private details means it cannot be used.`);
}
