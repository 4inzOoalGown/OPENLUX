import { store, serialize, deserialize, newProject, dropResults, upd } from './store';
import type { Furniture, Lum, LumType, Project, Room, RoomResult, Underlay, V2 } from './types';
import { bbox, ccw, distToPoly, inside, labelPoint, standardObservers } from './geometry';
import { parseLumFile, compile } from './photometry';
import { decodeText, uid } from './util';
import { runCalc } from './calc/client';
import type { CadData } from './cad/import';

declare global {
  interface Window {
    lp: {
      openFile(o: { title?: string; filters?: { name: string; extensions: string[] }[]; multi?: boolean }): Promise<{ path: string; name: string; data: Uint8Array }[] | null>;
      readFile(p: string): Promise<{ path: string; name: string; data: Uint8Array } | null>;
      saveFile(o: { title?: string; defaultName?: string; filters?: { name: string; extensions: string[] }[]; data: string | Uint8Array; path?: string }): Promise<string | null>;
      printPdf(o: { html: string; defaultName?: string }): Promise<string | null>;
      setTitle(t: string): Promise<void>;
      confirm(o: { message: string; detail?: string; buttons?: string[] }): Promise<number>;
      initialFile(): Promise<string | null>;
      onOpenPath(cb: (p: string) => void): void;
    };
  }
}

const P = () => store.get().project;
const U = () => store.get().ui;
const status = (s: string) => store.ui({ status: s });

export async function askDiscard(): Promise<boolean> {
  if (!U().dirty) return true;
  const r = await window.lp.confirm({ message: 'Ungespeicherte Änderungen verwerfen?', buttons: ['Speichern', 'Verwerfen', 'Abbrechen'] });
  if (r === 0) return !!(await saveProject(false));
  return r === 1;
}

export async function newFile() {
  if (!(await askDiscard())) return;
  store.load(newProject(), null);
  status('Neues Projekt');
}

export async function openProject() {
  if (!(await askDiscard())) return;
  const f = await window.lp.openFile({ title: 'Projekt öffnen', filters: [{ name: 'Lichtplaner-Projekt', extensions: ['lpj'] }] });
  if (!f) return;
  try {
    const p = deserialize(decodeText(f[0].data));
    store.load(p, f[0].path);
    status(`Geöffnet: ${f[0].name}`);
    window.dispatchEvent(new Event('lp-fit'));
  } catch (e) { status('Fehler beim Öffnen: ' + (e as Error).message); }
}

export async function saveProject(as: boolean) {
  const p = P(), path = as ? null : U().filePath;
  const r = await window.lp.saveFile({ title: 'Projekt speichern', defaultName: (p.name || 'Projekt') + '.lpj', filters: [{ name: 'Lichtplaner-Projekt', extensions: ['lpj'] }], data: serialize(p), path: path || undefined });
  if (r) { store.ui({ filePath: r, dirty: false, status: `Gespeichert: ${r}` }); }
  return r;
}

// ------------- CAD
export async function pickPlan(): Promise<{ name: string; data: CadData } | null> {
  const f = await window.lp.openFile({ title: 'Grundriss importieren', filters: [{ name: 'CAD-Pläne', extensions: ['dwg', 'dxf'] }] });
  if (!f) return null;
  const { name, data } = f[0];
  store.ui({ busy: `Lese ${name} …`, progress: 0 });
  try {
    const mod = await import('./cad/import');
    const cad = /\.dwg$/i.test(name) ? await mod.readDWG(data) : mod.readDXF(decodeText(data));
    if (!cad.segs.length) throw new Error('Keine Linien im Modellbereich gefunden');
    return { name, data: cad };
  } catch (e) {
    status(`Import fehlgeschlagen: ${(e as Error).message}`);
    return null;
  } finally { store.ui({ busy: null }); }
}

export function addUnderlay(name: string, cad: CadData, factor: number, hidden: string[], floorId: string, origin: 'keep' | 'zero') {
  const s = new Float32Array(cad.segs.length);
  // robust origin: lower-left of the 2..98 % extents
  let ox = 0, oy = 0;
  if (origin === 'zero') {
    const xs: number[] = [], ys: number[] = [];
    const step = Math.max(1, Math.floor(cad.segs.length / 4 / 20000));
    for (let i = 0; i < cad.segs.length; i += 4 * step) { xs.push(cad.segs[i]); ys.push(cad.segs[i + 1]); }
    xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
    ox = xs[Math.floor(xs.length * 0.02)] || 0; oy = ys[Math.floor(ys.length * 0.02)] || 0;
  }
  for (let i = 0; i < cad.segs.length; i += 2) { s[i] = (cad.segs[i] - ox) * factor; s[i + 1] = (cad.segs[i + 1] - oy) * factor; }
  const u: Underlay = { id: uid('u'), floorId, name, segs: s, layerOf: cad.layerOf, layers: cad.layers, hidden, visible: true, opacity: 0.8 };
  store.edit((p) => ({ ...p, underlays: [...p.underlays, u] }));
  store.ui({ status: `${name}: ${(s.length / 4).toLocaleString('de-CH')} Linien importiert` });
  window.dispatchEvent(new Event('lp-fit'));
}

// ------------- luminaire types
export async function importLumFiles() {
  const f = await window.lp.openFile({ title: 'Leuchtendaten laden', filters: [{ name: 'Lichtverteilung', extensions: ['ldt', 'ies'] }], multi: true });
  if (!f) return;
  const ok: LumType[] = [], bad: string[] = [];
  for (const file of f) {
    try { ok.push(parseLumFile(decodeText(file.data), file.name)); } catch (e) { bad.push(`${file.name}: ${(e as Error).message}`); }
  }
  if (ok.length) {
    store.edit((p) => ({ ...p, types: [...p.types, ...ok], activeTypeId: ok[0].id }));
    store.ui({ sel: { kind: 'type', id: ok[0].id } });
  }
  status(`${ok.length} Leuchte(n) geladen${bad.length ? `, Fehler: ${bad.join('; ')}` : ''}`);
}

export function saveType(t: LumType) {
  store.edit((p) => {
    const exists = p.types.some((x) => x.id === t.id);
    const rooms = p.rooms.filter((r) => p.lums.some((l) => l.typeId === t.id && l.floorId === r.floorId && inside(r.poly, l.x, l.y))).map((r) => r.id);
    return dropResults({ ...p, types: exists ? p.types.map((x) => (x.id === t.id ? t : x)) : [...p.types, t], activeTypeId: t.id }, rooms);
  });
  store.ui({ sel: { kind: 'type', id: t.id } });
}

// ------------- rooms and luminaires
export function roomAt(p: Project, floorId: string, x: number, y: number): Room | null {
  const rs = p.rooms.filter((r) => r.floorId === floorId && inside(r.poly, x, y));
  return rs.length ? rs[rs.length - 1] : null;
}

export function createRoom(poly: V2[]) {
  const p = P(), f = p.floors.find((x) => x.id === U().floorId)!;
  const n = p.rooms.filter((r) => r.floorId === f.id).length + 1;
  const room: Room = {
    id: uid('r'), floorId: f.id, name: `Raum ${n}`, poly: ccw(poly), height: f.height, workplane: 0.8, border: 0.5,
    rc: 0.7, rw: 0.5, rf: 0.2, mf: 0.8, targetEm: 500, targetU0: 0.6, ugrLimit: 19, observers: [],
  };
  store.edit((q) => ({ ...q, rooms: [...q.rooms, room] }));
  store.ui({ sel: { kind: 'room', id: room.id }, tool: 'select', status: `${room.name} erstellt` });
}

const lumRooms = (p: Project, lums: Lum[]) => [...new Set(lums.map((l) => roomAt(p, l.floorId, l.x, l.y)?.id).filter(Boolean) as string[])];

export function placeLum(x: number, y: number) {
  const p = P(), t = p.types.find((q) => q.id === p.activeTypeId);
  if (!t) { status('Zuerst einen Leuchtentyp wählen'); return; }
  const f = p.floors.find((q) => q.id === U().floorId)!;
  const r = roomAt(p, f.id, x, y);
  const l: Lum = { id: uid('l'), floorId: f.id, typeId: t.id, x, y, z: (r?.height ?? f.height) - 0.05, rot: 0 };
  store.edit((q) => dropResults({ ...q, lums: [...q.lums, l] }, r ? [r.id] : []));
  store.ui({ status: `Leuchte gesetzt (${t.name})` });
}

export function updateLums(ids: string[], patch: Partial<Lum> | ((l: Lum) => Partial<Lum>), undoable = true) {
  const fn = (p: Project) => {
    const before = p.lums.filter((l) => ids.includes(l.id));
    const lums = p.lums.map((l) => (ids.includes(l.id) ? { ...l, ...(typeof patch === 'function' ? patch(l) : patch) } : l));
    const after = lums.filter((l) => ids.includes(l.id));
    return dropResults({ ...p, lums }, [...lumRooms(p, before), ...lumRooms({ ...p, lums }, after)]);
  };
  if (undoable) store.edit(fn); else store.set(fn);
}

export function updateRoom(id: string, patch: Partial<Room>) {
  store.edit((p) => dropResults({ ...p, rooms: upd(p.rooms, id, patch) }, [id]));
}

export function deleteSelection() {
  const { sel, multi } = U();
  const ids = multi.length ? multi : sel?.kind === 'lum' ? [sel.id] : [];
  if (ids.length) {
    store.edit((p) => dropResults({ ...p, lums: p.lums.filter((l) => !ids.includes(l.id)) }, lumRooms(p, p.lums.filter((l) => ids.includes(l.id)))));
    store.ui({ sel: null, multi: [], status: `${ids.length} Leuchte(n) gelöscht` });
    return;
  }
  if (sel?.kind === 'furn') { deleteFurniture(sel.id); return; }
  if (sel?.kind === 'room') {
    store.edit((p) => {
      const r = p.rooms.find((x) => x.id === sel.id)!;
      const lums = p.lums.filter((l) => !(l.floorId === r.floorId && inside(r.poly, l.x, l.y)));
      return dropResults({ ...p, rooms: p.rooms.filter((x) => x.id !== sel.id), lums }, [sel.id]);
    });
    store.ui({ sel: null, status: 'Raum gelöscht (mit seinen Leuchten)' });
  } else if (sel?.kind === 'underlay') {
    store.edit((p) => ({ ...p, underlays: p.underlays.filter((u) => u.id !== sel.id) }));
    store.ui({ sel: null, status: 'Plan entfernt' });
  }
}

/** Estimate of the number of luminaires (lumen method) for a first arrangement. */
export function suggestCount(p: Project, r: Room, t: LumType) {
  const b = bbox(r.poly), A = Math.abs(polyA(r.poly)), h = Math.max(0.5, r.height - 0.05 - r.workplane);
  const per = 2 * ((b.x1 - b.x0) + (b.y1 - b.y0));
  const k = A / (h * per / 2);
  const KS = [0.6, 0.8, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5], ET = [0.5, 0.6, 0.68, 0.75, 0.8, 0.87, 0.92, 0.95, 0.99, 1.01];
  let eta = ET[ET.length - 1];
  for (let i = 1; i < KS.length; i++) if (k <= KS[i]) { eta = ET[i - 1] + (ET[i] - ET[i - 1]) * Math.max(0, (k - KS[i - 1]) / (KS[i] - KS[i - 1])); break; }
  if (k < KS[0]) eta = ET[0];
  const flux = compile(t.phot).flux;
  const n = Math.max(1, Math.ceil(r.targetEm * A / (flux * eta * r.mf)));
  const w = b.x1 - b.x0, d = b.y1 - b.y0;
  // the grid covers the bounding box; for L-shaped and other non-rectangular rooms only the inner points are kept
  const fill = Math.min(1, A / Math.max(1e-6, w * d));
  const inner = (nx: number, ny: number) => { let c = 0; for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (inside(r.poly, b.x0 + (i + 0.5) * w / nx, b.y0 + (j + 0.5) * d / ny)) c++; return c; };
  let best = { nx: 1, ny: n, sc: Infinity };
  for (let nx = 1; nx <= 40; nx++) {
    let ny = Math.max(1, Math.ceil(n / fill / nx));
    while (ny < 80 && inner(nx, ny) < n) ny++;
    const sc = inner(nx, ny) * (1 + 1.5 * Math.abs(Math.log((w / nx) / (d / ny))));
    if (sc < best.sc) best = { nx, ny, sc };
  }
  void p;
  return { n, nx: best.nx, ny: best.ny };
}
const polyA = (q: V2[]) => { let s = 0; for (let i = 0, j = q.length - 1; i < q.length; j = i++) s += q[j][0] * q[i][1] - q[i][0] * q[j][1]; return s / 2; };

export function arrangeLums(roomId: string, typeId: string, nx: number, ny: number, z: number, rot: number, replace: boolean) {
  store.edit((p) => {
    const r = p.rooms.find((x) => x.id === roomId)!;
    const b = bbox(r.poly), w = b.x1 - b.x0, d = b.y1 - b.y0;
    const keep = replace ? p.lums.filter((l) => !(l.floorId === r.floorId && inside(r.poly, l.x, l.y))) : p.lums;
    const add: Lum[] = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const x = b.x0 + (i + 0.5) * w / nx, y = b.y0 + (j + 0.5) * d / ny;
      if (inside(r.poly, x, y) && distToPoly(r.poly, x, y) > 0.2) add.push({ id: uid('l'), floorId: r.floorId, typeId, x, y, z, rot });
    }
    return dropResults({ ...p, lums: [...keep, ...add] }, [roomId]);
  });
  status('Leuchten angeordnet');
}

// ------------- calculation
let running = false;
export async function calculate(roomIds: string[], quality: number) {
  if (running) return;
  const p = P();
  const rooms = p.rooms.filter((r) => roomIds.includes(r.id));
  if (!rooms.length) { status('Kein Raum zum Berechnen'); return; }
  running = true;
  const prog = new Map<string, number>();
  const tick = (id: string, f: number) => { prog.set(id, f); const tot = [...prog.values()].reduce((s, x) => s + x, 0) / rooms.length; store.ui({ progress: tot }); };
  store.ui({ busy: `Berechne ${rooms.length} Raum/Räume …`, progress: 0 });
  const conc = Math.max(1, Math.min(rooms.length, (navigator.hardwareConcurrency || 4) - 1));
  const queue = [...rooms];
  const done: RoomResult[] = [];
  const errs: string[] = [];
  const workerFn = async () => {
    while (queue.length) {
      const r = queue.shift()!;
      const lums = p.lums.filter((l) => l.floorId === r.floorId && inside(r.poly, l.x, l.y));
      const types = p.types.filter((t) => lums.some((l) => l.typeId === t.id));
      if (!lums.length) { errs.push(`${r.name}: keine Leuchten`); tick(r.id, 1); continue; }
      try {
        const room = r.observers?.length ? r : { ...r, observers: standardObservers(r.poly) };
        const furniture = p.furniture.filter((f) => f.floorId === r.floorId && inside(r.poly, f.x, f.y));
        const res = await runCalc({ room, furniture, lums: lums.map((l) => ({ x: l.x, y: l.y, z: l.z, rot: l.rot, typeId: l.typeId })), types, quality }, (f) => tick(r.id, f));
        done.push(res);
      } catch (e) { errs.push(`${r.name}: ${(e as Error).message}`); }
      tick(r.id, 1);
    }
  };
  try { await Promise.all(Array.from({ length: conc }, workerFn)); } finally { running = false; }
  store.set((q) => ({ ...q, results: { ...q.results, ...Object.fromEntries(done.map((r) => [r.roomId, r])) } }));
  store.ui({ busy: null, progress: 0, status: `${done.length} Raum/Räume berechnet${errs.length ? '. ' + errs.join('; ') : ''}` });
}

export function roomLabelPoint(r: Room) { return labelPoint(r.poly); }

// ------------- UGR observers
export function addObserver(x: number, y: number) {
  const p = P(), r = roomAt(p, U().floorId, x, y);
  if (!r) { status('Beobachter in einen Raum setzen'); return; }
  const [cx, cy] = labelPoint(r.poly);
  const dir = Math.hypot(cx - x, cy - y) > 0.1 ? Math.atan2(cy - y, cx - x) * 180 / Math.PI : 0;
  store.edit((q) => dropResults({ ...q, rooms: q.rooms.map((x0) => (x0.id === r.id ? { ...x0, observers: [...(x0.observers || []), { x, y, h: 1.2, dir: Math.round(dir) }] } : x0)) }, [r.id]));
  store.ui({ sel: { kind: 'room', id: r.id }, status: 'UGR-Beobachter gesetzt, Blick zur Raummitte' });
}
export function setStandardObservers(roomId: string) {
  store.edit((q) => dropResults({ ...q, rooms: q.rooms.map((r) => (r.id === roomId ? { ...r, observers: standardObservers(r.poly) } : r)) }, [roomId]));
}

// ------------- furniture
export const FURN: Record<string, { name: string; w: number; d: number; z0: number; z1: number; rho: number; task: boolean }> = {
  desk160: { name: 'Schreibtisch 160 × 80', w: 1.6, d: 0.8, z0: 0.72, z1: 0.75, rho: 0.5, task: true },
  desk140: { name: 'Schreibtisch 140 × 70', w: 1.4, d: 0.7, z0: 0.72, z1: 0.75, rho: 0.5, task: true },
  meet: { name: 'Besprechungstisch 240 × 100', w: 2.4, d: 1.0, z0: 0.72, z1: 0.75, rho: 0.5, task: true },
  work: { name: 'Werkbank 200 × 75', w: 2.0, d: 0.75, z0: 0.0, z1: 0.9, rho: 0.4, task: true },
  cab: { name: 'Schrank 80 × 42, 200 hoch', w: 0.8, d: 0.42, z0: 0, z1: 2.0, rho: 0.6, task: false },
  cabLow: { name: 'Sideboard 160 × 45, 75 hoch', w: 1.6, d: 0.45, z0: 0, z1: 0.75, rho: 0.6, task: false },
  shelf: { name: 'Regal 90 × 35, 200 hoch', w: 0.9, d: 0.35, z0: 0, z1: 2.0, rho: 0.4, task: false },
  wall: { name: 'Stellwand 160, 150 hoch', w: 1.6, d: 0.05, z0: 0, z1: 1.5, rho: 0.5, task: false },
  chair: { name: 'Stuhl (Sitzfläche)', w: 0.5, d: 0.5, z0: 0.42, z1: 0.47, rho: 0.3, task: false },
  block: { name: 'Quader 100 × 100 × 100', w: 1, d: 1, z0: 0, z1: 1, rho: 0.5, task: false },
};

const furnRooms = (p: Project, fs: Furniture[]) => [...new Set(fs.map((f) => roomAt(p, f.floorId, f.x, f.y)?.id).filter(Boolean) as string[])];

export function addFurniture(x: number, y: number) {
  const kind = U().furnKind, t = FURN[kind] || FURN.desk160, f0 = U().floorId;
  const f: Furniture = { id: uid('m'), floorId: f0, kind, name: t.name, x, y, w: t.w, d: t.d, z0: t.z0, z1: t.z1, rot: 0, rho: t.rho, task: t.task };
  store.edit((p) => dropResults({ ...p, furniture: [...p.furniture, f] }, furnRooms(p, [f])));
  store.ui({ sel: { kind: 'furn', id: f.id }, status: `${t.name} gesetzt` });
}

export function updateFurniture(ids: string[], patch: Partial<Furniture> | ((f: Furniture) => Partial<Furniture>), undoable = true) {
  const fn = (p: Project) => {
    const before = p.furniture.filter((f) => ids.includes(f.id));
    const furniture = p.furniture.map((f) => (ids.includes(f.id) ? { ...f, ...(typeof patch === 'function' ? patch(f) : patch) } : f));
    const after = furniture.filter((f) => ids.includes(f.id));
    return dropResults({ ...p, furniture }, [...furnRooms(p, before), ...furnRooms(p, after)]);
  };
  if (undoable) store.edit(fn); else store.set(fn);
}

export function deleteFurniture(id: string) {
  store.edit((p) => dropResults({ ...p, furniture: p.furniture.filter((f) => f.id !== id) }, furnRooms(p, p.furniture.filter((f) => f.id === id))));
  store.ui({ sel: null, status: 'Möbel gelöscht' });
}

/** Opens a project file given by path (double-click on a .lpj file). */
export async function openPath(path: string) {
  if (!(await askDiscard())) return;
  const f = await window.lp.readFile(path);
  if (!f) { status(`Datei nicht lesbar: ${path}`); return; }
  try { store.load(deserialize(decodeText(f.data)), f.path); status(`Geöffnet: ${f.name}`); window.dispatchEvent(new Event('lp-fit')); }
  catch (e) { status('Fehler beim Öffnen: ' + (e as Error).message); }
}
