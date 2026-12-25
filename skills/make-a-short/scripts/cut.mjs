// Step 3: the cut (instructions.md, line 4). It removes the retakes and stumbles you chose ("drops"), filler sounds (um, uh), a flub you
// marked by saying "cut that", and shortens pauses: by default every pause over 0.45 s, down to 0.3 s (see "pace" below). It starts on the
// first word and keeps the order it was recorded in.
// Every cut runs between words, leaves 120 ms of the original pause beside each word, and moves its edge (at most 80 ms)
// to the quietest point in the sound, so no word is clipped and no breath is squeezed. A cut edge that still lands in
// speech is skipped (automatic cuts) or reported (your drops). Sound fades 30 ms at every join.
// Prints the keeps-and-cuts table to show the user before anything is final.
// Writes cut.mp4, cut_words.json (kept words, re-timed from 0), edl.json and cut_table.txt.
// Usage: node cut.mjs <project>
import path from "node:path";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { run, project, readJSON, writeJSON, die, exists } from "./lib.mjs";
import { voicedFrames, energy } from "./align.mjs";

const P = project(process.argv[2]);
// cut.json is optional: {"keep": [[first word, last word]], "drops": [[from, to, "why"]], "fixes": {"heard": "right"}}. Without it every word is kept.
const plan = exists(path.join(P, "cut.json")) ? readJSON(path.join(P, "cut.json")) : {};
const words = readJSON(path.join(P, "words.json"));
const n = words.length;

const FILLERS = new Set(["um", "uh", "erm", "er", "ah", "hmm", "mm", "uhm", "umm", "uhh"]);
const MARGIN = 0.12;        // original pause kept between a cut edge and the neighbouring word
const SNAP = 0.08;          // an edge moves at most this far to find silence
// pace (the user's choice, cut.json "pace"): "tight" (the default for a Short) shortens every pause over 0.45 s to
// 0.3 s; "natural" only pauses over 1.2 s, to 0.6 s. max_pause / pause_to in cut.json set it exactly.
const PACE = { tight: [0.45, 0.3], natural: [1.2, 0.6] }[plan.pace || "tight"] || [0.45, 0.3];
const MAX_PAUSE = plan.max_pause ?? PACE[0], PAUSE_TO = Math.max(0.3, plan.pause_to ?? PACE[1]);
const NEAR = 0.03;          // beside a removed word that runs straight into a kept one: any further in and it is still heard
const LEAD = 0.15;          // silence kept before the first word and after the last (a Short talks from the first frame)
const MIN_CUT = 0.12, MIN_KEEP = 0.30, SPEECH_DB = 12;
const norm = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");

// ---------- sound energy: 20 ms frames every 10 ms, mono 16 kHz ----------
const pcm = spawnSync("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-i", path.join(P, "source.mp4"), "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], { maxBuffer: 1 << 30 });
if (pcm.status !== 0) die("could not read the sound of source.mp4");
const S = new Int16Array(pcm.stdout.buffer, pcm.stdout.byteOffset, Math.floor(pcm.stdout.length / 2));
const HOP = 160, WIN = 320;
const db = [];
for (let i = 0; i + WIN <= S.length; i += HOP) {
  let e = 0;
  for (let j = i; j < i + WIN; j++) e += S[j] * S[j];
  db.push(10 * Math.log10(e / WIN / (32768 * 32768) + 1e-10));
}
const speech = [...db].sort((a, b) => a - b)[Math.floor(db.length * 0.9)];
const level = (t) => { // loudest frame within 40 ms of t, relative to the speech level
  const c = Math.round(t * 100);
  let m = -200;
  for (let k = c - 4; k <= c + 4; k++) if (k >= 0 && k < db.length) m = Math.max(m, db[k]);
  return m - speech;
};
const snap = (t, lo, hi) => {
  lo = Math.max(lo, t - SNAP); hi = Math.min(hi, t + SNAP);
  if (lo > hi) return t;
  let best = t, bl = Infinity;
  for (let c = lo; c <= hi + 1e-9; c += 0.005) { const l = level(c) + Math.abs(c - t) * 0.01; if (l < bl) { bl = l; best = c; } }
  return best;
};
const inSpeech = (t) => level(t) > -SPEECH_DB;

// ---------- what to remove ----------
plan.keep ||= [[0, n - 1]];
if (!Array.isArray(plan.keep) || !plan.keep.length) die('cut.json "keep" is a list of [first_word, last_word] ranges');
const keepWord = new Array(n).fill(false);
const reason = new Array(n).fill(null);
for (const [a, b] of plan.keep) {
  if (!(a <= b) || a < 0 || b >= n) die(`keep [${a}, ${b}] is outside the transcript (0 to ${n - 1})`);
  for (let i = a; i <= b; i++) keepWord[i] = true;
}
for (const [a, b, why] of plan.drops || []) {
  if (!(a <= b) || a < 0 || b >= n) die(`drop [${a}, ${b}] is outside the transcript (0 to ${n - 1})`);
  for (let i = a; i <= b; i++) { keepWord[i] = false; reason[i] = why || "your drop"; }
}
// spoken marker: "cut that" as its own sentence removes the abandoned attempt before it, back to a sentence start or a 0.5 s pause
for (let i = 0; i + 1 < n; i++) {
  if (norm(words[i].text) === "cut" && norm(words[i + 1].text) === "that") {
    const before = i === 0 || /[.!?]$/.test(words[i - 1].text) || words[i].start - words[i - 1].end >= 0.3;
    const after = i + 2 >= n || /[.!?]$/.test(words[i + 1].text) || words[i + 2].start - words[i + 1].end >= 0.3;
    if (!before || !after) continue;
    let s = i - 1;
    while (s > 0 && !/[.!?]$/.test(words[s - 1].text) && words[s].start - words[s - 1].end < 0.5) s--;
    for (let k = Math.max(0, s); k <= i + 1; k++) { keepWord[k] = false; reason[k] = 'you said "cut that"'; }
  }
}
const keepFillers = new Set(plan.keep_words || []);
if (plan.fillers !== false) words.forEach((w, i) => {
  if (keepWord[i] && FILLERS.has(norm(w.text)) && !keepFillers.has(i)) { keepWord[i] = false; reason[i] = "filler"; }
});
// a word said again and again while the speaker is stuck on the next line ("the... the... the plan"): the extra copies
// go, the last one stays. Emphasis said in one breath ("very very good", no pause between) is kept; keep_words keeps any.
words.forEach((w, i) => {
  const next = words[i + 1];
  if (!next || !keepWord[i] || !keepWord[i + 1] || keepFillers.has(i)) return;
  const same = norm(w.text) === norm(next.text) && norm(w.text) !== "";
  // small words are never repeated for emphasis ("the the", "I I", "and and"): always a stumble, pause or not
  const SMALL = new Set(["the", "a", "an", "i", "to", "and", "of", "so", "it", "is", "we", "you", "that", "in", "on", "for", "but", "my", "this"]);
  const stuck = SMALL.has(norm(w.text)) || next.start - w.end > 0.15 || (words[i + 2] && norm(words[i + 2].text) === norm(w.text));
  if (same && stuck) { keepWord[i] = false; reason[i] = "repeated while stuck"; }
});

// --show: what will be cut, on the whole transcript, before anything is cut
if (process.argv.includes("--show")) {
  const out = []; let k = 0;
  while (k < n) {
    let j = k; while (j + 1 < n && keepWord[j + 1] === keepWord[k] && (keepWord[k] || reason[j + 1] === reason[k])) j++;
    const text = words.slice(k, j + 1).map((w) => String(w.word ?? w.text).trim()).join(" ");
    out.push(keepWord[k] ? text : `~~${text}~~ (cut: ${reason[k] || "not kept"})`); k = j + 1;
  }
  const fixed = Object.entries(plan.fixes || {}).map(([heard, right]) => `"${heard}" becomes "${right}"`);
  const shown = out.join(" ") + (fixed.length ? `\n\nWords corrected: ${fixed.join(", ")}.` : "") + "\n\nLong pauses are shortened as well.";
  fs.writeFileSync(path.join(P, "to_cut.md"), shown + "\n"); console.log(shown); process.exit(0);
}

// ---------- kept ranges in source time, edges snapped into silence ----------
const ranges = [];
let i = 0;
while (i < n) {
  if (!keepWord[i]) { i++; continue; }
  let j = i;
  while (j + 1 < n && keepWord[j + 1]) j++;
  const prevEnd = i > 0 ? words[i - 1].end : 0;
  const nextStart = j + 1 < n ? words[j + 1].start : words[j].end + 2;
  // the margin comes out of the pause beside the word; when the removed word runs straight into the kept one (no pause
  // between them, common once the times follow the sound), the edge goes to the boundary and finds the quietest point there
  const gapBefore = i > 0 ? Math.max(0, words[i].start - prevEnd) : Infinity;
  const gapAfter = j + 1 < n ? Math.max(0, nextStart - words[j].end) : Infinity;
  let start = Math.max(0, words[i].start - (i > 0 && !keepWord[i - 1] ? Math.min(MARGIN, Math.max(gapBefore - 0.02, 0)) : LEAD));
  let end = words[j].end + (j + 1 < n && !keepWord[j + 1] ? Math.min(MARGIN, Math.max(gapAfter - 0.02, 0)) : LEAD);
  start = gapBefore < 0.04 ? snap(start, words[i].start - NEAR, words[i].start) : snap(start, prevEnd, words[i].start - 0.02);
  end = gapAfter < 0.04 ? snap(end, words[j].end, words[j].end + NEAR) : snap(end, words[j].end + 0.02, nextStart);
  ranges.push({ start, end, first: i, last: j });
  i = j + 1;
}
// long pauses inside a kept range: shortened, not removed (only pauses over MAX_PAUSE, down to PAUSE_TO)
const pieces = [];
const pauseCuts = [];
for (const r of ranges) {
  let s = r.start;
  for (let k = r.first; k < r.last; k++) {
    const gap = words[k + 1].start - words[k].end;
    if (gap <= MAX_PAUSE) continue;
    const half = PAUSE_TO / 2;
    const a = snap(words[k].end + Math.max(half, MARGIN), words[k].end + MARGIN, words[k + 1].start - MARGIN);
    const b = snap(words[k + 1].start - Math.max(half, MARGIN), a + MIN_CUT, words[k + 1].start - MARGIN);
    if (b - a < MIN_CUT || inSpeech(a) || inSpeech(b)) continue;   // an edge in speech: leave the pause as it is
    pieces.push({ start: s, end: a });
    pauseCuts.push({ at: words[k].end, removed: b - a });
    s = b;
  }
  pieces.push({ start: s, end: r.end });
}
// real silences the transcriber hid inside stretched words: from the sound itself (no speech for longer than
// MAX_PAUSE), shortened the same way
// silence is judged against this room's own noise and speech levels (align.mjs), not a fixed 30 dB under the speech:
// in an ordinary room, real pauses sit right at that fixed line and survived
const voiced = voicedFrames(db).v;
const quiet = (t) => !voiced[Math.max(0, Math.min(voiced.length - 1, Math.round(t * 100)))];
const pieces2 = [];
for (const p of pieces) {
  let s = p.start;
  let runStart = null;
  for (let t = p.start + MARGIN; t <= p.end - MARGIN; t += 0.01) {
    if (quiet(t)) { if (runStart === null) runStart = t; }
    else if (runStart !== null) {
      if (t - runStart > MAX_PAUSE) {
        const a = runStart + PAUSE_TO / 2, b = t - PAUSE_TO / 2;
        if (b - a >= MIN_CUT) { pieces2.push({ start: s, end: a }); pauseCuts.push({ at: runStart, removed: b - a }); s = b; }
      }
      runStart = null;
    }
  }
  pieces2.push({ start: s, end: p.end });
}
pieces.length = 0; pieces.push(...pieces2);
// never past the end of the recording (transcribers sometimes time the last word beyond it)
const srcEnd = S.length / 16000;
for (const p of pieces) p.end = Math.min(p.end, srcEnd - 0.02);
// merge slivers
const kept = [];
for (const p of pieces) {
  const last = kept[kept.length - 1];
  if (last && p.start - last.end < MIN_CUT) last.end = p.end;
  else kept.push({ ...p });
}
for (let k = kept.length - 1; k >= 0; k--) if (kept[k].end - kept[k].start < MIN_KEEP && kept.length > 1) kept.splice(k, 1);
if (!kept.length) die("nothing is left to keep");
// a drop too short to cut cleanly (a single short word between two kept ones) was merged back into the sound above: it
// stays in the captions too, so what is heard and what is read never differ, and the table says so
const restored = [];
words.forEach((w, k) => {
  if (keepWord[k]) return;
  const left = kept.reduce((a, p) => a + Math.max(0, Math.min(w.end, p.end) - Math.max(w.start, p.start)), 0);
  if (left > 0.4 * (w.end - w.start)) { keepWord[k] = true; restored.push(`"${w.text}" (${reason[k] || "drop"})`); reason[k] = null; }
});

// a kept word belongs to the piece that holds most of its sound, one rule for the captions and for the table. (Placing a
// word by its start time lost words whose start fell inside a shortened pause: heard, but with no caption.)
const home = words.map((w, k) => {
  if (!keepWord[k]) return null;
  let p = null, most = 0;
  for (const q of kept) { const o = Math.min(w.end, q.end) - Math.max(w.start, q.start); if (o > most) { most = o; p = q; } }
  return p;
});
const lost = words.filter((w, k) => keepWord[k] && !home[k]);
if (lost.length) die(`these kept words fell out of the sound: ${lost.map((w) => w.text).join(", ")}. Keep or drop a whole phrase around them (cut.json keep, drops).`);

// edges in speech (from the user's drops): report, the plan should be changed
const edgeProblems = [], joinsToHear = [];
// an edge on the boundary of two words said without a pause cuts no word, but the join can sound abrupt: listen to it
const runTogether = (t) => words.some((w, k) => k > 0 && Math.abs(w.start - t) <= SNAP + 0.01 && w.start - words[k - 1].end < 0.1 ||
  k + 1 < n && Math.abs(w.end - t) <= SNAP + 0.01 && words[k + 1].start - w.end < 0.1);
for (let k = 0; k < kept.length; k++) {
  for (const [t, what] of [[k > 0 ? kept[k].start : null, "starts"], [k < kept.length - 1 ? kept[k].end : null, "ends"]]) {
    if (t === null || !inSpeech(t)) continue;
    if (runTogether(t)) joinsToHear.push(t.toFixed(2));
    else edgeProblems.push(`a cut ${what} in speech at ${t.toFixed(2)} s`);
  }
}

// ---------- the keeps-and-cuts table ----------
const lines = [];
let cursor = 0;
const said = (p) => words.filter((w, k) => home[k] === p).map((w) => w.text).join(" ");
for (const p of kept) {
  if (p.start - cursor > 0.05) {
    const gone = words.filter((w, k) => !keepWord[k] && (w.start + w.end) / 2 >= cursor && (w.start + w.end) / 2 <= p.start);
    const why = [...new Set(gone.map((w) => reason[words.indexOf(w)] || "outside the part you kept"))].join(", ") || "pause shortened";
    lines.push(`  CUT  ${cursor.toFixed(2)}-${p.start.toFixed(2)} s (${(p.start - cursor).toFixed(2)} s) ${why}${gone.length ? `: "${gone.map((w) => w.text).join(" ").slice(0, 70)}"` : ""}`);
  }
  const text = said(p);
  lines.push(`KEEP   ${p.start.toFixed(2)}-${p.end.toFixed(2)} s "${text.slice(0, 60)}${text.length > 60 ? "..." : ""}"`);
  cursor = p.end;
}
const srcDur = readJSON(path.join(P, "project.json")).duration;
const newDur = kept.reduce((s, p) => s + p.end - p.start, 0);
lines.push(`old ${srcDur.toFixed(1)} s -> new ${newDur.toFixed(1)} s, ${kept.length - 1} joins`);
fs.writeFileSync(path.join(P, "cut_table.txt"), lines.join("\n") + "\n");

// ---------- one encode, 30 ms fades at every join ----------
const fade = 0.03;
const parts = [], labels = [];
kept.forEach((p, k) => {
  const d = p.end - p.start;
  parts.push(`[0:v]trim=start=${p.start.toFixed(3)}:end=${p.end.toFixed(3)},setpts=PTS-STARTPTS[v${k}]`);
  parts.push(`[0:a]atrim=start=${p.start.toFixed(3)}:end=${p.end.toFixed(3)},asetpts=PTS-STARTPTS${k ? `,afade=t=in:d=${fade}` : ""}${k < kept.length - 1 ? `,afade=t=out:st=${Math.max(0, d - fade).toFixed(3)}:d=${fade}` : ""}[a${k}]`);
  labels.push(`[v${k}][a${k}]`);
});
parts.push(`${labels.join("")}concat=n=${kept.length}:v=1:a=1[v][a]`);
run("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", path.join(P, "source.mp4"),
  "-filter_complex", parts.join(";"), "-map", "[v]", "-map", "[a]",
  "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-r", "30", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", path.join(P, "cut.mp4")]);

// re-time the kept words onto the cut's clock, with the user's spelling fixes
const fixes = Object.entries(plan.fixes || {}).map(([a, b]) => [norm(a), b]);
const cutWords = [];
const edl = [];
let t = 0;
for (const p of kept) { p.at = t; edl.push({ source_start: +p.start.toFixed(3), source_end: +p.end.toFixed(3), cut_start: +t.toFixed(3) }); t += p.end - p.start; }
const spoken = [];   // the kept words as they were heard, before spelling fixes: heard.mjs compares the finished cut with these
words.forEach((w, k) => {
  const p = home[k];
  if (!p) return;
  const start = +(Math.max(w.start, p.start) - p.start + p.at).toFixed(3), end = +(Math.min(w.end, p.end) - p.start + p.at).toFixed(3);
  const hit = fixes.find(([a]) => a === norm(w.text));
  const text = hit ? w.text.replace(/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u, (m, a, b, c) => a + hit[1] + c) : w.text;
  cutWords.push({ i: cutWords.length, text, start, end, source_i: k });
  spoken.push({ text: w.text, start, end });
});
// fixes of several words ("ninety percent": "90%") join those words into one, from the first start to the last end
for (const [from, to] of Object.entries(plan.fixes || {})) {
  const parts = from.trim().split(/\s+/).map(norm);
  if (parts.length < 2) continue;
  for (let k = 0; k + parts.length <= cutWords.length; k++) {
    if (!parts.every((x, m) => norm(cutWords[k + m].text) === x)) continue;
    const last = cutWords[k + parts.length - 1];
    const tail = last.text.match(/[^\p{L}\p{N}%]*$/u)[0];
    cutWords.splice(k, parts.length, { ...cutWords[k], text: to + tail, end: last.end });
  }
}
// a sentence starts with a capital, also when the words before it were cut away
cutWords.forEach((w, k) => { w.i = k; if ((k === 0 || /[.!?]["')\]]*$/.test(cutWords[k - 1].text)) && w.text === w.text.toLowerCase()) w.text = w.text.replace(/\p{L}/u, (c) => c.toUpperCase()); });
writeJSON(path.join(P, "cut_words.json"), cutWords);
writeJSON(path.join(P, "edl.json"), { pieces: edl, duration: +t.toFixed(3), spoken });
console.log(lines.join("\n"));
if (restored.length) console.log(`\nKEPT: ${restored.join(", ")} could not be cut cleanly (too short, or no pause around it), so it stays in the sound and in the captions. To lose it, drop a few words around it.`);
if (edgeProblems.length) console.log(`\nWARNING: ${edgeProblems.join("; ")}. A drop there would clip a word: widen or narrow that drop to whole words.`);
if (joinsToHear.length) console.log(`\nLISTEN: the joins at ${joinsToHear.join(", ")} s (in the recording's time) are between words said without a pause. No word is cut, but play cut.mp4 there: if a join sounds abrupt, drop a few words more or fewer so it falls in a pause.`);
const opens = voicedFrames(energy(path.join(P, "cut.mp4"))).v.indexOf(true) * 0.01;
if (opens < 0 || opens > 0.3) die(`cut.mp4 opens on ${opens < 0 ? "no speech at all" : `${opens.toFixed(2)} s without a word`} (line 4: start on the first word). The transcript starts earlier than the voice: add that first word to cut.json "drops", or listen and tell the user`);
console.log(`\nShow the user this table (also in cut_table.txt). First word at ${cutWords[0]?.start.toFixed(2)} s.`);
console.log(`Next: node heard.mjs ${process.argv[2]} (listens to the finished cut and says if a removed word is still heard or a kept one was lost).`);
