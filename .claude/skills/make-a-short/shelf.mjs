// The library on one set of sheets, to look through BEFORE planning a Short: every graphic with its name and what it is for.
//   node shelf.mjs <folder to write the sheets into>
// It shows the whole library every time: a word match cannot tell which graphic fits a phrase, looking can.
import { fileURLToPath } from "node:url"; import { createRequire } from "node:module"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const here = path.dirname(fileURLToPath(import.meta.url)), out = process.argv[2];
if (!out) { console.error("usage: node shelf.mjs <folder>"); process.exit(2); }
const setup = JSON.parse(fs.readFileSync(path.join(process.env.SHORTS_MAKER_HOME || path.join(os.homedir(), ".shorts-maker"), "setup.json"), "utf8"));
const items = JSON.parse(fs.readFileSync(path.join(here, "catalog.json"), "utf8")), named = new Set(items.map((i) => i.name));
const missing = fs.readdirSync(path.join(here, "library")).filter((n) => fs.existsSync(path.join(here, "library", n, "index.html")) && !named.has(n));
if (missing.length) { console.error("not in the catalog: " + missing.join(", ")); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const browser = await createRequire(setup.modules + "/x.js")("puppeteer-core").launch({ executablePath: setup.browser, headless: true, args: ["--allow-file-access-from-files"] });
const page = await browser.newPage(); await page.setViewport({ width: 1840, height: 1590 });
for (let k = 0; k < items.length; k += 12) {
  const html = `<body style="margin:0;background:#333;color:#fff;font:14px sans-serif;display:grid;grid-template-columns:repeat(4,460px);grid-auto-rows:530px">` + items.slice(k, k + 12).map((i) => `<div style="padding:4px 5px;overflow:hidden"><b>${esc(i.name)}</b><div style="color:#bbb;height:18px;white-space:nowrap;overflow:hidden">for: ${esc(i.when)}</div><img src="file://${path.join(here, "catalog-pictures", i.name + ".jpg")}" style="max-width:450px;max-height:458px"></div>`).join("");
  const file = path.join(os.tmpdir(), "shelf.html"); fs.writeFileSync(file, html); await page.goto("file://" + file, { waitUntil: "load" });
  const to = path.join(out, `library-${k / 12 + 1}.jpg`); await page.screenshot({ path: to, type: "jpeg", quality: 88 }); console.log(to);
}
await browser.close();
