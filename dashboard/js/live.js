// Live: what your agents are using right now, from the local activity log.
// Agents write these values, so everything here is rendered as text and nothing is a link they chose.
import { state, $, h, ic, plural, api, copy, home, toast } from "./core.js";
import { openLibrary, openSkill } from "./ui.js";

const STATE = { working: "Working", waiting: "Waiting for you", blocked: "Blocked", idle: "Connected, quiet", done: "Done", ended: "Ended" };
const KIND = { skill: "sparkles", library: "package", component: "component", icon: "shapes", font: "type", sound: "audio-lines", mcp: "plug", file: "file-text" };
const NAMES = { "claude-code": "Claude Code", "codex-mcp-client": "Codex", "claude-ai": "Claude", "cursor-vscode": "Cursor" };
const agentName = (c) => NAMES[c] || c;
const ago = (s) => s < 10 ? "now" : s < 60 ? `${Math.floor(s)}s ago` : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86400)} d ago`;
let skew = 0;                       // server clock minus browser clock
const when = (t) => h("time", { "data-t": t }, ago(Date.now() / 1000 + skew - t));

const findSkill = (name) => state.idx.skills.find((s) => s.name.toLowerCase() === String(name).toLowerCase());
function chip(u) {
  const inner = [ic(KIND[u.kind] || "box", 14), h("span", {}, u.name)];
  const sk = u.kind === "skill" && findSkill(u.name), lib = u.kind === "library" && state.data.items.find((i) => i.id === u.name);
  const open = sk ? () => openSkill(sk, sk.item) : lib ? () => openLibrary(lib.id) : null;
  return open ? h("button", { class: "use", title: `Open this ${u.kind}`, onclick: open }, inner) : h("span", { class: "use", title: u.kind }, inner);
}

const openSet = new Set();
function eventRow(e) {
  if (e.ev === "flags") {
    const f = e.set, bits = [f.status && STATE[f.status], f.task, f.note, f.flags?.length && f.flags.join(", ")].filter(Boolean);
    return h("li", { class: "ev flagged" }, ic("badge-check", 15), h("span", {}, "Set flags: ", bits.join(" / ") || (f.using || []).map((u) => u.name).join(", ") || "cleared"), when(e.t));
  }
  return h("li", { class: "ev" + (e.ok ? "" : " bad") }, ic(e.ok ? "check" : "x", 15), h("span", {}, e.label || e.tool, e.used?.length ? [": ", h("b", {}, e.used.map((u) => u.name).join(", "))] : null, e.ok ? null : " (refused)"), when(e.t));
}
function session(s) {
  const more = h("details", { class: "evs", open: openSet.has(s.sid), ontoggle: (e) => openSet[e.currentTarget.open ? "add" : "delete"](s.sid) },
    h("summary", {}, s.calls ? `${plural(s.calls, "call")} to the library` : "What it reported"), h("ol", {}, s.events.map(eventRow)));
  return h("article", { class: "session " + s.state },
    h("header", {}, h("h2", {}, agentName(s.client)), s.project ? h("span", { class: "muted", title: home(s.cwd || "") }, `in ${s.project}`) : null,
      h("span", { class: "st" }, h("i", {}), STATE[s.state] || s.state), when(s.last)),
    s.task ? h("p", { class: "task" }, s.task) : s.live ? h("p", { class: "task none" }, "No task flagged yet") : null,
    s.note && !(s.state === "working" && ["blocked", "waiting"].includes(s.status)) ? h("p", { class: "note" }, s.note) : null,
    s.flags.length ? h("div", { class: "flags", "aria-label": "Flags" }, s.flags.map((f) => h("span", { class: "flag" }, f))) : null,
    s.live && s.now.length ? h("div", { class: "using" }, h("h3", {}, "Using now"), h("div", {}, s.now.map(chip))) : null,
    !s.live && s.used.length ? h("div", { class: "using" }, h("h3", {}, "Used"), h("div", {}, s.used.slice(0, 14).map(chip))) : null,
    more);
}

// ---------- the mini prompt, with the skills you picked ----------
export const picked = {
  set: new Set((() => { try { return JSON.parse(localStorage.getItem("nt-picked")) || []; } catch { return []; } })()),
  save() { localStorage.setItem("nt-picked", JSON.stringify([...this.set])); },
  toggle(dir) { this.set.has(dir) ? this.set.delete(dir) : this.set.add(dir); this.save(); },
  clear() { this.set.clear(); this.save(); },
};
export const getPrompt = () => api("/api/prompt", { skills: [...picked.set] });
export async function copyPrompt() {
  const d = await getPrompt();
  if (d.ok) copy(d.prompt, picked.set.size ? `Mini prompt copied, with ${plural(picked.set.size, "skill")}` : "Mini prompt copied"); else toast(d.error);
}
export function promptCard() {
  const pre = h("pre", { class: "prompt", tabindex: "0", "aria-label": "Mini prompt" }, "…");
  getPrompt().then((d) => { pre.textContent = d.ok ? d.prompt : d.error; });
  const n = picked.set.size;
  return h("section", { class: "prompt-card" },
    h("div", { class: "prompt-head" }, h("div", {}, h("h2", {}, "Mini prompt"),
      h("p", {}, "Paste this into Claude Code, Codex, Cursor or any agent that can read files on this computer. It says where your library is and asks the agent to set flags, so its work shows up here.")),
      h("button", { class: "btn primary", onclick: copyPrompt }, ic("copy", 15), "Copy mini prompt")),
    h("p", { class: "hint" }, n ? `Includes ${plural(n, "skill")} you picked. ` : "No skills picked, so the agent finds its own. ", h("button", { class: "link-btn", onclick: () => window.ntGo("skills") }, n ? "Change skills" : "Pick skills")),
    pre);
}

// ---------- polling ----------
let last = null, sig = "", box = null;
function draw() {
  if (!box?.isConnected || !last) return;
  const live = last.sessions.filter((s) => s.live), past = last.sessions.filter((s) => !s.live);
  const quiet = last.connected_quiet ? h("p", { class: "hint" }, `${plural(last.connected_quiet, "agent")} connected through MCP, nothing used yet.`) : null;
  box.replaceChildren(...[
    live.length ? h("div", { class: "sessions" }, live.map(session)) : h("div", { class: "live-empty" }, h("h2", {}, "No agent is using the library right now"), h("p", {}, "Give an agent the mini prompt below, or ask one that has the neotools MCP to use it. It shows up here within a couple of seconds.")),
    quiet,
    past.length ? h("details", { class: "past", open: openSet.has("past"), ontoggle: (e) => { if (e.target === e.currentTarget) openSet[e.currentTarget.open ? "add" : "delete"]("past"); } }, h("summary", {}, `Earlier (${past.length})`),
      last.top_skills.length ? h("div", { class: "using" }, h("h3", {}, "Skills used most"), h("div", {}, last.top_skills.map((s) => chip({ kind: "skill", name: s.name })))) : null,
      h("div", { class: "sessions" }, past.map(session)),
      h("button", { class: "btn", onclick: async () => { const d = await api("/api/activity/clear", {}); toast(d.ok ? "History cleared" : d.error); sig = ""; poll(); } }, "Clear history")) : null,
  ].filter(Boolean));
}
async function poll() {
  if (document.hidden) return;
  const d = await api("/api/activity");
  const dot = $("#nav .live-n");
  if (!d.ok) { if (box?.isConnected && !last) box.replaceChildren(h("p", { class: "hint" }, d.error)); return; }
  skew = d.now - Date.now() / 1000;
  const s = JSON.stringify([d.sessions, d.connected_quiet]);
  last = d;
  const n = d.sessions.filter((x) => ["working", "blocked", "waiting"].includes(x.state)).length;
  state.liveN = n;
  if (dot) { dot.textContent = n || ""; dot.classList.toggle("on", n > 0); dot.title = n ? `${plural(n, "agent")} active` : ""; }
  if (s !== sig && !box?.contains(document.activeElement?.closest?.(".use, button"))) { sig = s; draw(); }
  for (const t of document.querySelectorAll("time[data-t]")) t.textContent = ago(d.now - t.dataset.t);
}
export function startPolling() {
  let n = 0;
  setInterval(() => { if (state.view === "live" || ++n % 4 === 0) poll(); }, 2000);
  document.addEventListener("visibilitychange", poll);
  poll();
}
export function live() {
  box = h("div", { class: "live", "aria-live": "off" }, h("p", { class: "hint" }, "Loading…"));
  sig = "";
  queueMicrotask(() => { draw(); poll(); });
  return [h("header", { class: "view-head" }, h("div", {}, h("h1", {}, "Live"), h("p", {}, "What your agents are using from this library, and the flags they set. It only sees neotools: calls to its MCP, and flags. The log stays on this computer."))),
    box, promptCard()];
}
