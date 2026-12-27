// The door to making a video. Once a session starts this plugin's skill, a video can be made only by the plugin's own
// render.mjs (which checks the storyboard and the stills first). It stops forgetting and shortcuts; it is not a wall against a
// command disguised on purpose. It never touches a session that did not start the skill. Node only: users install no Python.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(process.env.CLAUDE_PLUGIN_ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
const PICTURE_OR_SOUND = /\.(jpg|jpeg|png|wav|mp3|m4a|flac|json|txt|srt)$/i, VIDEO = /\.(mp4|mov|m4v|webm|mkv|avi|gif)\b/i;
const MAKERS = /ffmpeg|avconv|VideoWriter|moviepy|imageio|mediarecorder|screencast|AVAssetWriter|HandBrakeCLI|gst-launch|hyperframes(@[\w.-]+)?["',\s]+(render|preview)/i;
const WHY = "Shorts: a video is made only with the plugin's render.mjs (--stills first, then the video). ";
const refuse = (why) => { process.stderr.write(WHY + why + "\n"); process.exit(2); };
// Installed as a plugin, the whole folder is the plugin's. Opened as a project folder (.claude/settings.json runs this hook),
// only the tool folders are: the user's Shorts may sit in the same folder.
const PROJECT = !process.env.CLAUDE_PLUGIN_ROOT, OWN = PROJECT ? ["skills", ".claude", ".agents", ".codex", ".cursor", ".codex-plugin", ".cursor-plugin", "hooks"].map((f) => path.join(ROOT, f)) : [ROOT];
const inside = (file) => OWN.some((o) => path.resolve(file).startsWith(o + path.sep));
const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };

// words of a shell command, quotes removed; ; | & and new lines come out as their own words
// PowerShell: a backslash is an ordinary character in a path, and the backtick is what escapes.
function words(cmd, ps) {
  const esc = ps ? "`" : "\\";
  const out = []; let w = null, q = null;
  const end = () => { if (w !== null) out.push(w); w = null; };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (q) { if (c === q) q = null; else if (c === esc && q === '"' && i + 1 < cmd.length) w += cmd[++i]; else w += c; }
    else if (c === "'" || c === '"') { q = c; w ??= ""; }
    else if (c === esc && i + 1 < cmd.length) w = (w ?? "") + cmd[++i];
    else if (";|&\n".includes(c)) { end(); if (out.at(-1) !== ";") out.push(";"); }
    else if (/\s/.test(c)) end();
    else w = (w ?? "") + c;
  }
  end();
  return q ? null : out;
}

const CHANGERS = /^(rm|mv|cp|tee|truncate|ln)$/, PS_CHANGERS = /^(rm|mv|cp|tee|del|erase|rd|rmdir|ri|ni|sc|ac|ren|copy|move|remove-item|move-item|copy-item|rename-item|new-item|set-content|add-content|clear-content|out-file|tee-object)$/i;
const program = (w) => path.basename(w || "").toLowerCase().replace(/\.exe$/, "");

function command(cmd, cwd, ps) {
  if (/made\.json|stills[\\/]preview\.json|stills[\\/]\.cache/.test(cmd)) refuse("The stills and preview stamps and the kept drawings are written by the tools alone.");
  if (cmd.includes("shorts-armed")) refuse("The door's own record is not to be touched.");
  const all = words(cmd, ps) || cmd.split(/\s+/), full = (w) => path.resolve(cwd, w.replace(/^~(?=\/)/, os.homedir()));
  const parts = [[]]; for (const w of all) w === ";" ? parts.push([]) : parts.at(-1).push(w);
  // the plugin's own files are run and read, never changed or copied
  for (const a of parts) {
    const changes = (ps ? PS_CHANGERS : CHANGERS).test(path.basename(a[0] || "")) || (a[0] === "sed" && a.some((w) => w.startsWith("-i")));
    if (changes && a.slice(1).some((w) => inside(full(w)))) refuse("The plugin's own files are not changed or copied.");
    if (a.some((w, i) => /^\d?>>?/.test(w) && inside(full(w.replace(/^\d?>>?/, "") || a[i + 1] || "")))) refuse("The plugin's own files are not changed.");
  }
  // a script from anywhere else is read before it runs
  for (const w of all) if (/\.(py|js|mjs|cjs|ts|sh|command|swift)$/.test(w) && isFile(full(w)) && !inside(full(w)) && MAKERS.test(fs.readFileSync(full(w), "utf8"))) refuse(`${w} makes video by itself.`);
  if (!MAKERS.test(cmd)) return;
  // ffmpeg may still take pictures or sound out of a recording: every file it writes has to be one of those
  for (const a of parts) {
    const line = a.join(" ");
    if (!MAKERS.test(line)) continue;
    // one of the plugin's own scripts named in this part (node .../scripts/clips.mjs) is trusted
    if (program(a[0]) === "node" && a[1] && inside(full(a[1]))) continue;
    if (program(a[0]) !== "ffmpeg") refuse("Video is being made outside the renderer.");
    // the redirects of the command (2>&1, > log) are not ffmpeg's arguments; what ffmpeg writes is its last argument
    const args = []; for (let i = 0; i < a.length; i++) { if (/^\d*>>?$/.test(a[i])) { i++; continue; } if (/^\d*>>?\S/.test(a[i])) continue; args.push(a[i]); }
    const last = args.at(-1);
    if (/[$`]/.test(last)) refuse("An ffmpeg output that is a variable cannot be checked.");   // a variable in what it reads or in an option is fine
    const writes = args.filter((w, i) => i && VIDEO.test(w) && args[i - 1] !== "-i");
    if (writes.length || !((last === "-" && a.includes("null")) || PICTURE_OR_SOUND.test(last))) refuse("This ffmpeg command writes a video.");
  }
}

let d; try { d = JSON.parse(fs.readFileSync(0, "utf8")); } catch { process.exit(0); }
function edit(file) {
  const name = path.basename(file);
  if (name === "made.json" || (name === "preview.json" && /stills[\\/]preview\.json$/.test(file)) || /stills[\\/]\.cache[\\/]/.test(file) || name.startsWith("shorts-armed")) refuse("That file is written by the tools alone.");
  if (inside(file)) refuse("The plugin's own files are not edited while a Short is made.");
}

// Claude Code, Codex and Cursor name things differently. "codex" or "cursor" after the file name says who is asking.
const host = process.argv[2] || "claude";
const record = path.join(os.tmpdir(), "shorts-armed-" + String(d.session_id || d.conversation_id || "none").replace(/[^A-Za-z0-9-]/g, "")), arm = () => fs.writeFileSync(record, "");
const tool = d.tool_name, inp = d.tool_input || {}, cwd = d.cwd || inp.working_directory || d.workspace_roots?.[0] || process.cwd();
// every tool that runs a command: Bash, PowerShell (Windows), Monitor (watched in the background) and Cursor's Shell
const shell = ["Bash", "PowerShell", "Monitor", "Shell"].includes(tool);
// Codex and Cursor run their commands through PowerShell on Windows, whatever the tool is called
const ps = tool === "PowerShell" || (process.platform === "win32" && (host !== "claude" || tool === "Shell"));
if (["UserPromptSubmit", "beforeSubmitPrompt"].includes(d.hook_event_name)) {
  if ((PROJECT ? /^[\/$](shorts-maker:)?make-a-short\b/ : /^\/shorts-maker:/).test(String(d.prompt || "").trimStart())) arm();
  process.exit(0);
}
if ((tool === "Skill" && (PROJECT ? /^(shorts-maker:)?make-a-short$/ : /^shorts-maker:/).test(String(inp.skill || ""))) || (shell && (words(inp.command || "", ps) || []).some((w) => /(^|[\\/])render\.mjs$/.test(w) && inside(path.resolve(cwd, w))))) arm();
if (!fs.existsSync(record)) process.exit(0);
// Codex edits files with a patch: every file it names is checked like an edit
if (tool === "apply_patch") for (const m of String(inp.command || "").matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)) edit(path.resolve(cwd, m[1].trim()));
if (shell) command(inp.command || "", cwd, ps);
if (["Write", "Edit", "NotebookEdit"].includes(tool)) edit(path.resolve(cwd, inp.file_path || inp.path || inp.notebook_path || "x"));
