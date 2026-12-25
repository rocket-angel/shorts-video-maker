// Step 1: copy the user's recording into a project folder as a clean working file.
// Phone videos are often variable frame rate, rotated by a tag, or HDR: left as they are, cuts drift away from the words
// and colors wash out. This makes one constant-30-fps, upright, standard-color copy with 48 kHz sound.
// Usage: node prepare.mjs <recording> --project <folder> [--start S] [--duration S]
import fs from "node:fs";
import path from "node:path";
import { run, probe, writeJSON, arg, die, exists } from "./lib.mjs";

const input = process.argv[2];
if (!input || input.startsWith("--") || !exists(input)) die("give the recording file as the first argument");
const dir = arg("project");
if (!dir || dir === true) die("give --project <folder> (it is created)");
const P = path.resolve(dir);
fs.mkdirSync(P, { recursive: true });

const info = probe(input);
if (!info.hasAudio) die("the recording has no sound: a Short needs your voice");
const long = Math.max(info.width, info.height);
const scale = long > 1920 ? (info.width >= info.height ? "scale=1920:-2" : "scale=-2:1920") : "scale=trunc(iw/2)*2:trunc(ih/2)*2";
const filters = run("ffmpeg", ["-hide_banner", "-filters"], { quiet: true }).out;
const vf = [];
let hdrNote = null;
if (info.hdr) {
  if (filters.includes(" zscale ") && filters.includes(" tonemap ")) {
    vf.push("zscale=t=linear:npl=100", "format=gbrpf32le", "zscale=p=bt709", "tonemap=hable:desat=0", "zscale=t=bt709:m=bt709:r=tv");
  } else hdrNote = "HDR recording but this ffmpeg has no zscale/tonemap: colors may look washed out. Turn off HDR on the phone for the next recording.";
}
vf.push("fps=30", scale, "format=yuv420p");

const start = arg("start"), dur = arg("duration");
const out = path.join(P, "source.mp4");
const args = ["-nostdin", "-hide_banner", "-loglevel", "error", "-y"];
if (start && start !== true) args.push("-ss", String(start));
args.push("-i", input);
if (dur && dur !== true) args.push("-t", String(dur));
args.push("-vf", vf.join(","), "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", "-movflags", "+faststart", out);
run("ffmpeg", args);

const clean = probe(out);
writeJSON(path.join(P, "project.json"), {
  recording: path.resolve(input),
  prepared: "source.mp4",
  duration: clean.duration,
  width: clean.width,
  height: clean.height,
  shape: clean.height > clean.width ? "vertical" : clean.height === clean.width ? "square" : "horizontal",
  original: { fps: Math.round(info.fps * 100) / 100, variableFps: info.variableFps, rotation: info.rotation, hdr: info.hdr },
});
console.log(`Prepared ${out}: ${clean.width}x${clean.height}, ${clean.duration.toFixed(1)} s, 30 fps.`);
if (info.variableFps) console.log("Note: the recording had a variable frame rate; the working copy is a steady 30 fps.");
if (info.rotation) console.log(`Note: the recording was rotated ${info.rotation} degrees by a tag; the working copy is upright.`);
if (hdrNote) console.log(`Note: ${hdrNote}`);
console.log(`Next: node transcribe.mjs ${dir}`);
