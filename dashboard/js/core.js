// Shared helpers. Every string that comes from a downloaded file goes into the DOM as text
// (textContent / text nodes), never as HTML. SVG previews load through <img> or a sandboxed iframe.

export const state = {
  data: null, idx: null, view: "overview", q: "",
  cats: new Set(), lic: "all", sort: "name", sound: localStorage.getItem("nt-sound") === "1",
  theme: localStorage.getItem("nt-theme") || "light",
};
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const fmt = new Intl.NumberFormat("en");
const plr = new Intl.PluralRules("en");
export const plural = (n, one, many = one + "s") => `${fmt.format(n)} ${plr.select(n) === "one" ? one : many}`;

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}

// Lucide icons, pre-sanitised by scan.py into geometry-only JSON.
let ICONS = {};
export async function loadIcons() {
  try { ICONS = await (await fetch("ui-icons.json")).json(); } catch { ICONS = {}; }
}
export function ic(name, size = 18, cls = "ic") {
  const ns = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(ns, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor",
    "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", class: cls })) s.setAttribute(k, v);
  for (const [tag, attrs] of ICONS[name] || []) {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    s.append(el);
  }
  return s;
}

export const fileUrl = (p) => "/" + p.split("/").map(encodeURIComponent).join("/");
export const bytes = (n) => n >= 1e9 ? (n / 1e9).toFixed(2) + " GB" : n >= 1e6 ? (n / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1e3)) + " KB";
export const pretty = (s) => String(s).replace(/[-_]+/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
export const home = (p) => String(p).replace(/^\/Users\/[^/]+/, "~");
export const CATS = {
  components: "Components", effects: "Effects", sounds: "Sounds", icons: "Icons", fonts: "Fonts", skills: "Skills",
  mcp: "MCP", "design-tokens": "Tokens", illustrations: "Illustrations", directories: "Directories",
};
export const catName = (c) => CATS[c] || pretty(c);

export function hl(text, q = state.q) {
  text = String(text ?? "");
  if (!q) return text;
  const frag = document.createDocumentFragment();
  const lower = text.toLowerCase(), ql = q.toLowerCase();
  let i = 0, j;
  while ((j = lower.indexOf(ql, i)) !== -1) { frag.append(text.slice(i, j), h("mark", {}, text.slice(j, j + q.length))); i = j + q.length; }
  frag.append(text.slice(i));
  return frag;
}
export const matches = (...fields) => !state.q || fields.some((f) => String(f ?? "").toLowerCase().includes(state.q.toLowerCase()));

export function licClass(l) {
  if (!l) return "none";
  if (/commons clause|gpl|no charge|standard|fair use|non-?commercial|no licence/i.test(l)) return "restricted";
  if (/^cc|cc0|cc-by/i.test(l)) return "cc";
  if (/mit|apache|isc|bsd|ofl|unlicense|zlib/i.test(l)) return "open";
  return "";
}
export function licGroup(l) {
  if (!l) return "Not checked";
  const c = licClass(l);
  return c === "open" ? "Open source" : c === "cc" ? "Creative Commons" : c === "restricted" ? "Restricted" : "Other";
}
export const licBadge = (l) => h("span", { class: "lic " + licClass(l), title: l || "Licence not checked yet" }, l || "Not checked");

export function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 1900);
}
export async function copy(text, msg = "Copied") {
  try { await navigator.clipboard.writeText(text); toast(msg); sfx("copy"); }
  catch { toast("Copy failed. Select the text and copy it by hand."); }
}

// The dashboard's own API (dashboard/server.py). Pass a body to POST. Never throws.
export async function api(path, body) {
  try {
    const r = await fetch(path, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return await r.json();
  } catch { return { ok: false, error: "The dashboard server isn't answering. Start it again with: python3 neotools.py start" }; }
}

// UI sounds from the library's own uisfx pack. Off by default.
const SFX = {};
export function sfx(name) {
  if (!state.sound) return;
  const a = (SFX[name] ||= new Audio(`/sounds/uisfx/sounds/studio/${name}.mp3`));
  a.volume = 0.35; a.currentTime = 0; a.play().catch(() => {});
}

// Run fn(el) once el is near the viewport; returns the element.
const lazyObs = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { lazyObs.unobserve(e.target); e.target._lazy?.(e.target); }
}, { rootMargin: "400px" });
export function lazy(el, fn) { el._lazy = fn; lazyObs.observe(el); return el; }

// A button that copies, with an icon.
export const copyBtn = (text, label = "Copy", msg) =>
  h("button", { class: "btn", onclick: (e) => { e.stopPropagation(); copy(typeof text === "function" ? text() : text, msg || label + "ed"); } }, ic("copy", 15), label);

export function empty(msg, action) { return h("div", { class: "empty" }, h("p", {}, msg), action || null); }

export const player = new Audio();
export function playFile(p, btn) {
  $$(".playing").forEach((b) => b.classList.remove("playing"));
  if (btn && player.dataset.src === p && !player.paused) { player.pause(); return; }
  player.src = fileUrl(p); player.dataset.src = p; player.currentTime = 0;
  player.play().then(() => btn?.classList.add("playing")).catch(() => toast("This file couldn't be played in the browser."));
  player.onended = () => btn?.classList.remove("playing");
}
