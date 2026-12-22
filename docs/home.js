const $ = (s) => document.querySelector(s), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; };

// ---------- the picture with the line: it sways, then follows the pointer ----------
const vs = $(".v-stage"); let over = false, x = 62, to = 62, near = false;
new IntersectionObserver(([e]) => { const was = near; near = e.isIntersecting; if (near && !was && !still) requestAnimationFrame(sway); }, { threshold: .15 }).observe(vs);
vs.addEventListener("pointermove", (e) => { over = true; const r = vs.getBoundingClientRect(); to = Math.min(97, Math.max(3, (e.clientX - r.left) / r.width * 100)); if (still) vs.style.setProperty("--x", to + "%"); });
vs.addEventListener("pointerleave", () => { over = false; });
function sway(t) { if (!over) to = 50 + Math.sin(t / 1700) * 27; x += (to - x) * (over ? .2 : .05); vs.style.setProperty("--x", x.toFixed(2) + "%"); if (near) requestAnimationFrame(sway); }

// ---------- skills and the prompt ----------
const SKILLS = [["frontend-design", "Clear, deliberate page design"], ["animation-vocabulary", "The right name for every kind of motion"], ["accessibility-review", "Checks a page against WCAG 2.1 AA"], ["apple-design", "Fluid, physical interfaces for the web"], ["ai-interface-patterns", "Chat, streaming and tool calls that feel clear"]];
const on = new Set(["frontend-design"]), pre = $("#prompt-text");
let lines = [];
const text = () => ["Use my local neotools library: ~/neotools", "",
  ...(on.size ? ["Read these skills in full first, then follow them:", ...SKILLS.filter(([n]) => on.has(n)).map(([n]) => `- ${n}`)] : ["First find the skills that fit the task, read the ones you pick in full, and follow them."]), "",
  "Look things up with the neotools MCP tools, or run neotools.py find.", "", "Set flags when you start, switch skills, get blocked or finish, so I can watch.", "", "Don’t edit the library. Copy what you need into my project, with its licence and credit."];
function write(quiet) {
  const next = text(), left = [...lines];
  pre.replaceChildren(...next.map((l) => { const i = left.indexOf(l), d = el("div", "", l); if (i >= 0) left.splice(i, 1); else if (l && !quiet) { d.className = "new"; setTimeout(() => d.classList.add("old"), 60); } return d; }));
  lines = next;
}
$("#skills").append(...SKILLS.map(([n, d]) => {
  const li = el("li"), b = el("button"); b.type = "button"; b.setAttribute("role", "switch"); b.ariaChecked = String(on.has(n));
  b.append(el("b", "", n), el("small", "", d), el("i")); b.addEventListener("click", () => { on.has(n) ? on.delete(n) : on.add(n); b.ariaChecked = String(on.has(n)); write(); }); li.append(b); return li;
}));
write(true);

// ---------- the Live replay ----------
const card = $("#card"), NAMES = { working: "Working", blocked: "Blocked", done: "Done" };
const STEPS = [
  { s: "working", use: ["frontend-design"], log: ["Read a skill", "frontend-design"], wait: 1700 },
  { use: ["frontend-design", "hyperui"], log: ["Searched", "pricing table"], wait: 1700 },
  { use: ["frontend-design", "hyperui", "Space Grotesk"], log: ["Got a font", "Space Grotesk"], wait: 1900 },
  { s: "blocked", note: "Which plan names should I use?", flag: "needs-review", log: ["Set a flag", "needs-review"], wait: 3600 },
  { s: "working", note: "", flag: "", log: ["Copied to your project", "3 files, with credits"], wait: 2200 },
  { s: "done", use: [], log: ["Set flags", "done"], wait: 3600 },
];
let step = -1, timer = 0, seen = false;
function show(i, all) {
  const p = STEPS[i];
  if (i === 0) { $("#lv-log").replaceChildren(); $("#lv-uses").replaceChildren(); $("#lv-note").textContent = ""; $("#lv-flags").replaceChildren(); }
  if (p.s) { card.dataset.state = p.s; $("#lv-state").textContent = NAMES[p.s]; }
  if (p.note !== undefined) $("#lv-note").textContent = p.note;
  if (p.flag !== undefined) $("#lv-flags").replaceChildren(...(p.flag ? [el("span", "flag pop", p.flag)] : []));
  if (p.use) { const box = $("#lv-uses"), have = [...box.children].map((c) => c.textContent); if (!p.use.length) box.replaceChildren(); p.use.filter((n) => !have.includes(n)).forEach((n) => box.append(el("span", "use pop", n))); }
  const li = el("li", "pop"); li.append(p.log[0] + ": ", el("b", "", p.log[1])); $("#lv-log").prepend(li); while ($("#lv-log").children.length > 4) $("#lv-log").lastChild.remove();
}
function tick() { clearTimeout(timer); if (!seen) return; step = (step + 1) % STEPS.length; show(step); timer = setTimeout(tick, STEPS[step].wait); }
if (still) [0, 1, 2, 3].forEach((i) => show(i)); else { show(0); step = 0; new IntersectionObserver(([e]) => { seen = e.isIntersecting; clearTimeout(timer); if (seen) timer = setTimeout(tick, 900); }, { threshold: .35 }).observe(card); }

// ---------- copy ----------
document.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
  const s = b.querySelector("span");
  try { await navigator.clipboard.writeText(b.dataset.copy); s.textContent = "Copied"; } catch { s.textContent = "Select it"; getSelection().selectAllChildren(b.querySelector("code")); }
  setTimeout(() => { s.textContent = "Copy"; }, 1800);
}));
