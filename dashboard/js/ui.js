// Side panel, modal and the detail sheets for libraries, skills and MCP servers.
import { state, $, h, ic, fmt, plural, bytes, catName, licBadge, copyBtn, fileUrl, pretty, home, playFile, sfx } from "./core.js";
import { markdown, codeBlock } from "./render.js";
import { skillButtons } from "./views.js";

let lastFocus = null;
// While a panel or modal is open, the page behind it can't be reached by keyboard or screen reader.
function setInert(on) { for (const s of [".side", ".shell"]) { const el = $(s); if (el) el.inert = on; } }
export function openPanel(build) {
  const panel = $("#panel"), body = $("#panel-body");
  lastFocus = document.activeElement;
  body.replaceChildren(...[build()].flat().filter(Boolean));
  panel.classList.add("open"); panel.setAttribute("aria-hidden", "false"); panel.scrollTop = 0; setInert(true);
  $("#scrim").classList.add("show");
  $("#panel-close").focus(); sfx("expand");
}
export function openModal(build, wide = false) {
  const m = $("#modal"), body = $("#modal-body");
  lastFocus = document.activeElement;
  body.replaceChildren(...[build()].flat().filter(Boolean));
  m.classList.toggle("wide", wide);
  m.classList.add("open"); m.setAttribute("aria-hidden", "false"); setInert(true);
  $("#scrim").classList.add("show");
  $("#modal-close").focus(); sfx("expand");
}
export function closeAll() {
  const was = $("#panel").classList.contains("open") || $("#modal").classList.contains("open");
  for (const id of ["#panel", "#modal"]) { $(id).classList.remove("open"); $(id).setAttribute("aria-hidden", "true"); }
  $("#scrim").classList.remove("show"); setInert(false);
  $("#modal-body").replaceChildren();          // stops iframes/audio in the modal
  if (was) { sfx("collapse"); (lastFocus && lastFocus !== document.body && lastFocus.isConnected ? lastFocus : $("#main")).focus(); }
  return was;
}
export const isOpen = () => $("#panel").classList.contains("open") || $("#modal").classList.contains("open");

const kv = (rows) => h("dl", { class: "kv" }, rows.filter(Boolean).map(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]));
const extLink = (url) => /^https:\/\//.test(url) ? h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, url.replace(/^https:\/\/(www\.)?/, ""), ic("arrow-up-right", 13)) : url;
const openCmd = (path) => `open "${state.data.root}/${path}"`;

export async function fetchText(path) {
  const r = await fetch(fileUrl(path));
  if (!r.ok) throw new Error(r.status);
  return r.text();
}

export function openLibrary(id) {
  const it = state.data.items.find((i) => i.id === id);
  if (!it) return;
  openPanel(() => {
    const out = [
      h("p", { class: "eyebrowless" }, catName(it.category)),
      h("h2", { id: "panel-title" }, it.name),
      it.description ? h("p", { class: "lede" }, it.description) : null,
      h("div", { class: "actions" },
        h("button", { class: "btn primary", onclick: () => navigator.clipboard.writeText(openCmd(it.path)).then(() => import("./core.js").then((c) => c.toast("Paste it in Terminal to open the folder"))) }, ic("folder-open", 15), "Copy open command"),
        it.source && /^https:/.test(it.source) ? h("a", { class: "btn", href: it.source, target: "_blank", rel: "noopener noreferrer" }, ic("external-link", 15), "Source") : null),
      kv([
        ["Licence", licBadge(it.licence)],
        ["Size", `${bytes(it.size)} in ${plural(it.files, "file")}`],
        it.version ? ["Version", it.version] : null,
        it.creditLine ? ["Credit", it.creditLine] : null,
        ["Folder", h("code", { class: "path" }, home(`${state.data.root}/${it.path}`))],
      ]),
    ];
    const ex = Object.entries(it.exts || {});
    if (ex.length) {
      const tot = ex.reduce((a, [, n]) => a + n, 0);
      out.push(h("h3", {}, "What's inside"),
        h("div", { class: "types", "aria-hidden": "true" }, ex.map(([, n]) => h("span", { style: { flexGrow: n } }))),
        h("div", { class: "types-legend" }, ex.map(([e, n]) => h("span", {}, `${e} ${Math.round((n / tot) * 100)}%`))));
    }
    if (it.mcp) out.push(...mcpBlock(it));
    if (it.componentCount) {
      const list = h("div", { class: "comp-chips" }, it.components.slice(0, 400).map(([name, path]) =>
        h("button", { class: "chip-btn", onclick: () => openCode(path, `${pretty(name)} from ${it.name}`) }, pretty(name))));
      out.push(h("h3", {}, `${plural(it.componentCount, "component")}`), h("p", { class: "hint" }, "Click one to read its code."), list);
    }
    if (it.skills?.length) out.push(h("h3", {}, plural(it.skills.length, "skill")),
      h("div", { class: "mini-list" }, it.skills.slice(0, 80).map((s) => h("button", { class: "mini", onclick: () => openSkill(s, it) },
        h("strong", {}, s.name), h("span", {}, s.description || "")))));
    if (it.iconSets?.length) out.push(h("h3", {}, `${fmt.format(it.iconSets.length)} icon sets`), h("p", { class: "hint" }, "Search all of them from the Icons view."));
    else if (it.svgSamples?.length) out.push(h("h3", {}, `${plural(it.svgCount, "SVG file")}`),
      h("div", { class: "strip big" }, it.svgSamples.map((p) => h("img", { src: fileUrl(p), alt: p.split("/").pop(), loading: "lazy", title: p.split("/").pop() }))));
    if (it.category === "fonts" && it.fontFiles?.length) {
      const fam = "pf-" + it.id.replace(/\W/g, "");
      const sp = h("p", { class: "specimen-big", style: { opacity: 0.25 } }, "Aa Gg Rr 0123 Sphinx of black quartz, judge my vow");
      new FontFace(fam, `url(${fileUrl(it.fontFiles[0].file)})`).load().then((f) => { document.fonts.add(f); sp.style.fontFamily = `"${fam}"`; sp.style.opacity = 1; }).catch(() => {});
      out.push(h("h3", {}, it.fontFiles.length > 1 ? `${plural(it.fontFiles.length, "family", "families")}, first shown` : "Specimen"), sp);
    }
    if (it.audio?.length) out.push(h("h3", {}, plural(it.audioCount, "sound")),
      h("div", { class: "pills" }, it.audio.slice(0, 30).map((p) => h("button", { class: "pill-play", onclick: (e) => playFile(p, e.currentTarget) }, ic("play", 13), p.split("/").pop().replace(/\.\w+$/, "")))));
    if (it.readme) out.push(h("h3", {}, "From its README"), h("div", { class: "readme" }, markdown(it.readme)));
    return out;
  });
}

function mcpBlock(it) {
  const m = it.mcp, key = it.id.replace(/^modelcontextprotocol-server-/, "").replace(/-mcp$/, "");
  const out = [h("h3", {}, "Use it with Claude Code")];
  if (m.run) {
    out.push(h("div", { class: "cmd" }, h("code", {}, `claude mcp add ${key} -- ${m.run}`), copyBtn(`claude mcp add ${key} -- ${m.run}`, "Copy")),
      h("p", { class: "hint" }, "Runs the published package with npx. Some servers need an API key; check the README below first."),
      codeBlock(JSON.stringify({ mcpServers: { [key]: { command: "npx", args: ["-y", m.run.split(" ").pop()] } } }, null, 2), { file: "mcp config (JSON)", lang: "json" }));
  } else out.push(h("p", { class: "hint" }, "This is a library or a repo of servers, not one runnable package. See the README for setup."));
  if (m.tools.length) out.push(h("h3", {}, plural(m.tools.length, "tool")), h("p", { class: "hint" }, "Names found in its code and README. A best guess, so a few may be helpers rather than tools."),
    h("div", { class: "tool-chips" }, m.tools.map((t) => h("code", {}, t))));
  return out;
}

export function openSkill(s, item) {
  openPanel(() => {
    const body = h("div", { class: "readme loading" }, "Loading SKILL.md…");
    fetchText(s.path).then((t) => { body.classList.remove("loading"); body.replaceChildren(markdown(t)); })
      .catch(() => body.replaceChildren("This skill file couldn't be read."));
    return [
      h("p", { class: "eyebrowless" }, `Skill from ${item.name}`),
      h("h2", { id: "panel-title" }, s.name),
      h("p", { class: "lede" }, s.description),
      h("div", { class: "actions" },
        skillButtons(s, () => state.view === "skills" && window.ntRender()),
        copyBtn(`${state.data.root}/${s.path}`, "Copy path")),
      kv([["Folder", h("code", { class: "path" }, home(`${state.data.root}/${s.dir}`))], ["Files", fmt.format(s.files)], ["Licence", licBadge(item.licence)]]),
      h("h3", {}, "SKILL.md"), body,
    ];
  });
}

export function openCode(path, title) {
  openModal(() => {
    const holder = h("div", { class: "code-holder" }, h("p", { class: "hint" }, "Loading…"));
    fetchText(path).then((t) => holder.replaceChildren(codeBlock(t, { file: path.split("/").slice(-2).join("/") })))
      .catch(() => holder.replaceChildren(h("p", { class: "hint" }, "This file couldn't be read.")));
    return [h("h2", { class: "modal-title" }, title), h("p", { class: "hint" }, h("code", {}, path)), holder];
  }, true);
}
