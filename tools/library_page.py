#!/usr/bin/env python3
"""Writes docs/library/ (the website's library page) from libraries.json and the files on this computer.

Run it after changing libraries.json, with every library downloaded and the dashboard's scan up to date:
    python3 -I tools/library_page.py
Needs ffmpeg (sound waves) and hb-view from HarfBuzz (font samples). It only reads the libraries; it never runs them.
"""
import html, json, os, re, subprocess, sys, xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "docs", "library")
LIBS = json.load(open(os.path.join(ROOT, "libraries.json"), encoding="utf-8"))
SCAN = json.load(open(os.path.join(ROOT, "dashboard", "data.json"), encoding="utf-8"))
ITEM = {i["id"]: i for i in SCAN["items"]}
CATS = {"components": ("Components", "blocks"), "skills": ("Skills", "book-open"), "effects": ("Effects", "zap"), "fonts": ("Fonts", "type"),
        "icons": ("Icons", "shapes"), "mcp": ("MCP servers", "plug"), "sounds": ("Sounds", "volume-2"), "design-tokens": ("Base styles", "palette"),
        "directories": ("Lists", "list"), "illustrations": ("Avatars", "smile")}
SHORT = {"iconify-json": "One per icon set", "gsap": "GSAP standard licence", "google-fonts": "OFL, Apache or UFL", "remotion-skills": "No licence stated", "vercel-agent-skills": "No licence stated",
         "preline": "MIT + Fair Use", "awesome-claude-code": "CC-BY-NC-ND-4.0"}
NOTES = {
    "awesome-claude-code": "For reading: no commercial use, and no changed copies.",
    "animate-ui": "You can use it in paid work, but you can't sell the library itself.",
    "react-bits": "You can use it in paid work, but you can't sell the library itself.",
    "gsap": "Free, also for paid work. It isn't open source, and you can't use it to build a visual animation tool that competes with Webflow.",
    "theatre": "The player is Apache-2.0. The editor is AGPL, which has stricter sharing rules.",
    "openmoji": "Name OpenMoji as the source, and share changed emoji under the same licence.",
    "iconify-mcp-server": "If you share or host a changed version, you must publish its source.",
    "remotion-skills": "The project doesn't state a licence. Ask its authors before you copy or publish its files.",
    "vercel-agent-skills": "The project doesn't state a licence. Ask its authors before you copy or publish its files.",
    "preline": "Free, also for paid work, but not for a product that competes with Preline.",
    "iconify-json": "Every icon set has its own licence, listed in its collections.json.",
    "google-fonts": "Every family has its own licence file beside it.",
    "twemoji-svg": "Credit Twemoji when you use the drawings.",
    "unslop": "Name the author when you share it.",
}
esc = lambda s: html.escape(str(s), quote=True)
def path(l, *p): return os.path.join(ROOT, l["category"], l["id"], *p)
def read(p): return open(p, encoding="utf-8", errors="replace").read()

# ------------------------------------------------------------------ drawings
KEEP = {"path", "circle", "rect", "line", "polyline", "polygon", "ellipse", "g"}
ATTR = {"d", "cx", "cy", "r", "rx", "ry", "x", "y", "x1", "y1", "x2", "y2", "width", "height", "points", "transform", "fill", "stroke", "stroke-width", "stroke-linecap",
        "stroke-linejoin", "stroke-miterlimit", "fill-rule", "clip-rule", "opacity", "fill-opacity"}
def round_d(s, n=3): return re.sub(r"(\.\d{%d})\d+" % n, r"\1", s)     # trims digits only: "10.4100.59" style paths break if a number is rewritten
def clean(el, mono):
    """Rebuilds a drawing from known shapes and attributes only, so nothing else in a downloaded file reaches the page."""
    tag = el.tag.split("}")[-1]
    if tag not in KEEP: return ""
    at = dict(el.attrib); at.update(dict(p.split(":", 1) for p in at.pop("style", "").split(";") if ":" in p))
    at = {k.strip(): v.strip() for k, v in at.items() if k.strip() in ATTR}
    if any("url(" in v for v in at.values()) or at.get("opacity") == "0": return ""
    if tag == "rect" and at.get("fill") == "none" and at.get("stroke") in (None, "none"): return ""
    if mono:
        for k in ("fill", "stroke"):
            if at.get(k) not in (None, "none"): at[k] = "currentColor"
    kids = "".join(clean(c, mono) for c in el)
    if tag == "g" and not kids: return ""
    a = "".join(f' {k}="{esc(round_d(v) if k in ("d", "transform", "points") else v)}"' for k, v in at.items())
    return f"<{tag}{a}>{kids}</{tag}>" if kids else f"<{tag}{a}/>"
def drawing(src, mono=True, outline=False):
    root = ET.fromstring(re.sub(r"<!DOCTYPE[^>]*>", "", src))
    vb = root.get("viewBox") or f'0 0 {root.get("width")} {root.get("height")}'
    at = {k: v for k, v in root.attrib.items() if k in ("fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin")}
    if mono: at["fill"] = "none" if at.get("fill") == "none" else "currentColor"
    if mono and at.get("stroke") not in (None, "none"): at["stroke"] = "currentColor"
    if outline: at = {"fill": "none", "stroke": "currentColor", "stroke-width": "32", "stroke-linecap": "round", "stroke-linejoin": "round"}
    body = "".join(clean(c, mono) for c in root)
    return f'<svg viewBox="{esc(vb)}"' + "".join(f' {k}="{esc(v)}"' for k, v in at.items()) + f">{body}</svg>" if body else ""

N1 = ["home", "bell", "camera", "heart", "moon", "gift"]
SETS = {
    "bootstrap-icons": ("icons/{}.svg", ["house"] + N1[1:]), "eva-icons": ("outline/svg/{}-outline.svg", N1), "feather-icons": ("dist/icons/{}.svg", N1),
    "heroicons": ("24/outline/{}.svg", N1), "iconoir": ("icons/regular/{}.svg", ["home", "bell", "camera", "heart", "half-moon", "gift"]),
    "ionicons": ("dist/svg/{}-outline.svg", ["home", "notifications", "camera", "heart", "moon", "gift"]), "lucide-static": ("icons/{}.svg", ["house"] + N1[1:]),
    "material-symbols-svg-400": ("outlined/{}.svg", ["home", "notifications", "photo_camera", "favorite", "bedtime", "redeem"]),
    "mdi-svg": ("svg/{}-outline.svg", ["home", "bell", "camera", "heart", "weather-night", "gift"]), "phosphor-icons-core": ("assets/regular/{}.svg", ["house"] + N1[1:]),
    "primer-octicons": ("build/svg/{}-24.svg", ["home", "bell", "device-camera", "heart", "moon", "gift"]), "tabler-icons": ("icons/outline/{}.svg", N1),
    "fortawesome-fontawesome-free": ("svgs/solid/{}.svg", ["house"] + N1[1:]), "simple-icons": ("icons/{}.svg", ["figma", "github", "spotify", "react", "blender", "discord"]),
}
EMOJI = ["1f3e0", "1f514", "1f4f7", "2764", "1f319", "1f381"]
COLOUR = {
    "openmoji": ["color/svg/%s.svg" % e.upper() for e in EMOJI], "twemoji-svg": [e + ".svg" for e in EMOJI],
    "fluentui-emoji": ["assets/%s/Flat/%s_flat.svg" % (n, n.lower().replace(" ", "_")) for n in ("House", "Bell", "Camera", "Red heart", "Crescent moon", "Wrapped gift")],
    "svgl": ["static/library/%s.svg" % n for n in ("figma", "react_light", "react", "spotify", "slack", "google", "discord", "vuejs", "tailwindcss", "svelte", "dropbox")],
}
def icons(l):
    i, out = l["id"], []
    if i in SETS:
        pat, names = SETS[i]
        for n in names:
            for p in (path(l, pat.format(n)), path(l, pat.replace("-outline", "").format(n))):
                if os.path.exists(p): out.append(drawing(read(p), True, i == "ionicons")); break
            else: print("  no icon", i, n)
    elif i in COLOUR:
        out = [d for d in (drawing(read(path(l, p)), False) for p in COLOUR[i] if os.path.exists(path(l, p))) if d]
    elif i == "iconify-json":
        for s, n in (("pixelarticons", "home"), ("mingcute", "home-4-line"), ("carbon", "home"), ("bxs", "home"), ("ri", "home-heart-line"), ("ph", "house-line-duotone")):
            f = path(l, "json", s + ".json"); d = json.load(open(f, encoding="utf-8")) if os.path.exists(f) else {"icons": {}}
            if n in d["icons"]:
                ic = d["icons"][n]; w = ic.get("width", d.get("width", 16)); h = ic.get("height", d.get("height", 16))
                out.append(drawing(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">{ic["body"]}</svg>'))
    elif i == "hugeicons-core-free-icons":
        for n in ("Home01", "Notification01", "Camera01", "Favourite", "Moon02", "Gift"):
            f = path(l, "dist", "esm", n + "Icon.js")
            if not os.path.exists(f): print("  no icon", i, n); continue
            ds = re.findall(r'\bd:\s*"([^"]+)"', read(f))
            out.append('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + "".join(f'<path d="{esc(round_d(d))}"/>' for d in ds) + "</svg>")
    out = [o for o in out if o][:6]
    return f'<span class="ics{" col" if i in COLOUR else ""}">{"".join(out)}</span>' if out else ""

LATIN, CODE = "Quick blue boxes 123", "const a => b != 0"
FONTS = {"atkinson-hyperlegible": "atkinsonhyperlegible/AtkinsonHyperlegible-Regular.ttf", "cairo": "cairo/Cairo[slnt,wght].ttf", "dm-sans": "dmsans/DMSans[opsz,wght].ttf",
         "fira-code": "firacode/FiraCode[wght].ttf", "ibm-plex-mono": "ibmplexmono/IBMPlexMono-Regular.ttf", "ibm-plex-sans": "ibmplexsans/IBMPlexSans[wdth,wght].ttf",
         "ibm-plex-sans-arabic": "ibmplexsansarabic/IBMPlexSansArabic-Regular.ttf", "instrument-serif": "instrumentserif/InstrumentSerif-Regular.ttf", "inter": "inter/Inter[opsz,wght].ttf",
         "jetbrains-mono": "jetbrainsmono/JetBrainsMono[wght].ttf", "manrope": "manrope/Manrope[wght].ttf", "noto-sans-arabic": "notosansarabic/NotoSansArabic[wdth,wght].ttf",
         "outfit": "outfit/Outfit[wght].ttf", "playfair-display": "playfairdisplay/PlayfairDisplay[wght].ttf", "plus-jakarta-sans": "plusjakartasans/PlusJakartaSans[wght].ttf",
         "source-sans-3": "sourcesans3/SourceSans3[wght].ttf", "space-grotesk": "spacegrotesk/SpaceGrotesk[wght].ttf", "space-mono": "spacemono/SpaceMono-Regular.ttf"}
WEIGHT = {"dm-sans": 500, "outfit": 500, "manrope": 500, "plus-jakarta-sans": 500, "space-grotesk": 500, "source-sans-3": 400, "cairo": 500}
def glyphs(file, text, weight=None, size=40):
    f = os.path.join(ROOT, "fonts", "google-fonts", "ofl", file)
    if not os.path.exists(f): print("  no font", file); return None
    cmd = ["hb-view", "--output-format=svg", f"--font-size={size}", "--margin=0", "--background=none"] + ([f"--variations=wght={weight}"] if weight and "wght" in file else []) + [f, text]
    root = ET.fromstring(subprocess.run(cmd, capture_output=True, check=True).stdout)
    ns, xl = "{http://www.w3.org/2000/svg}", "{http://www.w3.org/1999/xlink}href"
    defs = {g.get("id"): "".join(p.get("d", "") for p in g.iter(ns + "path")) for g in root.iter(ns + "g") if g.get("id")}
    out = []
    for u in root.iter(ns + "use"):
        x, y, ax = float(u.get("x", 0)), float(u.get("y", 0)), 0
        def tok(m):
            nonlocal ax
            if m[1]: return m[1]
            v = float(m[0]) + (y if ax % 2 else x); ax += 1
            return ("%.1f" % v).removesuffix(".0") + " "
        out.append(re.sub(r"([A-Za-z])|-?[\d.]+\s*", tok, defs.get(u.get(xl, "").lstrip("#"), "").replace(" ", " ")).replace("  ", " "))
    w = float(root.get("width").rstrip("pt")); h = float(root.get("height").rstrip("pt"))
    return "".join(out), w, h
def fonts(l):
    i = l["id"]; name = i.replace("fontsource-", "")
    if i == "google-fonts":
        x, ds, hh = 0, [], 0
        for f, t in (("abrilfatface/AbrilFatface-Regular.ttf", "Aa"), ("lobster/Lobster-Regular.ttf", "Aa"), ("bungee/Bungee-Regular.ttf", "Aa"), ("greatvibes/GreatVibes-Regular.ttf", "Aa"), ("rubikmonoone/RubikMonoOne-Regular.ttf", "Aa"), ("pressstart2p/PressStart2P-Regular.ttf", "Aa"), ("caveat/Caveat[wght].ttf", "Aa")):
            g = glyphs(f, t, size=26 if "press" in f or "rubik" in f else 40)
            if g: ds.append((g[0], x, g[2])); x += g[1] + 18; hh = max(hh, g[2])
        return f'<svg class="fnt" viewBox="0 0 {x:.0f} {hh:.0f}" style="--w:{x:.0f}">' + "".join(f'<path transform="translate({x0:.1f} {(hh - h) / 2:.1f})" d="{d}"/>' for d, x0, h in ds) + "</svg>"
    file = {"geist": "geist/Geist[wght].ttf", "geist-font-source": "geistmono/GeistMono[wght].ttf", "inter-source": "inter/Inter[opsz,wght].ttf"}.get(i) or FONTS.get(name)
    if not file: return ""
    text = "مكتبة الخطوط ٣٢١" if "arabic" in name or name == "cairo" else CODE if "mono" in name or "code" in name or i == "geist-font-source" else LATIN
    g = glyphs(file, text, WEIGHT.get(name) or (800 if i == "inter-source" else None))
    return f'<svg class="fnt" viewBox="0 0 {g[1]:.0f} {g[2]:.0f}" style="--w:{g[1]:.0f}"><path d="{g[0]}"/></svg>' if g else ""

def wave(l):
    files = ITEM[l["id"]].get("audio") or []
    if not files: return ""
    best = None
    for f in files[:: max(1, len(files) // 10)][:10]:
        r = subprocess.run(["ffmpeg", "-v", "error", "-i", os.path.join(ROOT, f), "-t", "4", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], capture_output=True)
        s = memoryview(r.stdout[: len(r.stdout) // 2 * 2]).cast("h")
        if len(s) < 800: continue
        peak = max(max(s), -min(s)) or 1; n = 56; step = len(s) // n
        bars = [max(abs(v) for v in s[k * step:(k + 1) * step]) / peak for k in range(n)]
        full = sum(b > .06 for b in bars)
        if best is None or full > best[0]: best = (full, bars)
    if not best: return ""
    return '<svg class="wav" viewBox="0 0 224 32">' + '<path d="' + "".join(f"M{2 + k * 4} {16 - max(1, b * 15):.1f}V{16 + max(1, b * 15):.1f}" for k, b in enumerate(best[1])) + '"/></svg>'

def colours(l):
    i = l["id"]
    if i == "open-color": d = json.load(open(path(l, "open-color.json"))); c = [v[6] for v in d.values() if isinstance(v, list)]
    elif i == "radix-ui-colors": c = [m[0] for m in (re.findall(r"-9:\s*(#[0-9a-fA-F]{6})", read(path(l, n + ".css"))) for n in "tomato red crimson pink purple violet indigo blue cyan teal green grass orange amber yellow".split()) if m]
    elif i == "tailwindcss": c = re.findall(r"--color-(?!slate|gray|zinc|neutral|stone|mauve|olive|mist|taupe)[a-z]+-500:\s*([^;]+);", read(path(l, "theme.css")))
    else: return ""
    c = [x for x in c if re.fullmatch(r"#[0-9a-fA-F]{6}|oklch\([\d.% ]+\)", x)]
    return '<span class="sws">' + "".join(f'<i style="background:{x}"></i>' for x in c) + "</span>"

# ------------------------------------------------------------------ names inside each library
def contents(l):
    i, it = l["id"], ITEM[l["id"]]
    dirs = {"daisyui": "components", "headlessui-react": "dist/components", "flowbite": "lib/esm/components", "uiverse-galaxy": "."}
    if l["category"] == "skills": return "skill", sorted({s["name"] for s in it.get("skills") or []})
    if i in dirs: n = [os.path.splitext(f)[0] for f in os.listdir(path(l, dirs[i])) if not re.search(r"\.(ts|map)$|^(index|CREDIT|LICENSE|README|keyboard|data-)", f)]
    elif i == "hyperui": n = [str(g.get("name") or g.get("title") or g.get("group") or "") if isinstance(g, dict) else str(g[0]) for g in SCAN["gallery"]["hyperui"]]
    elif i == "radix-ui": n = re.findall(r"export \* as (\w+)", read(path(l, "dist", "index.d.ts")))
    elif i == "react-aria-components":
        t = "".join(read(os.path.join(d, f)) for d, _, fs in os.walk(path(l, "dist")) for f in fs if f in ("index.d.ts", "types.d.ts", "exports.d.ts") or f == "index.ts")
        n = [x for x in re.findall(r"\b([A-Z][A-Za-z]+)\b", " ".join(re.findall(r"export \{([^}]*)\}", t))) if not re.search(r"(Context|Props|State|Values?|Provider|Renderer)$", x)]
    elif i == "mantine-core": n = [f for f in os.listdir(path(l, "lib", "components")) if re.match("[A-Z]", f) and "." not in f] if os.path.isdir(path(l, "lib", "components")) else []
    elif i in ("heroui-react", "tremor-react"):
        base = next((p for p in (path(l, "dist", "components"), path(l, "dist")) if os.path.isdir(p)), None)
        n = [f for d, ds, _ in os.walk(base) for f in ds if d.count(os.sep) - base.count(os.sep) < 2] if base else []
    else: n = [c[0] for c in it.get("components") or []]
    fix = lambda s: re.sub(r"[\s_]+", "-", re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "-", s)).lower().strip("-.")
    return "component", sorted({f for f in map(fix, n) if re.fullmatch(r"[a-z][a-z0-9-]{1,40}", f) and f not in ("index", "components", "utils", "types", "about", "page", "chunk", "esm", "cjs", "node-modules")})
def families():
    out = []
    for lic in ("ofl", "apache", "ufl"):
        base = os.path.join(ROOT, "fonts", "google-fonts", lic)
        for d in sorted(os.listdir(base)):
            p = os.path.join(base, d, "METADATA.pb")
            if os.path.exists(p):
                m = re.search(r'^name: "([^"]+)"', read(p), re.M)
                if m: out.append(m[1])
    return sorted(set(out))
def icon_words():
    idx = [n for n, l in enumerate(LIBS) if l["category"] == "icons"]; words = {}
    big = json.load(open(os.path.join(ROOT, "dashboard", "icon-index.json"), encoding="utf-8"))
    for bit, n in enumerate(idx):
        l = LIBS[n]; names = set()
        if l["id"] == "iconify-json": names = {w for v in big.values() for w in v.split()}
        elif l["id"] == "hugeicons-core-free-icons": names = {re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "-", f[:-9]).lower() for f in os.listdir(path(l, "dist", "types")) if f.endswith("Icon.d.ts")}
        elif l["id"] == "openmoji": names = {r["annotation"] for r in json.load(open(path(l, "data", "openmoji.json"), encoding="utf-8"))} if os.path.exists(path(l, "data", "openmoji.json")) else set()
        elif l["id"] == "fluentui-emoji": names = set(os.listdir(path(l, "assets")))
        else: names = {f[:-4] for d, _, fs in os.walk(path(l)) for f in fs if f.endswith(".svg")}
        for w in {w for x in names for w in re.split(r"[^a-z]+", x.lower()) if len(w) > 2}: words[w] = words.get(w, 0) | 1 << bit
    keep = {w: m for w, m in words.items() if m != 1 << [LIBS[n]["id"] for n in idx].index("iconify-json")}      # words only Iconify has add a lot of weight for little use
    return idx, keep

def prompt(l, kind, n):
    where = f'{l["category"]}/{l["id"]}'
    first = {"mcp": "Read its README, tell me what it can access, and show me the setup before you change any settings.",
             "skills": "Read its SKILL.md and follow it." if n == 1 else "Pick the right skill in it for the job, read its SKILL.md and follow it." if n else "Read its README first."}.get(l["category"], "Read its README first.")
    return (f'Use {l["name"]} from my neotools folder for this task. It is in {where}, inside the folder that has neotools.py. '
            f'If it is not there yet, run this in that folder: python3 neotools.py get {l["id"]}\n{first} Keep its licence file and credit the project.')

def main():
    lucide = lambda n: "".join(clean(c, True) for c in ET.fromstring(read(os.path.join(ROOT, "icons", "lucide-static", "icons", n + ".svg"))))
    with ThreadPoolExecutor(8) as ex:
        draw = dict(zip([l["id"] for l in LIBS], ex.map(lambda l: {"icons": icons, "fonts": fonts, "sounds": wave, "design-tokens": colours}.get(l["category"], lambda l: "")(l), LIBS)))
    order = sorted(CATS, key=lambda c: -sum(l["category"] == c for l in LIBS)); names = {}; sections, bins = [], {}
    for c in order:
        rows, tiles = [], []
        for n, l in enumerate(LIBS):
            if l["category"] != c: continue
            kind, inside = contents(l)
            if l["id"] == "google-fonts": kind, inside = "family", families()
            if inside: names[n] = [kind, "|".join(inside)]
            k = len(inside); mb = l["mb"]; size = f"{mb / 1000:.1f} GB" if mb >= 1000 else f"{max(1, round(ITEM[l['id']]['size'] / 1000))} KB" if mb < .95 else f"{mb:.0f} MB" if mb >= 10 else f"{mb:.1f} MB"
            lic = SHORT.get(l["id"]) or re.sub(r"\s*\([^)]*\)", "", l["licence"]).replace("Apache-2.0 / MIT, docs CC-BY-4.0", "Apache-2.0 or MIT")
            if l["licence"].startswith("OFL-1.1 (fonts), MIT"): lic = "OFL-1.1"
            word = {"component": "component name", "skill": "skill", "family": "family"}[kind]
            count = f'<span class="cnt">{k:,} {word if k == 1 else "families" if kind == "family" else word + "s"}</span>' if k > 1 or (k and kind == "skill" and False) else ""
            note = NOTES.get(l["id"])
            rows.append(f'''<details class="lib" id="{esc(l["id"])}" data-n="{n}"><summary><span class="nm">{esc(l["name"])}</span><span class="ab">{esc(l["about"])}<span class="hit"></span></span><span class="sp">{draw[l["id"]] or count}</span><span class="lc{" warn" if note else ""}">{esc(lic)}</span><span class="mb">{size}</span></summary>
<div class="in"><div class="do"><button class="btn cp" type="button" data-p="{esc(prompt(l, kind, k))}">Copy prompt</button><a class="btn quiet" href="{esc(l["source"])}" rel="noopener">Open the project</a></div><p class="lic">Licence: <b>{esc(re.sub(r" ?.package.json.$|: https.*|, per family.*| .LICENSE.txt.*| .in its.*", "", l["licence"]))}.</b>{(" " + esc(note)) if note else ""}</p><p class="cmd">Get only this one: <code>python3 neotools.py get {esc(l["id"])}</code></p><div class="has"></div></div></details>''')
            tiles.append(f'<i data-n="{n}" data-t="{esc(l["name"])}"></i>')
        label, icon = CATS[c]
        sections.append(f'<section class="grp" data-c="{c}"><h2><svg class="i" viewBox="0 0 24 24" aria-hidden="true">{lucide(icon)}</svg>{label}<span>{len(rows)}</span></h2>\n' + "\n".join(rows) + "\n</section>")
        bins[c] = f'<div class="bin" data-c="{c}"><div class="pile" aria-hidden="true">{"".join(tiles)}</div><button type="button" aria-pressed="false"><svg class="i" viewBox="0 0 24 24" aria-hidden="true">{lucide(icon)}</svg><span>{label}</span><b>{len(rows)}</b></button></div>'
    idx, words = icon_words(); inv = {}
    for w, m in words.items(): inv.setdefault(m, []).append(w)
    os.makedirs(OUT, exist_ok=True)
    data = {"in": names, "icons": idx, "words": [[format(m, "x"), " ".join(sorted(w))] for m, w in sorted(inv.items())]}
    with open(os.path.join(OUT, "inside.json"), "w", encoding="utf-8") as f: json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    page = read(os.path.join(ROOT, "tools", "library_page.html"))
    for k, v in {"{{TOTAL}}": str(len(LIBS)), "{{BINS}}": "\n".join(bins[c] for c in reversed(order)), "{{LIST}}": "\n".join(sections), "{{BOX}}": lucide("box"), "{{SEARCH}}": lucide("search"), "{{X}}": lucide("x")}.items(): page = page.replace(k, v)
    user = os.path.basename(os.path.expanduser("~"))
    if user in page or user in json.dumps(data): sys.exit("Stopped: your user name is in the page.")
    with open(os.path.join(OUT, "index.html"), "w", encoding="utf-8") as f: f.write(page)
    print(f"{len(LIBS)} libraries, {sum(len(v[1].split('|')) for v in names.values()):,} names, {len(words):,} icon words;", ", ".join(f"{n} {os.path.getsize(os.path.join(OUT, n)) / 1000:.0f} KB" for n in ("index.html", "inside.json")))
    missing = [l["id"] for l in LIBS if l["category"] in ("icons", "fonts") and not draw[l["id"]]]
    if missing: print("no drawing:", missing)
if __name__ == "__main__": main()
