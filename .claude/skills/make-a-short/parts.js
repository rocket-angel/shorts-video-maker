// The parts new graphics are built from, in the library's look: cards, headers, rows, figures, buttons, phones, browsers,
// laptops. A part that carries words cannot be made without them. A scene page loads this file and calls Parts.*.
// Icons and logos come from library/logos-and-icons: await Parts.icons(["mail", "calendar"]) before building.
(() => {
  const C = { blue: "#3B6FD8", purple: "#8A55C9", teal: "#1F9C95", amber: "#D99A1E", orange: "#D97757", pink: "#C9577A", green: "#23A55A", red: "#E5484D", ink: "#1F1E1D", soft: "#7A756B" };
  // a brand kit, when the renderer gives one: its colors stand in for the parts' own (green and red stay)
  const B = window.BRAND;
  if (B) ["orange", "blue", "purple", "teal", "amber", "pink"].forEach((k, i) => { C[k] = B.series[i % B.series.length]; }), (C.orange = B.accent);
  Object.assign(C, { ground: B?.ground || "#F6F1E7", card: B?.card || "#fff", line: B?.line || "#E2DCCB", ink: B?.ink || C.ink, soft: B?.soft || C.soft });
  const ICON = {}, used = new Set(), here = document.currentScript.src.replace(/[^/]*$/, "");
  const css = document.createElement("style"); css.textContent = `
.p{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,Roboto,Arial,sans-serif;color:#1F1E1D}
.p-card{background:#fff;border:2px solid #E2DCCB;border-radius:28px;box-shadow:0 24px 54px rgba(60,48,20,.20);overflow:hidden}
.p-head{display:flex;align-items:center;gap:14px;padding:0 26px;height:92px;border-bottom:2px solid #EFEAE0;font-weight:800;font-size:36px;white-space:nowrap}
.p-badge{margin-left:auto;font-size:25px;font-weight:800;color:#fff;border-radius:30px;padding:9px 20px}
.p-row{display:flex;align-items:center;gap:18px;padding:0 26px;height:104px;border-bottom:2px solid #F1ECE2;white-space:nowrap}
.p-dot{width:66px;height:66px;border-radius:20px;display:flex;align-items:center;justify-content:center;flex:none}
.p-t{font-size:31px;font-weight:800;line-height:38px}.p-n{font-size:25px;color:#7A756B;line-height:32px}.p-amt{margin-left:auto;font-size:34px;font-weight:800}
.p-stat{border-radius:22px;padding:18px 22px;border:2px solid}
.p-button{display:flex;align-items:center;justify-content:center;gap:12px;height:76px;border-radius:38px;color:#fff;font-size:32px;font-weight:800;white-space:nowrap;padding:0 34px}
.p-phone{border:15px solid #0B0C10;border-radius:68px;background:#fff;padding:54px 0 20px;position:relative;box-shadow:0 0 0 4px #B9BDC6,0 0 0 7px #5C606A,0 34px 70px rgba(20,16,8,.34)}
.p-browser{padding-top:62px;position:relative}
.p-top{position:absolute;left:0;right:0;top:0;height:62px;display:flex;align-items:center;gap:9px;padding:0 16px;border-bottom:2px solid #E2DCCB;background:#F1EDE3}
.p-url{flex:1;height:36px;line-height:36px;border-radius:18px;background:#fff;color:#55555A;font-size:20px;padding:0 14px;margin-left:8px;white-space:nowrap;overflow:hidden}`;
  if (B?.card) css.textContent += `.p{color:${C.ink}}.p-card,.p-phone{background:${C.card}}.p-card{border-color:${C.line}}.p-head,.p-row{border-color:${C.line}}.p-n{color:${C.soft}}`;
  document.head.appendChild(css);
  const need = (part, v, what) => { if (!String(v ?? "").trim()) throw new Error(`${part}: it needs ${what}`); return v; };
  const el = (cls, html = "") => { const d = document.createElement("div"); d.className = "p " + cls; d.innerHTML = html; return d; };
  const ic = (name, color = "#fff", size = 36) => { if (!ICON[name]) throw new Error("icon not loaded: " + name); return ICON[name].replace(/\s(width|height)="[^"]*"/g, "").replace("<svg", `<svg width="${size}" height="${size}" style="display:block;flex:none;color:${color}"`); };
  const add = (name, d, into) => { used.add(name); if (into) into.appendChild(d); return d; };
  // "hardware" is the painted body of a thing (a notch, a window button): the one kind of box that may hold nothing
  const hard = (style) => `<i data-part="hardware" style="display:block;${style}"></i>`;

  const head = ({ icon, title, badge, color = C.orange, into }) => add("head", el("p-head", `${ic(need("head", icon, "an icon"), color, 42)}<span>${need("head", title, "a title")}</span>${badge ? `<span class="p-badge" style="background:${color}">${badge}</span>` : ""}`), into);
  const row = ({ icon, title, note, amount, color = C.blue, amountColor = C.ink, into }) => add("row", el("p-row", `<div class="p-dot" style="background:${color}">${ic(need("row", icon, "an icon"))}</div><div><div class="p-t">${need("row", title, "a title")}</div><div class="p-n">${need("row", note, "a second line")}</div></div>${amount ? `<div class="p-amt" style="color:${amountColor}">${amount}</div>` : ""}`), into);
  const card = ({ icon, title, badge, color, rows, into }) => { if (!rows?.length) throw new Error("card: it needs rows"); const c = el("p-card"); head({ icon, title, badge, color, into: c }); rows.forEach((r) => row({ ...r, into: c })); return add("card", c, into); };
  const stat = ({ icon, label, value, color = C.blue, into }) => { const d = el("p-stat", `<div style="display:flex;align-items:center;gap:10px;font-size:25px;font-weight:700;color:${C.soft}">${ic(need("stat", icon, "an icon"), color, 30)}${need("stat", label, "a label")}</div><div class="p-value" style="font-size:64px;font-weight:900">${need("stat", value, "a value")}</div>`); d.style.background = color + "14"; d.style.borderColor = color + "55"; return add("stat", d, into); };
  const button = ({ icon, label, color = C.blue, into }) => { const d = el("p-button", `${ic(need("button", icon, "an icon"), "#fff", 34)}<span>${need("button", label, "words")}</span>`); d.style.background = color; return add("button", d, into); };
  const inside = (part, content) => { if (!content?.length) throw new Error(`${part}: it needs what is on the screen`); return content; };
  const phone = ({ content, into }) => { const p = el("p-phone", hard("position:absolute;left:50%;top:14px;width:112px;height:32px;margin-left:-56px;border-radius:16px;background:#0B0C10")); inside("phone", content).forEach((c) => p.appendChild(c)); p.dataset.part = "body"; return add("phone", p, into); };
  const browser = ({ address, content, into }) => { const w = el("p-card p-browser"), dots = ["#ff5f57", "#febc2e", "#28c840"].map((c) => hard(`width:15px;height:15px;border-radius:50%;flex:none;background:${c}`)).join(""); w.appendChild(el("p-top", `${dots}<div class="p-url">${need("browser", address, "an address")}</div>`)); inside("browser", content).forEach((c) => w.appendChild(c)); return add("browser", w, into); };
  const laptop = ({ content, into }) => { const g = el(""), s = el(""); s.style.cssText = "background:#fff;border:3px solid #17161A;border-radius:22px;overflow:hidden;box-shadow:0 22px 38px rgba(60,48,20,.26)"; inside("laptop", content).forEach((c) => s.appendChild(c)); g.appendChild(s);
    g.insertAdjacentHTML("beforeend", hard("height:24px;margin:-2px -14px 0;background:linear-gradient(#E4E6EA,#A9ADB6);border-radius:5px 5px 18px 18px")); return add("laptop", g, into); };

  // Timing for a scene's seek(t), the same in every scene. Every time and size is given by the scene: its pace comes from its words
  // (and catalog.json "pace"), not from here. These are not parts and are never named in a plan's "parts".
  const cl = (x) => Math.max(0, Math.min(1, x)), out = (x) => 1 - Math.pow(1 - x, 3);
  const move = {
    cl, out,
    ramp: (t, at, dur) => out(cl((t - at) / dur)),                                                          // 0 to 1 over dur seconds from at
    typed: (text, t, at, step) => text.slice(0, Math.max(0, Math.min(text.length, Math.floor((t - at) / step) + 1))),   // one more letter every step seconds from at
    blink: (t, from, period) => (t >= from && (t - from) % period < period / 2 ? 1 : 0),                    // 1 for the first half of every period, from from
    press: (t, at, dur, depth) => 1 - depth * Math.sin(Math.PI * cl((t - at) / dur)),                         // a scale: down by depth and back over dur seconds
    rise: (el, t, at, dur, dy) => { const k = out(cl((t - at) / dur)); el.style.opacity = k; el.style.transform = `translateY(${(1 - k) * dy}px)`; return k; },   // fades in while coming up dy px
    cursor: ({ width, height, color, into }) => { const c = document.createElement("i"); c.dataset.part = "hardware"; c.style.cssText = `display:block;width:${width}px;height:${height}px;background:${color}`; if (into) into.appendChild(c); return c; },   // a bar that may hold nothing
  };
  window.Parts = { C, ic, head, row, card, stat, button, phone, browser, laptop, used, move,
    icons: (names) => Promise.all(names.map(async (n) => { const t = await (await fetch(`${here}library/logos-and-icons/icons/${n}.svg`)).text(); ICON[n] = t.slice(t.indexOf("<svg")); })) };
})();
