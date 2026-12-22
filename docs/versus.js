import { still, clamp, stage, slider, A, B, at, set, glide, listen, IDS, marks, ready } from "./stage.js";
// The two real pages, live. This page's scroll moves both of them, so nobody gets stuck inside a frame.
const pin = document.querySelector(".v-pin"), ease = (k) => k * k * (3 - 2 * k);
let a, b, p = 0, prev = 0, near = false, raf = 0, own = false, sway = false;
listen(() => {}, () => { own = true; });

// Press anywhere on the frame to take the line. A finger has to move sideways first, so swiping up still scrolls.
let from = null;
const take = (e) => { from = null; own = true; const r = stage.getBoundingClientRect(); set((e.clientX - r.left) / r.width * 100); slider.dispatchEvent(new PointerEvent("pointerdown", { pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY })); };
stage.addEventListener("pointerdown", (e) => { if (slider.contains(e.target) || e.button) return; if (e.pointerType === "mouse") { e.preventDefault(); take(e); } else from = e.clientX; });
stage.addEventListener("pointermove", (e) => { if (from !== null && Math.abs(e.clientX - from) > 8) take(e); });
for (const t of ["pointerup", "pointercancel"]) stage.addEventListener(t, () => { from = null; });

function place(q) {
  const f = q * IDS.length, i = Math.min(IDS.length - 1, Math.floor(f)), k = ease(clamp((f - i - .25) / .75)); // rest on a section, then move on
  for (const w of [a, b]) { const m = marks(w); w.scrollTo({ top: m[i] + (m[i + 1] - m[i]) * k, behavior: "instant" }); }
}
function frame(now) {
  raf = 0; const dt = Math.min(.05, (now - prev) / 1000); prev = now;
  const r = pin.getBoundingClientRect(), s = stage.getBoundingClientRect(), to = clamp((s.top - r.top) / (r.height - s.height));
  const d = to - p; p = still || Math.abs(d) < .0004 ? to : p + d * (1 - Math.exp(-dt * 10));
  if (d) place(p);
  if (sway && !own && !still) { const x = 50 - 30 * Math.sin(p * IDS.length * Math.PI), gap = x - at(); if (Math.abs(gap) > .05) set(at() + gap * (1 - Math.exp(-dt * 6))); }
  if (near) raf = requestAnimationFrame(frame);
}
async function start() {
  for (const f of [A, B]) f.src = f.dataset.src;
  [a, b] = await Promise.all([A, B].map(async (f) => { const w = await ready(f); f.classList.add("on"); return w; }));
  place(p);
  new IntersectionObserver(([e]) => { near = e.isIntersecting; if (near && !raf) { prev = performance.now(); raf = requestAnimationFrame(frame); } }).observe(stage);
}
if (!navigator.connection?.saveData) { // on a data saver the two pictures stay, and the line still works
  pin.classList.add("go");
  const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { o.disconnect(); start(); } }, { rootMargin: "1200px 0px" }); o.observe(pin);
}
set(still ? 50 : 100);
const first = new IntersectionObserver(([e]) => { if (e.isIntersecting) { first.disconnect(); if (!own) glide(50, 1700, () => { sway = true; }); } }, { threshold: .35 }); first.observe(stage);
