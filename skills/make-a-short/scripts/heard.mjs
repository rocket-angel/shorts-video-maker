// Step 3b: listens to the finished cut. The cut is made from word times, and those can be a little off: a removed word can
// still be heard, or a kept one can be clipped, and cut_words.json cannot show it because it is the plan, not the sound.
// So cut.mp4 is transcribed again and compared, word by word, with what should be left.
// Writes heard.json (check.mjs reads it). Exit 1 when a removed word is still heard or a kept word is gone at a join.
// Usage: node heard.mjs <project>
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { run, project, readJSON, writeJSON, exists, die, fmt } from "./lib.mjs";

const P = project(process.argv[2]);
for (const f of ["cut.mp4", "edl.json"]) if (!exists(path.join(P, f))) die(`${f} is missing: run cut.mjs first`);
const edl = readJSON(path.join(P, "edl.json"));
if (!Array.isArray(edl.spoken)) die("this cut was made by an older version of the skill: run cut.mjs again");
run(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), "transcribe.mjs"), P, "--source", "cut.mp4", "--out", "heard_words.json"], { quiet: true });
const norm = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const A = edl.spoken.map((w) => ({ ...w, n: norm(w.text) })).filter((w) => w.n), B = readJSON(path.join(P, "heard_words.json")).map((w) => ({ ...w, n: norm(w.text) })).filter((w) => w.n);
const joins = edl.pieces.slice(1).map((p) => p.cut_start);
const FILL = new Set(["um", "uh", "erm", "er", "ah", "hmm", "mm", "uhm", "umm", "uhh"]);

// line the two word lists up (fewest words added or missing), then look at each stretch where they differ
const n = A.length, m = B.length;
const cost = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
for (let i = n; i >= 0; i--) for (let j = m; j >= 0; j--) {
  if (i === n && j === m) continue;
  let c = Infinity;
  if (i < n && j < m && A[i].n === B[j].n) c = cost[i + 1][j + 1];
  if (i < n) c = Math.min(c, 1 + cost[i + 1][j]);
  if (j < m) c = Math.min(c, 1 + cost[i][j + 1]);
  cost[i][j] = c;
}
const spans = [];
{
  let i = 0, j = 0, cur = null;
  while (i < n || j < m) {
    if (i < n && j < m && A[i].n === B[j].n && cost[i][j] === cost[i + 1][j + 1]) { cur = null; i++; j++; continue; }
    if (!cur) spans.push(cur = { want: [], got: [] });
    if (i < n && cost[i][j] === 1 + cost[i + 1][j]) cur.want.push(A[i++]); else cur.got.push(B[j++]);
  }
}
// two spellings of one thing ("super base" and "superbase", "ninety" and "90") are not a difference in the sound
const close = (a, b) => {
  if (a === b) return true;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - d[a.length][b.length] / Math.max(a.length, b.length, 1) >= 0.5;
};
const problems = [], notes = [], spelled = [];
for (const s of spans) {
  const want = s.want.map((w) => w.n).join(""), got = s.got.map((w) => w.n).join("");
  if (want && got && (close(want, got) || (/\d/.test(got + want) && s.want.length && s.got.length))) { if (s.want.length !== s.got.length) spelled.push(`"${s.want.map((w) => w.text).join(" ")}" heard as "${s.got.map((w) => w.text).join(" ")}"`); continue; }
  const all = [...s.want, ...s.got], t = Math.min(...all.map((w) => w.start)), end = Math.max(...all.map((w) => w.end));
  const atJoin = joins.some((x) => x > t - 0.45 && x < end + 0.45);
  const q = (l) => l.map((w) => w.text).join(" ");
  const line = s.got.length && !s.want.length ? `still heard: "${q(s.got)}"` : s.want.length && !s.got.length ? `not heard: "${q(s.want)}"` : `heard "${q(s.got)}" where "${q(s.want)}" should be`;
  const filler = s.got.length && !s.want.length && s.got.every((w) => FILL.has(w.n));
  // a short word the transcriber leaves out ("a", "the") is usually its own slip: a note, not a problem
  const small = !s.got.length && want.length <= 3;
  (atJoin && !small || filler ? problems : notes).push({ at: +t.toFixed(2), join: atJoin, text: line });
}
const st = fs.statSync(path.join(P, "cut.mp4"));
writeJSON(path.join(P, "heard.json"), { cut_size: st.size, words_expected: n, words_heard: m, problems, notes });
for (const x of problems) console.log(`FIX   ${fmt(x.at)} in cut.mp4: ${x.text}`);
for (const x of notes) console.log(`note  ${fmt(x.at)} in cut.mp4: ${x.text} (${x.join ? "a short word" : "not at a join"}: probably only heard differently)`);
if (problems.length) {
  console.log(`\n${problems.length} to fix. A removed word that is still heard: drop one more word beside it, up to the next pause, or take it out of "drops" so it stays and gets its caption. A kept word that is gone: drop less beside it. Then run cut.mjs and heard.mjs again.`);
  process.exit(1);
}
console.log(`The cut sounds as planned: ${m} words heard, ${n} expected, nothing removed is still heard at a join${spelled.length ? ` (the counts differ only by spelling: ${spelled.join(", ")})` : ""}.`);
