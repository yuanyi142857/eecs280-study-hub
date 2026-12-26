/* Runs one compiled C++ program in the browser. The page stops this worker when the time is up. */
class Exit { constructor(c) { this.code = c; } }
onmessage = async (e) => {
  const { wasm, stdin } = e.data;
  const enc = new TextEncoder(); const input = enc.encode(stdin || ''); let inPos = 0;
  let mem = null, total = 0, buf = { 1: '', 2: '' }, last = Date.now();
  const dec = { 1: new TextDecoder(), 2: new TextDecoder() };
  const flush = () => { if (buf[1] || buf[2]) { postMessage({ type: 'out', o: buf[1], e: buf[2] }); buf = { 1: '', 2: '' }; } last = Date.now(); };
  const write = (fd, bytes) => { total += bytes.length; if (total > 2000000) { buf[2] += '\n[output limit reached: 2 MB]\n'; flush(); throw new Exit('olimit'); }
    buf[fd === 2 ? 2 : 1] += dec[fd === 2 ? 2 : 1].decode(bytes, { stream: true }); if (buf[1].length + buf[2].length > 8192 || Date.now() - last > 100) flush(); };
  const V = () => new DataView(mem.buffer), U = () => new Uint8Array(mem.buffer);
  const W = {
    args_sizes_get(pc, ps) { V().setUint32(pc, 1, true); V().setUint32(ps, 5, true); return 0; },
    args_get(pv, pb) { V().setUint32(pv, pb, true); U().set(enc.encode('main\0'), pb); return 0; },
    environ_sizes_get(pc, ps) { V().setUint32(pc, 0, true); V().setUint32(ps, 0, true); return 0; },
    environ_get() { return 0; },
    fd_write(fd, iovs, n, pw) { const v = V(); let t = 0; for (let i = 0; i < n; i++) { const p = v.getUint32(iovs + 8 * i, true), l = v.getUint32(iovs + 8 * i + 4, true); write(fd, U().slice(p, p + l)); t += l; } V().setUint32(pw, t, true); return 0; },
    fd_read(fd, iovs, n, pr) { if (fd !== 0) return 8; const v = V(); let t = 0; for (let i = 0; i < n; i++) { const p = v.getUint32(iovs + 8 * i, true), l = v.getUint32(iovs + 8 * i + 4, true); const k = Math.min(l, input.length - inPos); U().set(input.subarray(inPos, inPos + k), p); inPos += k; t += k; if (k < l) break; } v.setUint32(pr, t, true); return 0; },
    fd_fdstat_get(fd, p) { if (fd > 2) return 8; const v = V(); v.setUint8(p, 2); v.setUint16(p + 2, 0, true); v.setBigUint64(p + 8, 0xFFFFFFFFFFFFFFDBn, true); v.setBigUint64(p + 16, 0n, true); return 0; },
    fd_prestat_get() { return 8; }, fd_prestat_dir_name() { return 8; },
    fd_seek() { return 70; }, fd_close() { return 0; }, fd_fdstat_set_flags() { return 0; },
    proc_exit(c) { throw new Exit(c); },
    clock_time_get(id, prec, p) { V().setBigUint64(p, id === 0 ? BigInt(Date.now()) * 1000000n : BigInt(Math.round(performance.now() * 1e6)), true); return 0; },
    clock_res_get(id, p) { V().setBigUint64(p, 1000n, true); return 0; },
    random_get(p, l) { crypto.getRandomValues(U().subarray(p, p + l)); return 0; },
    sched_yield() { return 0; }
  };
  const imports = { wasi_snapshot_preview1: new Proxy(W, { get: (t, k) => t[k] || (() => 52) }) };
  let code = 0, trap = '';
  try {
    const { instance } = await WebAssembly.instantiate(wasm, imports);
    mem = instance.exports.memory;
    instance.exports._start();
  } catch (x) {
    if (x instanceof Exit) code = x.code; else { trap = String(x && x.message || x); code = 'trap'; }
  }
  buf[1] += dec[1].decode(); buf[2] += dec[2].decode(); flush();
  postMessage({ type: 'done', code, trap });
};
