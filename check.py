#!/usr/bin/env python3
"""Check that every question still works. Run after changing cpp.py, runtime.cpp or content.json.

- every reference solution is accepted, and no starter is
- every "predict the result" program does what its answer says
- every question has an explanation, and every wrong option has a reason
"""
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cpp

HERE = Path(__file__).resolve().parent
CONTENT = json.loads((HERE / "content.json").read_text("utf-8"))


def jobs():
    coding = [(p["id"], p) for p in CONTENT["PROBS"]]
    coding += [("lecture %d question %d" % (lec["n"], i + 1), it) for lec in CONTENT["LECTURES"]
               for i, it in enumerate(lec["items"]) if it["t"] == "code"]
    for name, it in coding:
        yield name + " solution", it["sol"], it["test"], lambda v: v["verdict"] == "Accepted"
        yield name + " starter", it["starter"], it["test"], lambda v: v["verdict"] != "Accepted"
    for d in CONTENT["DRILLS"]:
        if d["kind"] == "output":
            yield "drill " + d["id"], d["code"], None, \
                lambda v, d=d: v["compiled"] and v["out"].split() == d["ans"].split()
        elif d["kind"] == "compile":
            yield "drill " + d["id"], d["code"], None, lambda v: not v["compiled"]
        else:  # undefined behavior: caught by the compiler's warnings or while running
            yield "drill " + d["id"], d["code"], None, lambda v: not v["ok"]


def explained():
    """Names of questions whose entry in explanations.json is missing or doesn't fit."""
    have = json.loads((HERE / "explanations.json").read_text("utf-8"))
    want = {p["id"]: None for p in CONTENT["PROBS"]}
    for d in CONTENT["DRILLS"]:
        want[d["id"]] = {str(i) for i, c in enumerate(d["choices"]) if c != d.get("display_ans", d["ans"])}
    for lec in CONTENT["LECTURES"]:
        for i, it in enumerate(lec["items"]):
            right = it["ans"] if isinstance(it.get("ans"), list) else [it.get("ans")]
            want["%d.%d" % (lec["n"], i)] = {str(j) for j in range(len(it["opts"])) if j not in right} if "opts" in it else None
    bad = sorted(set(have) ^ set(want))
    for key in set(have) & set(want):
        e, wrong = have[key], want[key]
        text = " ".join([e["hint"], e["explain"], e["concept"], *e.get("wrong", {}).values(), *e.get("traps", [])])
        fits = set(e.get("wrong", {})) == wrong if wrong is not None else bool(e.get("traps"))
        if not fits or re.sub(r"</?code>", "", text).count("<") or text.count("<code>") != text.count("</code>"):
            bad.append(key)
    print("%d explanations, %d wrong %s" % (len(have), len(bad), bad or ""))
    return bad


def main():
    bad = explained()
    compiler = cpp.Compiler()
    status = compiler.status()
    if not status["ok"]:
        sys.exit(status["msg"])
    print(status["name"])
    todo = list(jobs())
    with ThreadPoolExecutor(4) as pool:
        verdicts = list(pool.map(lambda j: cpp.verdict(compiler, j[1], j[2]), todo))
    compiler.close()
    failed = [(name, v) for (name, _, _, good), v in zip(todo, verdicts) if not good(v)]
    for name, v in failed:
        print("FAILED %s: %s %s%s %s" % (name, v["verdict"], v["why"], v["mem"], v["diag"][:600] or v["out"][:300]))
    print("%d checks, %d failed" % (len(todo), len(failed)))
    sys.exit(bool(failed or bad))


if __name__ == "__main__":
    main()
