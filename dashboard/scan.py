"""Scan ~/neotools and write the dashboard data files.
Reads downloaded files as data only (never imports or runs them).
Usage: python3 -I dashboard/scan.py [neotools dir]

Writes:
  dashboard/data.json        libraries, skills, MCP tools, galleries, links
  dashboard/icon-index.json  every Iconify icon name, per set (rebuilt only when Iconify changes)
  dashboard/ui-icons.json    sanitised Lucide icons used by the dashboard itself
"""
import csv, json, os, re, sys, time, xml.etree.ElementTree as ET

ROOT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), ".."))
DASH = os.path.join(ROOT, "dashboard")
SKIP_TOP = {"dashboard", "ai-agent-library", "node_modules", "neotools-mcp", "video", "docs", "tests", "tools"}
SKIP_DIRS = {".git", "node_modules", ".github", ".next", ".turbo"}
AUDIO = {".mp3", ".wav", ".ogg", ".m4a", ".flac", ".aac", ".opus"}
FONT = {".woff2", ".woff", ".ttf", ".otf"}
CODE = {".tsx", ".jsx", ".vue", ".svelte"}
COMP_SKIP = re.compile(r"/(test|tests|__tests__|stories|story|demo|demos|example|examples|docs?|hooks|lib|utils|scripts|e2e|fixtures|playground|sandbox)/", re.I)
COMP_NAME_SKIP = {"index", "page", "layout", "utils", "types", "provider", "providers", "app", "main", "root",
                  "loading", "error", "not-found", "template", "head", "default", "route", "mdx-components"}
INSTALLED_SKILLS_DIR = os.path.expanduser("~/.claude/skills")

def rel(p):
    return os.path.relpath(p, ROOT).replace(os.sep, "/")

def read(p, n=None):
    try:
        with open(p, encoding="utf-8", errors="ignore") as f:
            return f.read(n) if n else f.read()
    except OSError:
        return ""

def frontmatter(path):
    text = read(path, 8000)
    m = re.match(r"^---\s*\n(.*?)\n---", text, re.S)
    out = {}
    if m:
        for line in m.group(1).splitlines():
            mm = re.match(r"^(name|description):\s*(.*)$", line)
            if mm:
                out[mm.group(1)] = mm.group(2).strip().strip('"\'')
    if not out.get("description") or out["description"] in (">", "|", ">-", "|-"):
        body = re.sub(r"^---.*?---", "", text, flags=re.S)
        para = next((l.strip() for l in body.splitlines() if l.strip() and not l.startswith(("#", "```", "|", "-"))), "")
        out["description"] = para[:300]
    return out

def credit(folder):
    info = {}
    text = read(os.path.join(folder, "CREDIT.md"))
    if text:
        t = re.search(r"^# (.+)$", text, re.M)
        if t: info["name"] = t.group(1).strip()
        for key in ("Source", "Licence", "Credit"):
            m = re.search(rf"^- {key}: (.+)$", text, re.M)
            if m: info[key.lower()] = m.group(1).strip()
    return info

def readme_text(folder):
    for f in ("README.md", "readme.md", "Readme.md", "README"):
        p = os.path.join(folder, f)
        if os.path.isfile(p):
            return read(p, 60000)
    return ""

def readme_excerpt(text):
    text = re.sub(r"<[^>]+>", "", text)
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", text)
    text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)
    lines = [l for l in text.splitlines() if l.strip() and not l.strip().startswith(("[!", "---", "|"))]
    return "\n".join(lines)[:1200]

def spread(items, n):
    if len(items) <= n: return items
    step = len(items) / n
    return [items[int(i * step)] for i in range(n)]

def package_json(folder):
    p = os.path.join(folder, "package.json")
    try:
        return json.loads(read(p)) if os.path.isfile(p) else {}
    except ValueError:
        return {}

def installed_skills():
    try:
        return {d.lower() for d in os.listdir(INSTALLED_SKILLS_DIR)}
    except OSError:
        return set()

INSTALLED = installed_skills()

# ---------------------------------------------------------------- items
def scan_item(cat, item_id, folder):
    size = files = 0
    exts, svgs, fonts, audio, skills, comps = {}, [], [], [], [], {}
    newest = 0
    for dirpath, dirnames, filenames in os.walk(folder):
        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS)
        for fn in filenames:
            p = os.path.join(dirpath, fn)
            try:
                st = os.lstat(p)
            except OSError:
                continue
            size += st.st_size; files += 1
            ext = os.path.splitext(fn)[1].lower()
            exts[ext or "(none)"] = exts.get(ext or "(none)", 0) + 1
            r = rel(p)
            if ext == ".svg": svgs.append(r)
            elif ext in FONT: fonts.append(r)
            elif ext in AUDIO: audio.append(r)
            elif fn == "SKILL.md":
                fm = frontmatter(p)
                name = fm.get("name") or os.path.basename(dirpath)
                skills.append({"name": name, "description": fm.get("description", ""), "path": r,
                               "dir": rel(dirpath), "installed": name.lower() in INSTALLED or os.path.basename(dirpath).lower() in INSTALLED,
                               "files": sum(len(f) for _, _, f in os.walk(dirpath))})
            if cat in ("components", "effects") and (ext in CODE or (ext == ".html" and "/components/" in r)):
                if re.search(r"/(ui|components|registry|blocks|primitives)/", "/" + r) and not COMP_SKIP.search("/" + r + "/"):
                    name = os.path.splitext(fn)[0].lower()
                    name = re.sub(r"[-_.](demo|example|preview|stories|test)$", "", name)
                    if name not in COMP_NAME_SKIP and not name.startswith(("_", "use-")) and len(name) > 1:
                        comps.setdefault(name, r)
    c = credit(folder)
    rd = readme_text(folder)
    pj = package_json(folder)
    item = {
        "id": item_id, "category": cat, "name": c.get("name", item_id), "licence": c.get("licence", ""),
        "source": c.get("source", ""), "creditLine": c.get("credit", ""), "path": rel(folder),
        "added": int(os.path.getmtime(os.path.join(folder, "CREDIT.md")) if os.path.isfile(os.path.join(folder, "CREDIT.md")) else os.path.getmtime(folder)),
        "size": size, "files": files, "description": (pj.get("description") or "")[:240] if isinstance(pj.get("description"), str) else "",
        "version": pj.get("version", "") if isinstance(pj.get("version"), str) else "",
        "exts": dict(sorted(exts.items(), key=lambda kv: -kv[1])[:8]),
        "svgCount": len(svgs), "fontCount": len(fonts), "audioCount": len(audio),
        "svgSamples": spread(sorted(svgs), 48), "audio": sorted(audio)[:2500],
        "skills": skills, "components": sorted(comps.items())[:1500], "componentCount": len(comps),
        "readme": readme_excerpt(rd),
    }
    item["fontFiles"] = pick_fonts(item_id, fonts)
    if item_id == "iconify-json":
        item["iconSets"] = iconify_sets(folder)
    if cat == "mcp":
        item["mcp"] = mcp_info(item_id, folder, pj, rd)
    return item

def pick_fonts(item_id, fonts):
    fams = {}
    if item_id == "google-fonts":
        for f in sorted(fonts):
            parts = f.split("/")
            if len(parts) >= 5 and parts[2] in ("ofl", "apache", "ufl") and f.endswith(".ttf"):
                fam = parts[3]
                cur = fams.get(fam)
                score = 0 if "Regular" in f else (1 if "[" in f else 2)
                if cur is None or score < cur[0]:
                    fams[fam] = (score, f, parts[2])
        return [{"family": k, "file": v[1], "lic": v[2]} for k, v in sorted(fams.items())]
    best = None
    for f in fonts:
        score = 0 if re.search(r"latin-400-normal\.woff2$", f) else 1 if f.endswith(".woff2") and "400" in f else 2 if f.endswith((".woff2", ".ttf", ".otf")) else 3
        if best is None or score < best[0]:
            best = (score, f)
    return [{"family": item_id, "file": best[1]}] if best else []

def iconify_sets(folder):
    p = os.path.join(folder, "collections.json")
    if not os.path.isfile(p): return []
    data = json.loads(read(p))
    out = []
    for prefix, d in data.items():
        out.append({"prefix": prefix, "name": d.get("name", prefix), "total": d.get("total", 0),
                    "licence": (d.get("license") or {}).get("spdx") or (d.get("license") or {}).get("title", ""),
                    "author": (d.get("author") or {}).get("name", ""), "category": d.get("category", ""),
                    "samples": (d.get("samples") or [])[:6], "palette": d.get("palette", False)})
    return sorted(out, key=lambda s: -s["total"])

# ---------------------------------------------------------------- MCP
TOOL_CODE = re.compile(r"""(?:server\.tool|registerTool|\.tool)\(\s*['"]([a-z][a-z0-9_.-]{2,})['"]|name:\s*['"]([a-z]+(?:_[a-z0-9]+)+)['"]""")
TOOL_MD = re.compile(r"(?:`|\*\*)([a-z][a-z0-9]*(?:[_-][a-z0-9]+)+)(?:`|\*\*)")
TOOL_NOISE = re.compile(r"(_id|_ids|_token|_total|_count|_seconds|_ms|_bytes|_attempts|_duration|_active|_content|_key|_url|_path|_dir)$|^(mcp|npm|npx|node)[-_]|metrics|^ai_subscription")

def mcp_info(item_id, folder, pj, rd):
    tools = set()
    for dirpath, dirnames, filenames in os.walk(folder):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS and d not in ("test", "tests", "__tests__")]
        for fn in filenames:
            if fn.endswith((".js", ".mjs", ".ts")) and not fn.endswith(".d.ts"):
                p = os.path.join(dirpath, fn)
                if os.path.getsize(p) < 3_000_000:
                    for a, b in TOOL_CODE.findall(read(p)):
                        tools.add(a or b)
    md_bold = set(re.findall(r"\*\*([a-z][a-z0-9]*(?:_[a-z0-9]+)+)\*\*", rd))
    md_tools = set(TOOL_MD.findall(rd))
    tools = {t for t in tools if not TOOL_NOISE.search(t)}
    if len(md_bold) >= 5:            # READMEs that list tools as **tool_name** (Playwright and others)
        tools |= md_bold
    elif not tools:
        tools = {t for t in md_tools if not TOOL_NOISE.search(t) and ("_" in t or t.count("-") >= 2)}
    tools = sorted(t for t in tools if len(t) < 48)[:150]
    name = pj.get("name") if isinstance(pj.get("name"), str) else ""
    bins = pj.get("bin")
    return {"package": name, "tools": tools, "hasBin": bool(bins),
            "run": (f"npx -y {name}@latest" if name and bins else "")}

# ---------------------------------------------------------------- galleries
def uiverse():
    base = os.path.join(ROOT, "components", "uiverse-galaxy")
    out = []
    if not os.path.isdir(base): return out
    for cat in sorted(os.listdir(base)):
        d = os.path.join(base, cat)
        if not os.path.isdir(d): continue
        for fn in sorted(os.listdir(d)):
            if fn.endswith(".html"):
                author = fn.split("_")[0]
                out.append([cat.replace("-", " ").capitalize(), fn[:-5], author, cat])
    return out

def hyperui():
    base = os.path.join(ROOT, "components", "hyperui", "public", "examples")
    out = []
    if not os.path.isdir(base): return out
    for dirpath, _, filenames in os.walk(base):
        for fn in sorted(filenames):
            if not fn.endswith(".html") or "-dark" in fn: continue
            p = os.path.join(dirpath, fn)
            m = re.search(r"<title>(.*?)</title>", read(p, 1500), re.S)
            title = re.sub(r"\s*-\s*HyperUI\s*$", "", m.group(1).strip()) if m else fn
            parts = rel(dirpath).split("/")
            out.append({"group": parts[-2] if len(parts) >= 2 else "", "section": parts[-1], "title": title,
                        "file": rel(p), "dark": os.path.isfile(p[:-5] + "-dark.html")})
    return sorted(out, key=lambda e: (e["group"], e["section"], e["file"]))

def shadcn_registry():
    base = os.path.join(ROOT, "components", "shadcn-ui-full", "apps", "v4", "public", "r", "styles", "new-york")
    out = []
    if not os.path.isdir(base): return out
    for fn in sorted(os.listdir(base)):
        if not fn.endswith(".json") or fn in ("index.json", "registry.json"): continue
        try:
            d = json.loads(read(os.path.join(base, fn)))
        except ValueError:
            continue
        if not isinstance(d, dict) or "files" not in d: continue
        name = d.get("name", fn[:-5])
        thumb = f"{rel(base)}/{name}-light.png" if os.path.isfile(os.path.join(base, f"{name}-light.png")) else ""
        out.append({"name": name, "type": (d.get("type") or "").replace("registry:", ""), "json": f"{rel(base)}/{fn}",
                    "thumb": thumb, "deps": (d.get("dependencies") or [])[:6], "desc": (d.get("description") or "")[:160]})
    return out

# ---------------------------------------------------------------- icon index + UI icons
def icon_index():
    folder = os.path.join(ROOT, "icons", "iconify-json", "json")
    out_path = os.path.join(DASH, "icon-index.json")
    if not os.path.isdir(folder):          # small download: index the plain SVG folders instead
        idx = {}
        for prefix, d in (("lucide", "icons/lucide-static/icons"), ("tabler", "icons/tabler-icons/icons/outline")):
            p = os.path.join(ROOT, *d.split("/"))
            if os.path.isdir(p): idx[prefix] = " ".join(sorted(f[:-4] for f in os.listdir(p) if f.endswith(".svg")))
        with open(out_path, "w", encoding="utf-8") as f: json.dump(idx, f, separators=(",", ":"))
        return
    src_m = os.path.getmtime(folder)
    if os.path.isfile(out_path) and os.path.getmtime(out_path) > src_m:
        return
    idx = {}
    for fn in sorted(os.listdir(folder)):
        if fn.endswith(".json"):
            try:
                d = json.loads(read(os.path.join(folder, fn)))
            except ValueError:
                continue
            names = [n for n, v in (d.get("icons") or {}).items() if not v.get("hidden")]
            idx[d.get("prefix", fn[:-5])] = " ".join(names)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(idx, f, separators=(",", ":"))

UI_ICONS = ["search", "layout-grid", "component", "sparkles", "shapes", "type", "audio-lines", "wand-sparkles", "plug",
            "link", "house", "x", "copy", "check", "folder-open", "external-link", "play", "pause", "sun", "moon",
            "volume-2", "volume-x", "command", "arrow-up-right", "code", "eye", "chevron-right", "chevron-down",
            "download", "package", "terminal", "file-text", "palette", "zap", "filter", "maximize-2", "rotate-ccw",
            "layers", "book-open", "box", "badge-check", "scale", "hard-drive", "clock", "list", "grid-3x3"]
ALLOWED = {"path": {"d"}, "circle": {"cx", "cy", "r"}, "rect": {"x", "y", "width", "height", "rx", "ry"},
           "line": {"x1", "y1", "x2", "y2"}, "polyline": {"points"}, "polygon": {"points"}, "ellipse": {"cx", "cy", "rx", "ry"}}

def ui_icons():
    """Keep only geometry elements and attributes so the dashboard can inline them safely."""
    base = os.path.join(ROOT, "icons", "lucide-static", "icons")
    out = {}
    for name in UI_ICONS:
        p = os.path.join(base, name + ".svg")
        if not os.path.isfile(p): continue
        try:
            root = ET.fromstring(read(p))
        except ET.ParseError:
            continue
        shapes = []
        for el in root.iter():
            tag = el.tag.split("}")[-1]
            if tag in ALLOWED:
                attrs = {k: v for k, v in el.attrib.items() if k in ALLOWED[tag] and re.fullmatch(r"[0-9.,\s\-a-zA-Z]+", v)}
                shapes.append([tag, attrs])
        out[name] = shapes
    if not out: return                     # Lucide isn't downloaded: keep the icons that ship with the dashboard
    with open(os.path.join(DASH, "ui-icons.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, separators=(",", ":"))

def links():
    out = []
    p = os.path.join(ROOT, "manifest.csv")
    if not os.path.isfile(p): return out
    with open(p, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["status"] == "linked":
                out.append({"name": r["name"], "category": r["category"], "tier": r["tier"] or "free",
                            "source": r["source"], "licence": r["license"], "note": r["note"]})
    return out

def main():
    t0 = time.time()
    items = []
    for cat in sorted(os.listdir(ROOT)):
        cdir = os.path.join(ROOT, cat)
        if cat.startswith(".") or cat.endswith(".part") or cat in SKIP_TOP or not os.path.isdir(cdir): continue
        for item_id in sorted(os.listdir(cdir)):
            folder = os.path.join(cdir, item_id)
            if os.path.isdir(folder) and not item_id.startswith(".") and not item_id.endswith(".part") and os.listdir(folder):
                items.append(scan_item(cat, item_id, folder))
    data = {"generated": time.strftime("%Y-%m-%d %H:%M"), "root": ROOT, "items": items, "links": links(),
            "gallery": {"uiverse": uiverse(), "hyperui": hyperui(), "shadcn": shadcn_registry()}}
    with open(os.path.join(DASH, "data.json"), "w", encoding="utf-8") as f:
        json.dump(data, f, separators=(",", ":"))
    ui_icons()
    icon_index()
    g = data["gallery"]
    print(f"{len(items)} items, {sum(i['size'] for i in items)/1e9:.2f} GB; gallery: {len(g['uiverse'])} uiverse, "
          f"{len(g['hyperui'])} hyperui, {len(g['shadcn'])} shadcn; "
          f"data.json {os.path.getsize(os.path.join(DASH, 'data.json'))/1e6:.1f} MB; {time.time()-t0:.0f}s")

if __name__ == "__main__":
    main()
