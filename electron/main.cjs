// Lichtplaner - Electron main process
const { app, BrowserWindow, ipcMain, dialog, protocol, net, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

const DIST = path.join(__dirname, '..', 'dist');
let win = null;
const projectArg = (argv) => argv.slice(1).find((a) => /\.lpj$/i.test(a) && fs.existsSync(a)) || null;

// test mode for automated checks: invisible window, own data folder, no single-instance lock
const TEST = process.argv.includes('--lp-test');
if (TEST) app.setPath('userData', path.join(app.getPath('temp'), 'lichtplaner-test'));
else if (!app.requestSingleInstanceLock()) { app.quit(); }
app.on('second-instance', (_e, argv) => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
  const f = projectArg(argv);
  if (f) win.webContents.send('open-path', f);
});

function createWindow() {
  win = new BrowserWindow({
    width: 1500,
    height: 920,
    minWidth: 1100,
    minHeight: 700,
    title: 'Lichtplaner',
    backgroundColor: '#e9e9e6',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    // test mode: the window is drawn (so screenshots work) but transparent, off screen, not in the taskbar, never focused
    ...(TEST ? { x: -30000, y: -30000, opacity: 0, skipTaskbar: true, focusable: false, show: false } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: !TEST,
    },
  });
  Menu.setApplicationMenu(null);
  const devUrl = process.env.LP_DEV_URL;
  win.loadURL(devUrl || 'app://local/index.html');
  if (TEST) win.showInactive();
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') win.webContents.toggleDevTools();
    if (input.type === 'keyDown' && input.key === 'F5') win.webContents.reload();
  });
}

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const { pathname } = new URL(req.url);
    let rel = decodeURIComponent(pathname);
    if (!rel || rel === '/') rel = '/index.html';
    const file = path.normalize(path.join(DIST, rel));
    if (!file.startsWith(DIST)) return new Response('forbidden', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

ipcMain.handle('open-file', async (_e, opts) => {
  const r = await dialog.showOpenDialog(win, {
    title: opts?.title || 'Datei öffnen',
    filters: opts?.filters || [],
    properties: ['openFile', ...(opts?.multi ? ['multiSelections'] : [])],
  });
  if (r.canceled || !r.filePaths.length) return null;
  return r.filePaths.map((p) => ({ path: p, name: path.basename(p), data: fs.readFileSync(p) }));
});

ipcMain.handle('read-file', async (_e, p) => {
  try { return { path: p, name: path.basename(p), data: fs.readFileSync(p) }; } catch { return null; }
});

ipcMain.handle('save-file', async (_e, opts) => {
  let target = opts.path;
  if (!target) {
    const r = await dialog.showSaveDialog(win, {
      title: opts.title || 'Speichern',
      defaultPath: opts.defaultName,
      filters: opts.filters || [],
    });
    if (r.canceled || !r.filePath) return null;
    target = r.filePath;
  }
  fs.writeFileSync(target, opts.data);
  return target;
});

ipcMain.handle('print-pdf', async (_e, opts) => {
  const r = await dialog.showSaveDialog(win, {
    title: 'Bericht als PDF speichern',
    defaultPath: opts.defaultName || 'Lichtberechnung.pdf',
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });
  if (r.canceled || !r.filePath) return null;
  const pw = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  await pw.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(opts.html));
  const pdf = await pw.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { marginType: 'default' } });
  pw.destroy();
  fs.writeFileSync(r.filePath, pdf);
  shell.openPath(r.filePath);
  return r.filePath;
});

// ---------- luminaire library (stays on this PC, in the app data folder)
const zlib = require('zlib');
const LIB = () => path.join(app.getPath('userData'), 'leuchtenbibliothek.json');
ipcMain.handle('lib-load', () => { try { return fs.readFileSync(LIB(), 'utf8'); } catch { return '[]'; } });
ipcMain.handle('lib-save', (_e, json) => { fs.mkdirSync(path.dirname(LIB()), { recursive: true }); fs.writeFileSync(LIB(), json); return LIB(); });

const LUM_RE = /\.(ldt|ies|zpf)$/i;
/** reads .ldt/.ies entries from a ZIP archive (stored or deflated) */
function zipEntries(buf, zipName) {
  const out = [];
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return out;
  const n = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let k = 0; k < n && p + 46 <= buf.length; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString('utf8');
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    const lnlen = buf.readUInt16LE(off + 26), lxlen = buf.readUInt16LE(off + 28), start = off + 30 + lnlen + lxlen;
    const raw = buf.slice(start, start + csize);
    try {
      if (LUM_RE.test(name)) out.push({ name: path.basename(name), from: zipName, data: method === 8 ? zlib.inflateRawSync(raw) : raw });
      else if (/\.(zip|gldf)$/i.test(name) && out.length < 5000) out.push(...zipEntries(method === 8 ? zlib.inflateRawSync(raw) : raw, name));
    } catch { /* skip broken entry */ }
  }
  return out;
}
function collect(file, out) {
  if (out.length > 5000) return;
  let st; try { st = fs.statSync(file); } catch { return; }
  if (st.isDirectory()) { for (const f of fs.readdirSync(file)) collect(path.join(file, f), out); return; }
  if (LUM_RE.test(file)) out.push({ name: path.basename(file), from: path.dirname(file), data: fs.readFileSync(file) });
  else if (/\.(zip|gldf)$/i.test(file) && st.size < 300e6) out.push(...zipEntries(fs.readFileSync(file), path.basename(file)));
}
ipcMain.handle('open-lum', async (_e, opts) => {
  const r = await dialog.showOpenDialog(win, opts?.folder
    ? { title: 'Ordner mit Leuchtendaten wählen', properties: ['openDirectory'] }
    : { title: 'Leuchtendaten laden', filters: [{ name: 'Leuchtendaten (LDT, IES, GLDF, ZPF, ZIP)', extensions: ['ldt', 'ies', 'gldf', 'zpf', 'zip'] }], properties: ['openFile', 'multiSelections'] });
  if (r.canceled || !r.filePaths.length) return null;
  const out = [];
  for (const f of r.filePaths) collect(f, out);
  return out;
});
ipcMain.handle('read-lum-paths', (_e, paths) => { const out = []; for (const f of paths || []) collect(f, out); return out; });

// ---------- watch the Downloads folder: new luminaire files go straight into the library
const WATCH_RE = /\.(ldt|ies|gldf|zpf|zip)$/i;
let watcher = null;
const seen = new Map();
function watchDir() {
  const arg = process.argv.find((a) => a.startsWith('--lp-watch='));
  if (arg) return arg.slice('--lp-watch='.length);
  return TEST ? null : app.getPath('downloads'); // the test mode never touches the real Downloads folder
}
function startWatch() {
  if (watcher) return watchDir();
  const dir = watchDir();
  if (!dir) return null;
  try {
    watcher = fs.watch(dir, (_ev, name) => {
      if (!name || !WATCH_RE.test(name) || /\.(crdownload|part|tmp)$/i.test(name)) return;
      const file = path.join(dir, name);
      clearTimeout(seen.get(file));
      // wait until the browser has finished writing the file
      seen.set(file, setTimeout(() => {
        seen.delete(file);
        let st; try { st = fs.statSync(file); } catch { return; }
        if (!st.isFile() || st.size === 0) return;
        const out = []; collect(file, out);
        if (out.length && win) win.webContents.send('lum-arrived', out);
      }, 1200));
    });
  } catch { watcher = null; }
  return dir;
}
ipcMain.handle('watch-downloads', (_e, on) => {
  if (on) return startWatch();
  if (watcher) { watcher.close(); watcher = null; }
  return null;
});

ipcMain.handle('set-title', (_e, t) => { if (win) win.setTitle(t); });
ipcMain.handle('initial-file', () => projectArg(process.argv));

ipcMain.handle('confirm', async (_e, opts) => {
  const r = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: opts.buttons || ['OK', 'Abbrechen'],
    defaultId: 0,
    cancelId: (opts.buttons || ['OK', 'Abbrechen']).length - 1,
    title: 'Lichtplaner',
    message: opts.message,
    detail: opts.detail || '',
  });
  return r.response;
});
