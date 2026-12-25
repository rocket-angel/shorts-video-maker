// Finds stumbles to cut: a word or phrase said twice in a row, a restarted line, and a whole sentence said again (a retake).
// It suggests dropping the FIRST copy and keeping the last, cleanest take. It reads the transcript, so a repeat the
// transcriber tidied away can be missed: always look at the suggestions with the transcript, and listen where unsure.
// Usage: node repeats.mjs <project> [--words words.json]
import path from "node:path";
import { project, arg, readJSON, clean } from "./lib.mjs";

const P = project(process.argv[2]);
const words = readJSON(path.join(P, arg("words", "words.json")));
const t = words.map((w) => clean(w.text));
const ends = words.map((w) => /[.!?]$/.test(w.text));
const keepDoubles = new Set(["very", "really", "no", "yeah", "ha", "bye", "so"]);
const found = [];

// doubled word or phrase (1 to 4 words), possibly with up to 2 filler words between, within 1.5 s
for (let n = 4; n >= 1; n--) {
  for (let i = 0; i + n < t.length; i++) {
    for (let gap = 0; gap <= 2; gap++) {
      const j = i + n + gap;
      if (j + n > t.length) break;
      const a = t.slice(i, i + n).join(" "), b = t.slice(j, j + n).join(" ");
      if (!a || a !== b) continue;
      if (n === 1 && keepDoubles.has(a)) continue;
      if (ends.slice(i, j).some(Boolean)) continue;
      if (/[,;:]$/.test(words[j - 1].text)) continue;   // a comma between means two different uses
      if (words[j].start - words[i + n - 1].end > 1.5) continue;
      if (found.some((f) => f.from <= i && f.to >= j - 1)) continue;
      found.push({ kind: gap ? "restart" : "repeat", from: i, to: j - 1, said: words.slice(i, j + n).map((w) => w.text).join(" ") });
    }
  }
}

// retake: a sentence of 5+ words that is said again (one word may differ) within 20 s
const sentences = [];
let s0 = 0;
words.forEach((w, i) => { if (ends[i] || i === words.length - 1) { sentences.push([s0, i]); s0 = i + 1; } });
for (let a = 0; a < sentences.length; a++) {
  for (let b = a + 1; b < sentences.length; b++) {
    const [a0, a1] = sentences[a], [b0, b1] = sentences[b];
    if (words[b0].start - words[a1].end > 20) break;
    const A = t.slice(a0, a1 + 1), B = t.slice(b0, b1 + 1);
    if (A.length < 5 || Math.abs(A.length - B.length) > 1) continue;
    const same = A.filter((x, k) => B[k] === x).length;
    if (same >= Math.min(A.length, B.length) - 1) {
      found.push({ kind: "retake", from: a0, to: b0 - 1, said: words.slice(a0, a1 + 1).map((w) => w.text).join(" ") });
    }
  }
}

found.sort((x, y) => x.from - y.from);
if (!found.length) console.log("No repeats, restarts or retakes found in the transcript.");
for (const f of found) {
  console.log(`${f.kind.padEnd(8)} drop words #${f.from}-#${f.to} (${words[f.from].start.toFixed(2)}-${words[f.to].end.toFixed(2)} s): "${f.said}"`);
}
console.log(`\n${found.length} found. To cut one, add [from, to] word numbers to "drops" in cut.json.`);
