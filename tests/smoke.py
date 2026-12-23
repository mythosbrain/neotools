#!/usr/bin/env python3
"""Do what a new user does, in a temporary folder: pack, unzip, start with the starter pack, then use it.

Downloads about 160 MB. Never touches your library, your activity log or your ~/.claude/skills.
    python3 tests/smoke.py
"""
import json, os, shutil, signal, socket, subprocess, sys, tempfile, time, urllib.error, urllib.request, zipfile

REPO = os.path.dirname(os.path.dirname(os.path.realpath(__file__)))
bad = 0
def check(name, ok, detail=""):
    global bad
    bad += not ok; print(("pass  " if ok else "FAIL  ") + name + ("" if ok else f"  {detail}"), flush=True)

def main():
    tmp = os.path.realpath(tempfile.mkdtemp(prefix="neotools test "))      # a space in the path, on purpose
    skills = os.path.join(tmp, "skills"); root = os.path.join(tmp, "neotools"); srv = None
    os.makedirs(os.path.join(skills, "my-own")); open(os.path.join(skills, "my-own", "SKILL.md"), "w").close()
    env = dict(os.environ, NEOTOOLS_SKILLS_DIR=skills, PYTHONIOENCODING="cp1252")      # what Windows uses, so text problems show up everywhere
    env.pop("NEOTOOLS_ROOT", None)
    run = lambda *a: subprocess.run([sys.executable, *a], cwd=root, env=env, stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding="utf-8", errors="replace")
    try:
        r = subprocess.run([sys.executable, os.path.join(REPO, "neotools.py"), "pack"], capture_output=True, text=True)
        check("pack the download", r.returncode == 0, r.stdout + r.stderr)
        if r.returncode: return
        with zipfile.ZipFile(os.path.join(REPO, "neotools.zip")) as z: z.extractall(tmp)
        check("asks for a choice when nothing is downloaded", run("neotools.py", "start").returncode == 2)

        with socket.socket() as s: s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]
        base = f"http://127.0.0.1:{port}"
        log = open(os.path.join(tmp, "start.log"), "w+", encoding="utf-8", errors="replace")
        srv = subprocess.Popen([sys.executable, "neotools.py", "start", "--pack", "starter", "--port", str(port), "--no-browser"], cwd=root, env=env,
                               stdin=subprocess.DEVNULL, stdout=log, stderr=log, **({} if os.name == "nt" else {"start_new_session": True}))
        def req(path, body=None, origin=base):
            h = {"Content-Type": "application/json"}
            if origin: h["Origin"] = origin
            q = urllib.request.Request(base + path, None if body is None else json.dumps(body).encode(), h)
            try:
                with urllib.request.urlopen(q, timeout=20) as x: return x.status, x.read()
            except urllib.error.HTTPError as e: return e.code, e.read()
        up, end = False, time.time() + 600
        while not up and time.time() < end and srv.poll() is None:
            try: up = req("/api/ping")[0] == 200
            except OSError: time.sleep(1)
        log.seek(0); out = log.read()
        check("start downloads the starter pack and serves the dashboard", up, out[-1500:])
        if not up: return
        check("no download failed", "FAILED" not in out, out[-1500:])

        r = run("-I", os.path.join("neotools-mcp", "server.py"), "--selftest"); check("MCP self-test", r.returncode == 0, r.stdout[-800:] + r.stderr[-400:])
        word = "caf\u00e9 \u2192 \u0645\u0643\u062a\u0628\u0629"
        talk = [{"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "talk", "version": "1"}}},
                {"jsonrpc": "2.0", "id": 2, "method": "tools/list"}, {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "search", "arguments": {"query": word}}}]
        r = subprocess.run([sys.executable, os.path.join("neotools-mcp", "server.py")], cwd=root, env=env, capture_output=True, input="".join(json.dumps(m, ensure_ascii=False) + "\n" for m in talk).encode("utf-8"))
        try: ans = [json.loads(line) for line in r.stdout.decode("utf-8").splitlines()]; ok = [a["id"] for a in ans] == [1, 2, 3] and all("result" in a for a in ans) and word in json.dumps(ans[2], ensure_ascii=False)
        except ValueError as e: ans, ok = e, False
        check("an agent can talk to the MCP server in UTF-8", ok, str(ans)[-600:] + r.stderr.decode("utf-8", "replace")[-400:])
        r = run("neotools.py", "doctor"); check("doctor", r.returncode == 0, r.stdout)
        r = run("neotools.py", "find", "button"); check("find", r.returncode == 0 and "button" in r.stdout, r.stdout[-300:] + r.stderr[-300:])
        r = run("neotools.py", "prompt", "--skills", "frontend-design"); check("mini prompt has this folder's path", root in r.stdout, r.stdout + r.stderr[-300:])
        r = run("neotools.py", "flag", "--agent", "smoke", "--task", "Pricing page", "--status", "blocked", "--using", "skill:frontend-design", "--flag", "needs-review")
        live = json.loads(req("/api/activity")[1])["sessions"]
        check("a flag shows up in Live", any(s["client"] == "smoke" and s["state"] == "blocked" and s["flags"] == ["needs-review"] for s in live), r.stdout + str(live)[:400])

        data = json.loads(req("/dashboard/data.json")[1])
        d = next(s["dir"] for i in data["items"] for s in i["skills"] if s["name"] == "frontend-design")
        on = os.path.join(skills, "frontend-design", "SKILL.md")
        a = req("/api/skills/add", {"dir": d}); check("switch a skill on", a[0] == 200 and os.path.isfile(on), a)
        a = req("/api/skills/remove", {"folder": "frontend-design"}); check("switch it off", a[0] == 200 and not os.path.exists(on), a)
        req("/api/skills/remove", {"folder": "my-own"}); check("your own skills are left alone", os.path.isfile(os.path.join(skills, "my-own", "SKILL.md")))
        check("other websites can't change anything", req("/api/skills/add", {"dir": d}, "https://example.com")[0] == 403 and req("/api/skills/add", {"dir": d}, None)[0] == 403)
        check("the activity log isn't served", req("/.neotools/events.jsonl")[0] == 404)
    finally:
        if srv and srv.poll() is None:
            if os.name == "nt": subprocess.run(["taskkill", "/F", "/T", "/PID", str(srv.pid)], capture_output=True)
            else: os.killpg(srv.pid, signal.SIGTERM)
            srv.wait(15)
        try: log.close()
        except NameError: pass
        shutil.rmtree(tmp, ignore_errors=True)

main()
print("\nAll good." if not bad else f"\n{bad} failed."); sys.exit(1 if bad else 0)
