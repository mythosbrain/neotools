// Two live pages in one frame with a line between them. The home page and the compare page both use this.
const $ = (s) => document.querySelector(s);
export const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const stage = $("#stage"), slider = $("#slider"), A = $("#without"), B = $("#with");
let x = 100, raf = 0, grab = null, onMove = () => {}, onGrab = () => {};
export const at = () => x;
export const listen = (move, grabbed) => { onMove = move; onGrab = grabbed; };

export function set(v) {
  x = clamp(v, 0, 100);
  stage.style.setProperty("--x", x + "%");
  const r = Math.round(100 - x);
  slider.ariaValueNow = String(Math.round(x));
  slider.ariaValueText = r === 0 ? "Only the page without neotools" : r === 100 ? "Only the page with neotools" : `${r}% of the page with neotools`;
  $("#tagL").classList.toggle("off", x < 14); $("#tagR").classList.toggle("off", x > 86);
  onMove(x);
}
export const halt = () => cancelAnimationFrame(raf);
export function glide(to, ms = 900, done = () => {}) {
  halt();
  if (still) { set(to); return done(); }
  const from = x, t0 = performance.now();
  const step = (t) => { const k = clamp((t - t0) / ms), e = 1 - (1 - k) ** 4; set(from + (to - from) * e); if (k < 1) raf = requestAnimationFrame(step); else done(); };
  raf = requestAnimationFrame(step);
}

// ---------- dragging and keys ----------
slider.addEventListener("pointerdown", (e) => {
  onGrab(); halt(); slider.setPointerCapture(e.pointerId); stage.classList.add("busy");
  const r = stage.getBoundingClientRect(); grab = e.clientX - (r.left + r.width * x / 100);
});
slider.addEventListener("pointermove", (e) => { if (grab === null) return; const r = stage.getBoundingClientRect(); set((e.clientX - grab - r.left) / r.width * 100); });
const drop = () => { grab = null; stage.classList.remove("busy"); };
slider.addEventListener("pointerup", drop); slider.addEventListener("pointercancel", drop);
slider.addEventListener("keydown", (e) => {
  const d = { ArrowLeft: x - 4, ArrowDown: x - 4, ArrowRight: x + 4, ArrowUp: x + 4, PageDown: x - 20, PageUp: x + 20, Home: 0, End: 100 }[e.key];
  if (d === undefined) return;
  e.preventDefault(); onGrab(); halt(); set(d);
});

// ---------- where each section starts, so both pages can show the same one ----------
export const IDS = ["top", "departures", "cabins", "onboard", "questions", "book"];
export const marks = (w) => {
  const max = w.document.documentElement.scrollHeight - w.innerHeight;
  const m = IDS.map((id) => clamp(w.document.getElementById(id).getBoundingClientRect().top + w.scrollY, 0, max));
  m[0] = 0; m.push(max); return m;
};
const whole = (f) => f.contentDocument?.getElementById("book") && f.contentDocument.readyState === "complete";
export const ready = (f) => new Promise((ok) => { const go = () => { if (whole(f)) { f.removeEventListener("load", go); ok(f.contentWindow); } }; f.addEventListener("load", go); go(); });
