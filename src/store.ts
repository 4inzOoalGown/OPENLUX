import { useSyncExternalStore } from 'react';
import type { Floor, Lum, LumType, Project, Room, RoomResult, Underlay } from './types';
import { b64ToF32, b64ToU16, f32ToB64, u16ToB64, uid } from './util';
import { genericTypes } from './photometry';

export type Tool = 'select' | 'room' | 'rect' | 'lum' | 'obs' | 'furn' | 'wall' | 'wallpick' | 'fill' | 'origin' | 'scale';
export type Sel = { kind: 'room' | 'lum' | 'type' | 'underlay' | 'floor' | 'furn' | 'wall'; id: string } | null;

export interface UIState {
  floorId: string;
  tool: Tool;
  sel: Sel;
  multi: string[];
  view: '2d' | '3d';
  showColors: boolean;
  showValues: boolean;
  filePath: string | null;
  dirty: boolean;
  busy: string | null;
  progress: number;
  status: string;
  furnKind: string;
  wallT: number;
  wallH: number | null;
  wallAlign: 'center' | 'left' | 'right';
  watchDir: string | null;
  furnOver: Record<string, Partial<{ w: number; d: number; z0: number; z1: number; rho: number; task: boolean }>>;
}

export function newProject(): Project {
  const f: Floor = { id: uid('f'), name: 'Erdgeschoss', elevation: 0, height: 2.8 };
  const types = genericTypes();
  return { version: 1, name: 'Neues Projekt', floors: [f], underlays: [], rooms: [], types, lums: [], furniture: [], walls: [], results: {}, activeTypeId: types[0].id };
}

let project: Project = newProject();
let ui: UIState = {
  floorId: project.floors[0].id, tool: 'select', sel: null, multi: [], view: '2d', showColors: true, showValues: true,
  filePath: null, dirty: false, busy: null, progress: 0, status: 'Bereit', furnKind: 'desk160', wallT: 0.15, wallH: null, wallAlign: 'center', watchDir: null, furnOver: {},
};
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const undo: Project[] = [], redo: Project[] = [];
let snap = { project, ui };

export const store = {
  get: () => snap,
  subscribe: (f: () => void) => { subs.add(f); return () => subs.delete(f); },
  /** change the project; records an undo step */
  edit(fn: (p: Project) => Project, opts: { keepResults?: boolean } = {}) {
    undo.push(project); if (undo.length > 60) undo.shift(); redo.length = 0;
    project = fn(project);
    ui = { ...ui, dirty: true };
    snap = { project, ui }; emit();
    void opts;
  },
  /** change without undo (results, transient) */
  set(fn: (p: Project) => Project) { project = fn(project); ui = { ...ui, dirty: true }; snap = { project, ui }; emit(); },
  ui(fn: Partial<UIState> | ((u: UIState) => Partial<UIState>)) {
    const patch = typeof fn === 'function' ? fn(ui) : fn;
    ui = { ...ui, ...patch }; snap = { project, ui }; emit();
  },
  undo() { const p = undo.pop(); if (!p) return; redo.push(project); project = p; fixUi(); snap = { project, ui }; emit(); },
  redo() { const p = redo.pop(); if (!p) return; undo.push(project); project = p; fixUi(); snap = { project, ui }; emit(); },
  load(p: Project, filePath: string | null) {
    project = p; undo.length = 0; redo.length = 0;
    ui = { ...ui, floorId: p.floors[0]?.id, sel: null, multi: [], filePath, dirty: false, tool: 'select' };
    snap = { project, ui }; emit();
  },
};

function fixUi() {
  if (!project.floors.some((f) => f.id === ui.floorId)) ui = { ...ui, floorId: project.floors[0]?.id };
  if (ui.sel && !exists(ui.sel)) ui = { ...ui, sel: null };
  ui = { ...ui, multi: ui.multi.filter((id) => project.lums.some((l) => l.id === id)), dirty: true };
}
function exists(s: NonNullable<Sel>) {
  const list: { id: string }[] = s.kind === 'room' ? project.rooms : s.kind === 'lum' ? project.lums : s.kind === 'furn' ? project.furniture : s.kind === 'wall' ? project.walls : s.kind === 'type' ? project.types : s.kind === 'underlay' ? project.underlays : project.floors;
  return list.some((x) => x.id === s.id);
}

export function useStore() { return useSyncExternalStore(store.subscribe, store.get); }

// ---------- helpers on the project
export const upd = <T extends { id: string }>(arr: T[], id: string, patch: Partial<T>) => arr.map((x) => (x.id === id ? { ...x, ...patch } : x));

export function dropResults(p: Project, roomIds: string[]): Project {
  if (!roomIds.length) return p;
  const r = { ...p.results };
  roomIds.forEach((id) => delete r[id]);
  return { ...p, results: r };
}

// ---------- serialisation
type UnderlayFile = Omit<Underlay, 'segs' | 'layerOf'> & { segs: string; layerOf: string };
export function serialize(p: Project): string {
  const out = {
    ...p,
    underlays: p.underlays.map((u): UnderlayFile => ({ ...u, segs: f32ToB64(u.segs), layerOf: u16ToB64(u.layerOf) })),
    results: Object.fromEntries(Object.entries(p.results).map(([k, r]) => [k, { ...r, patchOut: undefined }])),
    app: 'Lichtplaner', saved: new Date().toISOString(),
  };
  return JSON.stringify(out);
}
export function deserialize(txt: string): Project {
  const o = JSON.parse(txt);
  if (!o || o.version !== 1 || !Array.isArray(o.floors)) throw new Error('Keine Lichtplaner-Projektdatei');
  const p: Project = {
    version: 1, name: o.name || 'Projekt', floors: o.floors, rooms: o.rooms || [], types: o.types || [], lums: o.lums || [], furniture: o.furniture || [], walls: o.walls || [],
    results: o.results || {}, activeTypeId: o.activeTypeId ?? null,
    underlays: (o.underlays || []).map((u: UnderlayFile) => ({ ...u, segs: b64ToF32(u.segs), layerOf: b64ToU16(u.layerOf) })),
  };
  if (!p.floors.length) p.floors.push({ id: uid('f'), name: 'Erdgeschoss', elevation: 0, height: 2.8 });
  return p;
}

export const roomOfFloor = (p: Project, fid: string) => p.rooms.filter((r) => r.floorId === fid);
export const lumsOfFloor = (p: Project, fid: string) => p.lums.filter((l) => l.floorId === fid);
export const typeById = (p: Project, id: string | null) => p.types.find((t) => t.id === id) || null;
export type { Room, Lum, LumType, RoomResult };
