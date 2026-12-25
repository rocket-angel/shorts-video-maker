// The storyboard check: run on the plan BEFORE anything is rendered. No browser, no video, no tokens: arithmetic on the times.
//   node storyboard.mjs <plan.json> <words.json>          exit 1 when the plan fails (render.mjs runs it first and will not start)
// From the guide: 37 something on the first frame; 38 each move starts on the word it shows, or just before it;
// 39 something new at least every 1.5 s. Zooms, pulses and camera moves are not "new" and are not counted.
// A segment's times are read from its fill: "at" (numbers, lists, {at} items), and keys ending "_at" ("1.2,3.4").
import { fileURLToPath } from "node:url"; import fs from "node:fs";
const HERE = fileURLToPath(new URL(".", import.meta.url));
const PARTS = ["head", "row", "card", "stat", "button", "phone", "browser", "laptop"];      // what parts.js offers
export const STRIP = { split: [996, 1056], full: [1412, 1532], speaker: [1412, 1532] };      // top and bottom of the strip captions stand in (graphic part)
export const FIRST = 0.3; const MAX = 1.5, EARLY = 0.35, LATE = 0.15;
const SPAN = new Set(["type", "type2", "scan", "sweep", "search", "run", "progress"]);      // [from, to]: something is added all the way through

export function moments(fill, length) {                  // seconds from the segment's start: points where something new happens, and stretches
  const points = [], spans = [];
  const walk = (v, key) => {
    if (typeof v === "number") { if (!["end", "narrow_end"].includes(key)) points.push({ t: v, key }); }
    else if (Array.isArray(v)) { if (SPAN.has(key) && v.length === 2) spans.push({ a: v[0], b: v[1], key }); else v.forEach((x) => walk(x, key)); }
    else if (v && typeof v === "object") { if ("at" in v) walk(v.at, key); else for (const [k, x] of Object.entries(v)) walk(x, k); }
  };
  const at = fill.at || {}; const { from, to, ...rest } = at;
  if (typeof from === "number") {                        // a run: the items arrive spread from "from" to "to"
    const n = Math.max(2, ...["cards", "panels", "tiles", "rows", "places", "apps", "steps"].map((k) => (Array.isArray(fill[k]) ? fill[k].length : 0)));
    for (let i = 0; i < n; i++) points.push({ t: from + ((to - from) * i) / (n - 1), key: "run" });
  }
  walk(rest, "at");
  for (const [k, v] of Object.entries(fill)) if (k.endsWith("_at")) String(v).split(",").map(Number).forEach((t) => points.push({ t, key: k }));
  // the inbox, calendar, invoice and notification pages name their timings "cues" / "cue"; a blank entry is the page's own timing
  for (const k of ["cues", "cue"]) if (k in fill) String(fill[k]).split(",").filter((x) => x.trim() !== "").map(Number).forEach((t) => points.push({ t, key: k }));
  if (Number(fill.cue) > 0) spans.push({ a: 0, b: Number(fill.cue) });      // the invoice writes its lines by itself until the stamp
  return { points: points.filter((p) => p.t < length).sort((x, y) => x.t - y.t), spans, late: points.filter((p) => p.t >= length) };
}

export function check(plan, words) {
  const faults = [];
  plan.segments.forEach((s, i) => {
    const length = s.to - s.from, { points, spans } = s.beats && !s.library ? { points: s.beats.map((b) => ({ t: b[0] - s.from, key: "beat" })), spans: [] } : moments(s.fill, length), say = (m) => faults.push(`graphic ${i + 1} (${s.library || s.scene || s.layout}, ${s.from}-${s.to} s): ${m}`);
    const marks = [...points.map((p) => [p.t, p.t]), ...spans.map((x) => [x.a, x.b])].sort((x, y) => x[0] - y[0]);
    if (!marks.length || marks[0][0] > FIRST) say(`nothing happens until ${(marks[0]?.[0] ?? length).toFixed(1)} s in (the first frame must have something)${!marks.length && s.library ? `; give its timings in the fill: "at", the keys ending "_at", or "cues"/"cue", whichever its settings list` : ""}`);
    let reach = marks[0]?.[1] ?? 0;
    for (const [a, b] of marks.slice(1)) { if (a - reach > MAX) say(`nothing new for ${(a - reach).toFixed(1)} s, from ${(s.from + reach).toFixed(1)} s`); reach = Math.max(reach, b); }
    if (length - reach > MAX) say(`nothing new for the last ${(length - reach).toFixed(1)} s, from ${(s.from + reach).toFixed(1)} s`);
    for (const p of points) {
      if (p.key === "appear" || p.key === "run" || p.t <= FIRST) continue;
      const t = s.from + p.t;
      if (!words.some((w) => t >= w.start - EARLY && t <= w.start + LATE)) say(`a change at ${t.toFixed(1)} s is not on a word`);
    }
  });
  faults.push(...phrases(plan, words));
  faults.push(...sources(plan));
  faults.push(...mix(plan));
  return faults;
}

// Lines 6 and 13a: the video is split into phrases, every spoken word belongs to one, in order, and a phrase never runs past a
// punctuation mark. Each segment's beats are [second it happens, the word, what happens on screen].
export function phrases(plan, words) {
  const faults = [], said = words.map((w) => ({ ...w, raw: String(w.word ?? w.text).trim() })), bare = (x) => String(x).toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");
  let k = 0, lost = false;      // after the first missing word every later one would look wrong: it is reported once
  plan.segments.forEach((s, i) => {
    const say = (m) => faults.push(`graphic ${i + 1} (${s.from}-${s.to} s): ${m}`);
    if (i && Math.abs(s.from - plan.segments[i - 1].to) > 0.001) say(`does not start where the one before ends (${plan.segments[i - 1].to} s)`);
    if (!s.beats?.length) return say("has no beats: one for every word of its phrase");
    for (const [n, [at, word, what]] of s.beats.entries()) {
      if (lost) break;
      const w = said[k];
      if (!w) return say(`"${word}" is after the last spoken word`);
      if (bare(word) !== bare(w.raw)) return (lost = true), say(`expected the spoken word "${w.raw}" (${w.start} s), the plan has "${word}": a word is missing, added or out of order`);
      if (at < w.start - EARLY || at > w.start + LATE || at < s.from - EARLY || at >= s.to) say(`"${word}" happens at ${at} s; it is said at ${w.start} s, in a graphic from ${s.from} to ${s.to} s`);
      if (s.layout !== "speaker" && !String(what ?? "").trim()) say(`"${word}" says nothing about what happens on screen`);
      if (n < s.beats.length - 1 && /[.,?!;:]$/.test(w.raw)) say(`runs past the end of a phrase at "${w.raw}"`);
      k++;
    }
  });
  if (!lost && k < said.length) faults.push(`the plan stops before "${said[k].raw}" (${said[k].start} s): ${said.length - k} spoken word(s) have no graphic`);
  return faults;
}

// Line 30, a judgment call for every phrase: a whole library graphic, elements made into a graphic, a new one, or elements
// and new together. The plan says which, so the choice is made and seen; the check does not rank them.
//   library: "name" + fill                 a whole graphic
//   parts: [..] + scene                    elements: names from parts.js, or the library graphic an element is taken from
//   new: "what is drawn" + scene           may stand beside parts
export function sources(plan) {
  const faults = [], inLibrary = (n) => fs.existsSync(`${HERE}library/${n}/index.html`);
  plan.segments.forEach((s, i) => {
    const say = (m) => faults.push(`graphic ${i + 1} (${s.from}-${s.to} s): ${m}`);
    if (s.layout === "speaker") { if ("library" in s || "parts" in s || "new" in s || "scene" in s) say("the speaker alone has no graphic"); return; }
    if (!("library" in s) && !("parts" in s) && !("new" in s)) return say("says nothing about where its graphic comes from: library (a whole graphic), parts (elements) or new");
    if ("library" in s) { if (!inLibrary(s.library)) say(`there is no library graphic "${s.library}"`); if (!s.fill) say("a library graphic needs its fill (the words and times it shows)"); if ("parts" in s || "new" in s) say("a whole library graphic draws itself; to add to it, make a scene from its elements"); return; }
    if ("parts" in s && !(Array.isArray(s.parts) && s.parts.length && s.parts.every((p) => PARTS.includes(p) || inLibrary(p)))) say(`parts must name elements: ${PARTS.join(", ")}, or the library graphic one is taken from`);
    if ("new" in s && !String(s.new).trim()) say("say what is drawn");
    if (!s.scene) say("needs the name of its scene");
  });
  return faults;
}

// line 5: 50-55% split, 30-40% full-screen graphics, 5-15% the speaker alone. What the user asked for this video comes first:
// plan.layouts names the layouts allowed, and the shares of those left out are shared over the others in proportion.
export function mix(plan) {
  const LINE5 = { split: [50, 55], full: [30, 40], speaker: [5, 15] }, allowed = plan.layouts || Object.keys(LINE5), total = plan.segments.reduce((n, s) => n + s.to - s.from, 0), faults = [];
  for (const name of Object.keys(LINE5)) {
    const share = (100 * plan.segments.filter((s) => s.layout === name).reduce((n, s) => n + s.to - s.from, 0)) / total;
    if (!allowed.includes(name)) { if (share > 0) faults.push(`layout "${name}" was not asked for`); continue; }
    const [lo, hi] = LINE5[name], others = allowed.filter((x) => x !== name), every = allowed.length === Object.keys(LINE5).length;
    const low = every ? lo : (100 * lo) / (lo + others.reduce((n, x) => n + LINE5[x][1], 0)), high = every ? hi : (100 * hi) / (hi + others.reduce((n, x) => n + LINE5[x][0], 0));
    if (share < low - 0.5 || share > high + 0.5) faults.push(`layout "${name}" is ${share.toFixed(0)}% of the video; it should be ${low.toFixed(0)} to ${high.toFixed(0)}%`);
  }
  return faults;
}

if (process.argv[1] && process.argv[1].endsWith("storyboard.mjs")) {
  const [planFile, wordsFile] = process.argv.slice(2);
  if (!planFile || !wordsFile) { console.error("usage: node storyboard.mjs <plan.json> <words.json>"); process.exit(2); }
  const faults = check(JSON.parse(fs.readFileSync(planFile, "utf8")), JSON.parse(fs.readFileSync(wordsFile, "utf8")));
  console.log(faults.length ? faults.join("\n") + `\n${faults.length} fault(s). Nothing is rendered until the plan passes.` : "The storyboard passes.");
  process.exit(faults.length ? 1 : 0);
}
