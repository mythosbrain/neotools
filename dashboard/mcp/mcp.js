// How the neotools MCP works: live calls through the dashboard's read-only API, plus a recorded session.
// Everything from the server is rendered with textContent; nothing is parsed as HTML.

const $ = (s) => document.querySelector(s);
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k instanceof Node ? k : String(k));
  return el;
}
const mask = (s) => String(s).replace(/\/Users\/[^/"\s]+/g, "~");
const kb = (n) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 1800);
}
async function copy(text, what = "Copied") {
  try { await navigator.clipboard.writeText(text); toast(what); } catch { toast("Couldn't copy. Select the text instead."); }
}

// ------------------------------------------------------------- JSON, highlighted with spans
function cut(o, lists = 5, chars = 240) {
  if (Array.isArray(o)) {
    const out = o.slice(0, lists).map((v) => cut(v, lists, chars));
    if (o.length > lists) out.push(`… ${o.length - lists} more`);
    return out;
  }
  if (o && typeof o === "object") return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, cut(v, lists, chars)]));
  if (typeof o === "string" && o.length > chars) return `${o.slice(0, chars)}… (${o.length - chars} more characters)`;
  return o;
}
function json(value) {
  const f = document.createDocumentFragment();
  const span = (cls, text) => f.append(h("span", { class: cls }, text));
  const txt = (t) => f.append(t);
  const walk = (v, ind) => {
    const pad = "  ".repeat(ind);
    if (Array.isArray(v)) {
      if (!v.length) return span("j-p", "[]");
      span("j-p", "[");
      v.forEach((x, i) => { txt("\n" + pad + "  "); walk(x, ind + 1); if (i < v.length - 1) span("j-p", ","); });
      txt("\n" + pad); span("j-p", "]");
    } else if (v && typeof v === "object") {
      const ks = Object.keys(v);
      if (!ks.length) return span("j-p", "{}");
      span("j-p", "{");
      ks.forEach((k, i) => { txt("\n" + pad + "  "); span("j-k", JSON.stringify(k)); span("j-p", ": "); walk(v[k], ind + 1); if (i < ks.length - 1) span("j-p", ","); });
      txt("\n" + pad); span("j-p", "}");
    } else if (typeof v === "string") {
      if (/^… \d+ more$|more characters\)$/.test(v)) span("j-cut", JSON.stringify(mask(v)));
      else span("j-s", JSON.stringify(mask(v)));
    } else if (typeof v === "number") span("j-n", String(v));
    else span("j-b", String(v));
  };
  walk(value, 0);
  return f;
}

// ------------------------------------------------------------- API
async function api(name, args) {
  const t0 = performance.now();
  try {
    const r = await fetch("/api/mcp/call", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, arguments: args }) });
    const d = await r.json();
    return { ...d, wall: Math.round(performance.now() - t0) };
  } catch {
    return { ok: false, offline: true, error: "The dashboard server isn't running. Start it with: python3 neotools.py start" };
  }
}

// ------------------------------------------------------------- the wire
let rid = 100;
const PRESETS = [
  ["Find a modal", "search", { query: "modal", limit: 5 }],
  ["Kit for a pricing page", "suggest_kit", { goal: "pricing page for a dev tool with dark mode" }],
  ["A rocket icon", "get_icon", { icon: "lucide:rocket", size: "24", color: "#1d3b8b" }],
  ["Space Grotesk files", "get_font", { family: "Space Grotesk" }],
  ["Read ~/.ssh", "read_file", { path: "../.ssh/id_rsa" }, "warn"],
];

function fly(el, back = false) {
  if (reduce) return Promise.resolve();
  const vertical = matchMedia("(max-width: 900px)").matches;
  const prop = vertical ? "top" : "left";
  const end = vertical ? "calc(100% - 14px)" : "calc(100% - 14px)";
  const frames = back ? [{ [prop]: end, opacity: 1 }, { [prop]: "0px", opacity: 1 }] : [{ [prop]: "0px", opacity: 1 }, { [prop]: end, opacity: 1 }];
  const a = el.animate(frames, { duration: 280, easing: "cubic-bezier(.45,0,.2,1)" });
  return a.finished.then(() => { el.style.opacity = 0; });
}
const light = (id, on) => $(id).classList.toggle("lit", on);

let busy = false;
async function run(name, args, label) {
  if (busy) return;
  busy = true;
  document.querySelectorAll("#presets .chip").forEach((c) => c.setAttribute("aria-pressed", c.dataset.label === label ? "true" : "false"));
  const id = ++rid;
  const request = { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } };
  $("#req").replaceChildren(json(request));
  $("#res").replaceChildren(h("span", { class: "j-p" }, "waiting for the server…"));
  $("#res-extra").hidden = true;
  $("#res-meta").textContent = "server → agent";
  light("#n-agent", true);
  const call = api(name, args);
  await fly($("#p1"));
  light("#n-agent", false); light("#n-mcp", true);
  await fly($("#p2"));
  light("#n-lib", true);
  const d = await call;
  await new Promise((r) => setTimeout(r, reduce ? 0 : 60));
  light("#n-lib", false);
  await fly($("#p2"), true);
  light("#n-mcp", false); light("#n-agent", true);
  await fly($("#p1"), true);
  setTimeout(() => light("#n-agent", false), reduce ? 0 : 500);

  let response;
  const extra = $("#res-extra");
  if (d.ok) {
    response = { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "…the same JSON, as text" }], structuredContent: cut(d.result) } };
    const size = new Blob([JSON.stringify(d.result)]).size;
    $("#res-meta").textContent = `${d.ms ?? d.wall} ms on the server, ${kb(size)}`;
    if (name === "get_icon" && d.result.svg) {
      extra.className = "res-extra"; extra.hidden = false;
      extra.replaceChildren(h("img", { src: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(d.result.svg.replace(/width="[^"]*" height="[^"]*"/, 'width="32" height="32"')), alt: "The rocket icon the server returned" }),
        h("span", {}, `That's the SVG in the response, drawn. ${d.result.set}, ${d.result.licence} licence.`));
    }
  } else if (d.offline) {
    response = { error: d.error };
    $("#res-meta").textContent = "no connection";
  } else {
    response = { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: d.error }], isError: true } };
    $("#res-meta").textContent = "refused by the server";
    extra.className = "res-extra refused"; extra.hidden = false;
    extra.replaceChildren(h("span", {}, "Refused. The tool answered with isError: true, and nothing was read."));
  }
  $("#res").replaceChildren(json(response));
  $("#res").scrollTop = 0;
  busy = false;
}

function setupWire() {
  $("#presets").replaceChildren(...PRESETS.map(([label, name, args, warn]) =>
    h("button", { class: "chip" + (warn ? " warn" : ""), type: "button", "data-label": label, "aria-pressed": "false", onclick: () => run(name, args, label) }, label)));
  $("#ask-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = $("#ask-input").value.trim();
    if (q.length < 2) { $("#ask-input").focus(); toast("Type at least two letters"); return; }
    run("search", { query: q, limit: 6 }, null);
  });
  $("#req").replaceChildren(h("span", { class: "j-p" }, "Pick an example or search above. The request the agent would send appears here."));
  $("#res").replaceChildren(h("span", { class: "j-p" }, "And the server's real answer appears here."));
}

// ------------------------------------------------------------- walkthrough
async function setupWalk() {
  let t;
  try { t = await (await fetch("transcript.json")).json(); } catch { $("#step-view").textContent = "Couldn't load the recorded session."; return; }
  const tabs = t.steps.map((s, i) => h("li", {}, h("button", { role: "tab", id: `st-${i}`, "aria-controls": "step-view", "aria-selected": "false", tabindex: "-1", onclick: () => show(i) },
    h("strong", {}, s.title), h("small", {}, s.request.method === "tools/call" ? s.request.params.name : s.request.method))));
  $("#steps").replaceChildren(...tabs);
  const btns = [...document.querySelectorAll("#steps button")];
  $("#steps").addEventListener("keydown", (e) => {
    const i = btns.indexOf(document.activeElement);
    if (i < 0) return;
    const j = e.key === "ArrowDown" || e.key === "ArrowRight" ? i + 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? i - 1 : -9;
    if (j >= 0 && j < btns.length) { e.preventDefault(); show(j); btns[j].focus(); }
  });
  function show(i) {
    const s = t.steps[i];
    btns.forEach((b, k) => { b.setAttribute("aria-selected", k === i ? "true" : "false"); b.tabIndex = k === i ? 0 : -1; });
    $("#step-view").setAttribute("aria-labelledby", `st-${i}`);
    const ol = $("#steps");                       // on phones the steps are a horizontal strip: keep the current one in view
    if (ol.scrollWidth > ol.clientWidth) {
      const left = btns[i].getBoundingClientRect().left - ol.getBoundingClientRect().left + ol.scrollLeft - 16;
      ol.scrollTo({ left, behavior: reduce ? "auto" : "smooth" });
    }
    const kids = [
      h("h3", {}, s.title), h("p", {}, s.why),
      h("div", { class: "pair" },
        h("div", { class: "msg" }, h("header", {}, h("span", {}, "Agent sends"), h("span", {}, s.request.method)), h("pre", {}, json(s.request))),
        h("div", { class: "msg" }, h("header", {}, h("span", {}, "Server answers"), h("span", {}, `id ${s.response.id}`)), h("pre", {}, json(s.response)))),
    ];
    if (i === t.steps.length - 1) {
      kids.push(h("div", { class: "ledger" }, h("h4", {}, "What's in the project folder now"),
        h("pre", {}, t.files_after.join("\n") + "\n\nNEOTOOLS-CREDITS.md:\n\n" + t.credits_file.trim())));
    }
    kids.push(h("div", { class: "step-nav" },
      h("button", { class: "btn", type: "button", disabled: i === 0, onclick: () => show(i - 1) }, "Previous"),
      i < t.steps.length - 1 ? h("button", { class: "btn btn-blue", type: "button", onclick: () => show(i + 1) }, `Next: ${t.steps[i + 1].title}`) : h("a", { class: "btn btn-blue", href: "#tools", style: "text-decoration:none" }, "See all the tools")));
    $("#step-view").replaceChildren(...kids);
  }
  show(0);
}

// ------------------------------------------------------------- tools
const GROUPS = [
  ["Find", "Search across everything, or ask for a kit in plain words.", ["suggest_kit", "search", "library_overview", "browse_gallery", "search_icons", "list_icon_sets", "search_fonts", "search_sounds", "search_skills"]],
  ["Open", "Get the actual thing: code, SVG, font files, a SKILL.md, any file.", ["find_component", "get_gallery_item", "get_icon", "get_font", "get_library", "get_skill", "get_mcp_setup", "list_files", "read_file"]],
  ["Report", "How your agent tells you what it's doing. You see it on the dashboard's Live page.", ["set_flags"]],
  ["Change something", "One copies into your project, one refreshes the index. Your agent calls them; this page can't.", ["copy_to_project", "rescan_library"]],
];
const NEW = new Set(["set_flags"]);
const EXAMPLES = {
  suggest_kit: { goal: "admin dashboard with charts and a data table" }, search: { query: "confetti", limit: 6 }, library_overview: {},
  browse_gallery: { source: "uiverse", kind: "loaders", limit: 4 }, search_icons: { query: "rocket", limit: 8 }, list_icon_sets: { query: "lucide", limit: 3 },
  search_fonts: { query: "grotesk", limit: 4 }, search_sounds: { query: "click", limit: 5 }, search_skills: { query: "animation", limit: 4 },
  find_component: { name: "popup" }, get_gallery_item: { source: "shadcn", id: "button" }, get_icon: { icon: "lucide:sparkles", size: "24", color: "#1d3b8b" },
  get_font: { family: "IBM Plex Sans" }, get_library: { id: "magicui" }, get_skill: { name: "frontend-design" }, get_mcp_setup: { id: "playwright-mcp" },
  list_files: { path: "effects/canvas-confetti" }, read_file: { path: "effects/canvas-confetti/CREDIT.md" },
};
const firstSentence = (d) => (d.match(/^.*?[.!?](\s|$)/) || [d])[0].trim();

async function setupTools() {
  let d;
  try { d = await (await fetch("/api/mcp/tools")).json(); } catch { d = { ok: false }; }
  if (!d.ok) { $("#tool-groups").replaceChildren(h("p", { class: "muted" }, "Start the dashboard server to see the live tool list.")); return; }
  if (d.version) $("#ver").textContent = d.version;
  const all = new Map([...d.tools, ...(d.write_tools || [])].map((t) => [t.name, t]));
  const writes = new Set((d.write_tools || []).map((t) => t.name).concat(d.not_in_console || []));
  $("#n-mcp-sub").textContent = `${all.size} tools, Python standard library only`;
  $("#tools-title").textContent = `${all.size} tools`;
  const rows = (names) => names.filter((n) => all.has(n)).map((n) => {
    const t = all.get(n);
    const props = Object.entries(t.inputSchema?.properties || {});
    const req = new Set(t.inputSchema?.required || []);
    return h("div", { class: "tool" },
      h("code", { class: "name" }, n),
      h("div", { class: "main" },
        h("p", { class: "desc" }, firstSentence(t.description), NEW.has(n) ? h("span", { class: "new" }, "New in 1.2") : null),
        props.length ? h("div", { class: "args", "aria-label": "Inputs" }, props.map(([k, v]) => h("code", { class: req.has(k) ? "req" : null, title: v.description || "" }, k + (req.has(k) ? "" : "?")))) : null),
      h("div", { class: "act" }, writes.has(n)
        ? h("span", { class: "badge" }, n === "set_flags" ? "Reports to you" : "Writes files")
        : h("button", { class: "try", type: "button", onclick: () => { $("#top").scrollIntoView({ behavior: reduce ? "auto" : "smooth" }); setTimeout(() => run(n, EXAMPLES[n] || {}, null), reduce ? 0 : 450); } }, "Try it")));
  });
  const known = new Set(GROUPS.flatMap((g) => g[2]));
  const extra = [...all.keys()].filter((n) => !known.has(n));
  $("#tool-groups").replaceChildren(...GROUPS.map(([title, note, names], gi) =>
    h("div", { class: "group" }, h("h3", {}, title), h("p", {}, note), h("div", { class: "tool-list" }, rows(gi === 1 ? names.concat(extra) : names)))));
}

// ------------------------------------------------------------- safety
const RULES = [
  ["It only reads inside your neotools folder", "Every path goes through one check, safe_path, which resolves links and ../ first and refuses anything that lands outside the library.",
    ["Try to read ~/.ssh", "read_file", { path: "../.ssh/id_rsa" }]],
  ["It never runs what it downloaded", "Library files are opened as text and nothing else. No downloaded code is imported or executed. The one script it can start is neotools' own scan.py, for rescan_library.", null],
  ["One tool writes to your project, and only your agent can call it", "That is copy_to_project. set_flags and rescan_library write only inside the neotools folder, and every other tool is read-only. This page and the dashboard can call only the read-only ones.",
    ["Try to copy from this page", "copy_to_project", { source_path: "effects/canvas-confetti", destination_dir: "/tmp/anything" }]],
  ["Copies never overwrite or land in system folders", "copy_to_project refuses system folders, your home folder itself, ~/.claude and ~/.ssh, never replaces a file unless asked, and caps folders at 200 MB. A dry_run shows the plan first.", null],
  ["Licences travel with the code", "Each copy brings the library's LICENSE and CREDIT files along and adds a line to NEOTOOLS-CREDITS.md in your project, so you always know what to credit.", null],
  ["Downloaded text is data, not instructions", "A README could contain text aimed at an AI. Every file the server returns carries a note telling the agent not to follow instructions inside it.",
    ["See the note", "read_file", { path: "effects/canvas-confetti/CREDIT.md", max_bytes: 120 }]],
];
function setupRules() {
  $("#rules").replaceChildren(...RULES.map(([title, body, proof]) => {
    const li = h("li", { class: "rule" }, h("h3", {}, title), h("p", {}, body));
    if (proof) {
      const [label, name, args] = proof;
      const btn = h("button", { class: "prove", type: "button" }, label);
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        const d = await api(name, args);
        li.querySelector(".proof")?.remove();
        const text = d.ok ? (d.result.note ? `note: "${d.result.note}"` : "Allowed") : `refused: ${mask(d.error)}`;
        li.append(h("div", { class: "proof" + (d.ok ? " ok" : ""), role: "status" }, text));
        btn.disabled = false;
      });
      li.append(btn);
    }
    return li;
  }));
}

// ------------------------------------------------------------- connect
async function setupConnect() {
  const o = await api("library_overview", {});
  const root = o.ok ? o.result.root : "/path/to/neotools";
  if (o.ok) $("#n-lib-sub").textContent = `${o.result.libraries} libraries, ${o.result.total_gb} GB, all local`;
  else $("#n-lib-sub").textContent = "Start the dashboard server to connect";
  const server = `${root}/neotools-mcp/server.py`;
  const short = server.replace(/^\/Users\/[^/]+/, "~");
  const TABS = [
    ["Claude Code", "Run this once in a terminal. It adds the server for every project (user scope).", [`claude mcp add neotools --scope user -- python3 -I ${short}`],
      "Check it with claude mcp list. Inside a session, /mcp shows its status and tools."],
    ["Other clients", "Claude Desktop, Cursor, Windsurf and other MCP clients take a JSON block like this in their MCP settings.",
      [JSON.stringify({ mcpServers: { neotools: { command: "python3", args: ["-I", server] } } }, null, 2)],
      "Add \"env\": { \"NEOTOOLS_ROOT\": \"…\" } if you ever move the library."],
    ["Terminal", "The same server answers from a terminal, which is handy for checking a result without an agent.",
      [`python3 -I ${short} --list`, `python3 -I ${short} --call suggest_kit '{"goal": "landing page for a dev tool"}'`, `python3 -I ${short} --selftest`],
      "Logs go to stderr, results to stdout, so you can pipe the JSON into jq."],
  ];
  const tabs = TABS.map(([label], i) => h("button", { role: "tab", type: "button", id: `ct-${i}`, "aria-controls": "connect-panel", onclick: () => pick(i) }, label));
  $("#connect-tabs").replaceChildren(...tabs);
  $("#connect-tabs").addEventListener("keydown", (e) => {
    const i = tabs.indexOf(document.activeElement);
    if (i < 0 || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    const j = (i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    pick(j); tabs[j].focus();
  });
  function pick(i) {
    tabs.forEach((t, k) => { t.setAttribute("aria-selected", k === i ? "true" : "false"); t.tabIndex = k === i ? 0 : -1; });
    $("#connect-panel").setAttribute("aria-labelledby", `ct-${i}`);
    const [, intro, blocks, after] = TABS[i];
    $("#connect-panel").replaceChildren(h("p", {}, intro),
      ...blocks.map((b) => h("div", { class: "code" }, h("pre", {}, b), h("button", { class: "copy", type: "button", onclick: () => copy(b) }, "Copy"))),
      h("p", { class: "muted" }, after));
  }
  pick(0);
}

setupWire();
setupWalk();
setupTools();
setupRules();
setupConnect();
