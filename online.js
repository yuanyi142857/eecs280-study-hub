/* The website version has no local server. This file does the work of cpp.py in the browser: cppworker.js
   compiles, cpprunner.js runs, and judge() makes the same kind of verdict as cpp.py. The checks are less
   detailed than on the Mac: no line numbers for crashes, and no exceptions. */
const RUN_LIMIT = 6;  // seconds
/* Goes between the student's code and the tests, as in cpp.py. */
const CHECKS = String.raw`
#include <cstdio>
static bool e280_check(bool ok, const char *expr, int line) {
  std::printf("\x1e%s %d %s\n", ok ? "PASS" : "FAIL", line, expr);
  std::fflush(stdout);
  return ok;
}
#define CHECK(...) e280_check(static_cast<bool>(__VA_ARGS__), #__VA_ARGS__, __LINE__)
`;
const FLAGS = '-std=c++17 -Wall -Werror -pedantic';
const MB = n => Math.round(n / 1e6);

let worker = null, ready = null, queue = Promise.resolve(), tell = () => {};

/* Reports {state: idle | loading | ready | error, msg, name, flags}. The compiler is big, so it loads on the first run. */
export function status(f) { tell = f; f({ state: 'idle', msg: 'The first run downloads the C++ compiler (about 100 MB). Use Wi-Fi if you can.' }); }

function load() {
  if (ready) return ready;
  tell({ state: 'loading', msg: 'Downloading the C++ compiler…' });
  const w = worker = new Worker('cppworker.js', { type: 'module' });
  ready = new Promise((ok, no) => {
    w.onmessage = ({ data: m }) => {
      if (m.kind === 'progress') tell({ state: 'loading', msg: m.done < m.total ? `Downloading the C++ compiler… ${MB(m.done)} of ${MB(m.total)} MB` : 'Starting the C++ compiler…' });
      else if (m.kind === 'ready') { tell({ state: 'ready', name: 'Clang 22 in this browser', flags: FLAGS }); ok(); }
      else no(new Error(m.why));
    };
    w.onerror = e => no(new Error(e.message || 'The compiler could not start.'));
  });
  ready.catch(e => { w.terminate(); ready = null; tell({ state: 'error', msg: 'The C++ compiler didn’t load. Check your connection, then run again. (' + e.message.slice(0, 200) + ')' }); });
  return ready;
}
function compile(source, strict) {
  return new Promise((ok, no) => {
    worker.onmessage = ({ data }) => ok(data);
    worker.onerror = e => { worker.terminate(); ready = null; no(new Error('The compiler stopped unexpectedly. Run again to restart it.' + (e.message ? ' (' + e.message + ')' : ''))); };
    worker.postMessage({ source, strict });
  });
}
function execute(wasm, stdin, onOut) {
  return new Promise(done => {
    const w = new Worker('cpprunner.js'); let out = '', err = '';
    const end = r => { clearTimeout(clock); w.terminate(); done({ out, err, ...r }); };
    const clock = setTimeout(() => end({ code: 'timeout' }), RUN_LIMIT * 1000);
    w.onmessage = ({ data: m }) => { if (m.type === 'out') { out += m.o; err += m.e; onOut(out); } else end({ code: m.code, trap: m.trap }); };
    w.onerror = e => end({ code: 'trap', trap: e.message || 'the program could not start' });
    w.postMessage({ wasm, stdin });
  });
}

export async function run({ code, test, stdin }, onRunning, onOut) {
  const turn = queue.then(async () => {
    const graded = test != null;
    const source = graded ? code + '\n#line 1 "tests.cpp"\n#undef assert\n' + CHECKS + '#line 1 "tests.cpp"\n' + test.replace(/\bassert\(/g, 'CHECK(') + '\n' : code;
    try { await load(); } catch (e) { throw new Error('The C++ compiler didn’t load. Check your connection, then run again.'); }
    const built = await compile(source, graded);
    if (!built.ok) return judge(built, null, graded);
    onRunning();
    return judge(built, await execute(built.wasm, stdin || '', o => { if (!graded) onOut(o); }), graded);
  });
  queue = turn.catch(() => {});
  return turn;
}

function judge(built, ran, graded) {
  const v = { compiled: built.ok, diag: built.diag || '', ms: built.ms, checks: [], out: '', stderr: '', mem: '', leak: '', heap: '', why: '', spot: null, report: '', pass: 0, total: 0, ok: false };
  if (!built.ok) {
    v.verdict = 'Compile error';
    if (/exceptions disabled/.test(v.diag)) v.why = 'The website’s compiler can’t build code with throw, try or catch. That code is fine in C++: run it with the study hub on your Mac, or with g++.';
    return v;
  }
  let err = ran.err;
  const note = name => { const m = new RegExp('\\n?E280_' + name + ': ([^\\n]*)\\n?').exec(err); if (m) err = err.slice(0, m.index) + err.slice(m.index + m[0].length); return m ? m[1] : ''; };
  v.out = ran.out.replace(/\x1e(PASS|FAIL) (\d+) ([^\n]*)\n/g, (_, r, line, expr) => { v.checks.push({ ok: r === 'PASS', line: +line, expr }); return ''; }).replace(/\n+$/, '');
  v.pass = v.checks.filter(c => c.ok).length; v.total = v.checks.length;
  v.mem = note('MEM'); v.leak = note('LEAK'); v.heap = note('HEAP');
  const failed = /Assertion failed: (.*?) \(([^\n]*?): ([^\n:]*): (\d+)\)\n?/.exec(err), hard = /^[^\n]*libc\+\+ Hardening assertion [^\n]* failed: ([^\n]*)\n?/m.exec(err);
  for (const m of [failed, hard]) if (m) err = err.replace(m[0], '');
  let crash = ran.code !== 0 ? 'Runtime error' : '';
  if (ran.code === 'timeout') { crash = 'Time limit exceeded'; v.why = `Stopped after ${RUN_LIMIT} seconds. Look for a loop whose condition never becomes false, or recursion without a reachable base case.`; }
  else if (/output limit reached/.test(err)) { crash = 'Output limit exceeded'; v.why = 'Stopped after 2 MB of output. Look for a loop that never stops printing.'; err = err.replace(/\n?\[output limit reached[^\n]*\n?/, ''); }
  else if (v.mem) crash = 'Memory error';
  else if (hard) { crash = 'Memory error'; v.mem = 'The C++ library stopped your program: ' + hard[1].replace(/\.$/, '') + '.'; }
  else if (failed) { crash = 'Assertion failed'; v.why = `assert(${failed[1]}) failed in ${failed[3]}. A REQUIRES clause or invariant check stopped the program.`; if (/^(main|tests)\.cpp$/.test(failed[2])) v.spot = { file: failed[2], line: +failed[4] }; }
  else if (ran.code === 'trap') v.why = explain(ran.trap);
  else if (ran.code !== 0) v.why = `The program ended with status ${ran.code}.`;
  v.stderr = err.trim();
  if (crash) v.verdict = crash;
  else if (graded && !v.total) { v.verdict = 'Runtime error'; v.why = 'The program ended before any check ran. Does your code call exit()?'; }
  else if (graded && v.pass < v.total) v.verdict = 'Wrong answer';
  else if (v.leak) v.verdict = 'Memory leak';
  else { v.verdict = graded ? 'Accepted' : 'Finished'; v.ok = true; }
  return v;
}
function explain(trap) {
  if (/out of bounds/.test(trap)) return 'Segmentation fault: your code read or wrote far outside its own memory. Recursion that never ends does this too.';
  if (/call stack|recursion/i.test(trap)) return 'Stack overflow: the recursion is too deep. Look for a missing or unreachable base case.';
  if (/unreachable/.test(trap)) return 'The program stopped on undefined behavior, such as a null pointer, signed overflow, an index outside a fixed array or a missing return. It can also mean a call to abort().';
  return trap || 'The program stopped unexpectedly.';
}
