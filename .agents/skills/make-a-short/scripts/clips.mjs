// Free video clips from Pixabay, for what the user has no clip of. What the user gave always comes first (instructions.md, 8).
// A free library is optional, and its key is always the user's own, given once and kept on their computer; without one the skill works as before.
// Usage: node clips.mjs key <key>                                   -> tries the key and keeps it
//        node clips.mjs find "<what it shows>" --out P/broll   -> found.jpg (numbered), found.json
//        node clips.mjs get P/broll <number> --name <name>            -> P/broll/<name>.mp4 and <name>.jpg, four moments of it to look at
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { arg, die, exists, readJSON, run, writeJSON, W, H } from "./lib.mjs";

const home = process.env.SHORTS_MAKER_HOME || path.join(os.homedir(), ".shorts-maker"), keyFile = path.join(home, "pixabay-key.json"), cacheFile = path.join(home, "pixabay-searches.json");
const [, , cmd, ...rest] = process.argv, plain = rest.filter((a, i) => !a.startsWith("--") && !["--out", "--name"].includes(rest[i - 1]));
const DAY = 24 * 3600 * 1000;   // Pixabay asks that a search is kept for 24 hours and not sent again

// the address holds the key, so no message ever shows the address
async function search(key, q) {
  let r;
  try { r = await fetch(`https://pixabay.com/api/videos/?${new URLSearchParams({ key, q: q.slice(0, 100), safesearch: "true", per_page: "10" })}`, { signal: AbortSignal.timeout(20000) }); }
  catch { throw new Error("Pixabay did not answer: try again in a few minutes"); }
  if (r.status === 429) throw new Error("too many searches in one minute: wait a minute");
  if (r.status === 400 || r.status === 401 || r.status === 403) throw new Error("Pixabay did not accept the key or the search");
  if (!r.ok) throw new Error(`Pixabay answered ${r.status}`);
  return (await r.json()).hits || [];
}
async function download(url, to) {
  const r = await fetch(url, { signal: AbortSignal.timeout(90000) });
  if (!r.ok) throw new Error(`${r.status}`);
  fs.writeFileSync(to, Buffer.from(await r.arrayBuffer()));
}
// the biggest version that is not larger than the finished video
const fits = (v) => v && v.url && Math.min(v.width, v.height) <= W && Math.max(v.width, v.height) <= H;
const best = (videos) => Object.values(videos).filter(fits).sort((a, b) => b.width * b.height - a.width * a.height)[0];

if (cmd === "key") {
  const key = plain[0]; if (!key) die("usage: node clips.mjs key <key>");
  try { await search(key, "sky"); } catch (e) { die(`the key was not kept: ${e.message}`); }
  fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(keyFile, JSON.stringify({ key }), { mode: 0o600 });
  console.log("The Pixabay key works and is kept on this computer.");
} else if (cmd === "find") {
  const out = arg("out"); if (!plain.length || !out || out === true) die('usage: node clips.mjs find "<what it shows>" --out <project>/broll');
  if (!exists(keyFile)) die("there is no Pixabay key on this computer. It is optional: go on with what the user gave and free pictures (pictures.mjs). If the user asks for free video clips, the key is theirs to give: a free account at pixabay.com, the key shown at pixabay.com/api/docs, then node clips.mjs key <key>");
  const { key } = readJSON(keyFile), now = Date.now(), kept = Object.fromEntries(Object.entries(exists(cacheFile) ? readJSON(cacheFile) : {}).filter(([, x]) => now - x.at < DAY)), found = [];
  for (const q of plain) {
    try {
      const k = q.trim().toLowerCase(); if (!kept[k]) kept[k] = { at: now, hits: await search(key, k) };
      for (const x of kept[k].hits) { const v = best(x.videos); if (v) found.push({ query: q, tags: x.tags, seconds: x.duration, by: x.user, page: x.pageURL, url: v.url, width: v.width, height: v.height, thumb: v.thumbnail }); }
    } catch (e) { console.log(`"${q}": ${e.message}`); }
  }
  writeJSON(cacheFile, kept);
  if (!found.length) die("no clips: see the reason above, or use plainer words (one thing, two words)");
  const thumbs = path.join(out, "thumbs"); fs.mkdirSync(thumbs, { recursive: true });
  const ok = await Promise.all(found.map(async (x, i) => { const f = path.join(thumbs, `${i}.img`); try { await download(x.thumb, f); return run("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", "-i", f, "-frames:v", "1", "-vf", "scale=300:300:force_original_aspect_ratio=decrease,pad=310:310:(ow-iw)/2:(oh-ih)/2:white,format=rgb24", path.join(thumbs, `${i}.png`)], { quiet: true, allowFail: true }) && exists(path.join(thumbs, `${i}.png`)); } catch { return false; } }));
  const list = found.filter((_, i) => ok[i]).map((x, k) => ({ n: k + 1, ...x })); let k = 0;
  if (!list.length) die("clips were found but their pictures could not be loaded: try again in a few minutes");
  ok.forEach((y, i) => { if (y) fs.renameSync(path.join(thumbs, `${i}.png`), path.join(thumbs, `s${String(k++).padStart(3, "0")}.png`)); });
  run("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", "-i", path.join(thumbs, "s%03d.png"), "-vf", `tile=5x${Math.ceil(list.length / 5)}:color=white`, "-frames:v", "1", path.join(out, "found.jpg")]);
  fs.rmSync(thumbs, { recursive: true, force: true });   // our own small copies, made just above
  writeJSON(path.join(out, "found.json"), list);
  for (const x of list) console.log(`${x.n} | ${x.query} | ${x.tags.split(", ").slice(0, 5).join(", ")} | ${x.seconds} s | ${x.width}x${x.height} | by ${x.by} on Pixabay`);
  console.log(`Clips from Pixabay (https://pixabay.com). LOOK at ${path.join(out, "found.jpg")}: number 1 is top left, 5 in a row. Then: node clips.mjs get ${out} <number> --name <name>`);
} else if (cmd === "get") {
  const [dir, n] = plain, name = arg("name");
  if (!dir || !/^\d+$/.test(n || "") || !name || !/^[\w-]+$/.test(name)) die("usage: node clips.mjs get <project>/broll <number> --name <name>");
  const list = path.join(dir, "found.json"), x = (exists(list) ? readJSON(list) : []).find((y) => y.n === +n) || die(`there is no clip ${n} in found.json: run find first`);
  const to = path.join(dir, `${name}.mp4`); if (exists(to)) die(`${to} is there already: give this one another --name`);
  try { await download(x.url, to); } catch (e) { fs.rmSync(to, { force: true }); die(`that clip could not be loaded (${e.message}): pick another`); }
  run("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", "-i", to, "-vf", `fps=${4 / Math.max(1, x.seconds)},scale=-2:360,tile=4x1`, "-frames:v", "1", path.join(dir, `${name}.jpg`)]);
  const cf = path.join(dir, "credits.json"), c = (exists(cf) ? readJSON(cf) : []).filter((y) => y.name !== name); c.push({ name, by: x.by, from: "Pixabay", page: x.page }); writeJSON(cf, c);
  console.log(`${to}: ${x.width}x${x.height}, ${x.seconds} s, by ${x.by} on Pixabay. LOOK at ${path.join(dir, `${name}.jpg`)}, four moments of it, before using it.`);
} else die('usage: node clips.mjs key <key>   |   node clips.mjs find "<what it shows>" --out P/broll   |   node clips.mjs get P/broll 3 --name <name>');
