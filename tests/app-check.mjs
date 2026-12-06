// Starts the packaged app with remote debugging and runs an end-to-end check through the real UI state.
import { spawn } from 'node:child_process';
const exe = process.argv[2];
const dwgPath = process.argv[3];
const app = spawn(exe, ['--lp-test', '--remote-debugging-port=9333'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 40 && !target; i++) { await sleep(500); try { const l = await (await fetch('http://127.0.0.1:9333/json')).json(); target = l.find((t) => t.type === 'page'); } catch {} }
if (!target) { console.log('FAIL: kein Fenster'); app.kill(); process.exit(1); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } });
const ev = (expr) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: expr, awaitPromise: true, returnByValue: true } })); });
await sleep(1500);
const out = async (label, expr) => { const r = await ev(expr); console.log(label + ':', JSON.stringify(r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description ?? r)); };
await out('URL und Titel', `location.href + ' | ' + document.title`);
await out('Oberfläche', `!!document.querySelector('.bar') && !!document.querySelector('.plan canvas')`);
await out('DWG-Leser (WASM)', `fetch('app://local/libredwg-web.wasm').then(r => r.status + ' ' + r.headers.get('content-type'))`);
await out('Berechnung in der App', `(async () => {
  const { store, actions } = window.__lp;
  actions.createRoom([[0,0],[8,0],[8,6],[0,6]]);
  const p = store.get().project, r = p.rooms[p.rooms.length-1], t = p.types[0];
  actions.arrangeLums(r.id, t.id, 4, 3, 2.95, 0, true);
  store.edit(q => ({ ...q, rooms: q.rooms.map(x => x.id === r.id ? { ...x, height: 3 } : x) }));
  await actions.calculate([r.id], 1);
  const res = store.get().project.results[r.id];
  return res ? 'Em ' + res.Em.toFixed(0) + ' lx, U0 ' + res.U0.toFixed(2) + ', ' + res.n + ' Leuchten, ' + res.seconds.toFixed(2) + ' s' : store.get().ui.status;
})()`);
if (dwgPath) {
  await out('DWG-Import in der App', `(async () => {
    try {
    const f = await window.lp.readFile(${JSON.stringify(dwgPath)});
    const mod = await window.__lp.cad();
    const t0 = performance.now();
    const cad = await mod.readDWG(f.data);
    return f.name + ': ' + (cad.segs.length / 4) + ' Linien, ' + cad.layers.length + ' Layer, ' + ((performance.now() - t0) / 1000).toFixed(1) + ' s';
    } catch (e) { return 'Fehler: ' + (e && (e.stack || e.message) || String(e)); }
  })()`);
}
ws.close(); spawn('taskkill', ['/PID', String(app.pid), '/T', '/F']);

