"""Shared pieces of neotools: the live activity log, the mini prompt, and the skills manager.
Standard library only. Used by neotools-mcp/server.py, dashboard/server.py and neotools.py.

Everything neotools remembers lives in <library>/.neotools/ on this computer:
  events.jsonl   what agents opened and the flags they set (nothing is sent anywhere)
  removed/       skills you turned off, kept so nothing is lost
"""
import json, os, re, shutil, sys, time

ROOT = os.path.realpath(os.environ.get("NEOTOOLS_ROOT") or os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
STATE = os.path.join(ROOT, ".neotools")
EVENTS = os.path.join(STATE, "events.jsonl")
PORT = 4747
PY = "python" if os.name == "nt" else "python3"
STATUSES = ("working", "waiting", "blocked", "done")
MAX_LOG = 3_000_000

def current_port():
    """The port the dashboard last started on (it moves up if 4747 is taken)."""
    try:
        with open(os.path.join(STATE, "port"), encoding="utf-8") as f: return int(f.read(8))
    except (OSError, ValueError): return PORT

class KitError(Exception):
    pass

def clip(v, n=200):
    """One line of plain text, shortened. Agents write these values, so keep them small and simple."""
    return re.sub(r"[\x00-\x1f\x7f\s]+", " ", str(v)).strip()[:n]

# ------------------------------------------------------------------ activity log
def log_event(ev):
    """Append one event. Never raises: watching must not break the agent's work."""
    try:
        os.makedirs(STATE, exist_ok=True)
        if os.path.isfile(EVENTS) and os.path.getsize(EVENTS) > MAX_LOG:
            os.replace(EVENTS, os.path.join(STATE, "events.old.jsonl"))
        line = json.dumps(dict(ev, t=round(time.time(), 2)), ensure_ascii=False, separators=(",", ":")) + "\n"
        with open(EVENTS, "a", encoding="utf-8") as f:
            f.write(line)
    except OSError:
        pass

def describe(tool, args, result):
    """(short label, [things opened]) for a tool call. Things look like {'kind': 'skill', 'name': ...}."""
    a, r = args or {}, result if isinstance(result, dict) else {}
    one = lambda kind, name: [{"kind": kind, "name": clip(name, 90)}] if name else []
    if tool == "get_skill": return "Read a skill", one("skill", r.get("name"))
    if tool == "get_library": return "Opened a library", one("library", r.get("id"))
    if tool == "find_component": return "Looked up a component", one("component", r.get("name"))
    if tool == "get_gallery_item": return "Opened gallery code", one("component", str(a.get("id", "")).split("/public/examples/")[-1])
    if tool == "get_icon": return "Took an icon", one("icon", a.get("icon"))
    if tool == "get_font": return "Took a font", one("font", r.get("family"))
    if tool == "get_mcp_setup": return "Read an MCP setup", one("mcp", a.get("id"))
    if tool == "copy_to_project":
        return ("Checked a copy" if a.get("dry_run") else "Copied into the project"), one("file", os.path.basename(str(a.get("source_path", "")).rstrip("/")))
    if tool == "read_file":
        p = str(a.get("path", "")).replace("\\", "/")
        return ("Read a skill", one("skill", p.split("/")[-2])) if p.endswith("/SKILL.md") else ("Read a file", one("file", p.split("/")[-1]))
    if tool == "list_files": return f"Listed {clip(a.get('path') or 'the library', 80)}", []
    q = a.get("query") or a.get("goal") or a.get("kind")
    names = {"suggest_kit": "Asked for a kit", "browse_gallery": "Browsed the gallery", "library_overview": "Looked at the library", "rescan_library": "Rescanned the library",
             "search": "Searched everything", "search_skills": "Searched skills", "search_icons": "Searched icons", "search_fonts": "Searched fonts", "search_sounds": "Searched sounds", "list_icon_sets": "Listed icon sets"}
    return names.get(tool, tool) + (f": {clip(q, 80)}" if q else ""), []

def parse_using(items):
    """['skill:frontend-design', 'hyperui'] -> [{'kind': 'skill', 'name': 'frontend-design'}, ...]"""
    out = []
    for x in (items if isinstance(items, list) else [items] if items else [])[:12]:
        kind, _, name = clip(x, 110).partition(":")
        out.append({"kind": kind.lower(), "name": name.strip()} if name and re.fullmatch(r"[A-Za-z]{2,12}", kind) else {"kind": "library", "name": clip(x, 110)})
    return out

def make_flags(a):
    """Validate what an agent passed to set_flags. Only the fields it sent are returned."""
    out = {}
    if a.get("status") is not None:
        s = clip(a["status"]).lower()
        if s not in STATUSES: raise KitError(f"status must be one of: {', '.join(STATUSES)}")
        out["status"] = s
    for k in ("task", "note"):
        if a.get(k) is not None: out[k] = clip(a[k], 240)
    if a.get("using") is not None: out["using"] = parse_using(a["using"])
    if a.get("flags") is not None:
        fl = a["flags"] if isinstance(a["flags"], list) else [a["flags"]]
        out["flags"] = [clip(x, 40) for x in fl[:8] if clip(x, 40)]
    if not out: raise KitError("Pass at least one of: task, status, using, flags, note")
    return out

def pid_alive(pid):
    """True, False, or None when we can't tell (Windows, where signal 0 is not a harmless check)."""
    if not pid or os.name == "nt": return None
    try:
        os.kill(int(pid), 0); return True
    except ProcessLookupError: return False
    except (OSError, ValueError, OverflowError): return None

def read_events():
    out = []
    for p in (os.path.join(STATE, "events.old.jsonl"), EVENTS):
        try:
            with open(p, encoding="utf-8", errors="replace") as f:
                for line in f:
                    try:
                        e = json.loads(line)
                        if isinstance(e, dict) and e.get("sid") and isinstance(e.get("t"), (int, float)): out.append(e)
                    except ValueError: pass
        except OSError: pass
    return out

def snapshot(recent=40, max_sessions=30):
    """Every agent session, newest first: what it is doing now and what it has used."""
    now, S = time.time(), {}
    for e in read_events():
        s = S.setdefault(e["sid"], {"sid": e["sid"], "started": e["t"], "calls": 0, "status": None, "task": None, "note": None, "flags": [], "flagged": [], "opened": {}, "events": [], "ended": False, "pid": None, "flag_t": 0, "act_t": 0})
        s["last"] = e["t"]
        for k in ("client", "project", "cwd"):
            if e.get(k): s[k] = e[k]
        ev = e.get("ev")
        if ev == "start": s["pid"] = e.get("pid")
        elif ev == "end": s["ended"] = True
        elif ev == "tool":
            s["calls"] += 1; s["act_t"] = e["t"]
            for u in e.get("used") or []: s["opened"][(u.get("kind"), u.get("name"))] = e["t"]
            s["events"].append({"t": e["t"], "ev": "tool", "tool": e.get("tool"), "label": e.get("label"), "used": e.get("used") or [], "ok": e.get("ok", True), "ms": e.get("ms")})
        elif ev == "flags":
            f = e.get("set") or {}
            for k in ("status", "task", "note", "flags"):
                if k in f: s[k] = f[k]
            if "using" in f: s["flagged"] = f["using"]
            s["flag_t"] = s["act_t"] = e["t"]
            s["events"].append({"t": e["t"], "ev": "flags", "set": f})
    out, quiet = [], 0
    for s in S.values():
        alive = False if s["ended"] else pid_alive(s.pop("pid"))
        s.pop("pid", None)
        idle = now - s["act_t"]
        if alive is None: alive = idle < 1800 and s["status"] != "done"      # flags from a terminal have no process to check
        if not s["events"]:
            quiet += bool(alive); continue                                  # connected, but used nothing
        if not alive: state = "done" if s["status"] == "done" else "ended"
        elif s["status"] in ("blocked", "waiting", "done") and s["flag_t"] >= s["act_t"]: state = s["status"]
        elif idle < 120 or (s["status"] == "working" and idle < 1800): state = "working"
        else: state = "idle"
        opened = sorted(s["opened"].items(), key=lambda kv: -kv[1])
        nowu = {(u["kind"], u["name"]): {**u, "by": "flag"} for u in s["flagged"]} if alive else {}
        for (k, n), t in opened:
            if alive and now - t < 600 and k in ("skill", "library", "component", "font") : nowu.setdefault((k, n), {"kind": k, "name": n, "by": "call"})
        used = {(u["kind"], u["name"]): u for u in s["flagged"]}
        for (k, n), _ in opened: used.setdefault((k, n), {"kind": k, "name": n})
        out.append({"sid": s["sid"], "client": s.get("client") or "agent", "project": s.get("project"), "cwd": s.get("cwd"), "started": s["started"], "last": s["last"],
                    "state": state, "live": bool(alive), "status": s["status"], "task": s["task"], "note": s["note"], "flags": s["flags"], "calls": s["calls"],
                    "now": list(nowu.values())[:14], "used": list(used.values())[:40], "events": s["events"][-recent:][::-1]})
    out.sort(key=lambda s: (not s["live"], -s["last"]))
    skills = {}
    for s in out:
        for u in s["used"]:
            if u["kind"] == "skill": skills[u["name"]] = skills.get(u["name"], 0) + 1
    return {"now": now, "sessions": out[:max_sessions], "connected_quiet": quiet, "top_skills": sorted(({"name": k, "sessions": n} for k, n in skills.items()), key=lambda x: (-x["sessions"], x["name"]))[:12]}

def clear_activity():
    for p in (EVENTS, os.path.join(STATE, "events.old.jsonl")):
        try: os.remove(p)
        except FileNotFoundError: pass

# ------------------------------------------------------------------ the mini prompt
def mini_prompt(skills=(), root=None, port=None):
    """The short text you paste into any agent: where the library is, which skills to follow, how to report back."""
    root, port = root or ROOT, port or current_port()
    nt = f'{PY} -I "{os.path.join(root, "neotools.py")}"'
    if skills: block = "Read these skills in full first, then follow them:\n" + "\n".join(f"- {s['name']}: {s['path']}" for s in skills)
    else: block = "First find the skills that fit the task, read the ones you pick in full, and follow them."
    ex = f"skill:{skills[0]['name']}" if skills else "skill:NAME"
    return (f"Use my local neotools library: {root}\n\n{block}\n\n"
            "Look things up with the neotools MCP tools (suggest_kit, search, search_skills, get_skill). No MCP? Run:\n"
            f'{nt} find "a few words"\n{nt} skill NAME\n\n'
            f"Set flags when you start, switch skills, get blocked or finish, so I can watch at http://127.0.0.1:{port}/dashboard/#live\n"
            f'set_flags {{"task": "...", "status": "working", "using": ["{ex}"], "flags": ["needs-review"]}}\n'
            f'No MCP? {nt} flag --agent YOUR-NAME --task "..." --status working --using {ex} --flag needs-review\n'
            f"Status: {', '.join(STATUSES)}. Flags: any short label.\n\n"
            "Don't edit the library. Copy what you need into my project, with its licence and credit.")

# ------------------------------------------------------------------ skills manager
MARK = ".neotools.json"
def skills_dir():
    base = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.join(os.path.expanduser("~"), ".claude")
    return os.environ.get("NEOTOOLS_SKILLS_DIR") or os.path.join(base, "skills")

def slug(name):
    s = re.sub(r"[^A-Za-z0-9._-]+", "-", str(name)).strip("-.")[:80]
    if not s: raise KitError("That skill has no usable name.")
    return s

def skills_state():
    """Folders in Claude Code's skills folder. 'managed' ones were added by neotools and can be turned off here."""
    d, out = skills_dir(), []
    try: names = sorted(os.listdir(d))
    except OSError: names = []
    for n in names:
        p = os.path.join(d, n)
        if n.startswith(".") or not os.path.isfile(os.path.join(p, "SKILL.md")): continue
        mark = None
        try:
            with open(os.path.join(p, MARK), encoding="utf-8") as f: mark = json.load(f)
        except (OSError, ValueError): pass
        out.append({"folder": n, "managed": bool(mark), "source": (mark or {}).get("source") if isinstance(mark, dict) else None})
    return {"dir": d, "skills": out}

def add_skill(rel_dir):
    """Copy one skill folder from the library into Claude Code's skills folder."""
    src = os.path.realpath(os.path.join(ROOT, str(rel_dir or "")))
    if not src.startswith(ROOT + os.sep) or not os.path.isfile(os.path.join(src, "SKILL.md")):
        raise KitError("That isn't a skill folder in the library.")
    with open(os.path.join(src, "SKILL.md"), encoding="utf-8", errors="replace") as f: head = f.read(4000)
    m = re.search(r"^name:\s*(.+)$", head, re.M)
    name = slug(m.group(1).strip().strip("\"'") if m else os.path.basename(src))
    dest = os.path.join(skills_dir(), name)
    if os.path.lexists(dest): raise KitError(f"You already have a skill called {name}. Nothing was changed.")
    size = files = 0
    for dp, dn, fn in os.walk(src):
        dn[:] = [x for x in dn if x not in (".git", "node_modules")]
        for x in fn:
            size += os.lstat(os.path.join(dp, x)).st_size; files += 1
    if size > 100_000_000: raise KitError(f"That skill's folder is {size / 1e6:.0f} MB, too big to copy. Use it by path with the mini prompt instead.")
    def skip(dp, names): return [x for x in names if x in (".git", "node_modules", MARK) or os.path.islink(os.path.join(dp, x))]
    os.makedirs(skills_dir(), exist_ok=True)
    tmp = dest + ".adding"
    shutil.rmtree(tmp, ignore_errors=True)
    shutil.copytree(src, tmp, ignore=skip)
    lib = os.path.join(ROOT, *os.path.relpath(src, ROOT).split(os.sep)[:2])      # the licence is often at the top of the repo
    for f in os.listdir(lib):
        if re.match(r"(?i)^(licen[cs]e|copying|credit)", f) and os.path.isfile(os.path.join(lib, f)) and not os.path.exists(os.path.join(tmp, f)):
            shutil.copy2(os.path.join(lib, f), os.path.join(tmp, f))
    with open(os.path.join(tmp, MARK), "w", encoding="utf-8") as f:
        json.dump({"added_by": "neotools", "source": os.path.relpath(src, ROOT).replace(os.sep, "/"), "added": time.strftime("%Y-%m-%d %H:%M")}, f)
    os.rename(tmp, dest)
    return {"folder": name, "path": dest, "files": files}

def remove_skill(folder):
    """Turn off a skill neotools added: move it to .neotools/removed, never delete it."""
    name = str(folder or "")
    if name != os.path.basename(name) or name in ("", ".", ".."): raise KitError("Not a skill folder name.")
    p = os.path.join(skills_dir(), name)
    if os.path.islink(p) or not os.path.isfile(os.path.join(p, MARK)):
        raise KitError(f"neotools didn't add {name}, so it won't touch it.")
    keep = os.path.join(STATE, "removed"); os.makedirs(keep, exist_ok=True)
    to = os.path.join(keep, f"{name}-{time.strftime('%Y%m%d-%H%M%S')}")
    n = 1
    while os.path.exists(to): n += 1; to = f"{to}-{n}"
    shutil.move(p, to)
    return {"folder": name, "kept_at": to}
