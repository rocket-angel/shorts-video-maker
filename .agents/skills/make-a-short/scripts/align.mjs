// Lines the free transcript's word times up with the sound itself, so a cut never clips a word.
// Why: Whisper stretches words over pauses and its times drift (0.3 to 0.5 s on real recordings), more than the
// cutter's safety margins (120 ms beside each word, 80 ms of edge movement). The sound does not drift: a word cannot
// end in silence, and speech in a "pause" between two words belongs to one of them.
// What it does, from the sound energy every 10 ms (no internet, no cost):
//   1. a word that runs over a silence of 0.2 s or more is split there: it keeps the side where it is spoken;
//   2. a word's start or end lying in silence moves to the nearest sound inside the word;
//   3. sound inside the gap between two words joins the nearer word (the end of the one before or the start of the next);
//   4. the first word may start earlier, and the last end later, over sound right beside them.
// Used by transcribe.mjs on every transcript (the transcriber's own times are kept in <name>.raw.json).
// Usage on its own: node align.mjs <project> [words.json] [--source source.mp4]
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HOP = 0.01;                    // one energy frame every 10 ms (20 ms window)
const MIN_SILENCE = 0.2;             // a silence this long inside a word splits it
const MIN_SOUND = 0.04;              // shorter blips are noise, not speech
const MIN_WORD = 0.08;               // no word shorter than this after moving its edges
const REACH = 0.6;                   // how far beyond the first or last word sound may still belong to it

export function energy(file) {
  const pcm = spawnSync("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-i", file, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], { maxBuffer: 1 << 30 });
  if (pcm.status !== 0) throw new Error(`could not read the sound of ${file}`);
  const S = new Int16Array(pcm.stdout.buffer, pcm.stdout.byteOffset, Math.floor(pcm.stdout.length / 2));
  const db = [];
  for (let i = 0; i + 320 <= S.length; i += 160) {
    let e = 0;
    for (let j = i; j < i + 320; j++) e += S[j] * S[j];
    db.push(10 * Math.log10(e / 320 / (32768 * 32768) + 1e-10));
  }
  return db;
}

// speech or not, per frame: the threshold sits between the room's noise and the speech level, so it adapts to
// quiet and noisy rooms alike (a fixed level does not)
export function voicedFrames(db) {
  const sorted = [...db].sort((a, b) => a - b);
  const noise = sorted[Math.floor(sorted.length * 0.1)], speech = sorted[Math.floor(sorted.length * 0.9)];
  const thr = Math.max(noise + 6, speech - Math.min(30, (speech - noise) * 0.55));
  const v = db.map((d) => d > thr);
  // close gaps under 60 ms (between syllables), then drop blips under MIN_SOUND
  const fill = (val, maxLen) => {
    for (let i = 0; i < v.length;) {
      if (v[i] === val) { i++; continue; }
      let j = i; while (j < v.length && v[j] !== val) j++;
      if (i > 0 && j < v.length && (j - i) * HOP < maxLen) for (let k = i; k < j; k++) v[k] = val;
      i = j;
    }
  };
  fill(true, 0.06);
  for (let i = 0; i < v.length;) {
    if (!v[i]) { i++; continue; }
    let j = i; while (j < v.length && v[j]) j++;
    if ((j - i) * HOP < MIN_SOUND) for (let k = i; k < j; k++) v[k] = false;
    i = j;
  }
  return { v, thr, noise, speech };
}

export function alignWords(words, db) {
  const { v } = voicedFrames(db);
  const F = (t) => Math.max(0, Math.min(v.length - 1, Math.round(t / HOP)));
  const T = (f) => +(f * HOP).toFixed(3);
  const runs = (a, b, val) => { // [startFrame, endFrame) runs of val between times a and b
    const out = []; let s = null;
    for (let f = F(a); f <= F(b); f++) {
      if (v[f] === val) { if (s === null) s = f; } else if (s !== null) { out.push([s, f]); s = null; }
    }
    if (s !== null) out.push([s, F(b) + 1]);
    return out;
  };
  const w = words.map((x) => ({ ...x }));

  for (let k = 0; k < w.length; k++) {
    const x = w[k];
    // 1. split a word over a long silence: keep the side with more sound
    const sil = runs(x.start, x.end, false).filter(([s, e]) => (e - s) * HOP >= MIN_SILENCE && s > F(x.start) && e < F(x.end));
    if (sil.length) {
      let best = null;
      const cuts = [F(x.start), ...sil.flat(), F(x.end)];
      for (let k = 0; k < cuts.length; k += 2) {
        const [a, b] = [cuts[k], cuts[k + 1]];
        let n = 0; for (let f = a; f < b; f++) if (v[f]) n++;
        if (!best || n > best.n) best = { a, b, n };
      }
      x.start = T(best.a); x.end = T(best.b);
    }
    // 2. edges in silence move inward to the nearest sound inside the word
    let a = F(x.start), b = F(x.end);
    if (!v[a]) { let f = a; while (f < b && !v[f]) f++; if (f < b) a = f; }
    if (!v[b]) { let f = b; while (f > a && !v[f]) f--; if (f > a) b = f + 1; }
    let voiced = 0; for (let f = a; f < b; f++) if (v[f]) voiced++;
    if (voiced * HOP >= MIN_WORD) { if ((b - a) * HOP >= MIN_WORD) { x.start = T(a); x.end = T(b); } continue; }
    // a word with (almost) no sound of its own was placed in a pause: it is really the end of the sound before it or the
    // start of the sound after it (within REACH). It takes its share of that sound, split from the neighbouring word at
    // the deepest dip in loudness, which is where one word ends and the next begins inside run-together speech.
    let back = a; while (back > F(x.start - REACH) && !v[back]) back--;
    let fwd = b; while (fwd < F(x.end + REACH) && !v[fwd]) fwd++;
    const hasBack = v[back] && k > 0, hasFwd = v[fwd] && k + 1 < w.length;
    const dip = (lo, hi) => { let m = -1, md = Infinity; for (let f = lo; f <= hi; f++) if (db[f] < md) { md = db[f]; m = f; } return m; };
    const minF = Math.round(MIN_WORD / HOP);
    if (hasBack && (!hasFwd || a - back <= fwd - b)) {
      const p = w[k - 1], lo = F(p.start) + minF, hi = back - minF;
      const cut = hi > lo ? dip(lo, hi) : back + 1 - minF;
      x.start = T(cut); x.end = T(back + 1); if (p.end > x.start) p.end = x.start;
    } else if (hasFwd) {
      const q = w[k + 1], lo = fwd + minF, hi = F(q.end) - minF;
      const cut = hi > lo ? dip(lo, hi) : fwd + minF;
      x.start = T(fwd); x.end = T(cut); if (q.start < x.end) q.start = x.end;
    }
  }
  // 2b. a word that begins with the tail of the word before it (a short sound, then a short silence, then the word
  //     itself) starts after that silence, and the tail goes back to the word before; the same at a word's end
  const TAIL = 0.16, GAP = 0.06;
  const joined = (a, b) => b - a < 0.04 || (b - a < 0.4 && !runs(a, b, false).some(([s, e]) => (e - s) * HOP >= GAP));
  for (let k = 0; k < w.length; k++) {
    const x = w[k];
    const sil = runs(x.start, x.end, false).filter(([s, e]) => (e - s) * HOP >= GAP && s > F(x.start) && e < F(x.end));
    if (!sil.length) continue;
    const [s0, e0] = sil[0], [s1, e1] = sil[sil.length - 1];
    if (k > 0 && (s0 - F(x.start)) * HOP <= TAIL && joined(w[k - 1].end, x.start) && (F(x.end) - e0) * HOP >= MIN_WORD) {
      w[k - 1].end = T(s0); x.start = T(e0);
    }
    if (k + 1 < w.length && (F(x.end) - e1) * HOP <= TAIL && joined(x.end, w[k + 1].start) && (s1 - F(x.start)) * HOP >= MIN_WORD) {
      w[k + 1].start = T(e1); x.end = T(s1);
    }
  }
  // 3. sound in a gap between two words joins the nearer one
  for (let k = 0; k + 1 < w.length; k++) {
    const p = w[k], q = w[k + 1];
    if (q.start <= p.end) continue;
    for (const [s, e] of runs(p.end, q.start, true)) {
      const ts = T(s), te = T(e);
      if (ts - p.end <= q.start - te) p.end = Math.max(p.end, Math.min(te, q.start));
      else q.start = Math.min(q.start, Math.max(ts, p.end));
    }
  }
  // 4. the first and last word reach over sound right beside them
  if (w.length) {
    const f0 = w[0], fl = w[w.length - 1];
    let f = F(f0.start); const lo = F(f0.start - REACH);
    while (f > lo && v[f - 1]) f--;
    f0.start = T(f);
    f = F(fl.end); const hi = Math.min(v.length - 1, F(fl.end + REACH));
    while (f < hi && v[f + 1]) f++;
    fl.end = T(f + 1);
  }
  for (let k = 1; k < w.length; k++) if (w[k].start < w[k - 1].end) w[k - 1].end = w[k].start;
  for (const x of w) { x.start = +x.start.toFixed(3); x.end = +Math.max(x.end, x.start + 0.02).toFixed(3); }
  return w;
}

// run on its own
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const fs = await import("node:fs");
  const P = path.resolve(process.argv[2] || ".");
  const name = process.argv[3] && !process.argv[3].startsWith("--") ? process.argv[3] : "words.json";
  const si = process.argv.indexOf("--source");
  const src = path.join(P, si > 0 ? process.argv[si + 1] : "source.mp4");
  const words = JSON.parse(fs.readFileSync(path.join(P, name), "utf8"));
  const out = alignWords(words, energy(src));
  let moved = 0; out.forEach((x, i) => { if (Math.abs(x.start - words[i].start) > 0.05 || Math.abs(x.end - words[i].end) > 0.05) moved++; });
  fs.writeFileSync(path.join(P, name), JSON.stringify(out, null, 2));
  console.log(`aligned ${out.length} words to the sound (${moved} moved by more than 50 ms). Saved ${name}.`);
}
