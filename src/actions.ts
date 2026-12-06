import { store, serialize, deserialize, newProject, dropResults, upd } from './store';
import type { Furniture, Lum, LumType, Project, Room, RoomResult, Underlay, V2, Wall } from './types';
import { bbox, ccw, distToPoly, distToSeg, inside, labelPoint, regionFromWalls, standardObservers, wallAxis } from './geometry';
import { compile } from './photometry';
import { addToLibrary, parseLumFiles, type RawLumFile } from './library';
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
      libLoad(): Promise<string>;
      libSave(json: string): Promise<string>;
      openLum(o: { folder?: boolean }): Promise<{ name: string; from?: string; data: Uint8Array }[] | null>;
      readLumPaths(paths: string[]): Promise<{ name: string; from?: string; data: Uint8Array }[]>;
      pathOf(file: File): string;
      watchDownloads(on: boolean): Promise<string | null>;
      onLumArrived(cb: (files: { name: string; from?: string; data: Uint8Array }[]) => void): void;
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
  return parsePlan(f[0].name, f[0].data);
}
export async function parsePlan(name: string, data: Uint8Array): Promise<{ name: string; data: CadData } | null> {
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
/** adds parsed luminaire files to the project (and to the library) */
async function takeLumFiles(files: RawLumFile[] | null, toProject: boolean) {
  if (!files) return;
  if (!files.length) { status('Keine LDT- oder IES-Dateien gefunden'); return; }
  store.ui({ busy: `Lese ${files.length} Leuchtendatei(en) …` });
  try {
    const { ok, bad } = parseLumFiles(files);
    const added = await addToLibrary(ok, files[0]?.from);
    if (toProject && ok.length) {
      const fresh = ok.map((t) => ({ ...t, id: uid('t') }));
      store.edit((p) => ({ ...p, types: [...p.types, ...fresh], activeTypeId: fresh[0].id }));
      store.ui({ sel: { kind: 'type', id: fresh[0].id } });
    }
    status(`${ok.length} Leuchte(n) gelesen${toProject ? ' und ins Projekt übernommen' : ''}, ${added} neu in der Bibliothek${bad.length ? `. Nicht lesbar: ${bad.slice(0, 3).join('; ')}${bad.length > 3 ? ` und ${bad.length - 3} weitere` : ''}` : ''}`);
  } finally { store.ui({ busy: null }); }
}
export async function importLumFiles() { await takeLumFiles(await window.lp.openLum({}), true); }
export async function importLumToLibrary(folder: boolean) { await takeLumFiles(await window.lp.openLum({ folder }), false); }
export function addFromLibrary(t: LumType) {
  const copy: LumType = { ...t, id: uid('t') };
  delete (copy as Partial<{ added: string; from: string; lmw: number }> & LumType).added;
  store.edit((p) => ({ ...p, types: [...p.types, copy], activeTypeId: copy.id }));
  store.ui({ status: `${t.name} ins Projekt übernommen und zum Setzen gewählt` });
}

/** files dropped onto the window: luminaire data, plans or projects */
export async function handleDrop(files: File[], onPlan: (name: string, data: CadData) => void) {
  const paths = files.map((f) => window.lp.pathOf(f)).filter(Boolean);
  const lum = paths.filter((p) => /\.(ldt|ies|gldf|zpf|zip)$/i.test(p));
  const plan = paths.find((p) => /\.(dwg|dxf)$/i.test(p));
  const proj = paths.find((p) => /\.lpj$/i.test(p));
  if (lum.length) await takeLumFiles(await window.lp.readLumPaths(lum), true);
  if (plan) { const f = await window.lp.readFile(plan); if (f) { const r = await parsePlan(f.name, f.data); if (r) onPlan(r.name, r.data); } }
  if (proj) await openPath(proj);
  if (!lum.length && !plan && !proj) status('Diese Dateien kann der Lichtplaner nicht öffnen (LDT, IES, GLDF, ZPF, ZIP, DWG, DXF, LPJ)');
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

export function createRoom(poly: V2[], height?: number) {
  const p = P(), f = p.floors.find((x) => x.id === U().floorId)!;
  const n = p.rooms.filter((r) => r.floorId === f.id).length + 1;
  const room: Room = {
    id: uid('r'), floorId: f.id, name: `Raum ${n}`, poly: ccw(poly), height: height ?? f.height, workplane: 0.8, border: 0.5,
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
  if (sel?.kind === 'wall') { deleteWall(sel.id); return; }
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
        const furniture = [...p.furniture.filter((f) => f.floorId === r.floorId && inside(r.poly, f.x, f.y)), ...innerWalls(p, r)];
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
export type FurnPreset = { name: string; cat: string; w: number; d: number; z0: number; z1: number; rho: number; task: boolean };
/** furniture presets with common standard sizes (m); tables are thin tops, cabinets solid blocks */
export const FURN: Record<string, FurnPreset> = {
  desk160: { cat: 'Büro', name: 'Schreibtisch 160 × 80', w: 1.6, d: 0.8, z0: 0.72, z1: 0.75, rho: 0.5, task: true },
  desk140: { cat: 'Büro', name: 'Schreibtisch 140 × 70', w: 1.4, d: 0.7, z0: 0.72, z1: 0.75, rho: 0.5, task: true },
  desk180: { cat: 'Büro', name: 'Schreibtisch 180 × 90', w: 1.8, d: 0.9, z0: 0.72, z1: 0.75, rho: 0.5, task: true },
  meet: { cat: 'Büro', name: 'Besprechungstisch 240 × 100', w: 2.4, d: 1.0, z0: 0.72, z1: 0.75, rho: 0.5, task: true },
  conf: { cat: 'Büro', name: 'Konferenztisch 360 × 120', w: 3.6, d: 1.2, z0: 0.72, z1: 0.75, rho: 0.5, task: true },
  roll: { cat: 'Büro', name: 'Rollcontainer', w: 0.43, d: 0.6, z0: 0, z1: 0.6, rho: 0.5, task: false },
  cab: { cat: 'Büro', name: 'Aktenschrank hoch', w: 0.8, d: 0.42, z0: 0, z1: 2.0, rho: 0.6, task: false },
  cabMid: { cat: 'Büro', name: 'Aktenschrank halbhoch', w: 0.8, d: 0.42, z0: 0, z1: 1.1, rho: 0.6, task: false },
  cabLow: { cat: 'Büro', name: 'Sideboard', w: 1.6, d: 0.45, z0: 0, z1: 0.75, rho: 0.6, task: false },
  shelf: { cat: 'Büro', name: 'Regal', w: 0.9, d: 0.35, z0: 0, z1: 2.0, rho: 0.4, task: false },
  wall: { cat: 'Büro', name: 'Stellwand', w: 1.6, d: 0.05, z0: 0, z1: 1.5, rho: 0.5, task: false },
  chair: { cat: 'Büro', name: 'Bürostuhl (Sitzfläche)', w: 0.5, d: 0.5, z0: 0.42, z1: 0.47, rho: 0.2, task: false },
  pupil: { cat: 'Schule', name: 'Schülertisch 130 × 55', w: 1.3, d: 0.55, z0: 0.71, z1: 0.74, rho: 0.5, task: true },
  teacher: { cat: 'Schule', name: 'Lehrerpult', w: 1.4, d: 0.7, z0: 0.72, z1: 0.75, rho: 0.5, task: true },
  board: { cat: 'Schule', name: 'Wandtafel', w: 4.0, d: 0.05, z0: 0.8, z1: 2.0, rho: 0.15, task: false },
  kitchen: { cat: 'Küche und Aufenthalt', name: 'Küchenzeile', w: 3.0, d: 0.6, z0: 0, z1: 0.9, rho: 0.6, task: true },
  upper: { cat: 'Küche und Aufenthalt', name: 'Oberschränke', w: 3.0, d: 0.35, z0: 1.45, z1: 2.15, rho: 0.6, task: false },
  fridge: { cat: 'Küche und Aufenthalt', name: 'Kühlschrank', w: 0.6, d: 0.65, z0: 0, z1: 1.85, rho: 0.7, task: false },
  dining: { cat: 'Küche und Aufenthalt', name: 'Esstisch 180 × 90', w: 1.8, d: 0.9, z0: 0.72, z1: 0.75, rho: 0.4, task: true },
  sofa: { cat: 'Küche und Aufenthalt', name: 'Sofa', w: 2.2, d: 0.9, z0: 0, z1: 0.85, rho: 0.3, task: false },
  work: { cat: 'Werkstatt und Labor', name: 'Werkbank', w: 2.0, d: 0.75, z0: 0, z1: 0.9, rho: 0.4, task: true },
  lab: { cat: 'Werkstatt und Labor', name: 'Labortisch', w: 3.0, d: 0.9, z0: 0, z1: 0.9, rho: 0.6, task: true },
  machine: { cat: 'Werkstatt und Labor', name: 'Maschine', w: 1.2, d: 0.8, z0: 0, z1: 1.5, rho: 0.4, task: false },
  rack: { cat: 'Werkstatt und Labor', name: 'Schwerlastregal', w: 2.7, d: 1.1, z0: 0, z1: 3.0, rho: 0.4, task: false },
  reception: { cat: 'Empfang und Verkauf', name: 'Empfangstheke', w: 2.5, d: 0.8, z0: 0, z1: 1.1, rho: 0.5, task: true },
  counter: { cat: 'Empfang und Verkauf', name: 'Verkaufstheke', w: 2.0, d: 0.6, z0: 0, z1: 0.95, rho: 0.5, task: true },
  gondola: { cat: 'Empfang und Verkauf', name: 'Verkaufsregal (Gondel)', w: 1.33, d: 1.0, z0: 0, z1: 1.6, rho: 0.6, task: false },
  wardrobe: { cat: 'Sonstiges', name: 'Garderobe', w: 1.0, d: 0.4, z0: 0, z1: 1.8, rho: 0.5, task: false },
  bed: { cat: 'Sonstiges', name: 'Bett 200 × 90', w: 0.9, d: 2.0, z0: 0, z1: 0.45, rho: 0.6, task: false },
  block: { cat: 'Sonstiges', name: 'Quader (frei)', w: 1, d: 1, z0: 0, z1: 1, rho: 0.5, task: false },
};
export const furnPreset = (kind: string): FurnPreset => ({ ...(FURN[kind] || FURN.desk160), ...(U().furnOver[kind] || {}) });

const furnRooms = (p: Project, fs: Furniture[]) => [...new Set(fs.map((f) => roomAt(p, f.floorId, f.x, f.y)?.id).filter(Boolean) as string[])];

export function addFurniture(x: number, y: number) {
  const kind = U().furnKind, t = furnPreset(kind), f0 = U().floorId;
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

// ------------- walls
export function addWall(a: V2, b: V2) {
  const u = U(), f = P().floors.find((x) => x.id === u.floorId)!;
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.02) return;
  const [p1, p2] = wallAxis(a, b, u.wallT, u.wallAlign);
  const w: Wall = { id: uid('w'), floorId: f.id, x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1], t: u.wallT, h: u.wallH ?? f.height };
  store.edit((p) => ({ ...p, walls: [...p.walls, w] }));
}
export function updateWall(id: string, patch: Partial<Wall>) {
  store.edit((p) => ({ ...p, walls: p.walls.map((w) => (w.id === id ? { ...w, ...patch } : w)) }));
}
export function deleteWall(id: string) {
  store.edit((p) => ({ ...p, walls: p.walls.filter((w) => w.id !== id) }));
  store.ui({ sel: null, status: 'Wand gelöscht' });
}

/** room from the area enclosed by walls around a clicked point; room height = lowest surrounding wall */
export function fillRoom(x: number, y: number) {
  const p = P(), fid = U().floorId, walls = p.walls.filter((w) => w.floorId === fid);
  if (!walls.length) { status('Zuerst Wände zeichnen, dann in den umschlossenen Bereich klicken'); return; }
  const poly = regionFromWalls(walls, x, y);
  if (!poly) { status('Kein geschlossener Raum: Die Wände müssen den Bereich ringsum schliessen (Türöffnungen vorerst durchzeichnen)'); return; }
  const near = walls.filter((w) => poly.some((q, i) => { const r = poly[(i + 1) % poly.length]; const m = (w.t / 2) + 0.06; return distToSeg((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2, q, r) < m || distToSeg(q[0], q[1], [w.x1, w.y1], [w.x2, w.y2]) < m; }));
  const h = near.length ? Math.min(...near.map((w) => w.h)) : undefined;
  createRoom(poly, h);
}

/** walls standing inside a room (not on its boundary) act as obstacles in the calculation */
export function innerWalls(p: Project, r: Room): Furniture[] {
  return p.walls.filter((w) => w.floorId === r.floorId).flatMap((w) => {
    const mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2, len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    if (len < 0.05 || !inside(r.poly, mx, my) || distToPoly(r.poly, mx, my) < w.t / 2 + 0.03) return [];
    return [{ id: w.id, floorId: w.floorId, kind: 'wall', name: 'Wand', x: mx, y: my, w: len, d: w.t, z0: 0, z1: Math.min(w.h, r.height), rot: Math.atan2(w.y2 - w.y1, w.x2 - w.x1) * 180 / Math.PI, rho: r.rw, task: false }];
  });
}

/** makes the clicked point the origin of the storey: plans, walls, rooms, luminaires and furniture move together */
export function setOrigin(x: number, y: number) {
  const fid = U().floorId;
  store.edit((p) => {
    const ids = p.rooms.filter((r) => r.floorId === fid).map((r) => r.id);
    return dropResults({
      ...p,
      underlays: p.underlays.map((u) => {
        if (u.floorId !== fid) return u;
        const segs = new Float32Array(u.segs.length);
        for (let i = 0; i < segs.length; i += 2) { segs[i] = u.segs[i] - x; segs[i + 1] = u.segs[i + 1] - y; }
        return { ...u, segs };
      }),
      walls: p.walls.map((w) => (w.floorId === fid ? { ...w, x1: w.x1 - x, y1: w.y1 - y, x2: w.x2 - x, y2: w.y2 - y } : w)),
      rooms: p.rooms.map((r) => (r.floorId === fid ? { ...r, poly: r.poly.map(([a, b]) => [a - x, b - y] as V2), observers: r.observers?.map((o) => ({ ...o, x: o.x - x, y: o.y - y })) } : r)),
      lums: p.lums.map((l) => (l.floorId === fid ? { ...l, x: l.x - x, y: l.y - y } : l)),
      furniture: p.furniture.map((f) => (f.floorId === fid ? { ...f, x: f.x - x, y: f.y - y } : f)),
    }, ids);
  });
  store.ui({ tool: 'select', status: 'Nullpunkt gesetzt: dieser Punkt ist jetzt 0 / 0' });
  window.dispatchEvent(new Event('lp-fit'));
}

/**
 * Wall taken over from the CAD plan: the user clicks between the two lines of a drawn wall.
 * The two nearest parallel lines on either side give the faces; the wall gets their distance as thickness,
 * runs along their common length and is joined to neighbouring walls at the corners.
 */
export function wallFromPlan(x: number, y: number): boolean {
  const u0 = U(), fid = u0.floorId, p = P(), floor = p.floors.find((f) => f.id === fid)!;
  const hit = p.walls.find((w) => {
    if (w.floorId !== fid) return false;
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1, dx = x - w.x1, dy = y - w.y1;
    const a = (dx * (w.x2 - w.x1) + dy * (w.y2 - w.y1)) / len, b = Math.abs(-dx * (w.y2 - w.y1) + dy * (w.x2 - w.x1)) / len;
    return a > -0.01 && a < len + 0.01 && b < w.t / 2 + 0.02;
  });
  if (hit) { status('Hier steht schon eine Wand'); return false; }
  type L = { ax: number; ay: number; ux: number; uy: number; len: number; s: number };
  const near: L[] = [];
  for (const u of p.underlays.filter((q) => q.floorId === fid && q.visible)) {
    const hid = new Set(u.hidden.map((h) => u.layers.indexOf(h)));
    for (let i = 0, k = 0; i < u.segs.length; i += 4, k++) {
      if (hid.has(u.layerOf[k])) continue;
      const ax = u.segs[i], ay = u.segs[i + 1], bx = u.segs[i + 2], by = u.segs[i + 3];
      if (Math.min(ax, bx) > x + 0.9 || Math.max(ax, bx) < x - 0.9 || Math.min(ay, by) > y + 0.9 || Math.max(ay, by) < y - 0.9) continue;
      const len = Math.hypot(bx - ax, by - ay); if (len < 0.05) continue;
      const ux = (bx - ax) / len, uy = (by - ay) / len, t = (x - ax) * ux + (y - ay) * uy;
      if (t < -0.05 || t > len + 0.05) continue;
      const s = -(x - ax) * uy + (y - ay) * ux;
      if (Math.abs(s) < 0.8) near.push({ ax, ay, ux, uy, len, s });
    }
  }
  let best: { a: L; b: L; gap: number } | null = null;
  for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
    const a = near[i], b = near[j];
    const cr = a.ux * b.uy - a.uy * b.ux;
    if (Math.abs(cr) > 0.035) continue;
    const dot = a.ux * b.ux + a.uy * b.uy, sb = dot > 0 ? b.s : -b.s;
    if (Math.sign(a.s) === Math.sign(sb) || a.s === 0) continue;
    const gap = Math.abs(a.s) + Math.abs(sb);
    if (gap < 0.04 || gap > 0.8) continue;
    if (!best || gap < best.gap) best = { a, b, gap };
  }
  if (!best) { status('Keine Wand erkannt: zwischen zwei parallele Planlinien klicken (Wanddicke 4 bis 80 cm)'); return false; }
  const { a, b, gap } = best;
  // common length along a
  const proj = (px: number, py: number) => (px - x) * a.ux + (py - y) * a.uy;
  const ia = [proj(a.ax, a.ay), proj(a.ax + a.ux * a.len, a.ay + a.uy * a.len)].sort((m, n) => m - n);
  const ib = [proj(b.ax, b.ay), proj(b.ax + b.ux * b.len, b.ay + b.uy * b.len)].sort((m, n) => m - n);
  const o0 = Math.max(ia[0], ib[0]), o1 = Math.min(ia[1], ib[1]);
  if (o1 - o0 < 0.1) { status('Die beiden Linien überlappen zu wenig'); return false; }
  const nx = -a.uy, ny = a.ux, bs = (a.ux * b.ux + a.uy * b.uy) > 0 ? b.s : -b.s;
  const mid = (a.s + bs) / 2; // signed offset of the axis from the click
  const cx = x - nx * mid, cy = y - ny * mid;
  let p1: V2 = [cx + a.ux * o0, cy + a.uy * o0], p2: V2 = [cx + a.ux * o1, cy + a.uy * o1];
  const t = Math.round(gap * 1000) / 1000;
  // join corners with existing walls
  const others = p.walls.filter((w) => w.floorId === fid);
  const moved = new Map<string, Partial<Wall>>();
  const join = (e: V2): V2 => {
    for (const w of others) {
      const wl = Math.hypot(w.x2 - w.x1, w.y2 - w.y1); if (wl < 1e-6) continue;
      const wx = (w.x2 - w.x1) / wl, wy = (w.y2 - w.y1) / wl;
      const den = a.ux * wy - a.uy * wx; if (Math.abs(den) < 0.3) continue;
      const k = ((w.x1 - e[0]) * wy - (w.y1 - e[1]) * wx) / den;
      const X: V2 = [e[0] + a.ux * k, e[1] + a.uy * k];
      if (Math.hypot(X[0] - e[0], X[1] - e[1]) > Math.max(t, w.t) + 0.06) continue;
      const along = (X[0] - w.x1) * wx + (X[1] - w.y1) * wy;
      if (along < -(t + 0.06) || along > wl + t + 0.06) continue;
      const d1 = Math.hypot(X[0] - w.x1, X[1] - w.y1), d2 = Math.hypot(X[0] - w.x2, X[1] - w.y2), lim = t + w.t + 0.06;
      if (d1 < lim && d1 <= d2) moved.set(w.id, { ...(moved.get(w.id) || {}), x1: X[0], y1: X[1] });
      else if (d2 < lim) moved.set(w.id, { ...(moved.get(w.id) || {}), x2: X[0], y2: X[1] });
      return X;
    }
    return e;
  };
  p1 = join(p1); p2 = join(p2);
  const wall: Wall = { id: uid('w'), floorId: fid, x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1], t, h: u0.wallH ?? floor.height };
  store.edit((q) => ({ ...q, walls: [...q.walls.map((w) => (moved.has(w.id) ? { ...w, ...moved.get(w.id) } : w)), wall] }));
  status(`Wand übernommen: ${(Math.hypot(p2[0] - p1[0], p2[1] - p1[1])).toFixed(2)} m lang, ${Math.round(t * 100)} cm dick${moved.size ? ', Ecke verbunden' : ''}`);
  return true;
}

// ------------- Downloads folder watch
const WATCH_KEY = 'lp-watch-downloads';
export const watchEnabled = () => { try { return localStorage.getItem(WATCH_KEY) !== '0'; } catch { return true; } };
export async function setWatch(on: boolean) {
  try { localStorage.setItem(WATCH_KEY, on ? '1' : '0'); } catch { /* ignore */ }
  const dir = await window.lp?.watchDownloads?.(on);
  store.ui({ watchDir: on ? dir ?? null : null });
  return dir;
}
let watchHooked = false;
export async function initWatch() {
  if (!window.lp?.watchDownloads) return;
  if (!watchHooked) {
    watchHooked = true;
    window.lp.onLumArrived(async (files) => {
      const { ok, bad } = parseLumFiles(files);
      const added = await addToLibrary(ok, files[0]?.from);
      const names = ok.slice(0, 3).map((t) => t.name).join(', ');
      store.ui({ status: added ? `Aus Downloads in die Bibliothek übernommen: ${added} Leuchte(n)${names ? ` (${names}${ok.length > 3 ? ' …' : ''})` : ''}` : ok.length ? 'Download erkannt, diese Leuchten sind schon in der Bibliothek' : `Download nicht lesbar: ${bad[0] ?? ''}` });
    });
  }
  if (watchEnabled()) await setWatch(true);
}
