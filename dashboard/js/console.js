// Agent console: runs the neotools MCP server's read-only tools through the dashboard API,
// so you see exactly what an agent receives.
import { state, $, h, ic, fmt, copy, copyBtn, empty, toast, sfx } from "./core.js";
import { codeBlock } from "./render.js";

let toolsP = null;
const getTools = () => (toolsP ||= fetch("/api/mcp/tools").then((r) => r.json()).catch(() => ({ ok: false, error: "The dashboard server isn't running the API. Start it with: python3 neotools.py start" })));

const PRESETS = [
  ["Find a dialog component", "find_component", { name: "dialog" }],
  ["Search “pricing”", "search", { query: "pricing", limit: 12 }],
  ["Rocket icons", "search_icons", { query: "rocket", limit: 24 }],
  ["Lucide rocket as SVG", "get_icon", { icon: "lucide:rocket", color: "#1d3b8b", size: "48" }],
  ["Animation skills", "search_skills", { query: "animation", limit: 10 }],
  ["Grotesk fonts", "search_fonts", { query: "grotesk", limit: 8 }],
  ["Click sounds", "search_sounds", { query: "click", limit: 12 }],
  ["Uiverse loaders", "browse_gallery", { source: "uiverse", kind: "loaders", limit: 10 }],
  ["Playwright MCP setup", "get_mcp_setup", { id: "playwright-mcp" }],
];

function field(name, sch, val) {
  const id = "f-" + name;
  const label = h("label", { for: id }, name, sch.description ? h("small", {}, sch.description) : null);
  let input;
  if (sch.enum) input = h("select", { id, name }, h("option", { value: "" }, "(default)"), sch.enum.map((v) => h("option", { value: v, selected: val === v }, v)));
  else if (sch.type === "boolean") input = h("input", { id, name, type: "checkbox", checked: !!val });
  else if (sch.type === "integer") input = h("input", { id, name, type: "number", min: 0, inputmode: "numeric", autocomplete: "off", value: val ?? "" });
  else input = h("input", { id, name, type: "text", autocomplete: "off", spellcheck: "false", value: val ?? "", placeholder: sch.description ? "e.g. " + ((sch.description.match(/e\.g\. ([^,)]+)/) || [])[1] || "").replace(/['"]/g, "") : "" });
  return h("div", { class: "field" + (sch.type === "boolean" ? " check" : "") }, label, input);
}
function readForm(form, schema) {
  const args = {};
  for (const [k, sch] of Object.entries(schema.properties || {})) {
    const el = form.elements[k];
    if (!el) continue;
    if (sch.type === "boolean") { if (el.checked) args[k] = true; }
    else if (el.value !== "") args[k] = sch.type === "integer" ? Number(el.value) : el.value;
  }
  return args;
}

function rich(tool, res) {
  if (tool === "get_icon" && res.svg) {
    const src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(res.svg);
    return h("div", { class: "icon-big" }, h("img", { src, alt: res.icon, width: 96, height: 96 }), h("img", { src, alt: "", width: 48, height: 48 }), h("img", { src, alt: "", width: 24, height: 24 }));
  }
  if (tool === "search_icons" && res.icons?.length) {
    const grid = h("div", { class: "icon-grid console-icons" });
    res.icons.slice(0, 48).forEach(async (id) => {
      const r = await call("get_icon", { icon: id, size: "28" }, true);
      if (r.ok) grid.append(h("button", { class: "icon-cell", title: id, onclick: () => copy(r.result.svg, "SVG copied") }, h("img", { src: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(r.result.svg), alt: id, width: 28, height: 28 })));
    });
    return grid;
  }
  return null;
}

async function call(name, args, quiet = false) {
  const r = await fetch("/api/mcp/call", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, arguments: args }) });
  const d = await r.json().catch(() => ({ ok: false, error: "Bad response from the dashboard server" }));
  if (!quiet) sfx(d.ok ? "complete" : "blocked");
  return d;
}

export function agent() {
  const box = h("div", { class: "console" }, h("p", { class: "hint" }, "Loading the MCP tools…"));
  const out = [
    h("header", { class: "view-head" }, h("div", {}, h("h1", {}, "Agent console"),
      h("p", {}, "Run the neotools MCP tools here and see exactly what your AI agent gets back. ", h("a", { href: "/dashboard/mcp/" }, "How the MCP works")))),
    connectCard(),
    h("div", { class: "presets", role: "group", "aria-label": "Examples" }, PRESETS.map(([label, tool, args]) =>
      h("button", { class: "chip", onclick: () => { state.tool = tool; state.toolArgs = args; state.autoRun = true; window.ntRender(); } }, label))),
    box,
  ];
  getTools().then((d) => {
    if (!d.ok) { box.replaceChildren(empty(d.error || "Couldn't load the tools.")); return; }
    const tools = d.tools;
    const cur = tools.find((t) => t.name === state.tool) || tools.find((t) => t.name === "search");
    state.tool = cur.name;
    const list = h("nav", { class: "tool-list", "aria-label": "Tools" }, tools.map((t) =>
      h("button", { class: "tool-btn", "aria-current": t.name === cur.name ? "true" : null, onclick: () => { state.tool = t.name; state.toolArgs = null; window.ntRender(); } },
        h("strong", {}, t.title), h("code", {}, t.name))),
      h("p", { class: "hint" }, `Not runnable here: ${d.not_in_console.join(", ")}. They change something, so only your agent can call them.`));
    const result = h("div", { class: "result" });
    const form = h("form", { class: "tool-form", onsubmit: async (e) => {
      e.preventDefault();
      const args = readForm(form, cur.inputSchema);
      state.toolArgs = args; window.ntSyncHash?.();
      run.disabled = true; run.replaceChildren(ic("rotate-ccw", 15), "Running…");
      result.replaceChildren(h("p", { class: "hint" }, "Running…"));
      const r = await call(cur.name, args);
      run.disabled = false; run.replaceChildren(ic("play", 15), "Run tool");
      const callJson = JSON.stringify({ name: cur.name, arguments: args });
      if (!r.ok) { result.replaceChildren(h("div", { class: "err", role: "alert" }, ic("x", 16), r.error)); return; }
      const text = JSON.stringify(r.result, null, 2);
      result.replaceChildren(...[
        h("div", { class: "result-meta" }, h("span", {}, `${fmt.format(text.length)} characters in ${r.ms} ms`), copyBtn(text, "Copy result"), copyBtn(callJson, "Copy call")),
        rich(cur.name, r.result), codeBlock(text, { file: `${cur.name} result (JSON)`, lang: "json", max: 80000 })].filter(Boolean));
    } },
      Object.entries(cur.inputSchema.properties || {}).map(([k, sch]) => field(k, sch, state.toolArgs?.[k])));
    const run = h("button", { class: "btn primary", type: "submit" }, ic("play", 15), "Run tool");
    form.append(h("div", { class: "form-actions" }, run, h("span", { class: "hint" }, (cur.inputSchema.required || []).length ? `Required: ${cur.inputSchema.required.join(", ")}` : "No required fields")));
    const askLine = askFor(cur.name, state.toolArgs || {});
    box.replaceChildren(list, h("section", { class: "tool-pane" },
      h("h2", {}, cur.title), h("p", { class: "lede" }, cur.description),
      form, askLine ? h("p", { class: "ask" }, ic("sparkles", 15), h("span", {}, "Ask your agent: ", h("em", {}, askLine))) : null, result));
    if (state.autoRun) { state.autoRun = false; form.requestSubmit(); }
  });
  return out;
}

function askFor(tool, a) {
  const m = {
    search: `“Search neotools for ${a.query || "a date picker"} and show me the best options.”`,
    find_component: `“Find a ${a.name || "dialog"} component in neotools, compare the versions and copy the best one into my project.”`,
    search_icons: `“Get ${a.query || "rocket"} icons from neotools as SVGs.”`,
    get_icon: `“Add the ${a.icon || "lucide:rocket"} icon from neotools to the header.”`,
    search_skills: `“Which neotools skills help with ${a.query || "animation"}? Read the best one and follow it.”`,
    search_fonts: `“Pick a ${a.query || "grotesk"} font from neotools and set it up in this project.”`,
    search_sounds: `“Add a ${a.query || "click"} sound from neotools to the buttons.”`,
    browse_gallery: `“Show me ${a.kind || "button"} options from the ${a.source || "uiverse"} gallery in neotools.”`,
  };
  return m[tool] || null;
}

function connectCard() {
  const SERVER = `${state.data.root}/neotools-mcp/server.py`;
  const codex = `codex mcp add neotools -- python3 -I "${SERVER}"`;
  const user = `claude mcp add neotools --scope user -- python3 -I "${SERVER}"`;
  const json = JSON.stringify({ mcpServers: { neotools: { command: "python3", args: ["-I", SERVER] } } }, null, 2);
  return h("section", { class: "connect" },
    h("div", { class: "connect-text" }, h("h2", {}, "Connect your agent"),
      h("p", {}, "Run one of these once. The first is for Claude Code in every project, the second for Codex.")),
    h("div", { class: "cmd" }, h("code", {}, user), copyBtn(user, "Copy")),
    h("div", { class: "cmd" }, h("code", {}, codex), copyBtn(codex, "Copy")),
    h("details", {}, h("summary", {}, "JSON for Cursor, Claude Desktop and other clients"), codeBlock(json, { file: "mcp config", lang: "json" })));
}
