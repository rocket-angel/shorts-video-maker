// Step 2: the words and when each is said, made on this computer for free.
// The speech model is Parakeet (free, on this computer, through HyperFrames): its word times are close to the sound and it
// hears filler sounds (um, uh) that Whisper leaves out, so the cut can remove them. It is downloaded once (about 640 MB);
// if it cannot be installed, Whisper is used. Either way every word is then lined up with the sound itself (align.mjs),
// so a cut between two words never clips one. The transcriber's own times are kept in <out>.raw.json.
// Writes words.json ([{i, text, start, end}]) and transcript.txt: the words in numbered lines, read to plan the Short.
// Usage: node transcribe.mjs <project> [--source cut.mp4 --out cut_words.json] [--engine parakeet|whisper] [--model small.en]
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { run, project, arg, readJSON, writeJSON, HF, fmt, die } from "./lib.mjs";
import { alignWords, energy } from "./align.mjs";

const P = project(process.argv[2]);
const source = arg("source", "source.mp4");
const outName = arg("out", "words.json");
const model = arg("model", "small.en");
let engine = arg("engine", "parakeet");
const tx = path.join(P, ".transcribe");
fs.mkdirSync(tx, { recursive: true });

// Parakeet: installed once (about 640 MB, a few minutes). If the download breaks off (a dropped connection), it is
// tried again: every finished file is kept, so a second try only fetches the rest. HYPERFRAMES_RENDER_DETACHED tells
// HyperFrames not to cancel when the window that started it closes (an assistant's commands have no window of their own).
function parakeetReady() {
  const list = run("npx", ["--yes", HF, "models", "list", "--json"], { allowFail: true, quiet: true });
  try { return JSON.parse(list.out.trim().split("\n").pop()).models.some((m) => m.engine === "parakeet" && m.installed); }
  catch { return false; }
}
function installParakeet() {
  console.log("Installing the Parakeet speech model (free, once, about 640 MB: a few minutes)...");
  const env = { ...process.env, HYPERFRAMES_RENDER_DETACHED: "1" };
  const opts = { encoding: "utf8", env, maxBuffer: 1 << 26, shell: process.platform === "win32" };
  for (let attempt = 1; attempt <= 4; attempt++) {
    const r = spawnSync("npx", ["--yes", HF, "models", "install", "parakeet", "--json"], opts);
    if (r.status === 0 && parakeetReady()) return true;
    console.log(`  the download broke off (try ${attempt} of 4); finished files are kept, trying again...`);
  }
  return parakeetReady();
}
if (engine === "parakeet" && !parakeetReady() && !installParakeet()) {
  console.log("Parakeet could not be installed here: using Whisper. Its word times drift more and it leaves out um and uh,");
  console.log("so read the transcript for filler sounds the cut cannot see, and drop them in cut.json.");
  engine = "whisper";
}

const hfArgs = ["--yes", HF, "transcribe", path.join(P, source), "--dir", tx, "--engine", engine, "--json"];
if (engine === "whisper") hfArgs.push("--model", model);
const r = run("npx", hfArgs, { quiet: true });
let info;
try { info = JSON.parse(r.out.trim().split("\n").pop()); } catch { die(`transcription gave no result:\n${r.err.slice(-800)}`); }
const raw = readJSON(info.transcriptPath);
const heard = raw.filter((w) => String(w.text).trim()).map((w, i) => ({ i, text: String(w.text).trim(), start: w.start, end: w.end }));
if (!heard.length) die("no words were heard: is the sound on, and is it speech?");
writeJSON(path.join(P, outName.replace(/\.json$/, ".raw.json")), heard);
const words = alignWords(heard, energy(path.join(P, source)));
writeJSON(path.join(P, outName), words);

// numbered transcript: a new line at a pause over 0.6 s or after 14 words, each line starting with its first word number
const lines = [];
let cur = [];
for (const w of words) {
  const prev = cur[cur.length - 1];
  if (cur.length && (w.start - prev.end > 0.6 || cur.length >= 14)) { lines.push(cur); cur = []; }
  cur.push(w);
}
if (cur.length) lines.push(cur);
const txt = lines.map((l) => `#${l[0].i} [${fmt(l[0].start)}] ${l.map((w) => w.text).join(" ")}`).join("\n");
if (outName === "words.json") fs.writeFileSync(path.join(P, "transcript.txt"), txt + "\n");
console.log(txt);
console.log(`\n${words.length} words, ${words[words.length - 1].end.toFixed(1)} s, heard by ${info.engine || engine}, lined up with the sound. Saved ${outName}.`);
