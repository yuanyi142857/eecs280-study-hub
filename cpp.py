"""Compile and run one C++ program, and explain what happened.

Uses the Mac's own clang++ with the course flags plus AddressSanitizer and
UndefinedBehaviorSanitizer. runtime.cpp is linked in to find leaks.
"""
import codecs
import os
import re
import selectors
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent

COURSE_FLAGS = ["-std=c++17", "-Wall", "-Werror", "-pedantic", "-Wno-sign-compare", "-Wno-comment"]
FLAGS = COURSE_FLAGS + [
    "-O0", "-g", "-Wno-self-assign-overloaded", "-Wno-unused-parameter",
    "-fsanitize=address,undefined", "-fno-sanitize-recover=undefined", "-fno-omit-frame-pointer",
    "-D_LIBCPP_HARDENING_MODE=_LIBCPP_HARDENING_MODE_DEBUG", "-fno-color-diagnostics"]
ENV = {
    "PATH": "/usr/bin:/bin:/usr/sbin:/sbin", "HOME": os.path.expanduser("~"), "LANG": "en_US.UTF-8",
    "ASAN_OPTIONS": "abort_on_error=0:exitcode=99:detect_stack_use_after_return=1:handle_abort=0",
    "UBSAN_OPTIONS": "print_stacktrace=0"}

COMPILE_LIMIT = 30          # seconds
RUN_LIMIT = 6               # seconds
OUTPUT_LIMIT = 2_000_000    # bytes, stdout and stderr together

# Goes between the student's code and the tests. CHECK records each assertion and keeps going.
CHECKS = r'''
#include <cstdio>
static bool e280_check(bool ok, const char *expr, int line) {
  std::printf("\x1e%s %d %s\n", ok ? "PASS" : "FAIL", line, expr);
  std::fflush(stdout);
  return ok;
}
#define CHECK(...) e280_check(static_cast<bool>(__VA_ARGS__), #__VA_ARGS__, __LINE__)
'''


# ---------- the compiler ----------

class Compiler:
    """Finds clang++ and builds runtime.cpp once, in the background."""

    def __init__(self):
        self.dir = tempfile.mkdtemp(prefix="eecs280-")
        self.runtime = os.path.join(self.dir, "runtime.o")
        self.name = self.error = None
        self.ready = threading.Event()
        threading.Thread(target=self._prepare, daemon=True).start()

    def _prepare(self):
        try:
            # Without the developer tools, clang++ exists but only opens an install window.
            if sys.platform == "darwin" and subprocess.run(["xcode-select", "-p"], capture_output=True).returncode:
                raise OSError
            version = subprocess.run(["clang++", "--version"], capture_output=True, text=True, env=ENV, check=True)
            self.name = version.stdout.split("\n")[0]
            built = subprocess.run(["clang++", "-std=c++17", "-O1", "-c", str(HERE / "runtime.cpp"), "-o", self.runtime],
                                   capture_output=True, text=True, env=ENV, cwd=self.dir)
            if built.returncode:
                self.error = "runtime.cpp didn't compile:\n" + built.stderr[-2000:]
        except (OSError, subprocess.CalledProcessError):
            self.error = ("No C++ compiler found. Open Terminal, run: xcode-select --install — "
                          "then start the study hub again.")
        self.ready.set()

    def status(self):
        self.ready.wait()
        return {"ok": not self.error, "name": self.name, "msg": self.error,
                "flags": " ".join(COURSE_FLAGS), "limit": RUN_LIMIT}

    def close(self):
        self.ready.wait()
        shutil.rmtree(self.dir, ignore_errors=True)


def kill_group(proc):
    try:
        os.killpg(proc.pid, signal.SIGKILL)
    except (ProcessLookupError, PermissionError):
        pass
    proc.wait()


def build(compiler, source, cwd, strict):
    """Compile source to cwd/main. Returns {ok, diag, ms}. strict makes warnings errors."""
    Path(cwd, "main.cpp").write_text(source, "utf-8", errors="replace")
    start = time.monotonic()
    proc = subprocess.Popen(["clang++", *FLAGS, *([] if strict else ["-Wno-error"]), compiler.runtime, "main.cpp", "-o", "main"], cwd=cwd, env=ENV,
                            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            start_new_session=True)
    try:
        diag = proc.communicate(timeout=COMPILE_LIMIT)[0].decode("utf-8", "replace")
    except subprocess.TimeoutExpired:
        diag = "The compiler was stopped after %d seconds." % COMPILE_LIMIT
    finally:
        kill_group(proc)
        proc.stdout.close()
    return {"ok": proc.returncode == 0, "diag": diag[:60000], "ms": round((time.monotonic() - start) * 1000)}


def execute(cwd, stdin):
    """Run cwd/main. Yields pieces of stdout as text, then a dict {code, out, err}."""
    with tempfile.TemporaryFile() as given:
        given.write(stdin.encode("utf-8", "replace"))
        given.seek(0)
        proc = subprocess.Popen(["./main"], cwd=cwd, env=ENV, stdin=given, stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, start_new_session=True)
    got = {"out": bytearray(), "err": bytearray()}
    decoder = codecs.getincrementaldecoder("utf-8")("replace")
    deadline, code, total = time.monotonic() + RUN_LIMIT, None, 0
    try:
        with selectors.DefaultSelector() as sel:
            sel.register(proc.stdout, selectors.EVENT_READ, "out")
            sel.register(proc.stderr, selectors.EVENT_READ, "err")
            while sel.get_map():
                left = deadline - time.monotonic()
                if left <= 0:
                    if code == "timeout":
                        break
                    # Ask first, so the program can hand over the output it was holding.
                    code, deadline = "timeout", time.monotonic() + 0.5
                    proc.terminate()
                    continue
                for key, _ in sel.select(left):
                    piece = os.read(key.fd, 65536)
                    if not piece:
                        sel.unregister(key.fileobj)
                        continue
                    piece = piece[:max(0, OUTPUT_LIMIT - total)]
                    total += len(piece)
                    got[key.data] += piece
                    if key.data == "out" and piece:
                        yield decoder.decode(piece)
                if total >= OUTPUT_LIMIT and code is None:
                    code = "output"
                    break
        if code is None:
            try:  # the program may have closed its output and kept going
                code = proc.wait(max(0.1, deadline - time.monotonic()))
            except subprocess.TimeoutExpired:
                code = "timeout"
    finally:
        kill_group(proc)
        proc.stdout.close()
        proc.stderr.close()
    yield {"code": code, "out": got["out"].decode("utf-8", "replace"), "err": got["err"].decode("utf-8", "replace")}


# ---------- explaining a crash ----------

FRAME = re.compile(r"^ *#\d+ .* (main|tests)\.cpp:(\d+)", re.M)
ASAN = {
    "heap-use-after-free": "Use after delete: this memory had already been deleted.",
    "heap-buffer-overflow": "Out of bounds: this is outside a block that came from new.",
    "stack-buffer-overflow": "Out of bounds: this is outside a local array or variable.",
    "stack-buffer-underflow": "Out of bounds: this is before the start of a local array.",
    "global-buffer-overflow": "Out of bounds: this is outside a global array or variable.",
    "container-overflow": "Out of bounds: this is past the last element of a container.",
    "stack-use-after-return": "Dangling pointer or reference: the function that owned this local variable has returned.",
    "stack-use-after-scope": "Dangling pointer or reference: the block that owned this local variable has ended.",
    "double-free": "Double delete: this block had already been deleted.",
    "bad-free": "delete of a pointer that didn't come from new.",
    "stack-overflow": "Stack overflow: the recursion is too deep. Look for a missing or unreachable base case.",
}


def user_line(text):
    """Where a stack trace first touches the student's code (or else the tests)."""
    frames = FRAME.findall(text)
    for want in ("main", "tests"):
        for name, line in frames:
            if name == want:
                return {"file": name + ".cpp", "line": int(line)}
    return None


def where(spot):
    return "" if not spot else ("line %d" if spot["file"] == "main.cpp" else "test line %d") % spot["line"]


def explain_asan(report):
    """(is it a memory error, message, where) for an AddressSanitizer report."""
    head = report.split("\n", 1)[0]
    first = re.split(r"\n\s*\n", report, maxsplit=1)[0]
    spot = user_line(first)
    if "attempting double-free" in head:
        kind = "double-free"
    elif "attempting free on address" in head:
        kind = "bad-free"
    else:
        kind = re.search(r"AddressSanitizer: ([\w-]+)", head)[1]
    if kind in ("SEGV", "BUS"):
        address = re.search(r"address (0x[0-9a-f]+)", head)
        address = int(address[1], 16) if address else None
        text = "Segmentation fault: a pointer didn't point at a real object."
        if address is not None and address < 4096:
            text = "Segmentation fault: your code used a null pointer."
        return True, text, spot
    text = ASAN.get(kind, "Memory error: %s." % kind)
    act = re.search(r"^(READ|WRITE) of size (\d+)", report, re.M)
    if act and kind != "stack-overflow":
        text += " Your code tried to %s %s byte%s there." % (
            "read" if act[1] == "READ" else "write", act[2], "" if act[2] == "1" else "s")
    name = re.search(r"'([^']+)' \(line \d+\) <== Memory access", report)
    if name:
        text += " The variable is %s." % name[1]
    for title, label in (("freed by thread", "Deleted"), ("previously allocated by thread", "Created")):
        at = report.find(title)
        spot2 = user_line(re.split(r"\n\s*\n", report[at:], maxsplit=1)[0]) if at >= 0 else None
        if spot2:
            text += " %s at %s." % (label, where(spot2))
    return kind != "stack-overflow", text, spot


def explain_undefined(message):
    if "null pointer" in message:
        return "Your code used a null pointer (%s)." % message
    if re.search(r"0x(cd|be){4,}", message):
        return "Undefined behavior: %s. That pointer was never given a value." % message
    return "Undefined behavior: %s." % message


def judge(built, ran, graded):
    """Turn a compile and a run into the verdict the page shows."""
    v = {"compiled": built["ok"], "diag": built["diag"], "ms": built["ms"], "checks": [], "out": "", "stderr": "",
         "mem": "", "leak": "", "heap": "", "why": "", "spot": None, "report": "", "pass": 0, "total": 0, "ok": False}
    if not built["ok"]:
        v["verdict"] = "Compile error"
        return v
    code, err = ran["code"], ran["err"]

    def note(name):
        nonlocal err
        found = re.search(r"\n?E280_%s: ([^\n]*)\n?" % name, err)
        if found:
            err = err[:found.start()] + err[found.end():]
        return found[1] if found else ""

    def check(m):
        v["checks"].append({"ok": m[1] == "PASS", "line": int(m[2]), "expr": m[3]})
        return ""

    v["out"] = re.sub(r"\x1e(PASS|FAIL) (\d+) ([^\n]*)\n", check, ran["out"]).rstrip("\n")
    v["pass"], v["total"] = sum(c["ok"] for c in v["checks"]), len(v["checks"])
    v["leak"], v["heap"], v["mem"], limit = note("LEAK"), note("HEAP"), note("MEM"), note("LIMIT")
    made = set()
    while True:
        place = note("FROM")
        if not place:
            break
        at = re.search(r"(?:^|/)main\.cpp:(\d+)$", place)
        if at:
            made.add(int(at[1]))
    if made:
        v["leak"] += " Created at line %s." % ", ".join(map(str, sorted(made)))
    crash = "Runtime error" if code != 0 else ""

    # The runtime's own stack trace, after an abort
    trace = re.search(r"\n?E280_TRACE\n.*", err, re.S)
    if trace:
        err = err[:trace.start()]
        v["spot"] = user_line(trace[0])
    asan = re.search(r"(?:AddressSanitizer:DEADLYSIGNAL\n)*=*\n?==\d+==ERROR: AddressSanitizer.*", err, re.S)
    undefined = re.search(r"^(?:(main|tests)\.cpp:(\d+):\d+|[^\n]*?): runtime error: ([^\n]*)\n.*", err, re.M | re.S)
    hardening = re.search(r"^[^\n]*libc\+\+ Hardening assertion [^\n]* failed: ([^\n]*)\n?", err, re.M)
    failed = re.search(r"^Assertion failed: \((.*)\), function (.*), file (.*), line (\d+)\.\n?", err, re.M)
    thrown = re.search(r"^libc\+\+abi: terminating due to ([^\n]*)\n?", err, re.M)
    found = asan or undefined or hardening or failed or thrown
    if found and code not in (0, "timeout", "output"):
        err = err[:found.start()] + err[found.end():]
    if code == "timeout":
        crash = "Time limit exceeded"
        v["why"] = ("Stopped after %d seconds. Look for a loop whose condition never becomes false, "
                    "or recursion without a reachable base case." % RUN_LIMIT)
    elif code == "output":
        crash = "Output limit exceeded"
        v["why"] = "Stopped after 2 MB of output. Look for a loop that never stops printing."
    elif v["mem"]:
        crash = "Memory error"
    elif limit:
        v["why"] = limit
    elif asan and code != 0:
        text = asan[0][asan[0].index("==ERROR: ") + 9:]
        is_mem, message, v["spot"] = explain_asan(text)
        v["report"] = asan[0].strip()
        if is_mem:
            crash, v["mem"] = "Memory error", message
        else:
            v["why"] = message
    elif undefined and code != 0:
        v["why"], v["report"] = explain_undefined(undefined[3]), undefined[0].strip()
        if undefined[1]:
            v["spot"] = {"file": undefined[1] + ".cpp", "line": int(undefined[2])}
    elif hardening and code != 0:
        crash, v["mem"] = "Memory error", "The C++ library stopped your program: %s." % hardening[1].rstrip(".")
    elif failed and code != 0:
        crash = "Assertion failed"
        v["spot"] = {"file": failed[3], "line": int(failed[4])}
        v["why"] = ("assert(%s) failed in %s. A REQUIRES clause or invariant check stopped the program."
                    % (failed[1], failed[2]))
    elif thrown and code != 0:
        v["why"] = "Nothing caught an exception: %s." % thrown[1].rstrip(".")
    elif code != 0:
        name = signal.Signals(-code).name if code < 0 else None
        v["why"] = "The program was stopped by %s." % name if name else "The program ended with status %d." % code
    v["stderr"] = err.strip()

    if crash:
        v["verdict"] = crash
    elif graded and not v["total"]:
        v["verdict"], v["why"] = "Runtime error", "The program ended before any check ran. Does your code call exit()?"
    elif graded and v["pass"] < v["total"]:
        v["verdict"] = "Wrong answer"
    elif v["leak"]:
        v["verdict"] = "Memory leak"
    else:
        v["verdict"], v["ok"] = ("Accepted" if graded else "Finished"), True
    if v["spot"] and v["spot"]["file"] not in ("main.cpp", "tests.cpp"):
        v["spot"] = None
    return v


def run(compiler, code, test=None, stdin=""):
    """Without a test this is the Playground: warnings are shown but don't stop the program.

    Yields {"compiled"}, then {"out"} pieces for an ungraded run, then {"done": verdict}."""
    status = compiler.status()
    if not status["ok"]:
        raise RuntimeError(status["msg"])
    graded = test is not None
    source = code
    if graded:
        source += '\n#line 1 "tests.cpp"\n#undef assert\n' + CHECKS + '#line 1 "tests.cpp"\n' + \
                  re.sub(r"\bassert\(", "CHECK(", test) + "\n"
    with tempfile.TemporaryDirectory(prefix="run-", dir=compiler.dir) as cwd:
        built, ran = build(compiler, source, cwd, strict=graded), None
        yield {"compiled": built["ok"]}
        if built["ok"]:
            waiting, sent = "", 0.0
            for ran in execute(cwd, stdin):
                if isinstance(ran, str) and not graded:
                    waiting += ran
                    if time.monotonic() - sent > 0.1:
                        yield {"out": waiting}
                        waiting, sent = "", time.monotonic()
        yield {"done": judge(built, ran, graded)}


def verdict(compiler, code, test=None, stdin=""):
    """The same, returning only the verdict."""
    for row in run(compiler, code, test, stdin):
        pass
    return row["done"]
