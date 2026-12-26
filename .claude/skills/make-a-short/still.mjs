// How long a graphic goes without anything NEW in it, measured on the finished picture. Only one thing counts: something is
// added, drawn, typed, filled, moved to another place, changed into something else or taken away, and it stays so. Everything
// else is stillness, whatever it is called: the picture is compared with every earlier one of the last seconds, allowing for
// the camera, and a spot that never stops changing counts for nothing.
// Copied from the old vertical-shorts skill (scripts/still.mjs); the color reading was added 2026-12-25 (her yes).
// render.mjs runs it at the stills step, on the drawn graphics, before any video is made. By hand: node still.mjs <video.mp4> <plan.json>
import "./scripts/ff.mjs"; import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
export const MAX_STILL = 1.5;      // seconds; her limit, 2026-12-25
const W = 120, H = 214, FPS = 5, B = 8, R = 7, SAME = 0.72, SHARE = 0.02;
const rowsOf = (place) => Math.floor(((place === "full" ? 1920 : 1056) / 1920) * H);   // the graphic itself; captions are a separate layer
const frameAt = (buf, i) => buf.subarray(i * W * H, (i + 1) * W * H);
function scaled(src, k) {   // the earlier picture as a camera that moved in or out would show it
  if (k === 1) return src;
  const o = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = Math.min(W - 1, Math.max(0, Math.round((x - W / 2) / k + W / 2))), v = Math.min(H - 1, Math.max(0, Math.round((y - H / 4) / k + H / 4)));
    o[y * W + x] = src[v * W + u];
  }
  return o;
}
// the share of the picture's blocks in b that are nowhere near their place in a
function lost(a, b, rows, busy, mark) {
  let n = 0, all = 0, id = -1;
  const N = B * B;
  for (let y = 0; y + B <= rows; y += B) for (let x = 0; x + B <= W; x += B) {
    all++; id++;
    if (busy && busy[id]) continue;
    let s = 0, q = 0;
    for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const v = b[(y + j) * W + x + i]; s += v; q += v * v; }
    const vb = q - s * s / N;
    if (vb / N < 60) continue;   // a plain area holds nothing to recognize
    let hit = false;
    for (let d = 0; d <= R && !hit; d++) for (let dy = -d; dy <= d && !hit; dy++) for (let dx = -d; dx <= d; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
      const yy = y + dy, xx = x + dx;
      if (yy < 0 || xx < 0 || yy + B > H || xx + B > W) continue;
      let sa = 0, qa = 0, c = 0;
      for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const u = a[(yy + j) * W + xx + i], v = b[(y + j) * W + x + i]; sa += u; qa += u * u; c += u * v; }
      const va = qa - sa * sa / N;
      if (va / N > 6 && (c - sa * s / N) / Math.sqrt(va * vb) > SAME) { hit = true; break; }
    }
    if (!hit) { n++; if (mark) mark[id] = 1; }
  }
  return n / Math.max(1, all);
}
const isNew = (a, b, rows, busy) => [1, 1.08, 0.93, 1.18, 0.85].every((k) => { const s = scaled(a, k); return lost(s, b, rows, busy) > SHARE || lost(b, s, rows, busy) > SHARE * 1.5; });
// The reading above goes by shapes in gray, so a row that turns red, a switch that turns on or a word being typed can pass it unseen.
// The second reading goes by color: the share of the graphic repainted in a second, after allowing for a camera that moved and for
// the light going up or down everywhere. Measured 2026-12-25: camera sway, drift, zoom and tilt repaint at most 0.09%; what her yes
// counts (a cross on a row, a switch, typing) repaints 0.3% and up. REPAINT sits between them.
export const REPAINT = 0.002, FAR = 20, REACH = 3;
function repainted(a, b, rows) {   // a, b: color frames
  const N = W * rows;
  const at = (k, dx, dy, x, y) => (Math.min(H - 1, Math.max(0, Math.round((y - H / 4) / k + H / 4 + dy))) * W + Math.min(W - 1, Math.max(0, Math.round((x - W / 2) / k + W / 2 + dx)))) * 3;
  const off = [0, 1, 2].map((c) => { const d = []; for (let i = 0; i < N; i += 7) d.push(b[i * 3 + c] - a[i * 3 + c]); return d.sort((p, q) => p - q)[d.length >> 1]; });
  const miss = (i, j) => Math.abs(b[i] - a[j] - off[0]) > FAR || Math.abs(b[i + 1] - a[j + 1] - off[1]) > FAR || Math.abs(b[i + 2] - a[j + 2] - off[2]) > FAR;
  let best = null;
  for (const k of [1, 1.04, 0.96, 1.08, 0.93, 1.18, 0.85]) for (let dy = -7; dy <= 7; dy++) for (let dx = -7; dx <= 7; dx++) {
    let n = 0; for (let y = 1; y < rows; y += 3) for (let x = 1; x < W; x += 3) if (miss((y * W + x) * 3, at(k, dx, dy, x, y))) n++;
    if (!best || n < best[0] || (n === best[0] && k === 1 && !dx && !dy)) best = [n, k, dx, dy];
  }
  const [, k, dx, dy] = best, was = new Uint8Array(N * 3);   // the earlier picture, laid over the later one
  for (let y = 0; y < rows; y++) for (let x = 0; x < W; x++) { const j = at(k, dx, dy, x, y); for (let c = 0; c < 3; c++) was[(y * W + x) * 3 + c] = a[j + c]; }
  // a spot is repainted when its color is outside all the colors around it in the other picture (a half-shifted edge is inside them), looked at both ways
  const outside = (p, o, q, sign) => {
    const x = p % W, y = (p - x) / W;
    for (let c = 0; c < 3; c++) {
      let lo = 255, hi = 0;
      for (let v = Math.max(0, y - REACH); v <= Math.min(rows - 1, y + REACH); v++) for (let u = Math.max(0, x - REACH); u <= Math.min(W - 1, x + REACH); u++) { const s = q[(v * W + u) * 3 + c]; if (s < lo) lo = s; if (s > hi) hi = s; }
      const s = o[p * 3 + c] - sign * off[c];
      if (s < lo - FAR || s > hi + FAR) return true;
    }
    return false;
  };
  const m = new Uint8Array(N);
  for (let p = 0; p < N; p++) if (outside(p, b, was, 1) || outside(p, was, b, -1)) m[p] = 1;
  // the rim is left out: it is where a moving camera brings things in
  let n = 0; for (let y = REACH; y < rows - REACH; y++) for (let x = REACH; x < W - REACH; x++) { if (!m[y * W + x]) continue; let c = 0; for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) c += m[(y + q) * W + x + p]; if (c >= 3) n++; }
  return n / N;
}
const LOOP = 3 * FPS;   // how far back a picture is looked for: one that was there before is not new

// for every graphic: its longest wait for something new [{ n, wait, at }]; null when the video could not be read
// { first }: the video starts at that picture (5 a second) of a longer one, so a graphic can be read on its own pictures
export function stillness(video, layout, { first = 0 } = {}) {
  const r = spawnSync("ffmpeg", ["-nostdin", "-v", "error", "-i", video, "-vf", `fps=${FPS},scale=${W}:${H}:flags=area`, "-f", "rawvideo", "-pix_fmt", "gray", "-"], { maxBuffer: 1 << 30 });
  const buf = r.stdout, got = buf ? Math.floor(buf.length / (W * H)) : 0, count = first + got;
  if (r.status !== 0 || !got) return null;
  const frame = (b, i) => frameAt(b, i - first);
  const rgb = spawnSync("ffmpeg", ["-nostdin", "-v", "error", "-i", video, "-vf", `fps=${FPS},scale=${W}:${H}:flags=area`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 30 }).stdout;
  const col = (i) => rgb.subarray((i - first) * W * H * 3, (i - first + 1) * W * H * 3);
  const by = new Map();
  for (const g of layout.graphics) if (g.place === "full" || g.place === "split") by.set(g.n, [...(by.get(g.n) || []), g]);
  return [...by].map(([n, parts]) => {
    let wait = 0, at = parts[0].t0, since = parts[0].t0;
    const seen = (t) => { if (t - since > wait) { wait = t - since; at = since; } };
    for (const p of parts.sort((x, y) => x.t0 - y.t0)) {   // a change of layout is a cut to another view, not something new: the wait runs on through it
      const f0 = Math.ceil((p.t0 + 0.05) * FPS), f1 = Math.min(count - 1, Math.floor((p.t1 - 0.05) * FPS)), rows = rowsOf(p.place);
      let base = f0, tint = f0;   // the last picture counted by shape, and by either reading
      const cells = Math.floor(rows / B) * Math.floor(W / B), change = [];   // which spots changed since the frame before
      for (let f = f0; f <= f1; f++) { const m = new Uint8Array(cells); if (f > f0) lost(frame(buf, f - 1), frame(buf, f), rows, null, m); change.push(m); }
      const busyAt = (f) => { const b = new Uint8Array(cells), a = Math.max(0, f - f0 - 5), z = Math.min(change.length - 1, f - f0 + 5); for (let c = 0; c < cells; c++) { let n = 0; for (let k = a; k <= z; k++) n += change[k][c]; b[c] = n >= 3 ? 1 : 0; } const w = Math.floor(W / B), o = b.slice(); for (let c = 0; c < cells; c++) if (o[c]) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = c % w + dx, k = c + dx + dy * w; if (x >= 0 && x < w && k >= 0 && k < cells) b[k] = 1; } return b; };
      for (let f = f0 + 1; f <= f1; f++) {
        const paint = (g, k) => repainted(col(g), col(k), rows) > REPAINT, from = Math.max(tint, f - FPS);
        const later = [0, 2, 4].map((k) => f + k).filter((k) => k <= f1);   // it has to last: what goes back was never new
        const fresh = (start, differs) => {   // and it was not there a moment ago either (a loop)
          for (let k = Math.max(f0, start - LOOP); k < start; k++) if (!differs(k, f)) return false;
          return true;
        };
        let shape = isNew(frame(buf, base), frame(buf, f), rows);
        if (shape) { const busy = busyAt(f); shape = later.every((k) => isNew(frame(buf, base), frame(buf, k), rows, busy)) && fresh(base, (j, k) => isNew(frame(buf, j), frame(buf, k), rows, busy)); }
        // what the shape reading turns down (a thing still moving, a new color) may still be there in color
        if (!shape && !(paint(from, f) && later.every((k) => paint(from, k)) && fresh(tint, paint))) continue;
        seen(f / FPS); since = f / FPS; tint = f; if (shape) base = f;
      }
      seen(p.t1);
    }
    return { n, wait: +wait.toFixed(1), at: +at.toFixed(1) };
  });
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const [video, planFile] = process.argv.slice(2);
  if (!video || !planFile) { console.error("usage: node still.mjs <video.mp4> <plan.json>"); process.exit(2); }
  const segs = JSON.parse(fs.readFileSync(planFile, "utf8")).segments, start = segs[0].from;
  const m = stillness(video, { graphics: segs.map((s, i) => ({ n: i + 1, place: s.layout, t0: s.from - start, t1: s.to - start })) });
  if (!m) { console.error("could not read the video"); process.exit(2); }
  for (const g of m) console.log(`graphic ${g.n} (${segs[g.n - 1].page}): longest wait for something new ${g.wait} s, from ${g.at} s${g.wait > MAX_STILL + 0.15 ? "   TOO STILL" : ""}`);
  process.exit(m.some((g) => g.wait > MAX_STILL + 0.15) ? 1 : 0);
}
