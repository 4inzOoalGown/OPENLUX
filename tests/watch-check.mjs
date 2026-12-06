// Downloads watch in the test copy: a watched scratch folder (never the real Downloads), files appear, library picks them up.
import { spawn } from 'node:child_process';
import { copyFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
const [exe, dir, fixtures] = process.argv.slice(2);
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const app = spawn(exe, ['--lp-test', '--remote-debugging-port=9338', `--lp-watch=${dir}`], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 40 && !target; i++) { await sleep(500); try { target = (await (await fetch('http://127.0.0.1:9338/json')).json()).find((t) => t.type === 'page'); } catch {} }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } });
const ev = async (expr) => (await new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: expr, awaitPromise: true, returnByValue: true } })); })).result?.result?.value;
await sleep(2000);
const before = await ev(`window.__lp.library.loadLibrary().then((l) => l.length)`);
copyFileSync(`${fixtures}/Testwerk_TLB1500.ldt`, `${dir}/Testwerk_TLB1500.ldt`);
copyFileSync(`${fixtures}/42000001.zpf`, `${dir}/42000001.zpf`);
writeFileSync(`${dir}/Rechnung.pdf`, 'kein Leuchtendatensatz');
writeFileSync(`${dir}/halb.ldt.crdownload`, 'noch nicht fertig');
await sleep(4000);
const r = await ev(`(async () => { const L = window.__lp.library; const lib = await L.loadLibrary(); const st = window.__lp.store.get().ui; const names = lib.map((t) => t.maker + ' | ' + t.name); await L.removeFromLibrary(lib.filter((t) => /TESTWERK|Testwerk/i.test(t.name)).map((t) => t.id)); return { watchDir: st.watchDir, names, status: st.status }; })()`);
console.log(JSON.stringify({ before, ...r }, null, 1));
ws.close(); spawn('taskkill', ['/PID', String(app.pid), '/T', '/F']);
rmSync(dir, { recursive: true, force: true });
