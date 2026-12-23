#!/usr/bin/env python3
"""neotools: a local library of agent skills and design assets, a dashboard, and one MCP server.

  python3 neotools.py start            download what's missing (first run asks), open the dashboard
  python3 neotools.py prompt           print the mini prompt to paste into any agent
  python3 neotools.py connect          show how to add the MCP server to Claude Code, Codex and others
  python3 neotools.py get PACK|ID...   download more: starter, skills, everything, or library ids
  python3 neotools.py list             what can be downloaded, and what you have
  python3 neotools.py doctor           check that everything works

For agents without MCP:
  python3 neotools.py find WORDS       search skills, components, icons, fonts and sounds
  python3 neotools.py skill NAME       print a skill's SKILL.md
  python3 neotools.py flag --agent NAME --task "..." --status working --using skill:NAME --flag LABEL

Needs Python 3.8 or newer and nothing else. Everything stays on this computer.
"""
import argparse, concurrent.futures as cf, hashlib, http.client, importlib.util, json, os, re, shutil, subprocess, sys, tarfile, tempfile, time, urllib.request, zipfile

ROOT = os.path.dirname(os.path.realpath(__file__))
os.environ["NEOTOOLS_ROOT"] = ROOT
HOSTS = ("registry.npmjs.org", "codeload.github.com", "raw.githubusercontent.com")

def module(name, *path):
    """Load one of our own files by path."""
    spec = importlib.util.spec_from_file_location(name, os.path.join(ROOT, *path))
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    return m
kit = module("neotools_kit", "neotools-mcp", "kit.py")

def catalogue():
    with open(os.path.join(ROOT, "libraries.json"), encoding="utf-8") as f: return json.load(f)
def folder(l): return os.path.join(ROOT, l["category"], l["id"])
def have(l):
    try: return bool(os.listdir(folder(l)))
    except OSError: return False
def size(mb): return f"{mb / 1000:.1f} GB" if mb >= 1000 else f"{mb:.0f} MB"

# ------------------------------------------------------------------ downloads
def fetch(url, dest):
    host = re.match(r"https://([^/]+)/", url)
    if not host or host.group(1) not in HOSTS: raise ValueError(f"not an allowed download address: {url}")
    for wait in (2, 5, None):
        try:
            if shutil.which("curl"):          # uses the system's certificates, which some Python installs lack
                subprocess.run(["curl", "-fsSL", "--retry", "3", "--retry-delay", "2", "--proto", "=https", "--proto-redir", "=https", "-o", dest, url], check=True, capture_output=True)
            else:
                with urllib.request.urlopen(url, timeout=60) as r, open(dest, "wb") as f:
                    shutil.copyfileobj(r, f); want = r.headers.get("Content-Length")
                if want and os.path.getsize(dest) != int(want): raise OSError("the connection dropped partway")
            return
        except (subprocess.CalledProcessError, OSError, http.client.HTTPException) as e:
            gone = getattr(e, "returncode", 0) == 22 or 400 <= (getattr(e, "code", 0) or 0) < 500      # the server said no: trying again won't help
            if gone or wait is None: raise
            time.sleep(wait)

def unpack(tgz, dest, cap):
    """Unpack plain files only, minus the top folder. Links, devices and paths that escape are skipped."""
    total, base = 0, os.path.realpath(dest)
    with tarfile.open(tgz, "r:gz") as t:
        for m in t:
            parts = [p for p in m.name.replace("\\", "/").split("/") if p not in ("", ".")][1:]
            if not m.isreg() or not parts or ".." in parts or ":" in parts[0]: continue
            if os.name == "nt" and any(":" in p for p in parts): continue      # "file:name" is a hidden stream there
            total += m.size
            if total > cap: raise ValueError("much bigger than expected, stopped")
            out = os.path.join(base, *parts)
            try:
                os.makedirs(os.path.dirname(out), exist_ok=True)
                with t.extractfile(m) as src, open(out, "wb") as f: shutil.copyfileobj(src, f)
            except OSError:
                if os.name != "nt": raise       # Windows can't store every file name; skip those

def get_one(l):
    if have(l): return "had it"
    dest = folder(l); part = dest + ".part"
    shutil.rmtree(part, ignore_errors=True); os.makedirs(part)
    try:
        if "tar" in l:
            fd, tmp = tempfile.mkstemp(suffix=".tgz"); os.close(fd)
            try: fetch(l["tar"], tmp); unpack(tmp, part, (l["mb"] * 6 + 300) * 1e6)
            finally: os.remove(tmp)
        else:
            for name, url in l["files"]: fetch(url, os.path.join(part, os.path.basename(name)))
        if not os.listdir(part): raise ValueError("the download was empty")
        with open(os.path.join(part, "CREDIT.md"), "w", encoding="utf-8") as f:
            f.write(f"# {l['name']}\n\n- Source: {l['source']}\n- Licence: {l['licence']}\n- Credit: {l['credit']}\n\n"
                    f"Downloaded {time.strftime('%Y-%m-%d')} from the original source. Check the licence before reusing; keep it and name the project.\n")
        shutil.rmtree(dest, ignore_errors=True)
        for wait in (0.5, 1, 2, None):
            try: os.rename(part, dest); break
            except PermissionError:            # Windows: a virus scanner can hold new files for a moment
                if os.name != "nt" or wait is None: raise
                time.sleep(wait)
        return "ok"
    except subprocess.CalledProcessError as e:
        shutil.rmtree(part, ignore_errors=True); return "FAILED: " + (e.stderr or b"").decode(errors="replace").strip()[-120:]
    except Exception as e:
        shutil.rmtree(part, ignore_errors=True); return f"FAILED: {e}"

def download(want):
    cat = catalogue()
    known = {l["id"] for l in cat} | {"starter", "skills", "everything"}
    bad = [w for w in want if w not in known]
    if bad: print("Not in the list:", ", ".join(bad), "\nSee what there is with: neotools.py list"); return 1
    todo = [l for l in cat if not have(l) and ("everything" in want or l["id"] in want or set(l["packs"]) & set(want))]
    if not todo: print("You already have all of that."); return 0
    mb = sum(l["mb"] for l in todo)
    free = shutil.disk_usage(ROOT).free / 1e6
    print(f"Downloading {len(todo)} libraries ({size(mb)} once unpacked), each from its own project.")
    if free < mb * 1.3 + 500: print(f"Not enough disk space: {size(free)} free."); return 1
    failed = 0
    with cf.ThreadPoolExecutor(5) as ex:
        jobs = {ex.submit(get_one, l): l for l in sorted(todo, key=lambda l: -l["mb"])}
        for n, j in enumerate(cf.as_completed(jobs), 1):
            r = j.result(); failed += r.startswith("FAILED")
            print(f"  {n:>3}/{len(todo)}  {jobs[j]['name']}" + ("" if r == "ok" else f"  {r}"), flush=True)
    if failed: print(f"{failed} failed. Run the same command again to retry only those.")
    return 1 if failed else 0

def scan():
    r = subprocess.run([sys.executable, "-I", os.path.join(ROOT, "dashboard", "scan.py"), ROOT], capture_output=True, encoding="utf-8", errors="replace")
    if r.returncode: print("The scan failed:\n" + r.stderr[-800:])
    else: print("Library indexed: " + r.stdout.split(";")[0].strip())
    return r.returncode

# ------------------------------------------------------------------ start
def running(port):
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/ping", timeout=1.5) as r: return json.load(r).get("root") == ROOT
    except Exception: return False
def free_port(port):
    import socket
    with socket.socket() as s:
        try: s.bind(("127.0.0.1", port)); return True
        except OSError: return False

def cmd_start(a):
    cat = catalogue(); got = [l for l in cat if have(l)]
    if not got or a.pack:
        pack = a.pack
        if not pack:
            sz = lambda p: size(sum(l["mb"] for l in cat if p == "everything" or p in l["packs"]))
            opts = [("starter", "popular skills, components, effects and icons"), ("skills", "every agent skill in the list"), ("everything", f"all {len(cat)} libraries")]
            print("Welcome to neotools. What should I download? You can add more later.\n")
            for i, (p, what) in enumerate(opts, 1): print(f"  {i}. {p:<11} {what} ({sz(p)})")
            if not sys.stdin.isatty(): print("\nRun again with a choice: neotools.py start --pack starter"); return 2
            ans = input("\nType 1, 2 or 3 [1]: ").strip() or "1"
            pack = {"1": "starter", "2": "skills", "3": "everything"}.get(ans, ans)
        if pack not in ("starter", "skills", "everything"): print("Pick starter, skills or everything."); return 2
        download([pack])
        if not any(have(l) for l in cat): return 1
    port = a.port
    if not running(port):
        if scan(): return 1
    url = lambda p: f"http://127.0.0.1:{p}/dashboard/"
    if running(port):
        print(f"Already running: {url(port)}")
        if not a.no_browser: import webbrowser; webbrowser.open(url(port))
        return 0
    while not free_port(port): port += 1
    if not a.no_browser:
        import threading, webbrowser
        threading.Timer(1.2, lambda: webbrowser.open(url(port))).start()
    print(f"\nDashboard:   {url(port)}\nMini prompt: {kit.PY} neotools.py prompt   (or copy it in the dashboard)\nStop with Ctrl+C.\n", flush=True)
    try: return subprocess.call([sys.executable, "-I", os.path.join(ROOT, "dashboard", "server.py"), str(port)])
    except KeyboardInterrupt: return 0

# ------------------------------------------------------------------ for you and your agent
_srv = None
def server():
    global _srv
    if _srv is None:
        _srv = module("neotools_server", "neotools-mcp", "server.py"); _srv.log = lambda *x: None
    return _srv

def record(a, ev, **more):
    """Log an agent that works from the terminal. One agent in one folder is one session."""
    agent = getattr(a, "agent", None) or os.environ.get("NEOTOOLS_AGENT")
    if not agent: return
    agent, cwd = kit.clip(agent, 60), os.getcwd()
    sid = "cli-" + hashlib.sha1(f"{agent}|{cwd}".encode()).hexdigest()[:8]
    kit.log_event({"sid": sid, "ev": ev, "client": agent, "cwd": cwd, "project": os.path.basename(cwd) or None, **more})

def cmd_find(a):
    q = " ".join(a.words); S = server()
    rows = S._search(S.idx(), q, a.kind); rows.sort(key=lambda x: (-x[0], x[1] != "skill"))
    record(a, "tool", tool="find", label=f"Searched: {kit.clip(q, 80)}", used=[], ok=True)
    if a.json: print(json.dumps([dict(kind=k, **o) for _, k, o in rows[:a.limit]], ensure_ascii=False, indent=1)); return 0
    if not rows: print("Nothing matched. Try one shorter word."); return 1
    for _, k, o in rows[:a.limit]:
        name = o.get("name") or o.get("family") or o.get("title") or o.get("id") or os.path.basename(o.get("file", ""))
        where = o.get("path") or o.get("file") or ", ".join(o.get("libraries", [])[:4]) or o.get("source", "")
        print(f"{k:10} {name}\n           {where}" + (f"\n           {o['description'][:140]}" if o.get("description") else ""))
    if len(rows) > a.limit: print(f"… {len(rows) - a.limit} more. Add --limit {a.limit * 3} or --kind skill.")
    return 0

def cmd_skill(a):
    S = server()
    try: r = S.t_get_skill({"name": a.name})
    except S.ToolError as e: print(e); return 1
    record(a, "tool", tool="skill", label="Read a skill", used=[{"kind": "skill", "name": r["name"]}], ok=True)
    print(f"[{r['name']} | folder: {r['folder']} | licence: {r['licence']}]\n\n{r['skill_md']}"); return 0

def cmd_flag(a):
    raw = {"task": a.task, "status": a.status, "note": a.note, "using": a.using, "flags": a.flag}
    if a.clear_flags: raw["flags"] = []
    try: f = kit.make_flags({k: v for k, v in raw.items() if v is not None})
    except kit.KitError as e: print(e); return 2
    a.agent = a.agent or os.environ.get("NEOTOOLS_AGENT") or "agent"
    record(a, "flags", set=f)
    print(f"Flagged. Watch at http://127.0.0.1:{kit.current_port()}/dashboard/#live"); return 0

def cmd_prompt(a):
    picks = []
    if a.skills:
        S = server()
        for n in [x.strip() for x in a.skills.split(",") if x.strip()]:
            try: r = S.t_get_skill({"name": n}); picks.append({"name": r["name"], "path": os.path.join(r["folder"], "SKILL.md")})
            except S.ToolError as e: print(e); return 1
    text = kit.mini_prompt(picks); print(text)
    tool = next((t for t in (["pbcopy"], ["clip"], ["wl-copy"], ["xclip", "-selection", "clipboard"]) if shutil.which(t[0])), None)
    if a.copy: print("\n(copied)" if tool and subprocess.run(tool, input=text.encode("utf-16" if tool[0] == "clip" else "utf-8")).returncode == 0 else "\n(couldn't copy; select the text above)", file=sys.stderr)
    return 0

def cmd_connect(a):
    srv = os.path.join(ROOT, "neotools-mcp", "server.py")
    claude = ["claude", "mcp", "add", "neotools", "--scope", "user", "--", kit.PY, "-I", srv]
    codex = ["codex", "mcp", "add", "neotools", "--", kit.PY, "-I", srv]
    if a.app:
        cmd = claude if a.app == "claude" else codex
        if not shutil.which(cmd[0]): print(f"The '{cmd[0]}' command isn't installed here."); return 1
        return subprocess.call([shutil.which(cmd[0])] + cmd[1:])
    show = lambda c: " ".join(f'"{x}"' if " " in x else x for x in c)
    print(f"Claude Code, for every project:\n  {show(claude)}\n\nCodex:\n  {show(codex)}\n\nOther apps, in their MCP settings:")
    print(json.dumps({"mcpServers": {"neotools": {"command": kit.PY, "args": ["-I", srv]}}}, indent=2))
    print(f"\nOr let me run it: {kit.PY} neotools.py connect claude   (or: connect codex)\nNo MCP? The mini prompt works on its own: {kit.PY} neotools.py prompt"); return 0

def cmd_list(a):
    cat = None
    for l in catalogue():
        if a.category and l["category"] != a.category: continue
        if l["category"] != cat: cat = l["category"]; print(f"\n{cat}")
        print(f"  {'✓' if have(l) else ' '} {l['id']:<44} {size(l['mb']):>8}  {l['licence'][:48]}")
    return 0

def cmd_doctor(a):
    bad = 0
    def check(ok, good, fix):
        nonlocal bad; bad += not ok; print(("ok    " + good) if ok else ("FIX   " + fix))
    check(sys.version_info >= (3, 8), f"Python {sys.version.split()[0]}", "Install Python 3.8 or newer from python.org")
    n = sum(have(l) for l in catalogue())
    check(n > 0, f"{n} libraries downloaded", "Nothing downloaded yet. Run: neotools.py start")
    idx = os.path.isfile(os.path.join(ROOT, "dashboard", "data.json"))
    check(idx, "Library index is there", "No index yet. Run: neotools.py start")
    if idx:
        r = subprocess.run([sys.executable, "-I", os.path.join(ROOT, "neotools-mcp", "server.py"), "--call", "library_overview"], capture_output=True, encoding="utf-8", errors="replace")
        check(r.returncode == 0, "MCP server answers", "The MCP server failed: " + (r.stderr or "")[-200:])
    port = kit.current_port()
    print(("ok    Dashboard is running on port %d" if running(port) else "note  Dashboard isn't running (port %d). Start it with: neotools.py start") % port)
    return 1 if bad else 0

# ------------------------------------------------------------------ make the shareable download
SHIP = ["neotools.py", "README.md", "libraries.json", "manifest.csv", "index.html", "Start neotools.command", "Start neotools.bat", "THIRD-PARTY.md",
        "dashboard/index.html", "dashboard/styles.css", "dashboard/server.py", "dashboard/scan.py", "dashboard/serve.sh", "dashboard/ui-icons.json",
        "docs/live.jpg", "docs/skills.jpg", "tests/smoke.py", "dashboard/js", "dashboard/lab", "dashboard/mcp", "neotools-mcp/server.py", "neotools-mcp/kit.py", "neotools-mcp/README.md"]
def cmd_pack(a):
    files = []
    for s in SHIP + (["LICENSE"] if os.path.isfile(os.path.join(ROOT, "LICENSE")) else []):
        p = os.path.join(ROOT, *s.split("/"))
        if os.path.isdir(p): files += [os.path.join(dp, f) for dp, dn, fs in os.walk(p) if "__pycache__" not in dp for f in fs if not f.startswith(".")]
        elif os.path.isfile(p): files.append(p)
        else: print("Missing:", s); return 1
    home = os.path.expanduser("~"); me = os.path.basename(home).encode()
    leaks = [os.path.relpath(f, ROOT) for f in files if len(me) > 3 and not os.environ.get("CI") and me in open(f, "rb").read()]
    if leaks: print("Stopped: your user name is in " + ", ".join(leaks)); return 1
    out = os.path.join(ROOT, "neotools.zip")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(files):
            i = zipfile.ZipInfo("neotools/" + os.path.relpath(f, ROOT).replace(os.sep, "/"), time.localtime()[:6])
            i.compress_type = zipfile.ZIP_DEFLATED
            i.external_attr = (0o755 if f.endswith((".command", ".sh", "neotools.py")) else 0o644) << 16
            with open(f, "rb") as fh: z.writestr(i, fh.read())
    print(f"{out}  ({os.path.getsize(out) / 1e3:.0f} KB, {len(files)} files)"); return 0

def main():
    if sys.version_info < (3, 8): sys.exit("neotools needs Python 3.8 or newer.")
    for s in (sys.stdout, sys.stderr):
        try: s.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError): pass
    p = argparse.ArgumentParser(prog="neotools.py", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter, usage="neotools.py COMMAND")
    sub = p.add_subparsers(dest="cmd", metavar="")
    def add(name, fn): c = sub.add_parser(name); c.set_defaults(fn=fn); return c
    c = add("start", cmd_start); c.add_argument("--pack", choices=["starter", "skills", "everything"]); c.add_argument("--port", type=int, default=kit.PORT); c.add_argument("--no-browser", action="store_true")
    c = add("get", lambda a: download(a.what) or scan()); c.add_argument("what", nargs="+")
    c = add("list", cmd_list); c.add_argument("category", nargs="?")
    c = add("prompt", cmd_prompt); c.add_argument("--skills", help="comma-separated skill names"); c.add_argument("--copy", action="store_true")
    c = add("connect", cmd_connect); c.add_argument("app", nargs="?", choices=["claude", "codex"])
    c = add("find", cmd_find); c.add_argument("words", nargs="+"); c.add_argument("--kind", default="any", choices=["any", "library", "component", "skill", "icon_set", "font", "sound", "gallery", "mcp"]); c.add_argument("--limit", type=int, default=12); c.add_argument("--json", action="store_true"); c.add_argument("--agent")
    c = add("skill", cmd_skill); c.add_argument("name"); c.add_argument("--agent")
    c = add("flag", cmd_flag); c.add_argument("--agent"); c.add_argument("--task"); c.add_argument("--status", choices=kit.STATUSES); c.add_argument("--note"); c.add_argument("--using", action="append"); c.add_argument("--flag", action="append"); c.add_argument("--clear-flags", action="store_true")
    add("doctor", cmd_doctor); add("pack", cmd_pack)
    a = p.parse_args()
    if not a.cmd: p.print_help(); return 0
    return a.fn(a) or 0

if __name__ == "__main__":
    try: sys.exit(main())
    except KeyboardInterrupt: sys.exit(130)
