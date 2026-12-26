// Shared helpers for the shorts scripts. Node built-ins only, plus ffmpeg/ffprobe and npx on the PATH.
import "./ff.mjs"; import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const HF = "hyperframes@0.10.18"; // pinned so every user renders with the same engine
export const W = 1080, H = 1920;          // the finished vertical frame

export function die(msg) {
  console.error(`STOP: ${msg}`);
  process.exit(1);
}

export const winQuote = (a) => (/[\s&()^;,]/.test(String(a)) ? `"${String(a).replace(/"/g, '\\"')}"` : String(a));

export function run(cmd, args, { quiet = false, allowFail = false } = {}) {
  // on Windows npx only starts through the shell, which splits a path at its spaces ("C:\\Users\\Jane Doe"): quote those
  const viaShell = process.platform === "win32" && /^(npm|npx)(\.cmd)?$/.test(cmd);
  const r = spawnSync(cmd, viaShell ? args.map(winQuote) : args, { encoding: "utf8", maxBuffer: 1 << 28, shell: viaShell });
  if (r.error) {
    if (allowFail) return { ok: false, out: "", err: String(r.error) };
    die(`could not start ${cmd}: ${r.error.message}`);
  }
  if (r.status !== 0 && !allowFail) {
    die(`${cmd} ${args.slice(0, 6).join(" ")} ... failed:\n${(r.stderr || r.stdout || "").slice(-1500)}`);
  }
  if (!quiet && r.stdout) process.stdout.write("");
  return { ok: r.status === 0, out: r.stdout || "", err: r.stderr || "" };
}

export function probe(file) {
  const r = run("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file]);
  const j = JSON.parse(r.out);
  const v = j.streams.find((s) => s.codec_type === "video");
  const a = j.streams.find((s) => s.codec_type === "audio");
  if (!v) die(`${file} has no video`);
  let rotation = 0;
  for (const sd of v.side_data_list || []) if (sd.rotation !== undefined) rotation = Number(sd.rotation);
  if (v.tags && v.tags.rotate) rotation = Number(v.tags.rotate);
  const [n, d] = (v.avg_frame_rate || "30/1").split("/").map(Number);
  const [rn, rd] = (v.r_frame_rate || "30/1").split("/").map(Number);
  const swap = Math.abs(rotation) % 180 === 90;
  return {
    duration: Number(j.format.duration),
    width: swap ? v.height : v.width,
    height: swap ? v.width : v.height,
    fps: d ? n / d : 30,
    variableFps: d && rd ? Math.abs(n / d - rn / rd) > 0.5 : false,
    rotation,
    hdr: ["smpte2084", "arib-std-b67"].includes(v.color_transfer),
    hasAudio: !!a,
  };
}

export const readJSON = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
export const writeJSON = (p, o) => fs.writeFileSync(p, JSON.stringify(o, null, 2));
export const exists = (p) => fs.existsSync(p);

export function project(dir) {
  if (!dir) die("give the project folder as the first argument");
  const p = path.resolve(dir);
  if (!exists(path.join(p, "project.json"))) die(`${p} is not a Shorts project yet: run prepare.mjs first`);
  return p;
}

export function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = process.argv[i + 1];
  return v === undefined || v.startsWith("--") ? true : v;
}

export const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
export const clean = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");
