// In the installed exe: plan with double-line walls, take walls over by clicking between the lines, fill the room,
// show the furniture catalogue, snapping with typed length, and the library with the generic catalogue.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const [exe, outDir] = process.argv.slice(2);
const app = spawn(exe, ['--lp-test', '--remote-debugging-port=9337'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 40 && !target; i++) { await sleep(500); try { target = (await (await fetch('http://127.0.0.1:9337/json')).json()).find((t) => t.type === 'page'); } catch {} }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } });
const call = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await call('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); return r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description; };
const shot = async (name) => { const r = await call('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${outDir}/${name}.png`, Buffer.from(r.result.data, 'base64')); };
await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 860, deviceScaleFactor: 1, mobile: false });
await sleep(1500);
const res = await ev(`(async () => {
  const { store, actions } = window.__lp;
  // plan: outer walls 30 cm (0..10 x 0..7), inner wall 12 cm at x = 6 with the room split
  const L = [];
  const rect = (x0, y0, x1, y1) => { L.push(x0, y0, x1, y0, x1, y0, x1, y1, x1, y1, x0, y1, x0, y1, x0, y0); };
  rect(0, 0, 10, 7); rect(0.3, 0.3, 9.7, 6.7);
  L.push(6, 0.3, 6, 6.7, 6.12, 0.3, 6.12, 6.7);
  const segs = new Float32Array(L.map((v) => v * 1000));
  actions.addUnderlay('Testplan.dxf', { segs, layerOf: new Uint16Array(segs.length / 4), layers: ['WAND'], units: 4, ext: { x0: 0, y0: 0, x1: 10000, y1: 7000 }, counts: {} }, 0.001, [], store.get().ui.floorId, 'keep');
  store.ui({ wallH: 2.9 });
  const clicks = [[3, 0.15], [9.85, 3.5], [3, 6.85], [0.15, 3.5], [6.06, 3.5], [8, 0.15], [8, 6.85]];
  const ok = clicks.map(([x, y]) => actions.wallFromPlan(x, y)); const dup = actions.wallFromPlan(3, 0.15);
  actions.fillRoom(3, 3.5);
  actions.fillRoom(8, 3.5);
  const p = store.get().project;
  const area = (poly) => Math.abs(poly.reduce((a, pt, i) => { const n = poly[(i + 1) % poly.length]; return a + pt[0] * n[1] - n[0] * pt[1]; }, 0) / 2);
  return { taken: ok.filter(Boolean).length, duplicateRefused: dup === false, walls: p.walls.map((w) => (w.t * 100).toFixed(0) + ' cm').join(', '), rooms: p.rooms.map((r) => area(r.poly).toFixed(3) + ' mÂ², h ' + r.height).join(' | ') };
})()`);
console.log(JSON.stringify(res));
await ev(`window.dispatchEvent(new Event('lp-fit'))`); await sleep(600); await shot('5-wand-uebernommen');
// drawing a wall with snapping and typed length
await ev(`window.__lp.store.ui({ tool: 'wall' })`); await sleep(300);
const cv = await ev(`(() => { const r = document.querySelector('.plan canvas').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
const s2 = await ev(`(() => { return null; })()`);
void s2;
await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cv[0] + cv[2] * 0.5, y: cv[1] + cv[3] * 0.5 });
await sleep(200);
await ev(`document.querySelector('.plan canvas').focus()`);
await call('Input.dispatchKeyEvent', { type: 'char', text: '0' }); await call('Input.dispatchKeyEvent', { type: 'keyDown', key: '0', text: '0' });
await sleep(300); await shot('6-masseingabe');
await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape' }); await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape' });
await ev(`window.__lp.store.ui({ tool: 'furn', sel: null, furnKind: 'pupil' })`); await sleep(500); await shot('7-moebel-katalog');
await ev(`window.__lp.store.ui({ tool: 'select' }); window.dispatchEvent(new Event('lp-library'))`); await sleep(800); await shot('8-bibliothek-generisch');
ws.close(); spawn('taskkill', ['/PID', String(app.pid), '/T', '/F']);
