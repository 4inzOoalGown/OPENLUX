// Library check in the installed app: read a ZIP with an LDT and an IES file, parse, add to the library, store, clean up.
import { spawn } from 'node:child_process';
const [exe, zip] = process.argv.slice(2);
const app = spawn(exe, ['--lp-test', '--remote-debugging-port=9335'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 40 && !target; i++) { await sleep(500); try { target = (await (await fetch('http://127.0.0.1:9335/json')).json()).find((t) => t.type === 'page'); } catch {} }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } });
const ev = (expr) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: expr, awaitPromise: true, returnByValue: true } })); });
await sleep(1500);
const r = await ev(`(async () => {
  const L = window.__lp.library;
  const before = (await L.loadLibrary()).length;
  const files = await window.lp.readLumPaths([${JSON.stringify(zip)}]);
  const { ok, bad } = L.parseLumFiles(files);
  const added = await L.addToLibrary(ok, files[0] && files[0].from);
  const again = await L.addToLibrary(ok, 'nochmals');
  const lib = await L.loadLibrary();
  const stored = JSON.parse(await window.lp.libLoad()).length;
  const info = ok.map((t) => t.maker + ' | ' + t.name + ' | ' + Math.round(t.flux) + ' lm | ' + t.watt + ' W | sym ' + t.phot.sym + ' | ' + t.phot.cs.length + ' C-Ebenen');
  await L.removeFromLibrary(lib.filter((t) => t.maker === 'Testwerk Licht AG' || /TESTWERK|Testwerk/i.test(t.name) || t.maker === 'Prolicht').map((t) => t.id));
  const after = JSON.parse(await window.lp.libLoad()).length;
  return { zipEntries: files.map((f) => f.name), bad, info, before, added, duplicatesSkipped: again === 0, stored, afterCleanup: after };
})()`);
console.log(JSON.stringify(r.result.result.value ?? r.result, null, 1));
ws.close(); spawn('taskkill', ['/PID', String(app.pid), '/T', '/F']);
