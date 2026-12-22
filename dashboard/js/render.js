// Safe Markdown and code rendering. Builds DOM nodes only; never uses innerHTML.
import { h, ic, copy } from "./core.js";

const KW = new Set(("import export from default function return const let var if else for while do switch case break continue new class extends " +
  "async await try catch finally throw typeof instanceof in of interface type enum implements public private protected readonly static " +
  "true false null undefined this super void yield as satisfies keyof").split(" "));
const TOKEN = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|<!--[\s\S]*?-->|#[^\n]*(?=\n|$))|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(<\/?[A-Za-z][\w.-]*|\/?>)|(\b\d+(?:\.\d+)?(?:px|rem|em|%|ms|s|vh|vw|deg)?\b)|([A-Za-z_$][\w$-]*)|([{}()[\];,.:=+\-*/!?&|<>@]+)/g;

export function highlight(code, lang = "") {
  const frag = document.createDocumentFragment();
  const hashComments = /^(sh|bash|zsh|py|yaml|yml|toml)$/.test(lang);
  let last = 0, m;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(code))) {
    if (m.index > last) frag.append(code.slice(last, m.index));
    let cls = "";
    if (m[1]) cls = m[1].startsWith("#") && !hashComments ? "" : "c";
    else if (m[2]) cls = "s";
    else if (m[3]) cls = "t";
    else if (m[4]) cls = "n";
    else if (m[5]) cls = KW.has(m[5]) ? "k" : /^[A-Z]/.test(m[5]) ? "y" : (code[TOKEN.lastIndex] === "(" ? "f" : "");
    else if (m[6]) cls = "p";
    frag.append(cls ? h("span", { class: "tk-" + cls }, m[0]) : m[0]);
    last = TOKEN.lastIndex;
  }
  frag.append(code.slice(last));
  return frag;
}

export function codeBlock(code, { file = "", lang = "", max = 160000 } = {}) {
  const text = code.length > max ? code.slice(0, max) + "\n\n… (file truncated in the preview)" : code;
  if (!lang && file) lang = (file.split(".").pop() || "").toLowerCase();
  return h("figure", { class: "code" },
    h("figcaption", {}, h("span", { class: "code-file" }, file || lang || "code"),
      h("button", { class: "btn ghost", onclick: () => copy(code, "Code copied") }, ic("copy", 14), "Copy")),
    h("pre", {}, h("code", {}, highlight(text, lang))));
}

// ---------- Markdown ----------
function inline(text) {
  const frag = document.createDocumentFragment();
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*|_[^_\s][^_]*_)|(\[([^\]]+)\]\(([^)\s]+)\))/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) frag.append(text.slice(last, m.index));
    if (m[1]) frag.append(h("code", {}, m[1].slice(1, -1)));
    else if (m[2]) frag.append(h("strong", {}, m[2].slice(2, -2)));
    else if (m[3]) frag.append(h("em", {}, m[3].slice(1, -1)));
    else if (m[4]) frag.append(/^https?:\/\//.test(m[6]) ? h("a", { href: m[6], target: "_blank", rel: "noopener noreferrer" }, m[5]) : h("span", { class: "md-ref" }, m[5]));
    last = re.lastIndex;
  }
  frag.append(text.slice(last));
  return frag;
}

export function markdown(src, { maxChars = 60000 } = {}) {
  src = String(src || "").replace(/\r/g, "").slice(0, maxChars);
  const fm = src.match(/^---\n([\s\S]*?)\n---\n?/);
  const out = h("div", { class: "md" });
  if (fm) {
    const dl = h("dl", { class: "md-front" });
    for (const line of fm[1].split("\n")) {
      const mm = line.match(/^([\w-]+):\s*(.*)$/);
      if (mm && mm[2]) dl.append(h("dt", {}, mm[1]), h("dd", {}, mm[2].replace(/^["']|["']$/g, "")));
    }
    if (dl.children.length) out.append(dl);
    src = src.slice(fm[0].length);
  }
  const lines = src.split("\n");
  let i = 0, list = null, para = [];
  const flush = () => { if (para.length) { out.append(h("p", {}, inline(para.join(" ")))); para = []; } list = null; };
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^\s*(```+|~~~+)\s*([\w+-]*)/);
    if (fence) {
      flush();
      const body = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) body.push(lines[i++]);
      out.append(codeBlock(body.join("\n"), { lang: fence[2] }));
      i++; continue;
    }
    const hd = line.match(/^(#{1,4})\s+(.*)$/);
    if (hd) { flush(); out.append(h("h" + Math.min(6, hd[1].length + 2), {}, inline(hd[2].replace(/#+\s*$/, "")))); i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?[\s:-]+\|/.test(lines[i + 1] || "")) {
      flush();
      const row = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const table = h("table", {}, h("thead", {}, h("tr", {}, row(line).map((c) => h("th", {}, inline(c))))));
      const tb = h("tbody");
      i += 2;
      while (i < lines.length && /^\s*\|/.test(lines[i])) tb.append(h("tr", {}, row(lines[i++]).map((c) => h("td", {}, inline(c)))));
      table.append(tb); out.append(h("div", { class: "md-table" }, table)); continue;
    }
    const li = line.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
    if (li) {
      if (para.length) { out.append(h("p", {}, inline(para.join(" ")))); para = []; }
      const ordered = /\d/.test(li[2]);
      if (!list || list.tagName !== (ordered ? "OL" : "UL")) { list = h(ordered ? "ol" : "ul"); out.append(list); }
      list.append(h("li", {}, inline(li[3].replace(/^\[( |x)\]\s*/, (m, x) => (x === "x" ? "✓ " : "☐ ")))));
      i++; continue;
    }
    if (/^>\s?/.test(line)) { flush(); out.append(h("blockquote", {}, inline(line.replace(/^>\s?/, "")))); i++; continue; }
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) { flush(); out.append(h("hr")); i++; continue; }
    if (!line.trim()) { flush(); i++; continue; }
    if (list && /^\s{2,}\S/.test(line)) { list.lastChild?.append(" ", inline(line.trim())); i++; continue; }
    list = null; para.push(line.trim()); i++;
  }
  flush();
  return out;
}
