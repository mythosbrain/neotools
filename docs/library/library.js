const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const q = $("#q"), bins = $(".bins"), sheet = $(".sheet"), status = $(".n"), none = $(".none"), clear = $(".x"), tip = $(".tip");
const plain = (s) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
const libs = $$(".lib").map((el, at) => ({ el, at, n: +el.dataset.n, cat: el.closest(".grp").dataset.c, name: plain($(".nm", el).textContent), about: plain($(".ab", el).textContent), lic: plain($(".lc", el).textContent), hit: $(".hit", el), in: [] }));
const by = new Map(libs.map((l) => [l.n, l])), groups = $$(".grp"), label = (c) => $(`.bin[data-c="${c}"] button span`).textContent.toLowerCase();
for (const i of $$(".pile i")) by.get(+i.dataset.n).tile = i;
let cat = "", words = null, wordSets = [], iconLibs = [];

/* Names inside each library load after the page, so the list is there at once. */
let loading; const load = () => loading ??= fetch("inside.json").then((r) => r.ok ? r.json() : Promise.reject(r.status)).then((d) => {
  for (const [n, [kind, names]] of Object.entries(d.in)) { const l = by.get(+n); l.kind = kind; l.in = names.split("|"); l.flat = l.in.map(plain); }
  iconLibs = d.icons; wordSets = d.words.map(([m, w]) => [parseInt(m, 16), " " + w]); words = true; if (q.value.trim()) run(); for (const l of libs) if (l.el.open) inside(l);
}).catch(() => { loading = null; });

const starts = (text, t) => { let i = text.indexOf(t); while (i > 0 && /[a-z0-9]/.test(text[i - 1])) i = text.indexOf(t, i + 1); return i >= 0; };
function match(l, ts, icons) {
  let score = 0; const found = new Set(); let icon = "";
  for (const t of ts) {
    let s = l.name === t ? 200 : l.name.startsWith(t) ? 120 : starts(l.name, t) ? 90 : starts(l.about, t) ? 70 : starts(l.lic, t) || label(l.cat).startsWith(t) ? 30 : 0;
    if (t.length > 1 && l.flat) l.flat.forEach((x, k) => { if (starts(x, t)) { found.add(l.in[k]); s = Math.max(s, x === t ? 60 : 20); } });
    if (icons[t]?.has(l.n)) { icon = t; s = Math.max(s, 50); }
    if (!s) return null; score += s;
  }
  return { score, found: [...found].sort((a, b) => a.length - b.length), icon };
}
const pretty = (s, kind) => kind === "family" ? s : s.replaceAll("-", " ");
function run(push = true) {
  const text = plain(q.value).trim(), ts = text.split(/[\s,]+/).filter(Boolean), icons = {};
  if (words) for (const t of ts) if (t.length > 2) { let m = 0; for (const [bit, w] of wordSets) if (w.includes(" " + t)) m |= bit; icons[t] = new Set(iconLibs.filter((_, b) => m >> b & 1)); }
  let count = 0;
  for (const l of libs) {
    const m = ts.length ? match(l, ts, icons) : { score: 0, found: [] }; l.score = m?.score ?? -1;
    const on = !!m && (!cat || l.cat === cat); l.on = on; count += on; if (l.el.hidden === on) l.el.hidden = !on;
    l.tile.classList.toggle("on", on);
    const more = m?.found.length > 4 ? `, and ${m.found.length - 4} more` : "";
    l.hit.textContent = !ts.length || !on ? "" : m.found.length ? `Has ${m.found.slice(0, 4).map((x) => pretty(x, l.kind)).join(", ")}${more}` : m.icon ? `Has icons for "${m.icon}"` : "";
    if (l.el.open) inside(l);
  }
  bins.classList.toggle("some", !!(ts.length || cat));
  /* Best matches first, in the page's own order when nothing is typed. A kind with many matches beats one with a single lucky name. */
  const best = (g) => { const s = libs.filter((l) => l.on && l.cat === g.dataset.c).map((l) => l.score); return Math.max(-1, ...s) + Math.min(s.length, 20); };
  for (const g of groups) { const own = libs.filter((l) => l.cat === g.dataset.c), n = own.filter((l) => l.on).length; g.hidden = !n; $("h2 span", g).textContent = n;
    const want = [...own].sort((a, b) => b.score - a.score || a.at - b.at).map((l) => l.el), now = $$(".lib", g); if (want.some((e, i) => e !== now[i])) g.append(...want); }
  const order = ts.length ? [...groups].sort((a, b) => best(b) - best(a) || groups.indexOf(a) - groups.indexOf(b)) : groups;
  if ($$(".grp").some((g, i) => g !== order[i])) sheet.prepend(...order);
  none.hidden = !!count; clear.hidden = !q.value;
  const what = cat ? ` in ${label(cat) === "mcp servers" ? "MCP servers" : label(cat)}` : "";
  status.textContent = ts.length ? `${count} ${count === 1 ? "library matches" : "libraries match"}${what}` : `${count} libraries${what}`;
  for (const b of $$(".bin")) $("button", b).setAttribute("aria-pressed", b.dataset.c === cat);
  if (push) { const u = new URL(location.href); text ? u.searchParams.set("q", q.value.trim()) : u.searchParams.delete("q"); cat ? u.searchParams.set("kind", cat) : u.searchParams.delete("kind"); u.hash = ""; history.replaceState(null, "", u.href.replace(/#$/, "")); }
}

/* The names in an open row. */
function inside(l, all = l.all) {
  const box = $(".has", l.el); if (!l.in.length || l.in.length < 2) return; l.all = all;
  const ts = plain(q.value).split(/[\s,]+/).filter((t) => t.length > 1), on = (k) => ts.some((t) => starts(l.flat[k], t));
  const list = l.in.map((x, k) => [x, on(k)]).sort((a, b) => b[1] - a[1]), show = all ? list : list.slice(0, 40);
  const h = Object.assign(document.createElement("h3"), { textContent: `${l.in.length.toLocaleString("en")} ${{ skill: "skills", family: "font families", component: "component names" }[l.kind]} inside` }), ul = document.createElement("ul");
  ul.append(...show.map(([x, hit]) => Object.assign(document.createElement("li"), { textContent: pretty(x, l.kind), className: hit ? "on" : "" }))); box.replaceChildren(h, ul);
  if (list.length > show.length) box.append(Object.assign(document.createElement("button"), { type: "button", textContent: `Show all ${list.length.toLocaleString("en")}`, onclick() { inside(l, true); $("h3", box).tabIndex = -1; $("h3", box).focus({ preventScroll: true }); } }));
}
sheet.addEventListener("toggle", (e) => { const l = libs.find((x) => x.el === e.target); if (l?.el.open) { inside(l); load(); } }, true);

const calm = matchMedia("(prefers-reduced-motion: reduce)"), small = matchMedia("(max-width: 760px)"), smooth = () => ({ behavior: calm.matches ? "auto" : "smooth" });
function open(l) { if (!l.on) { q.value = ""; cat = ""; run(); } l.el.open = true; l.el.scrollIntoView({ block: "start", ...smooth() }); $("summary", l.el).focus({ preventScroll: true }); }
const toList = () => { const y = sheet.getBoundingClientRect().top + scrollY - $(".find").offsetHeight; if (scrollY < y - 1) scrollTo({ top: y, ...smooth() }); };

q.addEventListener("input", () => { load(); run(); }); q.addEventListener("focus", load);
q.form.addEventListener("submit", (e) => { e.preventDefault(); toList(); });
const reset = () => { q.value = ""; cat = ""; run(); q.focus(); };
clear.onclick = () => { q.value = ""; run(); q.focus(); }; $("button", none).onclick = reset;
addEventListener("keydown", (e) => { if (e.key === "/" && !e.metaKey && !e.ctrlKey && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); q.focus(); } else if (e.key === "Escape" && document.activeElement === q && q.value) { e.preventDefault(); q.value = ""; run(); } });
bins.addEventListener("click", (e) => {
  const b = e.target.closest("button"), t = e.target.closest(".pile i");
  if (b) { const c = b.parentElement.dataset.c; cat = cat === c ? "" : c; run(); if (cat && small.matches) toList(); } else if (t) open(by.get(+t.dataset.n));
});
bins.addEventListener("pointerover", (e) => {
  const t = e.target.closest(".pile i"); tip.classList.toggle("on", !!t && e.pointerType !== "touch"); if (!t) return;
  tip.textContent = t.dataset.t; const a = t.getBoundingClientRect(), p = tip.parentElement.getBoundingClientRect(), w = tip.offsetWidth;
  tip.style.left = Math.max(8, Math.min(p.width - w - 8, a.left - p.left + a.width / 2 - w / 2)) + "px"; tip.style.top = a.top - p.top - tip.offsetHeight - 8 + "px";
}); bins.addEventListener("pointerleave", () => tip.classList.remove("on"));

sheet.addEventListener("click", async (e) => {
  const b = e.target.closest(".cp"); if (!b) return; let ok = true;
  try { await navigator.clipboard.writeText(b.dataset.p); } catch { const t = Object.assign(document.createElement("textarea"), { value: b.dataset.p }); t.style.cssText = "position:fixed;opacity:0"; document.body.append(t); t.select(); ok = document.execCommand("copy"); t.remove(); b.focus(); }
  b.textContent = ok ? "Prompt copied" : "Couldn't copy"; clearTimeout(b.t); b.t = setTimeout(() => b.textContent = "Copy prompt", 1800);
});

/* Start: read the address, then let the tiles fall into place once. */
const at = new URL(location.href), hash = decodeURIComponent(at.hash.slice(1)); q.value = at.searchParams.get("q") ?? ""; if (groups.some((g) => g.dataset.c === at.searchParams.get("kind"))) cat = at.searchParams.get("kind");
run(false); if (q.value) load(); else (window.requestIdleCallback ?? setTimeout)(load);
const wanted = hash && libs.find((l) => l.el.id === hash);
if (wanted) open(wanted);
else if (!calm.matches && scrollY < 200) {
  $$(".pile").forEach((p, c) => [...p.children].forEach((t, k) => t.style.setProperty("--d", (c * .045 + (k >> 2) * .05 + (k % 4) * .018).toFixed(3) + "s"))); bins.classList.add("drop"); setTimeout(() => bins.classList.remove("drop"), 2200);
}
addEventListener("hashchange", () => { const l = libs.find((x) => x.el.id === decodeURIComponent(location.hash.slice(1))); if (l) open(l); });
