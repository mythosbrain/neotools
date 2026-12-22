import { still, clamp, stage, A, B, at, set, glide, halt, listen, IDS, marks, ready } from "../stage.js";
const play = document.querySelector("#play"), segs = [...document.querySelectorAll(".seg button")];
let raf = 0, touring = false;
const stopFrame = () => { cancelAnimationFrame(raf); halt(); };
listen((x) => segs.forEach((b) => { b.ariaPressed = String(Math.abs(+b.dataset.to - x) < .5); }), stopTour);
segs.forEach((b) => b.addEventListener("click", () => { stopTour(); glide(+b.dataset.to); }));

// ---------- both pages stay on the same section ----------
function match(from, to) {
  const a = marks(from), b = marks(to), y = from.scrollY;
  let i = 0; while (i < a.length - 2 && y >= a[i + 1]) i++;
  const span = a[i + 1] - a[i], k = span > 1 ? clamp((y - a[i]) / span, 0, 1) : 1;
  to.scrollTo({ top: b[i] + (b[i + 1] - b[i]) * k, behavior: "instant" });
}
let lead = null;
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
    touring = true; play.firstElementChild.textContent = "Stop"; stopFrame(); lead = b;
    stage.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
    const m = marks(b), hold = 2600, move = 1300, leg = hold + move, stops = IDS.length, t0 = performance.now(), x0 = at();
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
function stopTour() { if (!touring) return; touring = false; stopFrame(); play.firstElementChild.textContent = "Play the comparison"; }
set(100);
