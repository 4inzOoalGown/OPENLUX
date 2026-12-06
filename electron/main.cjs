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

if (!app.requestSingleInstanceLock()) { app.quit(); }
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
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  Menu.setApplicationMenu(null);
  const devUrl = process.env.LP_DEV_URL;
  win.loadURL(devUrl || 'app://local/index.html');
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
