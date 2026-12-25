// Stills with a 10% grid, so the face can be read off them: where it sits decides the crop, and graphics and captions
// are placed to stay off it. Look at the stills, then write where the face is, in percent, for plan.json "speaker_crop"
// of the picture (each grid square is 10%), with room for the hair and chin.
// Usage: node stills.mjs <project> [--file cut.mp4] [--n 6]
import fs from "node:fs";
import path from "node:path";
import { run, project, arg, probe } from "./lib.mjs";

const P = project(process.argv[2]);
const file = path.join(P, arg("file", fs.existsSync(path.join(P, "cut.mp4")) ? "cut.mp4" : "source.mp4"));
const n = Number(arg("n", 6));
const { duration } = probe(file);
const dir = path.join(P, "stills");
fs.mkdirSync(dir, { recursive: true });
const made = [];
for (let k = 1; k <= n; k++) {
  const at = (duration * (k - 0.5)) / n;
  const out = path.join(dir, `still-${k}.jpg`);
  run("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-ss", at.toFixed(2), "-i", file, "-frames:v", "1",
    "-vf", "scale=540:-2,drawgrid=w=iw/10:h=ih/10:t=1:c=white@0.6", out]);
  made.push(out);
}
console.log(made.join("\n"));
console.log("\nRead these images, then set plan.json \"speaker_crop\" so the face fits it (each square is 10%).");
