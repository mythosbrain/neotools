// App shell: data loading, sidebar, search, command palette, routing.
import { state, $, $$, h, ic, fmt, bytes, pretty, home, catName, loadIcons, toast, sfx } from "./core.js";
import * as V from "./views.js";
import { startPolling } from "./live.js";
import { openLibrary, openSkill, closeAll, isOpen } from "./ui.js";

const NAV = [
  ["overview", "Overview", "house"], ["live", "Live", "zap"], ["skills", "Skills", "sparkles"], ["agent", "Agent console", "terminal"], ["libraries", "Libraries", "layout-grid"], ["components", "Components", "component"],
  ["effects", "Effects lab", "wand-sparkles"], ["icons", "Icons", "shapes"], ["fonts", "Fonts", "type"],
  ["sounds", "Sounds", "audio-lines"], ["mcp", "MCP servers", "plug"], ["links", "Not downloaded", "link"],
];
const main = $("#main");

function build(data) {
  const items = data.items;
  const comp = new Map();
  for (const it of items) for (const [name, path] of it.components || []) {
    if (!comp.has(name)) comp.set(name, []);
    comp.get(name).push({ it, path });
  }
  const skills = items.flatMap((it) => (it.skills || []).map((s) => ({ ...s, item: it })));
  const sets = (items.find((i) => i.id === "iconify-json") || {}).iconSets || [];
  const fonts = items.filter((i) => i.category === "fonts").flatMap((it) => (it.fontFiles || []).map((f) =>
    ({ family: it.id === "google-fonts" ? pretty(f.family) : it.name, file: f.file, lic: f.lic, item: it })));
  const sounds = items.filter((i) => i.audioCount > 0);
  const iconLibs = items.filter((i) => i.svgCount > 20 && ["icons", "illustrations"].includes(i.category));
  const svgTotal = iconLibs.reduce((a, i) => a + i.svgCount, 0) + sets.reduce((a, s) => a + s.total, 0);
  return { comp, skills, sets, fonts, sounds, iconLibs, svgTotal };
}

function counts() {
  const { data, idx } = state;
  return { libraries: data.items.length, components: data.gallery.uiverse.length + data.gallery.hyperui.length + data.gallery.shadcn.length,
    effects: V.DEMOS.length, icons: idx.svgTotal, fonts: idx.fonts.length, sounds: idx.sounds.reduce((a, i) => a + i.audioCount, 0),
    skills: idx.skills.length, mcp: data.items.filter((i) => i.category === "mcp").length, links: data.links.length };
}
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

function renderNav() {
  const c = counts();
  $("#nav").replaceChildren(...NAV.map(([v, label, icon]) => h("a", { href: "#" + v, class: "nav-item", "aria-label": label, title: label, "aria-current": state.view === v ? "page" : null,
    onclick: (e) => { e.preventDefault(); goTo(v); } }, ic(icon, 18), h("span", { class: "nav-label" }, label), v === "live" ? h("span", { class: "live-n" + (state.liveN ? " on" : "") }, state.liveN || "") : c[v] ? h("span", { class: "nav-n" }, compact.format(c[v])) : null)));
  const size = state.data.items.reduce((a, i) => a + i.size, 0);
  const when = new Date(state.data.generated.replace(" ", "T"));
  const nice = isNaN(when) ? state.data.generated : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(when);
  $("#side-foot").replaceChildren(h("p", {}, `${bytes(size)} in ${home(state.data.root)}`), h("p", {}, `Scanned ${nice}`));
}

export function render() {
  main.replaceChildren(...[V[state.view]()].flat(Infinity).filter(Boolean));
  syncHash();
}

// Filters, tabs and the search live in the URL, so any state can be bookmarked or shared.
const HASH = { q: "q", compTab: "tab", gSrc: "src", gCat: "kind", sType: "type", lic: "lic", skillF: "show", fontSrc: "from", sndLib: "pack", tool: "tool", sort: "sort" };
const DEFAULTS = { lic: "all", sort: "name", gCat: "all", sType: "all", skillF: "all", fontSrc: "all", sndLib: "all" };
function syncHash() {
  const p = new URLSearchParams();
  const only = { lic: "libraries", sort: "libraries", compTab: "components", gSrc: "components", gCat: "components", sType: "components",
    skillF: "skills", fontSrc: "fonts", sndLib: "sounds", tool: "agent" };
  for (const [k, key] of Object.entries(HASH)) if (state[k] && state[k] !== DEFAULTS[k] && (!only[k] || only[k] === state.view)) p.set(key, state[k]);
  if (state.cats.size && state.view === "libraries") p.set("cats", [...state.cats].join(","));
  if (state.view === "agent" && state.toolArgs && Object.keys(state.toolArgs).length) p.set("args", JSON.stringify(state.toolArgs));
  const s = p.toString();
  history.replaceState(null, "", "#" + state.view + (s ? "?" + s : ""));
}
window.ntSyncHash = syncHash;
function readHash() {
  const [v, qs] = location.hash.slice(1).split("?");
  const p = new URLSearchParams(qs || "");
  for (const [k, key] of Object.entries(HASH)) if (p.has(key)) state[k] = p.get(key);
  if (p.has("cats")) state.cats = new Set(p.get("cats").split(",").filter(Boolean));
  if (p.has("args")) { try { state.toolArgs = JSON.parse(p.get("args")); } catch {} }
  state.q = p.get("q") || "";                 // a link without a search clears the last one
  $("#q").value = state.q;
  return v;
}
function goTo(v, { keepQuery = false } = {}) {
  if (!V[v]) v = "overview";
  const changed = v !== state.view;
  state.view = v;
  if (changed && !keepQuery) { state.q = ""; $("#q").value = ""; }
  $("#q").placeholder = PH[v] || "Search";
  const swap = () => { renderNav(); render(); if (changed) window.scrollTo(0, 0); };
  if (changed && document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(swap).ready.catch(() => {});   // skipped when a newer one starts
  else swap();
  if (changed) sfx("select");
}
const PH = { live: "Search libraries", agent: "Search libraries", overview: "Search libraries", libraries: "Search libraries, components inside them, skills…", components: "Search components",
  effects: "Search effects", icons: "Search every icon by name, like “arrow”", fonts: "Search font families", sounds: "Search sounds, like “click”",
  skills: "Search skills by name or what they do", mcp: "Search servers and their tools", links: "Search links" };

window.ntRender = render;
window.ntGo = (v) => goTo(v, { keepQuery: false });

// ---------- search ----------
let qt;
$("#q").addEventListener("input", (e) => {
  clearTimeout(qt);
  qt = setTimeout(() => { state.q = e.target.value.trim(); if (["overview", "live"].includes(state.view) && state.q) { goTo("libraries", { keepQuery: true }); } else render(); }, 140);
});

// ---------- command palette ----------
let palIndex = null;
function buildPalette() {
  const { data, idx } = state;
  const e = [];
  for (const [v, label, icon] of NAV) e.push({ t: label, s: "Go to view", icon, run: () => goTo(v) });
  for (const it of data.items) e.push({ t: it.name, s: `${catName(it.category)} library`, icon: "package", run: () => openLibrary(it.id) });
  for (const s of idx.skills) e.push({ t: s.name, s: `Skill in ${s.item.name}`, icon: "sparkles", run: () => openSkill(s, s.item) });
  for (const [name, libs] of idx.comp) e.push({ t: pretty(name), s: `Component in ${libs.length} ${libs.length === 1 ? "library" : "libraries"}`, icon: "component",
    run: () => { state.compTab = "index"; goTo("components"); state.q = name; $("#q").value = name; render(); } });
  for (const s of idx.sets) e.push({ t: s.name, s: `Icon set, ${fmt.format(s.total)} icons`, icon: "shapes", run: () => { goTo("icons"); } });
  for (const f of idx.fonts) e.push({ t: f.family, s: "Font family", icon: "type", run: () => { goTo("fonts"); state.q = f.family; $("#q").value = f.family; render(); } });
  return e.map((x) => ({ ...x, k: (x.t + " " + x.s).toLowerCase(), tl: x.t.toLowerCase() }));
}
function palette() {
  palIndex ||= buildPalette();
  const dlg = $("#palette"), input = $("#pal-q"), list = $("#pal-list");
  let sel = 0, results = [];
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    results = !q ? palIndex.filter((x) => x.s === "Go to view") :
      palIndex.filter((x) => x.k.includes(q)).sort((a, b) => (b.tl.startsWith(q) - a.tl.startsWith(q)) || (a.s === "Go to view" ? -1 : 0) || a.t.length - b.t.length).slice(0, 40);
    sel = Math.min(sel, Math.max(0, results.length - 1));
    list.replaceChildren(...results.map((r, i) => h("li", { role: "option", id: "pal-" + i, "aria-selected": String(i === sel), onclick: () => pick(i), onmousemove: () => { if (sel !== i) { sel = i; mark(); } } },
      ic(r.icon, 16), h("span", { class: "pal-t" }, r.t), h("span", { class: "pal-s" }, r.s))));
    if (!results.length) list.append(h("li", { class: "pal-empty" }, "Nothing found. Try another word."));
    input.setAttribute("aria-activedescendant", results.length ? "pal-" + sel : "");
  };
  const mark = () => { $$("li[role=option]", list).forEach((li, i) => li.setAttribute("aria-selected", String(i === sel))); $("#pal-" + sel)?.scrollIntoView({ block: "nearest" }); input.setAttribute("aria-activedescendant", "pal-" + sel); };
  const pick = (i) => { const r = results[i]; if (!r) return; dlg.close(); closeAll(); r.run(); };
  input.value = ""; draw();
  input.oninput = () => { sel = 0; draw(); };
  input.onkeydown = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(results.length - 1, sel + 1); mark(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); mark(); }
    else if (e.key === "Enter") { e.preventDefault(); pick(sel); }
  };
  dlg.showModal(); input.focus();
}
window.ntPalette = palette;
$("#palette").addEventListener("click", (e) => { if (e.target.id === "palette") e.target.close(); });
$("#pal-open").addEventListener("click", palette);

window.addEventListener("hashchange", () => { const v = readHash(); goTo(V[v] ? v : "overview", { keepQuery: true }); });

// ---------- toggles ----------
function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  $("#theme").replaceChildren(ic(state.theme === "dark" ? "sun" : "moon", 18));
  $("#theme").setAttribute("aria-label", state.theme === "dark" ? "Use light theme" : "Use dark theme");
}
$("#theme").addEventListener("click", () => { state.theme = state.theme === "dark" ? "light" : "dark"; localStorage.setItem("nt-theme", state.theme); applyTheme(); sfx(state.theme === "dark" ? "toggle-off" : "toggle-on"); });
function applySound() {
  $("#sound").replaceChildren(ic(state.sound ? "volume-2" : "volume-x", 18));
  $("#sound").setAttribute("aria-pressed", String(state.sound));
  $("#sound").setAttribute("aria-label", state.sound ? "Turn interface sounds off" : "Turn interface sounds on");
}
$("#sound").addEventListener("click", () => { state.sound = !state.sound; localStorage.setItem("nt-sound", state.sound ? "1" : "0"); applySound(); sfx("toggle-on"); toast(state.sound ? "Interface sounds on (from your uisfx pack)" : "Interface sounds off"); });

$("#panel-close").addEventListener("click", closeAll);
$("#modal-close").addEventListener("click", closeAll);
$("#scrim").addEventListener("click", closeAll);
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); $("#palette").open ? $("#palette").close() : palette(); return; }
  if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); $("#q").focus(); return; }
  if (e.key === "Escape" && !$("#palette").open) {
    if (isOpen()) closeAll();
    else if (document.activeElement === $("#q") && $("#q").value) { $("#q").value = ""; state.q = ""; render(); }
  }
});

// ---------- boot ----------
(async () => {
  document.documentElement.dataset.theme = state.theme;
  await loadIcons();
  applyTheme(); applySound();
  $("#pal-open").prepend(ic("search", 16));
  $(".brand-mark").append(ic("box", 20));
  try {
    const r = await fetch("data.json", { cache: "no-store" });
    if (!r.ok) throw new Error();
    state.data = await r.json();
  } catch {
    main.replaceChildren(h("div", { class: "empty" }, h("p", {}, "No scan found."), h("p", {}, "Run python3 neotools.py start in the neotools folder, then reload this page.")));
    return;
  }
  state.idx = build(state.data);
  const v = readHash();
  state.view = "";
  goTo(V[v] ? v : "overview", { keepQuery: true });
  startPolling();
})();
