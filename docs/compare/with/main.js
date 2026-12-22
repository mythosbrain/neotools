import { ShaderMount } from "./lib/shader-mount.js";
import { getShaderColorFromString } from "./lib/get-shader-color-from-string.js";
import { meshGradientFragmentShader } from "./lib/shaders/mesh-gradient.js";

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
const smooth = (x) => x * x * (3 - 2 * x);
document.documentElement.classList.add("js");

// ---------- the headline goes from thin to heavy, letter by letter ----------
let li = 0;
for (const line of $$("h1 span")) {
  const text = line.textContent; line.textContent = "";
  const sr = Object.assign(document.createElement("span"), { className: "sr", textContent: text });
  const vis = document.createElement("span"); vis.ariaHidden = "true"; vis.style.display = "inline";
  for (const c of text) { if (c === " ") { vis.append(" "); continue; } const b = document.createElement("b"); b.textContent = c; b.style.setProperty("--i", li++); vis.append(b); }
  line.append(sr, vis);
}

// ---------- sky: Paper Shaders mesh gradient, from dusk to midnight to dawn ----------
const SKY = [
  ["#1b1c50", "#55306f", "#b0445c", "#e2683f", "#171a40"],
  ["#090b26", "#10143f", "#1b2462", "#241c55", "#070819"],
  ["#ffd7a1", "#ffb48c", "#f9c9c4", "#b9c6f2", "#ffe6bd"],
].map((p) => p.map(getShaderColorFromString));
const skyAt = (night, dawn) => SKY[0].map((c, i) => c.map((v, k) => mix(mix(v, SKY[1][i][k], night), SKY[2][i][k], dawn)));
let sky = null;
try {
  sky = new ShaderMount($("#sky"), meshGradientFragmentShader, { u_colors: SKY[0], u_colorsCount: 5, u_distortion: .75, u_swirl: .18, u_grainMixer: 0, u_grainOverlay: 0,
    u_fit: 2, u_scale: 1.15, u_rotation: 0, u_offsetX: 0, u_offsetY: 0, u_originX: .5, u_originY: .5, u_worldWidth: 0, u_worldHeight: 0 }, undefined, still ? 0 : .28, 9000, 1, 900 * 600);
} catch { /* no WebGL: the CSS gradient stays */ }

// ---------- the country going by, and the train ----------
const cv = $("#land"), g = cv.getContext("2d");
let W = 0, H = 0, dpr = 1;
const hash = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const ridge = (x, seed, f) => { let y = 0, a = 1; for (let o = 0; o < 4; o++) { const u = x * f * 2 ** o + seed * 17.3, i = Math.floor(u), t = smooth(u - i); y += a * mix(hash(i + seed * 91 + o * 7), hash(i + 1 + seed * 91 + o * 7), t); a *= .48; } return y / 1.9; };
const stars = Array.from({ length: 150 }, (_, i) => [hash(i + 1), hash(i + 300) * .7, .5 + hash(i + 700) * 1.3, hash(i + 900) * 6.3]);
function size() { dpr = Math.min(devicePixelRatio || 1, 1.75); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; }
const hex = (a, b, t) => { const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const A = p(a), B = p(b); return `rgb(${A.map((v, i) => Math.round(mix(v, B[i], t)))})`; };
let travel = 0, S = { p: 0, night: 0, dawn: 0, near: 1 };
function hills(speed, base, amp, f, seed, color, pines) {
  g.fillStyle = color; g.beginPath(); g.moveTo(0, H);
  const off = travel * speed, step = 5;
  for (let x = 0; x <= W + step; x += step) g.lineTo(x, H - base - ridge((x + off) / 100, seed, f) * amp);
  g.lineTo(W, H); g.fill();
  if (!pines) return;
  const gap = 15; g.beginPath();
  for (let k = Math.floor(off / gap); k * gap - off < W + 20; k++) {
    if (hash(k + seed * 31) < .42) continue;
    const x = k * gap - off + hash(k) * 8, y = H - base - ridge((x + off) / 100, seed, f) * amp + 3, h = (12 + hash(k + 5) * 24) * pines;
    g.moveTo(x, y - h); g.lineTo(x + h * .26, y); g.lineTo(x - h * .26, y);
  }
  g.fill();
}
function train(x, y, u, t) {
  const cars = 5, len = 7.4 * u, h = 1.75 * u, body = hex("#8f2a24", "#a8362b", S.dawn);
  const lit = 1 - S.dawn * .55;
  for (let c = 0; c < cars; c++) {
    const cx = x - (c + 1) * (len + .22 * u), nose = c === 0;
    const bob = still ? 0 : Math.sin(t * 7 + c * 1.7) * .018 * u;
    g.fillStyle = body; g.beginPath();
    if (nose) { g.moveTo(cx, y + bob - h); g.lineTo(cx + len * .8, y + bob - h); g.quadraticCurveTo(cx + len * 1.0, y + bob - h * .92, cx + len * 1.06, y + bob - h * .12); g.lineTo(cx + len * 1.05, y + bob); g.lineTo(cx, y + bob); }
    else g.roundRect(cx, y + bob - h, len, h, [.25 * u, .25 * u, 0, 0]);
    g.fill();
    g.fillStyle = "#07081c"; g.fillRect(cx + (nose ? .2 * u : 0), y + bob, len * .96, .16 * u);
    for (const wx of [.14, .22, .78, .86]) { g.beginPath(); g.arc(cx + len * wx, y + bob + .24 * u, .2 * u, 0, 7); g.fill(); }
    const n = nose ? 5 : 8;
    for (let w = 0; w < n; w++) {
      const on = hash(c * 13 + w + 4) > S.night * .62;
      g.fillStyle = on ? `rgba(255,205,122,${lit})` : "#2a1430";
      g.beginPath(); g.roundRect(cx + (.42 + w * .83) * u, y + bob - h * .74, .56 * u, .56 * u, .1 * u); g.fill();
    }
    if (nose) { const L = g.createLinearGradient(cx + len, 0, cx + len + 11 * u, 0); L.addColorStop(0, `rgba(255,232,180,${.5 * (1 - S.dawn)})`); L.addColorStop(1, "rgba(255,232,180,0)"); g.fillStyle = L; g.beginPath(); g.moveTo(cx + len * 1.03, y - h * .32); g.lineTo(cx + len + 11 * u, y - h * .75); g.lineTo(cx + len + 11 * u, y + .3 * u); g.fill(); }
  }
  return cars * (len + .22 * u);
}
function draw(t) {
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const s = clamp(S.night * 1.3 - S.dawn * 2);
  if (s > 0) for (const [x, y, r, k] of stars) { g.globalAlpha = s * (still ? .7 : .55 + .35 * Math.sin(t * 1.3 + k)); g.fillStyle = "#eef0ff"; g.beginPath(); g.arc(x * W, y * H, r, 0, 7); g.fill(); }
  g.globalAlpha = 1;
  const k = Math.min(H, 900) / 900, z = S.near;
  const tone = (d, n, a) => hex(...(S.dawn > 0 ? [n, a, S.dawn] : [d, n, S.night]));
  g.globalAlpha = mix(.55, 1, z);
  hills(.12, 118 * k, 170 * k, .22, 3, tone("#3b2458", "#0f1238", "#c98a93"));
  hills(.3, 84 * k, 110 * k, .4, 8, tone("#271b48", "#0a0c2a", "#8d5f7c"), .8);
  const u = clamp(W / 62, 10, 21), y = H - 62 * k, len = 5 * 7.62 * u;
  g.fillStyle = tone("#17133a", "#07081e", "#4d365c"); g.fillRect(0, y + .42 * u, W, H);
  g.fillStyle = tone("#0d0c28", "#04050f", "#33233f");
  for (let i = Math.floor(travel / 300); i * 300 - travel < W + 50; i++) { const x = i * 300 - travel; g.fillRect(x, y - 3.6 * u, 3, 4 * u); g.fillRect(x - 1.2 * u, y - 3.5 * u, 1.3 * u, 2); }
  g.fillRect(0, y - 3.32 * u, W, 1);
  train(mix(Math.min(len * .72, W * .62), W + len * .12, S.p), y, u, t);
  g.globalAlpha = 1; hills(1.7, 2, 46 * k, 1.1, 21, tone("#0c0b26", "#04050f", "#2a1d38"), 1.5);
}

// ---------- scroll is the clock ----------
const ctaEl = $("#book"), dep = $("#departures"), car = $(".car"), clock = $("#clock"), root = document.documentElement;
let lastY = scrollY, push = 0, skyKey = "";
function read() {
  const y = scrollY, max = root.scrollHeight - innerHeight;
  S.p = clamp(y / max);
  S.night = smooth(clamp(1 - (dep.getBoundingClientRect().top - H * .1) / (H * .9)));
  S.dawn = smooth(clamp(1 - (ctaEl.getBoundingClientRect().top - H * .12) / (H * .7)));
  S.near = Math.max(1 - S.night, S.dawn);
  root.style.setProperty("--shade", 1 - S.dawn);
  const m = Math.round(20 * 60 + 14 + S.p * (11 * 60 + 38)) % 1440;
  clock.textContent = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  if (!still && W > 760) { const r = car.parentElement.getBoundingClientRect(); car.style.setProperty("--car", mix(0, W * .75, (1 - smooth(clamp((H - r.top) / (H * .75)))) ).toFixed(1) + "px"); }
  const key = S.night.toFixed(2) + S.dawn.toFixed(2);
  if (sky && key !== skyKey) { skyKey = key; sky.setUniforms({ u_colors: skyAt(S.night, S.dawn) }); }
  push = clamp(push + Math.abs(y - lastY) * .05, 0, 14); lastY = y;
}
let prev = 0, awake = !still, ticking = false;
const wake = () => { if (awake && !ticking) { ticking = true; requestAnimationFrame(frame); } };
function frame(now) {
  const dt = Math.min(50, now - prev) / 16.7; prev = now;
  read(); push *= .93 ** dt; travel += (3 + push) * dt; draw(now / 1000);
  ticking = false; wake();
}
addEventListener("resize", () => { size(); read(); draw(0); }); size();
if (still) { read(); draw(0); addEventListener("scroll", () => { read(); draw(0); }, { passive: true }); } else { wake(); new IntersectionObserver(([e]) => { awake = e.isIntersecting; wake(); }).observe($("#sky")); } // rest while nobody can see it

// ---------- split-flap board, adapted from Kokonut UI's split-flap text (MIT) ----------
const LETTERS = " ABCDEFGHIJKLMNOPQRSTUVWXYZ", DIGITS = " 0123456789:", FLIP = 44;
function tile() {
  const el = document.createElement("span"); el.className = "tile";
  const half = (c) => { const s = document.createElement("span"); s.className = "half " + c; const b = document.createElement("b"); s.append(b); el.append(s); return [s, b]; };
  const [, top] = half("top"), [, bot] = half("bot"), [fall, fb] = half("top fall"), [land, lb] = half("bot land");
  fall.hidden = land.hidden = true;
  let cur = " ";
  const set = (c) => { cur = c; top.textContent = bot.textContent = c; };
  const step = (to) => {
    if (cur === to) return;
    const DRUM = DIGITS.includes(to) ? DIGITS : LETTERS, next = DRUM[(DRUM.indexOf(cur) + 1) % DRUM.length];
    top.textContent = next; fb.textContent = cur; lb.textContent = next; fall.hidden = land.hidden = false;
    fall.animate([{ transform: "rotateX(0)" }, { transform: "rotateX(-90deg)" }], { duration: FLIP / 2, fill: "forwards" });
    land.animate([{ transform: "rotateX(90deg)" }, { transform: "rotateX(0)" }], { duration: FLIP / 2, delay: FLIP / 2, fill: "both" })
      .onfinish = () => { bot.textContent = next; fall.hidden = land.hidden = true; cur = next; step(to); };
  };
  return { el, set, step };
}
const rows = $$(".board tbody tr").map((tr) => $$("td", tr).map((td) => {
  const text = td.textContent, n = +td.dataset.n; td.textContent = "";
  const box = document.createElement("span"); box.className = "flaps"; box.ariaHidden = "true";
  const tiles = Array.from({ length: n }, tile); box.append(...tiles.map((t) => t.el));
  td.append(Object.assign(document.createElement("span"), { className: "sr", textContent: text }), box);
  const chars = [...text.toUpperCase().padEnd(n)];
  tiles.forEach((t, i) => t.set(still ? chars[i] : " "));
  return () => tiles.forEach((t, i) => setTimeout(() => t.step(chars[i]), i * 45));
}));
function once(el, fn, at = .35) { const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { o.disconnect(); fn(); } }, { threshold: at }); o.observe(el); }
if (!still) once($(".board"), () => rows.forEach((r, i) => r.forEach((go, j) => setTimeout(go, i * 160 + j * 70))));

// ---------- cabin lamps, with a switch sound from Kenney (CC0) when you press one ----------
const click = new Audio("sounds/lamp.mp3"); click.volume = .5; click.preload = "none";
const lamp = (b, on) => { b.classList.toggle("on", on); b.ariaPressed = String(on); };
$$(".window").forEach((b) => b.addEventListener("click", () => { lamp(b, !b.classList.contains("on")); click.currentTime = 0; click.play().catch(() => {}); }));
once($(".car"), () => $$(".window").forEach((b, i) => setTimeout(() => lamp(b, true), still ? 0 : 500 + i * 420)), .45);

// ---------- one entrance per heading; icons draw themselves ----------
const seen = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("seen"); seen.unobserve(e.target); } }), { threshold: .3 });
$$("main section:not(.hero) h2").forEach((h) => { h.classList.add("wait"); seen.observe(h); });
$$(".things li").forEach((l) => seen.observe(l));
