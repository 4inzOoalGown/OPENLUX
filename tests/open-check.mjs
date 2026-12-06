// Starts the installed app with a .lpj file as argument (like a double-click) and reads the loaded project.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const [exe, lpj] = process.argv.slice(2);
writeFileSync(lpj, JSON.stringify({ version: 1, name: 'Doppelklick-Test', floors: [{ id: 'f1', name: 'EG', elevation: 0, height: 3 }], underlays: [], rooms: [{ id: 'r1', floorId: 'f1', name: 'Büro', poly: [[0, 0], [6, 0], [6, 4], [0, 4]], height: 3, workplane: 0.8, border: 0.5, rc: 0.7, rw: 0.5, rf: 0.2, mf: 0.8, targetEm: 500, targetU0: 0.6 }], types: [], lums: [], furniture: [{ id: 'm1', floorId: 'f1', kind: 'desk160', name: 'Schreibtisch', x: 3, y: 2, w: 1.6, d: 0.8, z0: 0.72, z1: 0.75, rot: 0, rho: 0.5, task: true }], results: {}, activeTypeId: null }));
const app = spawn(exe, ['--lp-test', '--remote-debugging-port=9334', lpj], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 40 && !target; i++) { await sleep(500); try { target = (await (await fetch('http://127.0.0.1:9334/json')).json()).find((t) => t.type === 'page'); } catch {} }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
await sleep(2500);
const r = await new Promise((res) => { ws.addEventListener('message', (m) => res(JSON.parse(m.data))); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(() => { const p = window.__lp.store.get().project; return p.name + ', ' + p.rooms.length + ' Raum, ' + p.furniture.length + ' Möbel, Fenstertitel: ' + document.title; })()`, returnByValue: true } })); });
console.log('Projekt per Dateiargument geladen:', r.result.result.value);
ws.close(); spawn('taskkill', ['/PID', String(app.pid), '/T', '/F']);
