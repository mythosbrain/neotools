// 729 tiles, one draw call. Scattered parts -> the neotools box (9 x 9 x 9) -> a 27 x 27 mosaic of a real page.
const cv = document.getElementById("tiles"), story = document.getElementById("story");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const gl = cv.getContext("webgl2", { alpha: true, antialias: true, powerPreference: "high-performance" });

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nor;
uniform float u_t, u_p1, u_p2, u_aspect, u_fov, u_box, u_in; uniform vec2 u_off, u_page, u_mouse; uniform vec4 u_zone;
out vec3 v_nor; out vec2 v_uv; out float v_gather, v_flip, v_depth, v_yellow; flat out int v_face; flat out float v_icon;
float h(float n){ uint x=uint(n)*747796405u+2891336453u; x=((x>>((x>>28u)+4u))^x)*277803737u; x=(x>>22u)^x; return float(x>>8u)/16777216.; }
float s(float x){ x=clamp(x,0.,1.); return x*x*x*(x*(x*6.-15.)+10.); }
mat3 rx(float a){ float c=cos(a),d=sin(a); return mat3(1.,0.,0.,0.,c,d,0.,-d,c); }
mat3 ry(float a){ float c=cos(a),d=sin(a); return mat3(c,0.,-d,0.,1.,0.,d,0.,c); }
mat3 rz(float a){ float c=cos(a),d=sin(a); return mat3(c,d,0.,-d,c,0.,0.,0.,1.); }
void main(){
  float i=float(gl_InstanceID);
  vec3 c=vec3(mod(i,9.),mod(floor(i/9.),9.),floor(i/81.));              // place in the box
  vec2 cell=vec2(c.x+9.*mod(c.z,3.), c.y+9.*floor(c.z/3.));             // place in the page
  float a=h(i+1.),b=h(i+801.),d=h(i+1601.),e=h(i+2401.);
  float t1=s(u_p1*1.7-.7*e), t2=s(u_p2*1.8-.8*(cell.x+cell.y)/52.*.7-.8*.3*a);
  // scattered: they drift inside u_zone (x0, x1, y0, y1 on screen), which leaves the headline and the menu clear
  vec3 P0=vec3(0.,0.,-15.+d*16.); P0.xy=vec2(mix(u_zone.x,u_zone.y,u_zone.x>-.5?pow(a,.6):a)*u_aspect,mix(u_zone.z,u_zone.w,b))*(20.-P0.z)/u_fov;
  P0.x+=sin(u_t*.21+a*40.)*.35; P0.y+=sin(u_t*.27+b*40.)*.4; P0.x+=(1.-u_in)*(3.+9.*a);
  vec3 r0=vec3(sin(u_t*.19+d*30.)*.7+(b-.5)*1.3, sin(u_t*.23+e*30.)*.8+(a-.5)*1.5, (d-.5)*1.4);
  // the box turns; the page faces you
  mat3 G=ry(mix(mix(0.,.72+sin(u_t*.35)*.16+u_mouse.x*.25,s(u_p1)),u_mouse.x*.09,s(u_p2)))*rx(0.);
  G=rx(mix(mix(0.,.55-u_mouse.y*.15,s(u_p1)),-u_mouse.y*.06,s(u_p2)))*G;
  vec3 P1=(c-4.)*u_box*vec3(1.,-1.,1.);
  vec3 P2=vec3((cell.x-13.)*u_page.x/27., (13.-cell.y)*u_page.y/27., 0.);
  float arc=sin(t2*3.14159);
  vec3 P=mix(P0, G*P1+vec3(u_off,0.), t1);
  P=mix(P, G*P2+vec3(u_off,0.)+vec3(0.,0.,arc*(2.5+3.*a)), t2);
  vec3 r=r0*(1.-t1);
  mat3 T=ry(r.y+3.14159265*t2)*rx(r.x)*rz(r.z); T=mat3(1.)*T;
  float g=max(t1,t2); mat3 GR=mat3(mix(vec3(1.,0.,0.),G[0],g),mix(vec3(0.,1.,0.),G[1],g),mix(vec3(0.,0.,1.),G[2],g));
  vec3 sz=mix(vec3(.62+.5*b*b, .62+.5*b*b,.09), vec3(u_box*.955), t1);
  sz=mix(sz, vec3(u_page/27.*1.002,.05), t2);
  vec3 w=GR*(T*(a_pos*sz))+P;
  vec4 q=vec4(w.x*u_fov/u_aspect, w.y*u_fov, 0., 20.-w.z);
  // loose tiles lean away from the pointer
  vec4 cq=vec4(P.x*u_fov/u_aspect,P.y*u_fov,0.,20.-P.z); vec2 m=cq.xy/cq.w-u_mouse; m.x*=u_aspect; float f=exp(-dot(m,m)*9.)*(1.-t1)*.16;
  q.xy+=normalize(m+1e-4)*f*vec2(1./u_aspect,1.)*q.w;
  q.z=(q.w-1.)/(60.-1.)*2.*q.w-q.w; gl_Position=q;
  v_nor=GR*(T*a_nor); v_face=a_nor.z>.5?1:(a_nor.z<-.5?2:0);
  v_uv=a_nor.z<-.5?vec2((cell.x+.5-a_pos.x)/27.,(cell.y+.5-a_pos.y)/27.):vec2(a_pos.x+.5,.5-a_pos.y);
  v_icon=floor(h(i+3201.)*64.); v_gather=t1; v_flip=t2; v_depth=P.z; v_yellow=step(.86,e);
}`;
const FS = `#version 300 es
precision highp float;
in vec3 v_nor; in vec2 v_uv; in float v_gather, v_flip, v_depth, v_yellow; flat in int v_face; flat in float v_icon;
uniform sampler2D u_icons, u_shot; uniform float u_in; out vec4 o;
void main(){
  vec3 paper=vec3(.957,.965,.976), yel=vec3(.957,.773,.259), ink=vec3(.075,.165,.41), dark=vec3(.086,.10,.133), bg=vec3(.114,.231,.545);
  vec3 base=mix(mix(paper,yel,v_yellow),yel,v_gather);
  float l=max(dot(normalize(v_nor),normalize(vec3(-.35,.62,.72))),0.);
  vec3 c=base*mix(.62+.42*l,.42+.68*l,v_gather);
  if(v_face==1){ vec2 g=vec2(mod(v_icon,8.),floor(v_icon/8.)); vec2 u=(g+clamp((v_uv-.5)*1.05+.5,.02,.98))/8.; float k=texture(u_icons,u).a; c=mix(c,mix(mix(ink,dark,v_yellow),dark,v_gather),k*.95); }
  if(v_face==2){ vec3 s=texture(u_shot,v_uv).rgb; c=mix(base*.8,s,smoothstep(.02,.3,v_flip)); }
  float fog=clamp((-v_depth-1.)/15.,0.,.86)*(1.-v_gather); c=mix(c,bg,fog);
  o=vec4(c,1.)*u_in;
}`;

function start() {
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x)); return x; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(pr));
  gl.useProgram(pr); const U = (n) => gl.getUniformLocation(pr, n);
  const u = Object.fromEntries(["t", "p1", "p2", "aspect", "fov", "box", "in", "off", "page", "mouse", "zone", "icons", "shot"].map((n) => [n, U("u_" + n)]));
  const v = [];
  for (const [n, a, b] of [[[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]]])
    for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) v.push(...[0, 1, 2].map((k) => (n[k] + a[k] * s + b[k] * t) / 2), ...n);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
  for (const k of [0, 1]) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 3, gl.FLOAT, false, 24, k * 12); }
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);

  let loaded = 0, shown = still ? 1 : 0;
  const tex = (unit, loc, url, w) => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([29, 59, 139, 0]));
    const im = new Image();
    im.onload = () => {
      let src = im;
      if (w) { src = document.createElement("canvas"); src.width = src.height = w; src.getContext("2d").drawImage(im, 0, 0, w, w); }
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      for (const e of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, e, gl.CLAMP_TO_EDGE);
      const an = gl.getExtension("EXT_texture_filter_anisotropic"); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      loaded++; kick();
    };
    im.onerror = () => { loaded++; kick(); }; im.src = url;
  };
  tex(0, u.icons, "img/icons.svg", 1024); tex(1, u.shot, "img/with.webp");

  let W = 0, H = 0, mx = 0, my = 0, tx = 0, ty = 0, s = 0, first = true, on = true, raf = 0, prev = 0, clock = 0;
  const tall = () => innerWidth <= 820;
  const clamp = (x) => Math.min(1, Math.max(0, x));
  const beats = [...story.querySelectorAll(".beat")];
  function size() { W = cv.clientWidth; H = cv.clientHeight; const d = Math.min(devicePixelRatio || 1, 2); cv.width = W * d; cv.height = H * d; gl.viewport(0, 0, cv.width, cv.height); }
  // The box is ready when its words reach the middle of the screen, and so is the page.
  const target = () => { const at = (el) => { const r = el.querySelector("h2").getBoundingClientRect(); return clamp(1 - (r.top - innerHeight * (tall() ? .27 : .42)) / (innerHeight * .95)); }; return at(beats[1]) + at(beats[2]); };
  // On a phone the words sit above the box, so they wait until they are clear of it.
  const words = () => beats.slice(1).forEach((b) => b.classList.toggle("wait", tall() && b.querySelector("h2").getBoundingClientRect().top > innerHeight * .3));
  function draw() {
    const as = W / H, fov = 1 / Math.tan(17.5 * Math.PI / 180), wh = 40 / fov, ww = wh * as, phone = tall();
    const pw = phone ? ww * .92 : Math.min(ww * .5, wh * 1.25);
    gl.uniform1f(u.t, clock); gl.uniform1f(u.p1, clamp(s)); gl.uniform1f(u.p2, clamp(s - 1)); gl.uniform1f(u.aspect, as); gl.uniform1f(u.fov, fov); gl.uniform1f(u.in, shown);
    gl.uniform1f(u.box, Math.min(ww * (phone ? .54 : .34), wh * (phone ? .3 : .52)) / 9);
    gl.uniform2f(u.off, phone ? 0 : ww * .235, phone ? -wh * .25 : 0); gl.uniform2f(u.page, pw, pw * 9 / 16); gl.uniform2f(u.mouse, mx, my);
    if (phone) gl.uniform4f(u.zone, -1.05, 1.05, -1.1, -.3); else gl.uniform4f(u.zone, .08, 1.12, -1.08, .74);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, 729);
  }
  function frame(now) {
    raf = 0; const dt = Math.min(.05, (now - prev) / 1000); prev = now; const to = target();
    if (first && loaded > 1) { first = false; s = to; }
    if (still) { s = Math.round(to); words(); draw(); return; }
    if (loaded > 1) shown += (1 - shown) * (1 - Math.exp(-dt * 2.6));
    clock += dt; s += (to - s) * (1 - Math.exp(-dt * 7)); mx += (tx - mx) * (1 - Math.exp(-dt * 5)); my += (ty - my) * (1 - Math.exp(-dt * 5));
    words(); draw(); if (on) raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf) { prev = performance.now(); raf = requestAnimationFrame(frame); } }
  new IntersectionObserver(([e]) => { on = e.isIntersecting; if (on) kick(); }).observe(story);
  addEventListener("resize", () => { size(); kick(); });
  if (still) addEventListener("scroll", kick, { passive: true });
  else addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") { tx = e.clientX / innerWidth * 2 - 1; ty = 1 - e.clientY / innerHeight * 2; } }, { passive: true });
  size(); kick();
}
const flat = () => document.documentElement.classList.add("flat"); // no WebGL: the words close up and the scene goes
if (gl) try { start(); } catch (e) { flat(); console.warn("The 3D scene is off:", e.message); } else flat();
