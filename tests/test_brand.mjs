// node tests/test_brand.mjs : a brand kit's background can be ANY color. The card and the text color that go with it are worked out, and must
// hold for every background: the text reads on the card and on the ground, and the card stands apart from the ground.
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { kitFor, contrast } from "../skills/make-a-short/brand.mjs";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "brand-"));
const hsl = (h, s, l) => { const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return "#" + [f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("").toUpperCase(); };
const kitOf = (kit) => { fs.writeFileSync(path.join(dir, "brand.json"), JSON.stringify(kit)); return kitFor(dir); };
let bad = 0;
// the whole color wheel, from deep to pale and from vivid to grey, and the greys
const grounds = []; for (let h = 0; h < 360; h += 5) for (const s of [1, 0.6, 0.25]) for (let l = 0.04; l < 1; l += 0.04) grounds.push(hsl(h, s, l));
for (let l = 0; l <= 255; l += 5) grounds.push("#" + l.toString(16).padStart(2, "0").repeat(3).toUpperCase());
for (const g of grounds) {
  let k; try { k = kitOf({ colors: ["#E6007E"], ground: g }); } catch (e) { bad++; if (bad < 8) console.log("FAIL", g, e.message); continue; }
  const why = []; if (contrast(k.ink, k.card) < 4.5) why.push("text on the card"); if (contrast(k.ink, g) < 4.5) why.push("text on the ground"); if (contrast(k.card, g) < 1.1 - 1e-9) why.push("the card blends into the ground");
  if (why.length) { bad++; if (bad < 8) console.log("FAIL", g, "->", k.card, k.ink, why.join(", ")); }
}
console.log(`${grounds.length} backgrounds tried, ${bad} that do not hold`);
// what the user's own kit and the library's own look come to
const own = kitOf({ colors: ["#B12C02"], ground: "#000000" }), cream = kitOf({ colors: ["#B12C02"], ground: "#F6F1E7" });
console.log(`black ground -> card ${own.card}, text ${own.ink}   (saved kit: #111111, #FFFFFF)`); console.log(`cream ground -> card ${cream.card}, text ${cream.ink}   (library: #FFFFFF)`);
const kept = kitOf({ colors: ["#B12C02"], ground: "#000000", card: "#111111", ink: "#FFFFFF" }); if (kept.card !== "#111111" || kept.ink !== "#FFFFFF") { bad++; console.log("FAIL a card and text color that are given are changed"); }
let said = false; try { kitOf({ colors: ["#B12C02"], card: "#111111" }); } catch { said = true; } if (!said) { bad++; console.log("FAIL a card without a ground is accepted"); }
const none = kitOf({ colors: ["#B12C02"] }); if (none.ground) { bad++; console.log("FAIL a kit of colors only gets a ground"); }
fs.rmSync(dir, { recursive: true, force: true });
console.log(bad ? `${bad} failed` : "all hold"); process.exit(bad ? 1 : 0);
