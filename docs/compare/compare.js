const $ = (s) => document.querySelector(s);
const stage = $("#stage"), slider = $("#slider"), A = $("#without"), B = $("#with"), play = $("#play"), segs = [...document.querySelectorAll(".seg button")];
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
let x = 100, raf = 0, touring = false;

function set(v) {
  x = clamp(v, 0, 100);
  stage.style.setProperty("--x", x + "%");
  const r = Math.round(100 - x);
  slider.ariaValueNow = String(Math.round(x));
  slider.ariaValueText = r === 0 ? "Only the page without neotools" : r === 100 ? "Only the page with neotools" : `${r}% of the page with neotools`;
  $("#tagL").classList.toggle("off", x < 14); $("#tagR").classList.toggle("off", x > 86);
  segs.forEach((b) => { b.ariaPressed = String(Math.abs(+b.dataset.to - x) < .5); });
}
function glide(to, ms = 900) {
  cancelAnimationFrame(raf);
  if (still) return set(to);
  const from = x, t0 = performance.now();
  const step = (t) => { const k = clamp((t - t0) / ms, 0, 1), e = 1 - (1 - k) ** 4; set(from + (to - from) * e); if (k < 1) raf = requestAnimationFrame(step); };
  raf = requestAnimationFrame(step);
}

// ---------- dragging and keys ----------
let grab = null;
slider.addEventListener("pointerdown", (e) => {
  stopTour(); cancelAnimationFrame(raf); slider.setPointerCapture(e.pointerId); stage.classList.add("busy");
  const r = stage.getBoundingClientRect(); grab = e.clientX - (r.left + r.width * x / 100);
});
slider.addEventListener("pointermove", (e) => { if (grab === null) return; const r = stage.getBoundingClientRect(); set((e.clientX - grab - r.left) / r.width * 100); });
const drop = () => { grab = null; stage.classList.remove("busy"); };
slider.addEventListener("pointerup", drop); slider.addEventListener("pointercancel", drop);
slider.addEventListener("keydown", (e) => {
  const d = { ArrowLeft: x - 4, ArrowDown: x - 4, ArrowRight: x + 4, ArrowUp: x + 4, PageDown: x - 20, PageUp: x + 20, Home: 0, End: 100 }[e.key];
  if (d === undefined) return;
  e.preventDefault(); stopTour(); cancelAnimationFrame(raf); set(d);
});
segs.forEach((b) => b.addEventListener("click", () => { stopTour(); glide(+b.dataset.to); }));

// ---------- both pages stay on the same section ----------
const IDS = ["top", "departures", "cabins", "onboard", "questions", "book"];
const marks = (w) => {
  const max = w.document.documentElement.scrollHeight - w.innerHeight;
  const m = IDS.map((id) => clamp(w.document.getElementById(id).getBoundingClientRect().top + w.scrollY, 0, max));
  m[0] = 0; m.push(max); return m;
};
function match(from, to) {
  const a = marks(from), b = marks(to), y = from.scrollY;
  let i = 0; while (i < a.length - 2 && y >= a[i + 1]) i++;
  const span = a[i + 1] - a[i], k = span > 1 ? clamp((y - a[i]) / span, 0, 1) : 1;
  to.scrollTo({ top: b[i] + (b[i + 1] - b[i]) * k, behavior: "instant" });
}
let lead = null;
const ready = (f) => new Promise((ok) => { const go = () => f.contentDocument?.getElementById("book") && f.contentDocument.readyState === "complete"; go() ? ok(f.contentWindow) : f.addEventListener("load", () => ok(f.contentWindow), { once: true }); });
Promise.all([ready(A), ready(B)]).then(([a, b]) => {
  for (const [me, other] of [[a, b], [b, a]]) {
    for (const ev of ["wheel", "touchstart", "pointerdown", "keydown"]) me.addEventListener(ev, () => { lead = me; stopTour(); }, { passive: true });
    me.addEventListener("scroll", () => { if (lead === me) match(me, other); }, { passive: true });
  }
  const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { o.disconnect(); setTimeout(() => glide(50, 1700), still ? 0 : 900); } }, { threshold: .3 });
  o.observe(stage);

  // ---------- the tour: scroll both pages while the line sweeps ----------
  play.addEventListener("click", () => {
    if (touring) return stopTour();
    touring = true; play.firstElementChild.textContent = "Stop"; cancelAnimationFrame(raf); lead = b;
    stage.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
    const m = marks(b), hold = 2600, move = 1300, leg = hold + move, stops = IDS.length, t0 = performance.now(), x0 = x;
    const ease = (k) => k * k * (3 - 2 * k);
    const step = (t) => {
      if (!touring) return;
      const e = t - t0, i = Math.min(stops - 1, Math.floor(e / leg)), into = e - i * leg;
      const y0 = i ? m[i - 1] : 0, stop = i === stops - 1 ? m[i + 1] : m[i];
      b.scrollTo({ top: still ? stop : y0 + (stop - y0) * ease(clamp(into / move, 0, 1)), behavior: "instant" });
      const target = 50 - 32 * Math.sin((e / leg) * Math.PI);
      set(still ? 50 : x0 + (target - x0) * ease(clamp(e / 800, 0, 1)));
      if (e > stops * leg) { stopTour(); glide(50); } else raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  });
});
function stopTour() { if (!touring) return; touring = false; cancelAnimationFrame(raf); play.firstElementChild.textContent = "Play the comparison"; }
set(100);
