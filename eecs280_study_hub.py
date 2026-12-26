#!/usr/bin/env python3
"""EECS 280 Study Hub - lectures, C++ problems and simulators on your own Mac.

    python3 eecs280_study_hub.py            start and open the browser
    python3 eecs280_study_hub.py --port N   use another port
    python3 eecs280_study_hub.py --no-open  don't open the browser

Needs Python 3.9 or newer and Apple's command line tools (for clang++), and
nothing else. Press Ctrl+C to stop.

Files: content.json (questions and problems), explanations.json (hints and
explanations), index.html + app.js (the page), cpp.py + runtime.cpp (compile,
run and judge C++), progress.json (your code, answers and progress - back this
up). online.js, online-runtime.cpp, cppworker.js, cpprunner.js and vercel.json
are only for the website version.

Your C++ runs as a normal program with your own permissions, so only run code
you trust. The server answers this computer only.
"""
import argparse
import json
import os
import platform
import signal
import sys
import threading
import time
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import cpp

HERE = Path(__file__).resolve().parent
APP = "eecs280-study-hub"
MAX_BODY = 32 * 1024 * 1024


class Progress:
    """Everything you've done, in progress.json: {key: {"v": text or null, "t": time}}.

    The newest change to each key wins. null means it was cleared.
    """

    def __init__(self, path):
        self.path, self.lock, self.items = path, threading.Lock(), {}
        if path.exists():
            try:
                self.items = {k: x for k, x in json.loads(path.read_text("utf-8")).items() if self.valid(x)}
            except (ValueError, AttributeError):
                kept = path.with_name("progress.unreadable-%d.json" % time.time())
                path.rename(kept)
                print("progress.json couldn't be read. Kept it as %s and started fresh." % kept.name)

    @staticmethod
    def valid(x):
        return (isinstance(x, dict) and isinstance(x.get("t"), (int, float))
                and (x.get("v") is None or isinstance(x["v"], str)))

    def merge(self, changes):
        with self.lock:
            changed = False
            for key, x in changes.items():
                if self.valid(x) and x["t"] >= self.items.get(key, {"t": 0})["t"]:
                    self.items[key] = {"v": x.get("v"), "t": x["t"]}
                    changed = True
            if changed:
                tmp = self.path.with_suffix(".tmp")
                tmp.write_text(json.dumps(self.items, ensure_ascii=False, indent=1), "utf-8")
                os.replace(tmp, self.path)

    def dump(self):
        with self.lock:
            return json.dumps(self.items)


PAGES = {"/": ("index.html", "text/html"), "/app.js": ("app.js", "text/javascript"),
         "/content.json": ("content.json", "application/json"),
         "/explanations.json": ("explanations.json", "application/json")}
CSP = ("default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; "
       "base-uri 'none'; form-action 'none'; frame-ancestors 'none'")


class Handler(BaseHTTPRequestHandler):
    progress = compiler = None

    def log_message(self, *args):
        pass

    def reply(self, body, kind="application/json", status=200):
        body = body if isinstance(body, bytes) else body.encode()
        self.send_response(status)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def refuse(self, status, why):
        self.reply(json.dumps({"error": why}), status=status)

    def local(self):
        """Only this app's own address: stops other sites reaching it by a DNS trick."""
        port = self.server.server_port
        return self.headers.get("Host") in ("127.0.0.1:%d" % port, "localhost:%d" % port)

    def do_GET(self):
        if not self.local():
            return self.refuse(403, "wrong host")
        path = self.path.split("?")[0]
        if path in PAGES:
            name, kind = PAGES[path]
            self.reply((HERE / name).read_bytes(), kind)
        elif path == "/api/state":
            self.reply(self.progress.dump())
        elif path == "/api/compiler":
            self.reply(json.dumps(self.compiler.status()))
        elif path == "/api/ping":
            self.reply(json.dumps({"app": APP}))
        else:
            self.refuse(404, "not found")

    def do_POST(self):
        # Browsers won't let another site send this header here, so no web page
        # you visit can make this server run code.
        if not self.local() or self.headers.get("X-EECS280-Hub") != "1":
            return self.refuse(403, "not allowed")
        try:
            size = int(self.headers.get("Content-Length") or 0)
            if not 0 <= size <= MAX_BODY:
                return self.refuse(413, "too large")
            body = json.loads(self.rfile.read(size))
            if self.path == "/api/state":
                self.progress.merge(dict(body))
                self.reply("{}")
            elif self.path == "/api/run":
                test = body.get("test")
                self.stream(cpp.run(self.compiler, str(body["code"]), None if test is None else str(test),
                                    str(body.get("stdin") or "")))
            else:
                self.refuse(404, "not found")
        except (ValueError, KeyError, TypeError, AttributeError):
            self.refuse(400, "bad request")
        except (BrokenPipeError, ConnectionResetError):
            pass  # the page was closed or reloaded

    def stream(self, rows):
        """One JSON object per line, sent as it happens."""
        self.send_response(200)
        self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            for row in rows:
                self.wfile.write((json.dumps(row) + "\n").encode())
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            raise
        except Exception as problem:  # headers are already sent, so report it in the stream
            self.wfile.write((json.dumps({"error": str(problem)}) + "\n").encode())
        finally:
            rows.close()  # stops the program if the page went away


class Server(ThreadingHTTPServer):
    daemon_threads = True


def already_running(port):
    try:
        with urllib.request.urlopen("http://127.0.0.1:%d/api/ping" % port, timeout=1) as r:
            return json.load(r).get("app") == APP
    except (OSError, ValueError, AttributeError):
        return False


def main():
    ap = argparse.ArgumentParser(description="EECS 280 Study Hub, on your own computer")
    ap.add_argument("--port", type=int, default=8820)
    ap.add_argument("--no-open", action="store_true", help="don't open the browser")
    args = ap.parse_args()

    server = None
    for port in range(args.port, args.port + 20):
        try:
            server = Server(("127.0.0.1", port), Handler)
            break
        except OSError:
            if already_running(port):
                url = "http://127.0.0.1:%d/" % port
                print("The study hub is already running at " + url)
                if not args.no_open:
                    webbrowser.open(url)
                return
    if server is None:
        sys.exit("No free port from %d to %d. Try --port with another number." % (args.port, args.port + 19))

    def stop(*_):
        raise KeyboardInterrupt

    # Ctrl+C, a normal kill, and closing the Terminal window all clean up the same way.
    for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, stop)
    Handler.progress = Progress(HERE / "progress.json")
    Handler.compiler = cpp.Compiler()
    url = "http://127.0.0.1:%d/" % server.server_port
    status = Handler.compiler.status()
    print("EECS 280 Study Hub is running at %s  (Python %s)" % (url, platform.python_version()))
    print(status["name"] if status["ok"] else "Problems can't run yet: " + status["msg"])
    print("Your work is saved in %s\nPress Ctrl+C to stop." % (HERE / "progress.json"), flush=True)
    if not args.no_open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        Handler.compiler.close()


if __name__ == "__main__":
    main()
