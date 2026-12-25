// Real pictures for graphics: finds free ones (public domain or CC0, no credit needed) and cuts the thing out of its
// background. It comes third in the order of instructions.md, 8: after what the user gave and after the real page of what is named.
// Usage: node pictures.mjs find "<the thing>" "<another thing>" --out P/pictures      -> found.jpg (numbered), found.json
//        node pictures.mjs cut P/pictures <number | file> --name <name> [--tolerance 36]
//             [--shape "10,5 90,5 95,95 8,90"]     -> P/pictures/<name>.png, see-through around the thing
//        node pictures.mjs cut P/pictures <number | file> --name <name> --whole   -> P/pictures/<name>.jpg, nothing cut away
//   Each thing searched for is one search; the first free library (Openverse) allows 10 a day, then Wikimedia Commons is searched. --shape cuts along these points (percent of the picture),
//   like scissors, for a picture whose background is not plain. Without it a plain background is removed.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { arg, die, exists, readJSON, run, writeJSON } from "./lib.mjs";
import { fileURLToPath } from "node:url";
const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
{ // nothing of one video is ever saved inside the skill
  const real = (p) => { p = path.resolve(p); let rest = ""; while (!fs.existsSync(p) && path.dirname(p) !== p) { rest = path.join(path.basename(p), rest); p = path.dirname(p); } return path.join(fs.realpathSync(p), rest); };
  const home = fs.realpathSync(SKILL), inside = (p) => { const r = path.relative(home, real(p)); return !r || (!r.startsWith("..") && !path.isAbsolute(r)); };
  for (const p of [process.argv[process.argv.indexOf("--out") + 1 || 1e9], process.argv[2] === "cut" ? process.argv[3] : null]) if (typeof p === "string" && inside(p)) { console.error("STOP: that folder is inside the skill. A picture belongs to one video: save it in that video's own project folder."); process.exit(1); }
}

const [, , cmd, ...rest] = process.argv;
const UA = { "User-Agent": "Mozilla/5.0 (image search)" };
const plain = rest.filter((a, i) => !a.startsWith("--") && !["--out", "--name", "--tolerance", "--shape"].includes(rest[i - 1]));
async function download(url, to) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${r.status}`);
  fs.writeFileSync(to, Buffer.from(await r.arrayBuffer()));
}
if (cmd === "find") {
  const out = arg("out");
  if (!plain.length || !out || out === true) die('usage: node pictures.mjs find "<the thing>" --out <project>/pictures');
  const thumbs = path.join(out, "thumbs"); fs.mkdirSync(thumbs, { recursive: true });
  const found = [];
  for (const q of plain.slice(0, 8)) {
    try {
      const r = await fetch(`https://api.openverse.org/v1/images/?${new URLSearchParams({ q, license: "cc0,pdm", page_size: "8" })}`, { headers: UA, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(r.status === 429 ? `the free library allows 10 searches a day without an account; it opens again in about ${Math.max(1, Math.ceil((+r.headers.get("retry-after") || 3600) / 3600))} h. Use the user's own pictures, or ask them to find one` : `the search answered ${r.status}`);
      for (const x of (await r.json()).results) found.push({ query: q, title: x.title, license: x.license, page: x.foreign_landing_url, url: x.url, thumb: x.thumbnail });
    } catch (e) {
      try {   // the second free library (Wikimedia Commons), public domain or CC0 only
        const r = await fetch(`https://commons.wikimedia.org/w/api.php?${new URLSearchParams({ action: "query", format: "json", generator: "search", gsrnamespace: "6", gsrlimit: "8", gsrsearch: `${q} haslicense:unrestricted filetype:bitmap`, prop: "imageinfo", iiprop: "url|extmetadata", iiurlwidth: "1600" })}`, { headers: UA, signal: AbortSignal.timeout(20000) });
        if (!r.ok) throw new Error(`${r.status}`);
        const pages = Object.values((await r.json()).query?.pages || {}).sort((a, b) => a.index - b.index);
        for (const p of pages) { const i = p.imageinfo?.[0], lic = i?.extmetadata?.LicenseShortName?.value || ""; if (i && /public domain|cc0|^pd/i.test(lic)) found.push({ query: q, title: p.title.replace(/^File:/, ""), license: lic, page: i.descriptionurl, url: i.thumburl || i.url, thumb: i.thumburl || i.url }); }
        if (!pages.length) throw new Error("nothing found");
      } catch (e2) { console.log(`"${q}": ${e.message}; the second library: ${e2.message}`); }
    }
  }
  if (!found.length) die("no pictures: see the reason above, or use plainer words (one thing, two words)");
  const shown = [];
  await Promise.all([0, 1, 2, 3].map(async (lane) => { for (let i = lane; i < found.length; i += 4) { const f = path.join(thumbs, `${i}.img`); try { await download(found[i].thumb, f); const ok = run("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", "-i", f, "-frames:v", "1", "-vf", "scale=170:170:force_original_aspect_ratio=decrease,pad=180:180:(ow-iw)/2:(oh-ih)/2:white,format=rgb24", path.join(thumbs, `${i}.png`)], { allowFail: true }); if (ok.ok) shown.push(i); } catch { /* listed below as not shown */ } } }));
  shown.sort((a, b) => a - b);
  shown.forEach((i, k) => fs.renameSync(path.join(thumbs, `${i}.png`), path.join(thumbs, `s${String(k).padStart(3, "0")}.png`)));
  const list = shown.map((i, k) => ({ n: k + 1, ...found[i] }));
  if (!list.length) die("pictures were found but none could be loaded: try again in a few minutes");
  run("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", "-i", path.join(thumbs, "s%03d.png"), "-vf", `tile=8x${Math.ceil(list.length / 8)}:color=white`, "-frames:v", "1", path.join(out, "found.jpg")]);
  fs.rmSync(thumbs, { recursive: true, force: true });   // our own small copies, made just above
  writeJSON(path.join(out, "found.json"), list);
  for (const x of list) console.log(`${x.n} | ${x.query} | ${String(x.title).slice(0, 60)} | ${x.license}`);
  console.log(`Look at ${path.join(out, "found.jpg")}: number 1 is top left, 8 in a row. ${found.length - list.length ? `${found.length - list.length} could not be loaded. ` : ""}Then: node pictures.mjs cut ${out} <number> --name <name>`);
} else if (cmd === "cut") {
  const [dir, what] = plain, name = arg("name");
  if (!dir || !what || !name || !/^[\w-]+$/.test(name)) die("usage: node pictures.mjs cut <project>/pictures <number | file> --name <name> [--shape ... | --whole]");
  let src = what, info = { file: what };
  if (/^\d+$/.test(what)) {
    info = readJSON(path.join(dir, "found.json")).find((x) => x.n === +what) || die(`there is no picture ${what} in found.json`);
    src = path.join(dir, `raw-${name}`);
    try { await download(info.url, src); } catch { try { await download(info.thumb, src); } catch (e) { die(`that picture could not be loaded (${e.message}): pick another`); } }
  } else if (!exists(src)) die(`no such picture: ${src}`);
  const target = path.join(dir, `${name}.${arg("whole", false) === true ? "jpg" : "png"}`);
  if (exists(target) && fs.realpathSync(target) === fs.realpathSync(src)) die("that would write over the picture itself: give it another --name");
  const cf = path.join(dir, "credits.json"), credit = () => { const c = (exists(cf) ? readJSON(cf) : []).filter((x) => x.name !== name); c.push({ name, title: info.title || what, license: info.license || "the user's own", page: info.page || "" }); writeJSON(cf, c); };
  const small = (a, b) => (Math.max(a, b) < 1000 ? " It is small: use it small on screen, it will look soft when it fills the frame." : "");
  const SIZE = "scale='min(2160,iw)':'min(2160,ih)':force_original_aspect_ratio=decrease";   // never made larger than it is
  if (arg("whole", false) === true) {
    const to = path.join(dir, `${name}.jpg`);
    run("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", "-i", src, "-frames:v", "1", "-vf", SIZE, "-q:v", "2", to]);
    const z = JSON.parse(run("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "json", to]).out).streams[0];
    credit(); console.log(`${to}: ${z.width}x${z.height}.${small(z.width, z.height)}`); process.exit(0);
  }
  const tol = +(arg("tolerance") || 36), pad = 6;
  const pre = path.join(dir, `.${name}-in.png`);
  run("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", "-i", src, "-frames:v", "1", "-vf", `${SIZE},format=rgba`, pre]);
  const pr = JSON.parse(run("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "json", pre]).out).streams[0], w = pr.width, h = pr.height, n = w * h;
  const px = spawnSync("ffmpeg", ["-nostdin", "-loglevel", "error", "-i", pre, "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { maxBuffer: 1 << 28 }).stdout;
  fs.rmSync(pre);
  const mask = new Uint8Array(n).fill(1);
  for (let i = 0; i < n; i++) if (px[i * 4 + 3] < 128) mask[i] = 0;
  const near = (x, y) => [x > 0 && y * w + x - 1, x < w - 1 && y * w + x + 1, y > 0 && (y - 1) * w + x, y < h - 1 && (y + 1) * w + x].filter((v) => v !== false);
  if (arg("shape") && arg("shape") !== true) {
    const P = String(arg("shape")).trim().split(/\s+/).map((p) => p.split(",").map(Number));
    if (P.length < 3 || P.some((p) => p.length !== 2 || p.some((v) => !Number.isFinite(v)))) die('--shape needs at least 3 points in percent: "10,5 90,5 95,95"');
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let ins = false; const u = 100 * x / w, v = 100 * y / h; for (let a = 0, b = P.length - 1; a < P.length; b = a++) if ((P[a][1] > v) !== (P[b][1] > v) && u < (P[b][0] - P[a][0]) * (v - P[a][1]) / (P[b][1] - P[a][1]) + P[a][0]) ins = !ins; if (!ins) mask[y * w + x] = 0; }
  } else {
    // the background: everything reached from the picture's rim without crossing a clear change of color from the rim there
    const q = [], from = new Int32Array(n).fill(-1);
    for (let x = 0; x < w; x++) q.push(x, (h - 1) * w + x); for (let y = 0; y < h; y++) q.push(y * w, y * w + w - 1);
    for (const i of q) from[i] = i;
    for (let a = 0; a < q.length; a++) { const i = q[a]; mask[i] = 0; for (const j of near(i % w, (i / w) | 0)) if (from[j] < 0) { const o = from[i]; let d = 0, st = 0; for (let c = 0; c < 3; c++) { d = Math.max(d, Math.abs(px[j * 4 + c] - px[o * 4 + c])); st = Math.max(st, Math.abs(px[j * 4 + c] - px[i * 4 + c])); } if (d < tol && st < tol / 2) { from[j] = o; q.push(j); } } }
  }
  // keep the biggest piece only, so crumbs of the background do not float around it
  const seen = new Int32Array(n); let best = 0, size = 0, id = 0;
  for (let i = 0; i < n; i++) if (mask[i] && !seen[i]) { const q = [i]; seen[i] = ++id; for (let a = 0; a < q.length; a++) for (const j of near(q[a] % w, (q[a] / w) | 0)) if (mask[j] && !seen[j]) { seen[j] = id; q.push(j); } if (q.length > size) { size = q.length; best = id; } }
  if (size < n * 0.04) die("almost nothing was left: lower --tolerance, or cut along --shape points");
  // the picture as it is; its outermost pixels are left out, they still hold some of the old background
  const OW = w + 2 * pad, OH = h + 2 * pad, o = Buffer.alloc(OW * OH * 4);
  let bx0 = OW, by0 = OH, bx1 = 0, by1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (seen[i] !== best || near(x, y).some((j) => seen[j] !== best)) continue;
    const k = ((y + pad) * OW + x + pad) * 4; for (let c = 0; c < 3; c++) o[k + c] = px[i * 4 + c]; o[k + 3] = 255;
    bx0 = Math.min(bx0, x + pad); by0 = Math.min(by0, y + pad); bx1 = Math.max(bx1, x + pad); by1 = Math.max(by1, y + pad);
  }
  const to = path.join(dir, `${name}.png`);
  const e = spawnSync("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${OW}x${OH}`, "-i", "-", "-vf", `crop=${bx1 - bx0 + 1}:${by1 - by0 + 1}:${bx0}:${by0}`, "-frames:v", "1", to], { input: o });
  if (e.status !== 0) die(`could not write ${to}: ${e.stderr}`);
  credit();
  console.log(`${to}: ${bx1 - bx0 + 1}x${by1 - by0 + 1}. LOOK at it on a strong color: a halo or a missing part means another --tolerance, or --shape.${small(bx1 - bx0, by1 - by0)}`);
} else die('usage: node pictures.mjs find "<the thing>" --out P/pictures   |   node pictures.mjs cut P/pictures 3 --name <name>');
