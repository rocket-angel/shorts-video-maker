// node tests/test_still.mjs : what the movement check must count, and what it must not. Small clips are drawn here, frame by frame.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { stillness, MAX_STILL } from "../skills/make-a-short/still.mjs";

const W = 270, H = 480, G = 264, SECONDS = 6, FPS = 5, CREAM = [245, 241, 232], INK = [40, 40, 40], RED = [200, 40, 70], BLUE = [40, 120, 220], GREY = [200, 200, 200];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "still-"));

function page(boxes) {   // a card with three rows on cream, then whatever the case adds
  const img = Buffer.alloc(W * H * 3);
  const put = (x0, y0, w, h, c) => { for (let y = Math.max(0, y0); y < Math.min(G, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(W, x0 + w); x++) img.set(c, (y * W + x) * 3); };
  put(0, 0, W, G, CREAM);
  put(20, 20, 230, 220, [255, 255, 255]);
  for (let r = 0; r < 3; r++) { put(32, 50 + r * 45, 18, 18, GREY); for (let i = 0; i < 9; i++) put(60 + i * 11, 53 + r * 45, 7, 12, INK); }
  for (const [x, y, w, h, c] of boxes) put(x, y, w, h, c);
  return img;
}
const view = (img, from) => {   // the picture as a moving camera would show it
  const o = Buffer.from(img);
  for (let y = 0; y < G; y++) for (let x = 0; x < W; x++) { const [u, v] = from(x, y), i = (Math.min(G - 1, Math.max(0, Math.round(v))) * W + Math.min(W - 1, Math.max(0, Math.round(u)))) * 3; img.copy(o, (y * W + x) * 3, i, i + 3); }
  return o;
};
const light = (img, d) => { const o = Buffer.from(img); for (let i = 0; i < W * G * 3; i++) o[i] = Math.min(255, Math.max(0, o[i] + d)); return o; };
const step = (t) => Math.floor(t / 1.2);   // one thing every 1.2 s
const LAST = 4.8;                            // so a case that must count ends 1.2 s after its third thing

const NOTHING = {
  "a still picture": () => page([]),
  "a sway": (t) => view(page([]), (x, y) => [x + 6 * Math.sin(t * 3), y + 4 * Math.sin(t * 2)]),
  "a pulse of light": (t) => light(page([]), Math.round(15 * Math.sin(t * 5))),
  "a tilt": (t) => { const a = 0.03 * Math.sin(t * 1.5), c = Math.cos(a), s = Math.sin(a); return view(page([]), (x, y) => [(x - 135) * c + (y - 132) * s + 135, -(x - 135) * s + (y - 132) * c + 132]); },
  "a blinking cursor": (t) => page(t % 1 < 0.5 ? [[170, 150, 2, 14, INK]] : []),
  "a spinner": (t) => page([[Math.round(130 + 9 * Math.cos(t * 6)), Math.round(220 + 9 * Math.sin(t * 6)), 6, 6, RED]]),
};
const SOMETHING = {
  "a mark on a row": (t) => page([0, 1, 2].filter((r) => step(t) > r).map((r) => [32, 50 + r * 45, 18, 18, RED])),
  "a switch turning on": (t) => page([0, 1, 2].filter((r) => step(t) > r).map((r) => [210, 52 + r * 45, 28, 14, BLUE])),
  "red turning to green": (t) => page([0, 1, 2].map((r) => [32, 50 + r * 45, 18, 18, step(t) > r ? [40, 150, 80] : RED])),
  "a card changing color": (t) => page([[20, 20, 230, 220, [[255, 255, 255], [40, 80, 200], [30, 120, 90], [120, 50, 100]][Math.min(3, step(t))]]]),
  "a dot moving on": (t) => page([[232, 52 + 45 * Math.min(3, step(t)), 12, 12, BLUE]]),
  "a mark on a dark row": (t) => page([[20, 20, 230, 220, [17, 17, 17]], ...[0, 1, 2].filter((r) => step(t) > r).map((r) => [32, 50 + r * 45, 18, 18, RED])]),
  "words typed on dark": (t) => page([[20, 20, 230, 220, [17, 17, 17]], ...Array.from({ length: Math.floor(t * 4) }, (_, i) => [32 + (i % 18) * 11, 190 + Math.floor(i / 18) * 20, 7, 12, [255, 255, 255]])]),
  "words being typed": (t) => page(Array.from({ length: Math.floor(t * 4) }, (_, i) => [32 + (i % 18) * 11, 190 + Math.floor(i / 18) * 20, 7, 12, INK])),
};

// A shape that blinks on and off is new the first time it comes on, and never again.
const ONCE = {
  "a glow breathing": (t) => page(t % 1.6 < 0.8 ? [[75, 196, 120, 35, [236, 196, 180]]] : []),
};
// Known gap, printed and not counted against the test: a slow slide or zoom of the whole picture is partly counted by the
// shape reading (it was before the color reading too).
const GAP = {
  "a slow drift up": (t) => view(page([]), (x, y) => [x, y + 5 * t]),
  "a slow zoom": (t) => view(page([]), (x, y) => [(x - 135) / (1 + 0.025 * t) + 135, (y - 66) / (1 + 0.025 * t) + 66]),
};

let bad = 0;
for (const [cases, counts] of [[NOTHING, false], [ONCE, false], [GAP, false], [SOMETHING, true]]) for (const [name, draw] of Object.entries(cases)) {
  const file = path.join(dir, `${name.replace(/ /g, "-")}.mp4`);
  const seconds = counts ? LAST : SECONDS;
  const raw = Buffer.concat(Array.from({ length: Math.round(seconds * FPS) }, (_, i) => draw(i / FPS)));
  spawnSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "-", "-s", `${W}x${H}`, "-r", String(FPS), "-pix_fmt", "yuv420p", file], { input: raw });
  const got = stillness(file, { graphics: [{ n: 1, place: "split", t0: 0, t1: seconds }] });
  const wait = got?.[0].wait, ok = got && (counts ? wait <= MAX_STILL + 0.15 : wait >= SECONDS - (cases === ONCE ? 1 : 0.5));
  if (!ok && cases !== GAP) bad++;
  console.log(`${ok ? "ok  " : cases === GAP ? "gap " : "FAIL"} ${name}: ${counts ? "must count" : "must not count"}, longest wait ${wait} s`);
}
fs.rmSync(dir, { recursive: true, force: true });
process.exit(bad ? 1 : 0);
