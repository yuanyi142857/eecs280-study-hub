/* Compiles C++ in the browser for the website version, with Clang built for WebAssembly (@yowasp/clang). */
const CDN = 'https://cdn.jsdelivr.net/npm/@yowasp/clang@22.0.0-git20695-13/gen/';
const FLAGS = ['-std=c++17', '-O0', '-g0', '-Wall', '-Werror', '-pedantic', '-Wno-sign-compare', '-Wno-comment', '-Wno-self-assign-overloaded',
  '-Wno-unused-parameter', '-fno-exceptions', '-fsanitize=undefined', '-fsanitize-trap=undefined', '-D_LIBCPP_HARDENING_MODE=_LIBCPP_HARDENING_MODE_DEBUG', '-fno-color-diagnostics'];
let clang, runtime;
function sink() { const parts = [], dec = new TextDecoder(); return { fn: b => { if (b) parts.push(dec.decode(b, { stream: true })); }, text: () => parts.join('') }; }
async function start() {
  const source = fetch('online-runtime.cpp').then(r => { if (!r.ok) throw new Error('online-runtime.cpp: HTTP ' + r.status); return r.text(); });
  clang = (await import(CDN + 'bundle.js')).runClang;
  await clang(null, {}, { fetchProgress: p => postMessage({ kind: 'progress', done: p.doneLength, total: p.totalLength }) });
  const err = sink();
  try { runtime = (await clang(['clang++', ...FLAGS, '-c', 'rt.cpp', '-o', 'rt.o'], { 'rt.cpp': await source }, { stdout: err.fn, stderr: err.fn }))['rt.o']; }
  catch (x) { throw new Error('online-runtime.cpp did not compile: ' + (err.text() || x)); }
}
const ready = start().then(() => postMessage({ kind: 'ready' }), x => postMessage({ kind: 'failed', why: String(x && x.message || x) }));
onmessage = async ({ data: { source, strict } }) => {
  await ready;
  // rt.o goes first so that it is destroyed last and doesn't report global variables as leaks.
  const err = sink(), t0 = performance.now(), ms = () => Math.round(performance.now() - t0);
  try {
    const wasm = (await clang(['clang++', ...FLAGS, ...(strict ? [] : ['-Wno-error']), 'rt.o', 'main.cpp', '-o', 'main.wasm'],
      { 'main.cpp': source, 'rt.o': runtime }, { stdout: err.fn, stderr: err.fn, decodeASCII: false }))['main.wasm'];
    postMessage({ kind: 'compiled', ok: true, wasm, diag: err.text(), ms: ms() }, [wasm.buffer]);
  } catch (x) { postMessage({ kind: 'compiled', ok: false, diag: err.text() || String(x && x.message || x), ms: ms() }); }
};
