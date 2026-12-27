// The user's brand kit. Kept on their own computer, never in the plugin; with no kit every graphic keeps its own colors.
//   node brand.mjs                                   the saved kit
//   node brand.mjs save "#main" "#second" ... [--ground "#.." --card "#.." --ink "#.."]      the first color is the main one
//   node brand.mjs forget
// A file brand.json beside a plan wins over the saved kit for that Short.
// Library graphics take the colors by name (their color layer leaves a tool's own screen, logos, green and red as they are).
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath } from "node:url";
const saved = path.join(process.env.SHORTS_MAKER_HOME || path.join(os.homedir(), ".shorts-maker"), "brand.json");
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (h) => rgb(h).map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((n, x, i) => n + x * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const mix = (a, b, k) => "#" + rgb(a).map((x, i) => Math.round(x + (rgb(b)[i] - x) * k).toString(16).padStart(2, "0")).join("").toUpperCase();
const hue = (h) => { const [r, g, b] = rgb(h), M = Math.max(r, g, b), d = M - Math.min(r, g, b); return d < 40 ? null : ((M === r ? (g - b) / d + 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4) % 6) * 60; };
const saysYesOrNo = (h) => { const x = hue(h); return x !== null && (x < 15 || x > 345 || (x > 95 && x < 165)); };      // red or green
/** a color as it is when it reads on the card, else its closest shade that does */
const reads = (h, on) => { for (let k = 0; k <= 1; k += 0.05) for (const to of ["#000000", "#FFFFFF"]) { const x = mix(h, to, k); if (contrast(x, on) >= 1.8) return x; } return h; };

/** where the colors of this Short come from: "beside" (a brand.json next to the plan), "saved" (the user's saved kit) or null */
export function kitSource(planDir) { const own = planDir && path.join(planDir, "brand.json"); return own && fs.existsSync(own) ? "beside" : fs.existsSync(saved) ? "saved" : null; }
export function kitFor(planDir) {
  const own = planDir && path.join(planDir, "brand.json");
  const file = own && fs.existsSync(own) ? own : saved;
  return fs.existsSync(file) ? check(JSON.parse(fs.readFileSync(file, "utf8"))) : null;
}
// How far the card stands from the ground, as a contrast ratio. The two looks we have are both about this: the library's own card on its
// own ground is 1.13, and the user's saved kit (#111111 on #000000) is 1.11. A card that blends into its ground is refused.
const APART = 1.1;
/** the card and the text color that go with a background of ANY color: the ones given are kept, the ones missing are worked out */
export function surfacesFor(kit) {
  const g = kit.ground, toward = (to) => { for (let k = 0.01; k <= 1.0001; k += 0.01) { const c = mix(g, to, k); if (contrast(c, g) >= APART) return c; } return null; };
  const cards = kit.card ? [kit.card] : [toward("#FFFFFF"), toward("#000000")].filter(Boolean), inks = kit.ink ? [kit.ink] : ["#FFFFFF", "#000000"];
  const best = (c) => inks.map((i) => [i, Math.min(contrast(i, c), contrast(i, g))]).sort((a, b) => b[1] - a[1])[0];   // the text color that reads best on the card and on the ground
  for (const c of cards) { const [ink, r] = best(c); if (r >= 4.5) return { ...kit, card: c, ink }; }       // the lighter card first, as both our looks have it
  const c = cards[0] ?? g; return { ...kit, card: c, ink: best(c)[0] };
}
function check(input) {
  const hex = (h) => /^#[0-9a-f]{6}$/i.test(h);
  if (!input.colors?.length || !input.colors.every(hex)) throw new Error('brand kit: "colors" is a list of colors like "#1877D2"');
  if ((input.card || input.ink) && !input.ground) throw new Error("brand kit: a card or text color needs the ground it sits on. Give the ground and the others follow from it");
  if (!input.ground) return input;
  if (![input.ground, input.card, input.ink].filter(Boolean).every(hex)) throw new Error('brand kit: ground, card and text are colors like "#0B1B3A"');
  const kit = surfacesFor(input);
  if (contrast(kit.ink, kit.card) < 4.5) throw new Error(`brand kit: the text ${kit.ink} cannot be read on the card ${kit.card}`);
  return kit;
}
/** run in the page: how many pieces of text can hardly be told from what they lie on (contrast under 1.8, two colors of one look) */
export function unreadable() {
  const num = (c) => (c.match(/[\d.]+/g) || []).map(Number), lum = (c) => c.slice(0, 3).map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((n, x, i) => n + x * [0.2126, 0.7152, 0.0722][i], 0);
  const under = (e) => { for (let n = e; n; n = n.parentElement) { const s = getComputedStyle(n), bg = num(s.backgroundColor); if (s.backgroundImage.includes("gradient")) { const g = s.backgroundImage.match(/rgba?\([^)]*\)/g); if (g) return num(g.at(-1)); } if (bg.length && (bg[3] ?? 1) > 0.5) return bg; } return [255, 255, 255]; };
  let bad = 0;
  for (const e of document.querySelectorAll("body *")) {
    if (![...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue;
    const r = e.getBoundingClientRect(); if (!r.width || !e.checkVisibility()) continue;
    const s = getComputedStyle(e), ink = num(e instanceof SVGElement ? s.fill : s.color); if ((ink[3] ?? 1) < 0.5) continue;
    const [a, b] = [lum(ink), lum(under(e))].sort((x, y) => y - x); if ((a + 0.05) / (b + 0.05) < 1.8) bad++;
  }
  return bad;
}
/** the kit without its surfaces: for a graphic whose own words would be lost on them */
export const accentsOnly = ({ accent, second, series }) => ({ accent, second, series });
/** what a graphic is given: the whole kit; where that loses words, the accent colors only; where that does too, its own colors */
export async function choose(colors, lost) {
  if (!colors) return null;
  const own = await lost(null);
  for (const give of colors.card ? [colors, accentsOnly(colors)] : [colors]) if ((await lost(give)) <= own) return give;
  return null;
}
/** the colors of the nth graphic, by the names the library's color layer knows */
export function colorsFor(kit, n) {
  const all = kit.colors.map((c) => c.toUpperCase()), turned = all.map((_, i) => all[(i + n) % all.length]);
  const row = [...turned.filter((c) => !saysYesOrNo(c)), ...turned.filter(saysYesOrNo)];       // red or green last: not to be taken for no or yes
  const on = kit.card || "#FFFFFF";
  // a small kit gets lighter and deeper shades, so things told apart by color stay apart (six at least)
  for (const [to, k] of [["#000000", 0.35], ["#FFFFFF", 0.4], ["#000000", 0.6], ["#FFFFFF", 0.65]]) for (const c of turned) if (row.length < 6 && !row.includes(mix(c, to, k))) row.push(mix(c, to, k));
  const out = { accent: reads(all[0], on), second: reads(all[1] || all[0], on), series: row.map((c) => reads(c, on)) };
  if (kit.card) Object.assign(out, { ground: kit.ground, card: kit.card, ink: kit.ink, soft: mix(kit.ink, kit.card, 0.3), line: mix(kit.card, kit.ink, 0.18) });
  return out;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd) { const k = kitFor(); console.log(k ? JSON.stringify(k) : "No saved brand kit: graphics keep their own colors."); }
  else if (cmd === "forget") { fs.rmSync(saved, { force: true }); console.log("Forgotten."); }
  else if (cmd === "save") {
    const kit = { colors: [] };
    for (let i = 0; i < rest.length; i++) rest[i].startsWith("--") ? (kit[rest[i].slice(2)] = rest[++i]) : kit.colors.push(rest[i]);
    let full; try { full = check(kit); } catch (e) { console.error(e.message); process.exit(1); }
    fs.mkdirSync(path.dirname(saved), { recursive: true }); fs.writeFileSync(saved, JSON.stringify(kit)); console.log("Saved: " + JSON.stringify(kit));
    if (full.ground && !(kit.card && kit.ink)) console.log(`On the ground ${full.ground}: card ${full.card}, text ${full.ink}`);
  } else { console.error("usage: node brand.mjs [save <colors> [--ground \"#background\" [--card --ink]] | forget]"); process.exit(2); }
}
