// One function per view. Each returns DOM nodes for <main>.
import { state, $, $$, h, ic, fmt, plural, bytes, pretty, catName, hl, matches, licBadge, licGroup, licClass, fileUrl,
  lazy, empty, copy, copyBtn, playFile, toast, sfx, api } from "./core.js";
import { openLibrary, openSkill, openCode, openModal, fetchText } from "./ui.js";
import { codeBlock, highlight } from "./render.js";
import { picked, copyPrompt } from "./live.js";
export { agent } from "./console.js";
export { live } from "./live.js";

const go = (v) => window.ntGo(v);
const head = (title, note, ...extra) => h("header", { class: "view-head" }, h("div", {}, h("h1", {}, title), note ? h("p", {}, note) : null), ...extra);
const pager = (list, size, render, key) => {
  const box = h("div", { class: "pager-box" });
  let n = 0;
  const more = h("button", { class: "btn more" }, "Show more");
  const step = () => { const next = list.slice(n, n + size); next.forEach((x) => box.append(render(x))); n += next.length;
    more.textContent = `Show ${fmt.format(Math.min(size, list.length - n))} more of ${fmt.format(list.length - n)}`; more.hidden = n >= list.length; };
  more.onclick = step;
  return { box, more, step };
};
const seeded = (arr, n, seed = new Date().toDateString()) => {
  let s = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  return [...arr].sort(() => rnd() - 0.5).slice(0, n);
};

// ---------- live previews (sandboxed: no scripts, no same-origin) ----------
const htmlCache = new Map();
async function getHtml(path) {
  if (!htmlCache.has(path)) htmlCache.set(path, fetchText(path));
  return htmlCache.get(path);
}
const UV_BASE = "components/uiverse-galaxy/";
function uiverseDoc(src, dark) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{height:100%;margin:0}body{display:grid;place-items:center;overflow:hidden;background:${dark ? "#111827" : "#ffffff"};font-family:system-ui,sans-serif}</style></head><body>${src}</body></html>`;
}
// Sandboxed frames can't request localhost (Chrome's private network rules), so HyperUI's compiled CSS is inlined.
let hyperCss = "";
const hyperCssReady = fetchText("components/hyperui/public/component.css")
  .then((t) => { hyperCss = t.replace(/@import\s+"[^"]*";?/g, "").replace(/<\/style/gi, "<\\/style"); }).catch(() => {});
function hyperDoc(src, dark) {
  return src.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<link[^>]*href="\/component\.css"[^>]*>/g, `<style>${hyperCss}</style>`)
    .replace(/<html([^>]*)class="([^"]*)"/, (m, a, c) => `<html${a}class="${dark ? c : c.replace(/\bdark\b/, "")}"`);
}
function frame(cls) { return h("iframe", { class: cls, sandbox: "", loading: "lazy", tabindex: "-1", "aria-hidden": "true", title: "" }); }

function uiverseTile(e) {
  const [cat, file, author, folder] = e, realPath = `${UV_BASE}${folder}/${file}.html`;
  const f = frame("tile-frame");
  const tile = h("div", { class: "tile" }, h("div", { class: "tile-stage" }, f),
    h("button", { class: "tile-cap", "aria-label": `${cat} by ${author}: open preview and code`, onclick: () => openPreview({ kind: "uiverse", e, path: realPath }) },
      h("span", {}, cat), h("span", { class: "muted" }, author)));
  lazy(tile, async () => { try { f.srcdoc = uiverseDoc(await getHtml(realPath)); } catch { f.replaceWith(h("p", { class: "hint" }, "Couldn't load")); } });
  return tile;
}
const fitObs = new ResizeObserver((entries) => { for (const en of entries) { const fr = en.target.querySelector(".scaled"); if (fr) fr.style.transform = `scale(${en.contentRect.width / 820})`; } });
function hyperTile(e) {
  const f = frame("tile-frame scaled");
  const tile = h("div", { class: "tile wide" }, h("div", { class: "tile-stage scaled-stage" }, f),
    h("button", { class: "tile-cap", "aria-label": `${e.title}: open preview and code`, onclick: () => openPreview({ kind: "hyperui", e, path: e.file }) },
      h("span", {}, e.title), h("span", { class: "muted" }, pretty(e.section))));
  fitObs.observe(tile.firstChild);
  lazy(tile, async () => { try { await hyperCssReady; f.srcdoc = hyperDoc(await getHtml(e.file), false); } catch { f.replaceWith(h("p", { class: "hint" }, "Couldn't load")); } });
  return tile;
}

function openPreview({ kind, e, path }) {
  openModal(() => {
    let dark = false, width = kind === "hyperui" ? 1100 : 720;
    const f = h("iframe", { class: "preview-frame", sandbox: "", title: "Live preview" });
    const stage = h("div", { class: "preview-stage" + (kind === "uiverse" ? " small" : "") }, f);
    const code = h("div", { class: "code-holder" });
    const paint = async () => {
      await hyperCssReady;
      const src = await getHtml(path);
      f.srcdoc = kind === "uiverse" ? uiverseDoc(src, dark) : hyperDoc(src.replace(/-dark\.html/g, ".html"), dark);
      f.style.width = width + "px";
      code.replaceChildren(codeBlock(src, { file: path.split("/").pop(), lang: "html" }));
    };
    const darkPath = kind === "hyperui" && e.dark ? path.replace(/\.html$/, "-dark.html") : null;
    const setDark = async (d) => { dark = d; if (darkPath) { const p = dark ? darkPath : path; const src = await getHtml(p); f.srcdoc = hyperDoc(src, dark); code.replaceChildren(codeBlock(src, { file: p.split("/").pop(), lang: "html" })); } else paint(); };
    const seg = (opts, cur, onPick) => h("div", { class: "seg", role: "group" }, opts.map(([v, label]) => h("button", { "aria-pressed": String(v === cur), onclick: (ev) => { $$("button", ev.currentTarget.parentNode).forEach((b) => b.setAttribute("aria-pressed", "false")); ev.currentTarget.setAttribute("aria-pressed", "true"); onPick(v); } }, label)));
    paint().catch(() => stage.replaceChildren(h("p", { class: "hint" }, "This file couldn't be read.")));
    const title = kind === "uiverse" ? `${e[0]} by ${e[2]}` : e.title;
    return [
      h("h2", { class: "modal-title" }, title),
      h("p", { class: "hint" }, kind === "uiverse" ? "From Uiverse (MIT). Credit the author when you use it." : `HyperUI, ${pretty(e.group)} / ${pretty(e.section)} (MIT)`),
      h("div", { class: "preview-bar" },
        kind === "hyperui" ? seg([[390, "Phone"], [768, "Tablet"], [1100, "Desktop"]], width, (v) => { width = v; f.style.width = v + "px"; }) : null,
        seg([[false, "Light"], [true, "Dark"]], false, setDark),
        h("button", { class: "btn", onclick: async () => copy(await getHtml(dark && darkPath ? darkPath : path), "HTML copied") }, ic("copy", 15), "Copy HTML"),
        h("button", { class: "btn", onclick: () => copy(`open "${state.data.root}/${path}"`, "Open command copied") }, ic("folder-open", 15), "Copy open command")),
      stage, h("h3", {}, "Code"), code,
    ];
  }, true);
}

// ================================================================= Overview
export function overview() {
  const { data, idx } = state;
  const items = data.items;
  const size = items.reduce((a, i) => a + i.size, 0);
  const hero = h("section", { class: "hero" },
    !items.some((i) => i.id === "paper-design-shaders") ? null : h("iframe", { class: "hero-shader", src: "lab/shader.html?preset=hero", tabindex: "-1", "aria-hidden": "true", title: "" }),
    h("div", { class: "hero-text" },
      h("h1", {}, `${fmt.format(items.length)} libraries, all on this computer.`),
      h("p", {}, `${bytes(size)} of components, effects, icons, fonts, sounds, skills and MCP servers, ready for your agents. Paste the mini prompt into one and it knows where everything is.`),
      h("div", { class: "hero-actions" },
        h("button", { class: "hero-search", onclick: copyPrompt }, ic("copy", 18), h("span", {}, "Copy mini prompt")),
        h("a", { class: "hero-note", href: "#live" }, "Watch what your agents use"), h("a", { class: "hero-note", href: "#skills" }, "Choose skills"), h("a", { class: "hero-note", href: "/dashboard/mcp/" }, "How the MCP works"))),
    !items.some((i) => i.id === "paper-design-shaders") ? null : h("button", { class: "hero-pause", "aria-pressed": "false", "aria-label": "Pause background animation",
      onclick: (ev) => { const b = ev.currentTarget, f = b.parentNode.querySelector(".hero-shader"), paused = b.getAttribute("aria-pressed") === "true";
        f.src = paused ? "lab/shader.html?preset=hero" : "about:blank"; b.setAttribute("aria-pressed", String(!paused));
        b.setAttribute("aria-label", paused ? "Pause background animation" : "Play background animation"); b.replaceChildren(ic(paused ? "pause" : "play", 15)); } }, ic("pause", 15)));

  const counts = {};
  for (const i of items) counts[i.category] = (counts[i.category] || 0) + 1;
  const drawers = h("div", { class: "drawers", role: "group", "aria-label": "Browse by category" },
    Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([cat, n]) => h("button", { class: "drawer", style: { flexGrow: n },
      title: `${catName(cat)}: ${plural(n, "library", "libraries")}`, onclick: () => { state.cats = new Set([cat]); go("libraries"); } },
      h("span", { class: "d-name" }, catName(cat)), h("span", { class: "d-count" }, fmt.format(n)))));

  const strip = (title, note, view, body) => h("section", { class: "ov-row" },
    h("div", { class: "ov-head" }, h("h2", {}, title), h("p", {}, note), h("button", { class: "link-btn", onclick: () => go(view) }, "Open ", title.toLowerCase(), ic("chevron-right", 15))), body);

  const uv = seeded(data.gallery.uiverse, 12);
  const icons = seeded(idx.iconLibs.flatMap((l) => l.svgSamples.slice(0, 12)), 40);
  const fonts = seeded(idx.fonts.filter((f) => f.item.id !== "google-fonts"), 2).concat(seeded(idx.fonts.filter((f) => f.item.id === "google-fonts"), 2));
  const sounds = seeded(idx.sounds.flatMap((i) => i.audio.slice(0, 40)), 10);
  const recent = [...items].sort((a, b) => b.added - a.added).slice(0, 8);
  const lic = {};
  for (const i of items) lic[licGroup(i.licence)] = (lic[licGroup(i.licence)] || 0) + 1;

  const fontRow = h("div", { class: "ov-fonts" }, fonts.map((f) => {
    const el = h("p", { class: "ov-font", style: { opacity: 0.2 } }, f.family);
    lazy(el, () => loadFace(f.file, el));
    return h("button", { class: "ov-font-btn", onclick: () => go("fonts") }, el, h("span", {}, f.item.id === "google-fonts" ? "Google Fonts" : "Fontsource"));
  }));

  return [hero, drawers,
    uv.length > 0 && strip("Components", `${fmt.format(data.gallery.uiverse.length + data.gallery.hyperui.length)} live previews, ${fmt.format(idx.comp.size)} named components in code`, "components",
      h("div", { class: "tiles ov-tiles" }, uv.map(uiverseTile))),
    demos().length > 0 && strip("Effects", "Running demos of the animation and 3D libraries you have", "effects", h("div", { class: "ov-effects" },
      ["three", "particles", "anime"].map((id) => demos().find((x) => x.id === id)).filter(Boolean).map((d) => demoCard(d, true)))),
    icons.length > 0 && strip("Icons", `${fmt.format(idx.svgTotal)} icons across ${plural(idx.iconLibs.length + idx.sets.length, "set")}`, "icons",
      h("div", { class: "strip big ov-icons" }, icons.map((p) => h("img", { src: fileUrl(p), alt: "", loading: "lazy", width: 40, height: 40 })))),
    fonts.length > 0 && strip("Fonts", `${plural(idx.fonts.length, "family", "families")} with live specimens`, "fonts", fontRow),
    sounds.length > 0 && strip("Sounds", `${plural(idx.sounds.reduce((a, i) => a + i.audioCount, 0), "sound file")}. Click one to hear it`, "sounds",
      h("div", { class: "pills" }, sounds.map((p) => h("button", { class: "pill-play", onclick: (e) => playFile(p, e.currentTarget) }, ic("play", 13), p.split("/").pop().replace(/\.\w+$/, ""))))),
    h("div", { class: "ov-split" },
      h("section", { class: "ov-row" }, h("div", { class: "ov-head" }, h("h2", {}, "Newest"), h("p", {}, "The last libraries you downloaded")),
        h("div", { class: "rows compact" }, recent.map((i) => h("button", { class: "row-lite", onclick: () => openLibrary(i.id) }, h("span", {}, i.name), h("span", { class: "muted" }, catName(i.category)))))),
      h("section", { class: "ov-row" }, h("div", { class: "ov-head" }, h("h2", {}, "Licences"), h("p", {}, "What you can reuse and how")),
        h("div", { class: "lic-bar" }, Object.entries(lic).sort((a, b) => b[1] - a[1]).map(([g, n]) => h("button", { class: "lic-seg " + groupCls(g), style: { flexGrow: n }, title: `${g}: ${n}`, "aria-label": `Show ${n} libraries: ${g}`,
          onclick: () => { state.lic = g; go("libraries"); } }))),
        h("ul", { class: "lic-legend" }, Object.entries(lic).sort((a, b) => b[1] - a[1]).map(([g, n]) => h("li", {}, h("i", { class: "lic-dot " + groupCls(g) }), `${g}: `, h("b", {}, fmt.format(n))))),
        h("p", { class: "hint" }, "Restricted means non-commercial, no-derivatives, Commons Clause or no licence stated. Check before shipping."))),
  ];
}
const groupCls = (g) => ({ "Open source": "open", "Creative Commons": "cc", Restricted: "restricted", Other: "other", "Not checked": "none" })[g];

// ================================================================= Libraries
export function libraries() {
  const { items } = state.data;
  const list = items.filter((i) => (!state.cats.size || state.cats.has(i.category)) && (state.lic === "all" || licGroup(i.licence) === state.lic) &&
    matches(i.name, i.id, i.category, i.licence, i.description, i.components?.map((c) => c[0]).join(" "), i.skills?.map((s) => s.name).join(" ")));
  const sorters = { name: (a, b) => a.name.localeCompare(b.name), size: (a, b) => b.size - a.size, newest: (a, b) => b.added - a.added, category: (a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name) };
  list.sort(sorters[state.sort]);
  const cats = [...new Set(items.map((i) => i.category))].sort();
  const catChips = h("div", { class: "chips" }, h("button", { class: "chip", "aria-pressed": String(!state.cats.size), onclick: () => { state.cats.clear(); window.ntRender(); } }, "All"),
    cats.map((c) => h("button", { class: "chip", "aria-pressed": String(state.cats.has(c)), onclick: () => { state.cats.has(c) ? state.cats.delete(c) : state.cats.add(c); window.ntRender(); } }, catName(c))));
  const licSel = h("select", { "aria-label": "Licence", onchange: (e) => { state.lic = e.target.value; window.ntRender(); } },
    ["all", "Open source", "Creative Commons", "Restricted", "Other", "Not checked"].map((g) => h("option", { value: g, selected: state.lic === g }, g === "all" ? "Any licence" : g)));
  const sort = h("select", { "aria-label": "Sort", onchange: (e) => { state.sort = e.target.value; window.ntRender(); } },
    [["name", "Name"], ["size", "Largest"], ["newest", "Newest"], ["category", "Category"]].map(([v, t]) => h("option", { value: v, selected: state.sort === v }, "Sort: " + t)));
  const rows = h("div", { class: "rows" },
    h("div", { class: "row head", "aria-hidden": "true" }, h("span", {}, "Library"), h("span", {}, "Category"), h("span", {}, "Licence"), h("span", { class: "num" }, "Size"), h("span", {}, "Contains")),
    list.map((i) => h("button", { class: "row", onclick: () => openLibrary(i.id) },
      h("span", { class: "name" }, hl(i.name), h("small", {}, i.description || i.path)),
      h("span", { class: "muted" }, catName(i.category)), h("span", {}, licBadge(i.licence)),
      h("span", { class: "num" }, bytes(i.size)), contains(i))));
  return [head("Libraries", `${fmt.format(list.length)} of ${fmt.format(items.length)} shown`, h("div", { class: "head-tools" }, licSel, sort)), catChips,
    list.length ? rows : empty("No library matches. Clear the search or pick another category.")];
}
function contains(i) {
  const p = [];
  if (i.componentCount) p.push(plural(i.componentCount, "component"));
  if (i.skills?.length) p.push(plural(i.skills.length, "skill"));
  if (i.mcp?.tools.length) p.push(plural(i.mcp.tools.length, "tool"));
  if (i.iconSets?.length) p.push(plural(i.iconSets.reduce((a, s) => a + s.total, 0), "icon"));
  else if (i.svgCount > 20) p.push(plural(i.svgCount, "SVG"));
  if (i.category === "fonts" && i.fontFiles?.length > 1) p.push(plural(i.fontFiles.length, "family", "families"));
  if (i.audioCount) p.push(plural(i.audioCount, "sound"));
  if (!p.length) p.push(plural(i.files, "file"));
  return h("span", { class: "has" }, p.slice(0, 3).join(", "));
}

// ================================================================= Components
export function components() {
  const tab = state.compTab || "live";
  const tabs = h("div", { class: "seg big", role: "tablist" }, [["live", "Live gallery"], ["shadcn", "shadcn registry"], ["index", "Every component by name"]].map(([v, t]) =>
    h("button", { role: "tab", "aria-pressed": String(tab === v), onclick: () => { state.compTab = v; window.ntRender(); } }, t)));
  const g = state.data.gallery;
  const body = tab === "live" ? liveGallery(g) : tab === "shadcn" ? shadcnGallery(g.shadcn) : componentIndex();
  return [head("Components", "See them working, read their code, copy what you need.", tabs), ...body];
}

function liveGallery(g) {
  const src = state.gSrc || "uiverse";
  const uvCats = [...new Set(g.uiverse.map((e) => e[0]))];
  const huCats = [...new Set(g.hyperui.map((e) => e.section))];
  const cat = state.gCat || "all";
  const srcSeg = h("div", { class: "chips" },
    [["uiverse", `Uiverse elements (${fmt.format(g.uiverse.length)})`], ["hyperui", `HyperUI sections (${fmt.format(g.hyperui.length)})`]].map(([v, t]) =>
      h("button", { class: "chip", "aria-pressed": String(src === v), onclick: () => { state.gSrc = v; state.gCat = "all"; window.ntRender(); } }, t)));
  const cats = src === "uiverse" ? uvCats : huCats;
  const catSel = h("select", { "aria-label": "Kind", onchange: (e) => { state.gCat = e.target.value; window.ntRender(); } },
    h("option", { value: "all" }, "Every kind"), cats.map((c) => h("option", { value: c, selected: cat === c }, pretty(c))));
  let list = src === "uiverse" ? g.uiverse.filter((e) => (cat === "all" || e[0] === cat) && matches(e[0], e[1], e[2]))
    : g.hyperui.filter((e) => (cat === "all" || e.section === cat) && matches(e.title, e.section, e.group));
  const p = pager(list, src === "uiverse" ? 48 : 18, src === "uiverse" ? uiverseTile : hyperTile);
  p.box.className = "tiles" + (src === "hyperui" ? " wide-tiles" : "");
  p.step();
  return [h("div", { class: "toolbar" }, srcSeg, catSel, h("span", { class: "count" }, plural(list.length, "preview"))),
    list.length ? [p.box, p.more] : empty("Nothing matches. Try “button”, “toggle”, “card” or “loader”.")];
}

function shadcnGallery(items) {
  const types = [...new Set(items.map((i) => i.type))].sort();
  const t = state.sType || "all";
  const chips = h("div", { class: "chips" }, ["all", ...types].map((x) => h("button", { class: "chip", "aria-pressed": String(t === x), onclick: () => { state.sType = x; window.ntRender(); } }, x === "all" ? "All" : pretty(x))));
  const list = items.filter((i) => (t === "all" || i.type === t) && matches(i.name, i.type, i.desc));
  const card = (i) => h("button", { class: "s-card", onclick: () => openShadcn(i) },
    i.thumb ? h("img", { src: fileUrl(i.thumb), alt: "", loading: "lazy" }) : codePeek(i),
    h("span", { class: "s-name" }, hl(pretty(i.name))), h("span", { class: "muted" }, pretty(i.type)));
  const p = pager(list, 60, card); p.box.className = "s-grid"; p.step();
  return [h("div", { class: "toolbar" }, chips, h("span", { class: "count" }, plural(list.length, "item"))), list.length ? [p.box, p.more] : empty("No registry item matches.")];
}
function codePeek(i) {
  const pre = h("pre", { class: "s-peek", "aria-hidden": "true" });
  lazy(pre, async () => {
    try {
      const d = JSON.parse(await fetchText(i.json));
      const src = (d.files?.[0]?.content || "").split("\n").filter((l) => l.trim() && !/^\s*(import|"use client"|'use client')/.test(l)).slice(0, 11).join("\n");
      pre.append(highlight(src, "tsx"));
    } catch { pre.append(i.name); }
  });
  return pre;
}
function openShadcn(i) {
  openModal(() => {
    const holder = h("div", { class: "code-holder" }, h("p", { class: "hint" }, "Loading…"));
    fetchText(i.json).then((t) => {
      const d = JSON.parse(t);
      holder.replaceChildren(...(d.files || []).map((f) => codeBlock(f.content || "", { file: f.path || f.target || "file", lang: "tsx" })));
    }).catch(() => holder.replaceChildren(h("p", { class: "hint" }, "Couldn't read this registry item.")));
    const cmd = `npx shadcn@latest add ${i.name}`;
    return [h("h2", { class: "modal-title" }, pretty(i.name)), h("p", { class: "hint" }, `shadcn/ui ${pretty(i.type)}${i.deps.length ? ", needs " + i.deps.join(", ") : ""}`),
      h("div", { class: "cmd" }, h("code", {}, cmd), copyBtn(cmd, "Copy")),
      i.thumb ? h("img", { class: "s-shot", src: fileUrl(i.thumb), alt: `${i.name} screenshot` }) : null, holder];
  }, true);
}

function componentIndex() {
  const all = [...state.idx.comp.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const list = all.filter(([name, libs]) => matches(name, pretty(name), libs.map((l) => l.it.name).join(" ")));
  const p = pager(list, 120, ([name, libs]) => h("div", { class: "c-row" }, h("span", { class: "name" }, hl(pretty(name)), h("small", {}, plural(libs.length, "library", "libraries"))),
    h("span", { class: "libs" }, libs.map((l) => h("button", { class: "lib-link", title: "Read the code", onclick: () => openCode(l.path, `${pretty(name)} from ${l.it.name}`) }, ic("code", 13), l.it.name)))));
  p.box.className = "rows"; p.step();
  return [h("div", { class: "toolbar" }, h("span", { class: "count" }, `${plural(list.length, "name")}, most common first. Click a library to read that version's code.`)),
    list.length ? [p.box, p.more] : empty("No component with that name. Try “dialog”, “card” or “tabs”.")];
}

// ================================================================= Skills
// What's in Claude Code's skills folder right now. Refreshed after every change.
let ccState = null;
const slugOf = (n) => n.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "").toLowerCase();
async function loadCC() { const d = await api("/api/skills"); ccState = d.ok ? d : { skills: [], dir: "", error: d.error }; return ccState; }
function ccOf(s) {                      // "on": neotools added this one. "yours": you already have one with this name.
  const own = ccState?.skills.find((x) => x.source === s.dir);
  if (own) return { is: "on", folder: own.folder };
  return ccState?.skills.some((x) => x.folder.toLowerCase() === slugOf(s.name)) ? { is: "yours" } : { is: "off" };
}
export function skillButtons(s, after) {
  const box = h("div", { class: "s-act" });
  const paint = () => {
    const st = ccOf(s), inP = picked.set.has(s.dir);
    box.replaceChildren(
      h("button", { class: "btn sm" + (inP ? " in" : ""), "aria-pressed": String(inP), title: "Name this skill in the mini prompt. Nothing is copied.", onclick: () => { picked.toggle(s.dir); paint(); bar(); after?.(); } }, ic(inP ? "check" : "terminal", 14), inP ? "In prompt" : "Add to prompt"),
      st.is === "yours" ? h("span", { class: "s-yours", title: "You have a skill with this name that neotools didn't add, so it stays as it is." }, "You have it")
        : h("button", { class: "switch", role: "switch", "aria-checked": String(st.is === "on"), "aria-label": `${s.name} in Claude Code`, title: st.is === "on" ? "Take it out of Claude Code" : "Copy it into Claude Code's skills folder", disabled: !ccState || !!ccState.error,
          onclick: async (e) => {
            e.currentTarget.disabled = true;
            const d = st.is === "on" ? await api("/api/skills/remove", { folder: st.folder }) : await api("/api/skills/add", { dir: s.dir });
            toast(!d.ok ? d.error : st.is === "on" ? `${s.name} is off in Claude Code` : `${s.name} is on. New Claude Code sessions will have it`);
            if (d.ok) sfx(st.is === "on" ? "toggle-off" : "toggle-on");
            await loadCC(); paint(); after?.(); box.querySelector(".switch")?.focus();
          } }, h("i", {}), "Claude Code"));
  };
  paint(); if (!ccState) loadCC().then(paint);
  return box;
}
function bar() {
  const n = picked.set.size;
  let el = $(".pick-bar");
  if (state.view !== "skills" || !n) { el?.remove(); return; }
  if (!el) { el = h("div", { class: "pick-bar", role: "region", "aria-label": "Your mini prompt" }); main().append(el); }
  el.replaceChildren(h("span", {}, `${plural(n, "skill")} in your prompt`), h("button", { class: "btn primary", onclick: copyPrompt }, ic("copy", 15), "Copy mini prompt"),
    h("button", { class: "btn ghost", onclick: () => { picked.clear(); window.ntRender(); } }, "Clear"));
}
const main = () => $("#main");
export function skills() {
  if (!ccState) loadCC().then(() => state.view === "skills" && window.ntRender());
  const f = state.skillF || "all", all = state.idx.skills;
  const keep = { all: () => true, on: (s) => ccOf(s).is !== "off", prompt: (s) => picked.set.has(s.dir) }[f] || (() => true);
  const list = all.filter((s) => keep(s) && matches(s.name, s.description, s.item.name)).sort((a, b) => a.name.localeCompare(b.name));
  const names = new Set(all.map((s) => slugOf(s.name)));
  const others = (ccState?.skills || []).filter((x) => !x.managed && !names.has(x.folder.toLowerCase()));
  const chips = h("div", { class: "chips" }), drawChips = () => chips.replaceChildren(...[["all", `All (${all.length})`], ["on", ccState ? `In Claude Code (${all.filter((s) => ccOf(s).is !== "off").length})` : "In Claude Code"], ["prompt", `In your prompt (${picked.set.size})`]].map(([v, t]) =>
    h("button", { class: "chip", "aria-pressed": String(f === v), onclick: () => { state.skillF = v; window.ntRender(); } }, t)));
  drawChips();
  const p = pager(list, 60, (s) => h("div", { class: "s-row" },
    h("button", { class: "s-open", onclick: () => openSkill(s, s.item) }, h("span", { class: "name" }, hl(s.name)), h("span", { class: "from" }, hl(s.item.name))),
    h("p", {}, hl(s.description || "No description in this skill.")), skillButtons(s, drawChips)));
  p.box.className = "rows"; p.step();
  queueMicrotask(bar);
  const none = { on: "None of these are in Claude Code yet. Use the switch on any skill.", prompt: "Your prompt has no skills yet. Use “Add to prompt” on any skill." }[f];
  return [head("Skills", "Two ways to use one: add it to your mini prompt, so any agent reads it from this folder, or switch it on in Claude Code, so every new session has it."), chips,
    ccState?.error ? h("p", { class: "hint" }, ccState.error) : null,
    list.length ? [p.box, p.more] : empty(!state.q && none || "No skill matches. Search by what you want done, like “animation” or “review”."),
    f === "on" && others.length ? [h("h2", { class: "section" }, `${plural(others.length, "more skill")} you added yourself`), h("p", { class: "section-note" }, "They aren't from this library, so neotools leaves them alone."),
      h("div", { class: "using" }, h("div", {}, others.map((x) => h("span", { class: "use" }, ic("sparkles", 14), x.folder))))] : null];
}

// ================================================================= Icons
let iconIndex = null;
async function getIconIndex() { if (!iconIndex) iconIndex = fetch("icon-index.json").then((r) => r.json()); return iconIndex; }
const setCache = new Map();
const getSet = (prefix) => { if (!setCache.has(prefix)) setCache.set(prefix, fetch(`/icons/iconify-json/json/${encodeURIComponent(prefix)}.json`).then((r) => r.json())); return setCache.get(prefix); };
function iconSvg(json, name, color) {
  const ic0 = json.icons[name] || (json.aliases?.[name] && json.icons[json.aliases[name].parent]);
  if (!ic0) return "";
  const W = ic0.width || json.width || 16, H = ic0.height || json.height || 16;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${ic0.left || 0} ${ic0.top || 0} ${W} ${H}">${ic0.body.replace(/currentColor/g, color)}</svg>`;
}
const svgImg = (svg, alt) => h("img", { src: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg), alt, title: alt, width: 32, height: 32 });

export function icons() {
  const color = state.iconColor || "#161a22";
  const sizeIn = h("input", { type: "range", min: 16, max: 64, value: state.iconSize || 28, "aria-label": "Icon size",
    oninput: (e) => { state.iconSize = +e.target.value; document.documentElement.style.setProperty("--icon-size", e.target.value + "px"); } });
  const colorIn = h("input", { type: "color", value: color, "aria-label": "Icon colour", onchange: (e) => { state.iconColor = e.target.value; window.ntRender(); } });
  document.documentElement.style.setProperty("--icon-size", (state.iconSize || 28) + "px");
  const tools = h("div", { class: "head-tools" }, h("label", { class: "inline" }, "Size", sizeIn), h("label", { class: "inline" }, "Colour", colorIn));
  const out = [head("Icons", state.q ? `Searching every icon name for “${state.q}”` : "Type in the search bar to look through every icon by name.", tools)];
  if (state.q.length >= 2) {
    const res = h("div", { class: "icon-results" }, h("p", { class: "hint" }, "Searching…"));
    out.push(res);
    searchIcons(state.q.toLowerCase(), color, res);
  } else {
    out.push(h("h2", { class: "section" }, "Icon libraries in folders"),
      h("div", { class: "rows" }, state.idx.iconLibs.sort((a, b) => b.svgCount - a.svgCount).map((i) => h("div", { class: "i-lib" },
        h("button", { class: "name-btn", onclick: () => openLibrary(i.id) }, i.name, h("small", {}, plural(i.svgCount, "SVG file"))),
        h("div", { class: "strip" }, i.svgSamples.slice(0, 36).map((p) => h("img", { src: fileUrl(p), alt: "", loading: "lazy", width: 40, height: 40 })))))));
    if (state.idx.sets.length) out.push(h("h2", { class: "section" }, `Iconify: ${plural(state.idx.sets.length, "set")}`), h("p", { class: "section-note" }, "Open a set to see it, or search by icon name above."),
      h("div", { class: "rows" }, state.idx.sets.slice(0, 300).map((s) => setRow(s, color))));
  }
  return out;
}
function setRow(s, color) {
  const wrap = h("div", { class: "set-wrap" });
  const btn = h("button", { class: "btn", "aria-expanded": "false" }, "Show icons");
  btn.onclick = async () => {
    const open = wrap.querySelector(".icon-grid");
    if (open) { open.remove(); btn.textContent = "Show icons"; btn.setAttribute("aria-expanded", "false"); return; }
    btn.textContent = "Loading…";
    const json = await getSet(s.prefix);
    wrap.append(iconGrid(json, Object.keys(json.icons).slice(0, 160), color, s));
    btn.textContent = "Hide icons"; btn.setAttribute("aria-expanded", "true");
  };
  wrap.append(h("div", { class: "i-lib" }, h("div", { class: "name" }, s.name, h("small", {}, `${plural(s.total, "icon")}, “${s.prefix}”${s.author ? ", by " + s.author : ""}`)),
    h("div", { class: "row-end" }, licBadge(s.licence), btn)));
  return wrap;
}
function iconGrid(json, names, color, set) {
  return h("div", { class: "icon-grid" }, names.map((n) => {
    const svg = iconSvg(json, n, color);
    return svg ? h("button", { class: "icon-cell", title: `${json.prefix}:${n}`, onclick: () => openIcon(json, n, set) }, svgImg(svg, n)) : null;
  }));
}
const SVG_SETS = { lucide: "icons/lucide-static/icons", tabler: "icons/tabler-icons/icons/outline" };
async function searchIcons(q, color, res) {
  const idx = await getIconIndex();
  if (state.q.toLowerCase() !== q) return;
  const hits = [];
  for (const [prefix, names] of Object.entries(idx)) {
    const m = names.split(" ").filter((n) => n.includes(q));
    if (m.length) hits.push([prefix, m.sort((a, b) => (a === q ? -1 : b === q ? 1 : a.length - b.length))]);
  }
  hits.sort((a, b) => b[1].length - a[1].length);
  const plain = !state.idx.sets.length;            // small download: SVG files instead of the Iconify sets
  const total = hits.reduce((a, [, m]) => a + m.length, 0);
  const sets = Object.fromEntries(state.idx.sets.map((s) => [s.prefix, s]));
  res.replaceChildren(h("p", { class: "count" }, `${plural(total, "icon")} in ${plural(hits.length, "set")}`),
    ...hits.slice(0, 40).map(([prefix, m]) => {
      const s = sets[prefix] || { name: prefix, prefix, licence: state.data.items.find((i) => SVG_SETS[prefix]?.startsWith(i.path + "/"))?.licence || "" };
      const box = h("section", { class: "icon-hit" }, h("div", { class: "i-hit-head" }, h("strong", {}, s.name), h("span", { class: "muted" }, `${plural(m.length, "match", "matches")}`), licBadge(s.licence)));
      if (plain) { box.append(h("div", { class: "strip big" }, m.slice(0, 96).map((n) => h("button", { class: "icon-cell", title: n, "aria-label": `Copy ${n} as SVG`, onclick: async () => copy(await fetchText(`${SVG_SETS[prefix]}/${n}.svg`), "SVG copied") }, h("img", { src: fileUrl(`${SVG_SETS[prefix]}/${n}.svg`), alt: "", loading: "lazy", width: 28, height: 28 }))))); return box; }
      lazy(box, async () => { const json = await getSet(prefix); box.append(iconGrid(json, m.slice(0, 48), color, s)); });
      return box;
    }), ...(hits.length ? [] : [empty("No icon name contains that. Try a shorter word like “arrow” or “user”.")]));
}
function openIcon(json, name, set) {
  const color = state.iconColor || "#161a22";
  const svg = iconSvg(json, name, color), raw = iconSvg(json, name, "currentColor");
  openModal(() => [h("h2", { class: "modal-title" }, name), h("p", { class: "hint" }, `${set.name || json.prefix}, licence: ${set.licence || "see set"}`),
    h("div", { class: "icon-big" }, svgImg(svg, name), svgImg(svg, name), svgImg(svg, name)),
    h("div", { class: "actions" }, copyBtn(raw, "Copy SVG", "SVG copied"), copyBtn(`${json.prefix}:${name}`, "Copy name", "Name copied")),
    codeBlock(raw, { file: `${json.prefix}-${name}.svg`, lang: "html" })]);
}

// ================================================================= Fonts
const faces = new Map();
export function loadFace(file, el) {
  const fam = "nt" + [...file].reduce((a, c) => (a * 33 + c.charCodeAt(0)) >>> 0, 5381);
  if (!faces.has(fam)) faces.set(fam, new FontFace(fam, `url(${fileUrl(file)})`).load().then((f) => (document.fonts.add(f), fam)));
  faces.get(fam).then((f) => { el.style.fontFamily = `"${f}", var(--body)`; el.style.opacity = ""; el.classList.remove("loading"); })
    .catch(() => { el.textContent = "This font file couldn't be loaded."; el.style.opacity = ""; });
}
export function fonts() {
  const src = state.fontSrc || "all";
  const text = state.specimen || "Sphinx of black quartz, judge my vow";
  const size = state.fontSize || 34;
  const list = state.idx.fonts.filter((f) => (src === "all" || (src === "google") === (f.item.id === "google-fonts")) && matches(f.family, f.item.name));
  const textIn = h("input", { class: "text-in grow", value: text, "aria-label": "Specimen text", oninput: (e) => { state.specimen = e.target.value; $$(".f-row .specimen").forEach((x) => (x.textContent = e.target.value || " ")); } });
  const sizeIn = h("input", { type: "range", min: 14, max: 96, value: size, "aria-label": "Size", oninput: (e) => { state.fontSize = +e.target.value; document.documentElement.style.setProperty("--spec-size", e.target.value + "px"); } });
  document.documentElement.style.setProperty("--spec-size", size + "px");
  const chips = h("div", { class: "chips" }, [["all", "All"], ["google", "Google Fonts"], ["fontsource", "Fontsource and others"]].map(([v, t]) =>
    h("button", { class: "chip", "aria-pressed": String(src === v), onclick: () => { state.fontSrc = v; window.ntRender(); } }, t)));
  const p = pager(list, 80, (f) => {
    const sp = h("div", { class: "specimen loading" }, text);
    lazy(sp, () => loadFace(f.file, sp));
    return h("button", { class: "f-row", onclick: () => openFont(f) }, h("div", { class: "name" }, hl(f.family), h("small", {}, f.item.id === "google-fonts" ? `Google Fonts, ${(f.lic || "").toUpperCase()}` : f.item.path)), sp);
  });
  p.box.className = "rows"; p.step();
  return [head("Fonts", `${plural(list.length, "family", "families")}. Type your own text to compare them.`), h("div", { class: "toolbar" }, chips, textIn, h("label", { class: "inline" }, "Size", sizeIn)),
    list.length ? [p.box, p.more] : empty("No font family has that name.")];
}
function openFont(f) {
  openModal(() => {
    const els = [];
    const mk = (tag, cls, txt) => { const e = h(tag, { class: cls, style: { opacity: 0.2 } }, txt); els.push(e); return e; };
    const out = [h("h2", { class: "modal-title" }, f.family), h("p", { class: "hint" }, f.file),
      mk("p", "f-display", f.family),
      h("div", { class: "waterfall" }, [72, 48, 32, 22, 16, 13].map((s) => { const e = mk("p", "", state.specimen || "Sphinx of black quartz, judge my vow"); e.style.fontSize = s + "px"; return h("div", {}, h("span", { class: "muted" }, s + "px"), e); })),
      mk("p", "glyphs", "ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 !?&@#%(){}[]/\\*+=<>€$£ “quotes” — –"),
      h("h3", {}, "Use it in CSS"),
      codeBlock(`@font-face {\n  font-family: "${f.family}";\n  src: url("${state.data.root}/${f.file}");\n  font-display: swap;\n}`, { file: "font-face.css", lang: "css" })];
    els.forEach((e) => loadFace(f.file, e));
    return out;
  }, true);
}

// ================================================================= Sounds
let actx;
async function drawWave(canvas, path) {
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    const buf = await actx.decodeAudioData(await (await fetch(fileUrl(path))).arrayBuffer());
    const d = buf.getChannelData(0), w = canvas.width = canvas.clientWidth * 2, hh = canvas.height = canvas.clientHeight * 2;
    const g = canvas.getContext("2d"), step = Math.max(1, Math.floor(d.length / (w / 3)));
    g.fillStyle = getComputedStyle(canvas).color;
    for (let x = 0, i = 0; i < d.length; i += step, x += 3) {
      let peak = 0; for (let j = i; j < i + step && j < d.length; j++) peak = Math.max(peak, Math.abs(d[j]));
      const bh = Math.max(2, peak * hh * 0.9); g.fillRect(x, (hh - bh) / 2, 2, bh);
    }
    canvas.nextElementSibling.textContent = buf.duration < 1 ? Math.round(buf.duration * 1000) + " ms" : buf.duration.toFixed(1) + " s";
  } catch { canvas.replaceWith(h("span", { class: "muted" }, "No waveform")); }
}
export function sounds() {
  const lib = state.sndLib || "all";
  const libs = state.idx.sounds;
  const chips = h("div", { class: "chips" }, h("button", { class: "chip", "aria-pressed": String(lib === "all"), onclick: () => { state.sndLib = "all"; window.ntRender(); } }, "All"),
    libs.map((i) => h("button", { class: "chip", "aria-pressed": String(lib === i.id), onclick: () => { state.sndLib = i.id; window.ntRender(); } }, `${i.name} (${fmt.format(i.audioCount)})`)));
  const files = libs.filter((i) => lib === "all" || i.id === lib).flatMap((i) => i.audio.filter((p) => /\.(mp3|wav|ogg|m4a)$/i.test(p)).filter((p) => !/\.ogg$/i.test(p) || !i.audio.includes(p.replace(/\.ogg$/i, ".mp3")))
    .map((p) => [p, i])).filter(([p, i]) => matches(p.split("/").pop(), i.name, p.split("/").slice(-2, -1)[0]));
  const p = pager(files, 60, ([path, it]) => {
    const cv = h("canvas", { class: "wave" });
    const card = h("button", { class: "snd-card", onclick: (e) => playFile(path, e.currentTarget) },
      h("span", { class: "snd-top" }, h("span", { class: "play" }, ic("play", 13)), h("span", { class: "fn" }, hl(path.split("/").pop().replace(/\.\w+$/, "")))),
      cv, h("span", { class: "dur muted" }, ""), h("span", { class: "snd-lib muted" }, it.name + " / " + path.split("/").slice(-2, -1)[0]));
    lazy(card, () => drawWave(cv, path));
    return card;
  });
  p.box.className = "snd-grid"; p.step();
  return [head("Sounds", "Click a card to play it. Waveforms are drawn from the real files."), chips, h("div", { class: "toolbar" }, h("span", { class: "count" }, plural(files.length, "sound"))),
    files.length ? [p.box, p.more] : empty("No sound matches. Try “click”, “pop”, “success” or “error”.")];
}

// ================================================================= Effects lab
export const DEMOS = [
  { id: "shader", title: "Mesh gradient shader", lib: "paper-design-shaders", file: "lab/shader.html" },
  { id: "three", title: "3D torus knot", lib: "three", file: "lab/three.html" },
  { id: "particles", title: "Linked particles", lib: "tsparticles-slim", file: "lab/particles.html" },
  { id: "anime", title: "Staggered grid", lib: "animejs", file: "lab/anime.html" },
  { id: "motion", title: "Spring animation", lib: "motion", file: "lab/motion.html" },
  { id: "confetti", title: "Confetti bursts", lib: "canvas-confetti", file: "lab/confetti.html" },
  { id: "animatecss", title: "20 CSS animations", lib: "animate.css", file: "lab/animatecss.html" },
  { id: "spinkit", title: "12 CSS spinners", lib: "spinkit", file: "lab/spinkit.html" },
  { id: "rough", title: "Hand-drawn notes", lib: "rough-notation", file: "lab/rough.html" },
  { id: "scroll", title: "Smooth scroll reveals", lib: "lenis", file: "lab/scroll.html" },
  { id: "vanta", title: "Vanta net background", lib: "vanta", file: "lab/vanta.html" },
];
const demos = () => DEMOS.filter((d) => state.data.items.some((i) => i.id === d.lib));
const runObs = new IntersectionObserver((entries) => {
  for (const e of entries) { const f = e.target.querySelector("iframe"); if (!f) continue;
    if (e.isIntersecting && !state.demosPaused) { if (f.dataset.src && f.src !== new URL(f.dataset.src, location.href).href) f.src = f.dataset.src; }
    else if (f.src && !f.src.endsWith("about:blank")) f.src = "about:blank"; }
}, { rootMargin: "100px" });
function demoCard(d, mini = false) {
  const it = state.data.items.find((i) => i.id === d.lib);
  const f = h("iframe", { "data-src": d.file, title: d.title, loading: "lazy" });
  const card = h("article", { class: "demo" + (mini ? " mini" : "") }, h("div", { class: "demo-stage" }, f),
    h("div", { class: "demo-cap" }, h("div", {}, h("strong", {}, d.title), h("button", { class: "link-btn", onclick: () => it && openLibrary(it.id) }, it ? it.name : d.lib)),
      mini ? null : h("div", { class: "row-end" }, it ? licBadge(it.licence) : null,
        h("button", { class: "icon-btn", title: "Replay", "aria-label": `Replay ${d.title}`, onclick: () => { f.src = "about:blank"; setTimeout(() => (f.src = d.file), 30); } }, ic("rotate-ccw", 16)),
        h("button", { class: "icon-btn", title: "Full size", "aria-label": `Open ${d.title} full size`, onclick: () => openModal(() => [h("h2", { class: "modal-title" }, d.title), h("iframe", { class: "demo-full", src: d.file, title: d.title })], true) }, ic("maximize-2", 16)))));
  runObs.observe(card);
  return card;
}
export function effects() {
  const list = demos().filter((d) => matches(d.title, d.lib));
  const others = state.data.items.filter((i) => i.category === "effects" && !DEMOS.some((d) => d.lib === i.id) && matches(i.name));
  const paused = !!state.demosPaused;
  const toggle = h("button", { class: "btn", "aria-pressed": String(paused), onclick: () => { state.demosPaused = !paused; window.ntRender(); } },
    ic(paused ? "play" : "pause", 15), paused ? "Play demos" : "Pause demos");
  return [head("Effects lab", "Each demo runs the real library from your folders. They pause when you scroll past.", toggle),
    list.length || others.length ? h("div", { class: "demos" }, list.map((d) => demoCard(d))) : empty(state.q ? "No effect matches. Clear the search to see them all." : "No effect libraries downloaded yet. Get them with: python3 neotools.py get starter"),
    others.length ? [h("h2", { class: "section" }, "More effect libraries (React, no live demo here)"),
      h("div", { class: "rows" }, others.map((i) => h("button", { class: "row-lite", onclick: () => openLibrary(i.id) }, h("span", {}, hl(i.name)), h("span", { class: "muted" }, i.componentCount ? plural(i.componentCount, "component") : bytes(i.size)))))] : null];
}

// ================================================================= MCP
export function mcp() {
  const list = state.data.items.filter((i) => i.category === "mcp" && matches(i.name, i.mcp?.package, i.mcp?.tools.join(" ")));
  return [head("MCP servers", "What each server can do, and the command to add it to Claude Code.", h("a", { class: "btn", href: "/dashboard/mcp/" }, "How the neotools MCP works")),
    list.length ? null : empty(state.q ? "No server matches that." : "No other MCP servers downloaded yet. See the list with: python3 neotools.py list --category mcp"),
    h("div", { class: "mcp-list" }, list.map((i) => {
      const key = i.id.replace(/^modelcontextprotocol-server-/, "").replace(/-mcp$/, "");
      const cmd = i.mcp.run ? `claude mcp add ${key} -- ${i.mcp.run}` : "";
      return h("article", { class: "mcp" },
        h("div", { class: "mcp-head" }, h("button", { class: "name-btn", onclick: () => openLibrary(i.id) }, hl(i.name), h("small", {}, i.mcp.package || i.path)), licBadge(i.licence)),
        i.description ? h("p", { class: "lede" }, i.description) : null,
        i.mcp.tools.length ? h("div", { class: "tool-chips" }, i.mcp.tools.slice(0, 14).map((t) => h("code", {}, hl(t))), i.mcp.tools.length > 14 ? h("span", { class: "muted" }, `+${i.mcp.tools.length - 14} more`) : null)
          : h("p", { class: "hint" }, "No tool names found in the package. Open it to read the README."),
        cmd ? h("div", { class: "cmd" }, h("code", {}, cmd), copyBtn(cmd, "Copy")) : h("p", { class: "hint" }, "Not a single runnable server. See its README."));
    }))];
}

// ================================================================= Not downloaded
export function links() {
  const list = state.data.links.filter((l) => matches(l.name, l.category, l.note, l.tier)).sort((a, b) => a.tier.localeCompare(b.tier) || a.name.localeCompare(b.name));
  return [head("Not downloaded", "Kept as links because they're paid, gated or can't be re-shared."),
    h("div", { class: "rows" }, list.map((l) => h("a", { class: "row link-row", href: l.source, target: "_blank", rel: "noopener noreferrer" },
      h("span", { class: "name" }, hl(l.name), h("small", {}, l.source.replace(/^https:\/\/(www\.)?/, ""))), h("span", { class: "muted" }, catName(l.category)),
      h("span", {}, h("span", { class: "lic " + (l.tier === "paid" ? "restricted" : "") }, l.tier === "paid" ? "Paid" : "Free on their site")),
      h("span", { class: "muted wide-note", title: l.note }, l.note || ""), ic("arrow-up-right", 15))))];
}
