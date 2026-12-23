"""Serve the neotools library and dashboard on 127.0.0.1 only, with caching off, plus a small API.

Usage: python3 -I dashboard/server.py [port]

API (this dashboard only):
  GET  /api/ping              is it running, and for which folder
  GET  /api/mcp/tools         tool list (name, title, description, input schema)
  POST /api/mcp/call          {"name", "arguments"}: read-only tools, as an agent would get them
  GET  /api/activity          what agents are using now and what they used before
  POST /api/activity/clear    forget that history
  GET  /api/skills            the skills in Claude Code's skills folder
  POST /api/skills/add        {"dir"}: copy a library skill there
  POST /api/skills/remove     {"folder"}: take back one that neotools added (kept in .neotools/removed)
  POST /api/prompt            {"skills": [dir, ...]}: the mini prompt

Two addresses, on purpose. The dashboard lives at 127.0.0.1. The effect demos run downloaded code, so they
live at localhost: a browser treats that as another site, so a demo can't reach the dashboard or this API.
Downloaded HTML and SVG files opened directly get a sandbox for the same reason.
"""
import functools, http.server, importlib.util, json, os, sys, threading, time, urllib.parse

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 4747
HOME, DEMOS = f"127.0.0.1:{PORT}", f"localhost:{PORT}"      # dashboard and API; effect demos only

_mcp = None
_lock = threading.Lock()          # requests run in threads: load the module once, and run one tool at a time
def mcp():
    """Load neotools-mcp/server.py (our own code) as a module."""
    global _mcp
    with _lock:
        if _mcp is None:
            path = os.path.join(ROOT, "neotools-mcp", "server.py")
            spec = importlib.util.spec_from_file_location("neotools_mcp", path)
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            _mcp = mod                # publish only once it's fully loaded
    return _mcp

def library_skills(dirs):
    """Turn skill folders the browser sent into name + path, only for skills that are in the index."""
    known = {os.path.dirname(s["path"]): s for s in mcp().idx().skills}
    return [{"name": known[d]["name"], "path": os.path.join(ROOT, *known[d]["path"].split("/"))} for d in dirs[:40] if d in known]

def read_only_tools():
    return [t for t in mcp().TOOLS if t[5].get("readOnlyHint")]

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript", ".woff2": "font/woff2",
                      ".html": "text/html", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml"}      # Windows can list these wrongly

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        path = self.path.split("?")[0].split("#")[0].lower()
        if not path.startswith(("/dashboard/", "/api/")) and path not in ("/", "/index.html") and path.endswith((".html", ".htm", ".svg", ".xhtml", ".xml")):
            self.send_header("Content-Security-Policy", "sandbox allow-scripts")      # downloaded page: no access to the dashboard
        super().end_headers()

    def log_message(self, *args):
        pass

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def _trusted(self, write=False):
        if self.headers.get("Host") != HOME: return False                # also blocks DNS rebinding
        origin = self.headers.get("Origin")
        if write: return origin == f"http://{HOME}" and (self.headers.get("Content-Type") or "").startswith("application/json")
        return origin in (None, f"http://{HOME}") and self.headers.get("Sec-Fetch-Site") in (None, "same-origin", "none")

    def _refuse(self):
        return self._json(403, {"ok": False, "error": "Only this dashboard can use the API."})

    def send_head(self):
        """Files, for GET and HEAD. Hidden files stay private, and each kind of page stays on its own address."""
        host, path = self.headers.get("Host"), urllib.parse.unquote(self.path.split("?")[0])
        if host not in (HOME, DEMOS) or any(p.startswith(".") and p != ".agents" for p in path.replace("\\", "/").split("/")):
            self.send_error(404); return None
        lab = path.startswith("/dashboard/lab/")
        if (host == DEMOS and not lab and (path in ("/", "/index.html") or path.startswith("/dashboard"))) or (host == HOME and lab):
            self.send_response(302); self.send_header("Location", f"http://{DEMOS if lab else HOME}{self.path}")
            self.send_header("Content-Length", "0"); self.end_headers(); return None
        return super().send_head()

    def do_GET(self):
        if not self.path.startswith("/api/"): return super().do_GET()
        if not self._trusted(): return self._refuse()
        path = self.path.split("?")[0]
        try:
            if path == "/api/ping": return self._json(200, {"ok": True, "root": ROOT})
            if path == "/api/activity": return self._json(200, {"ok": True, **mcp().kit.snapshot()})
            if path == "/api/skills": return self._json(200, {"ok": True, **mcp().kit.skills_state()})
            if path == "/api/mcp/tools":
                info = lambda ro: [{"name": n, "title": t, "description": d, "inputSchema": sc} for n, t, d, sc, _, ann in mcp().TOOLS if bool(ann.get("readOnlyHint")) == ro]
                write = info(False)            # described only; /api/mcp/call refuses them
                return self._json(200, {"ok": True, "tools": info(True), "not_in_console": [t["name"] for t in write], "write_tools": write,
                                        "version": mcp().VERSION, "instructions": mcp().INSTRUCTIONS})
        except Exception as e:
            return self._json(500, {"ok": False, "error": f"The dashboard server hit a problem: {e}"})
        return self._json(404, {"ok": False, "error": "Unknown API path"})

    def do_POST(self):
        if not self._trusted(write=True): return self._refuse()
        try:
            n = max(0, min(int(self.headers.get("Content-Length") or 0), 100_000))
            req = json.loads(self.rfile.read(n) or b"{}")
            if not isinstance(req, dict): raise ValueError("expected a JSON object")
            kit = mcp().kit
            if self.path == "/api/mcp/call":
                name, args = req.get("name"), req.get("arguments") or {}
                tool = next((t for t in read_only_tools() if t[0] == name), None)
                if not tool: return self._json(400, {"ok": False, "error": f"'{name}' isn't available in the console (read-only tools only)."})
                t0 = time.time()
                with _lock: result = tool[4](args)
                return self._json(200, {"ok": True, "result": result, "ms": round((time.time() - t0) * 1000)})
            with _lock:
                if self.path == "/api/skills/add": return self._json(200, {"ok": True, **kit.add_skill(req.get("dir"))})
                if self.path == "/api/skills/remove": return self._json(200, {"ok": True, **kit.remove_skill(req.get("folder"))})
                if self.path == "/api/activity/clear": kit.clear_activity(); return self._json(200, {"ok": True})
            if self.path == "/api/prompt":
                dirs = [d for d in req.get("skills") or [] if isinstance(d, str)]
                return self._json(200, {"ok": True, "prompt": kit.mini_prompt(library_skills(dirs), port=PORT)})
            return self._json(404, {"ok": False, "error": "Unknown API path"})
        except Exception as e:
            known = isinstance(e, (getattr(mcp(), "ToolError", ()), mcp().kit.KitError))
            return self._json(200 if known else 500, {"ok": False, "error": str(e)})

if __name__ == "__main__":
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Handler, directory=ROOT))
    kit = mcp().kit
    try:
        os.makedirs(kit.STATE, exist_ok=True)
        with open(os.path.join(kit.STATE, "port"), "w") as f: f.write(str(PORT))
    except OSError: pass
    print(f"neotools dashboard: http://127.0.0.1:{PORT}/dashboard/")
    try: srv.serve_forever()
    except KeyboardInterrupt: pass
