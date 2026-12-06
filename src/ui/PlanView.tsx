import { useEffect, useRef, useState } from 'react';
import { store, useStore } from '../store';
import type { Project, Room, Underlay, V2 } from '../types';
import { bbox, inside, labelPoint, distToSeg } from '../geometry';
import { wallFromPlan, addFurniture, addObserver, addWall, createRoom, fillRoom, placeLum, roomAt, setOrigin, updateFurniture, updateLums, deleteSelection } from '../actions';
import { wallAxis, wallEndExt } from '../geometry';
import { SegIndex, findSnap, parseDim } from './snap';
import { falseColor, fmt } from '../util';

type View = { s: number; ox: number; oy: number };

const pathCache = new Map<string, Path2D>();
function underlayPath(u: Underlay): Path2D {
  const key = u.id + '|' + u.hidden.join('|');
  let p = pathCache.get(key);
  if (p) return p;
  p = new Path2D();
  const hid = new Set(u.hidden.map((h) => u.layers.indexOf(h)));
  for (let i = 0, k = 0; i < u.segs.length; i += 4, k++) {
    if (hid.has(u.layerOf[k])) continue;
    p.moveTo(u.segs[i], u.segs[i + 1]); p.lineTo(u.segs[i + 2], u.segs[i + 3]);
  }
  pathCache.set(key, p);
  return p;
}

const imgCache = new WeakMap<object, HTMLCanvasElement>();
function resultImage(r: Project['results'][string], scaleMax: number): HTMLCanvasElement {
  const key = r.disp as object;
  let c = imgCache.get(key);
  if (c && (c as any)._sm === scaleMax) return c;
  c = document.createElement('canvas'); c.width = r.disp.cols; c.height = r.disp.rows;
  const g = c.getContext('2d')!, im = g.createImageData(c.width, c.height);
  for (let j = 0; j < r.disp.rows; j++) for (let i = 0; i < r.disp.cols; i++) {
    const v = r.disp.vals[j * r.disp.cols + i], o = (j * r.disp.cols + i) * 4;
    if (v == null) { im.data[o + 3] = 0; continue; }
    const [R, G, B] = falseColor(v / scaleMax);
    im.data[o] = R; im.data[o + 1] = G; im.data[o + 2] = B; im.data[o + 3] = 235;
  }
  g.putImageData(im, 0, 0);
  (c as any)._sm = scaleMax;
  imgCache.set(key, c);
  return c;
}

export function scaleMaxOf(p: Project, floorId: string) {
  let m = 0;
  p.rooms.filter((r) => r.floorId === floorId).forEach((r) => { const res = p.results[r.id]; if (res) m = Math.max(m, res.Emax, r.targetEm * 1.4); });
  return m || 1000;
}

export default function PlanView({ onScale }: { onScale: (a: V2, b: V2) => void }) {
  const { project: p, ui } = useStore();
  const cv = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<View>({ s: 40, ox: 80, oy: 600 });
  const [draft, setDraft] = useState<V2[]>([]);
  const [hover, setHover] = useState<{ w: V2; snap: boolean; kind?: string | null } | null>(null);
  const drag = useRef<null | { kind: 'pan' | 'lum' | 'furn' | 'vertex' | 'rect'; sx: number; sy: number; v0: View; w0: V2; ids?: string[]; orig?: Map<string, V2>; room?: string; vi?: number; moved?: boolean }>(null);
  const viewRef = useRef(view); viewRef.current = view;
  const bgRef = useRef<{ key: string; cv: HTMLCanvasElement } | null>(null);

  const floorId = ui.floorId;
  const unders = p.underlays.filter((u) => u.floorId === floorId && u.visible);
  const rooms = p.rooms.filter((r) => r.floorId === floorId);
  const lums = p.lums.filter((l) => l.floorId === floorId);
  const furn = p.furniture.filter((f) => f.floorId === floorId);
  const walls = p.walls.filter((w) => w.floorId === floorId);

  // snap index: plan lines, wall faces and axes, room edges
  const snapRef = useRef<{ key: string; idx: SegIndex } | null>(null);
  const snapKey = unders.map((u) => u.id + u.hidden.length + u.segs[0]).join() + '|' + rooms.map((r) => r.id + r.poly.length + r.poly[0]?.[0]).join() + '|' + walls.map((w) => w.id + w.x1 + w.y2 + w.t).join();
  if (!snapRef.current || snapRef.current.key !== snapKey) {
    const sg: number[] = [];
    for (const u of unders) {
      const hid = new Set(u.hidden.map((h) => u.layers.indexOf(h)));
      for (let i = 0, k = 0; i < u.segs.length; i += 4, k++) if (!hid.has(u.layerOf[k])) sg.push(u.segs[i], u.segs[i + 1], u.segs[i + 2], u.segs[i + 3]);
    }
    rooms.forEach((r) => r.poly.forEach((a, i) => { const b = r.poly[(i + 1) % r.poly.length]; sg.push(a[0], a[1], b[0], b[1]); }));
    walls.forEach((w) => {
      const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1, nx = -(w.y2 - w.y1) / len * w.t / 2, ny = (w.x2 - w.x1) / len * w.t / 2;
      sg.push(w.x1, w.y1, w.x2, w.y2, w.x1 + nx, w.y1 + ny, w.x2 + nx, w.y2 + ny, w.x1 - nx, w.y1 - ny, w.x2 - nx, w.y2 - ny, w.x1 + nx, w.y1 + ny, w.x1 - nx, w.y1 - ny, w.x2 + nx, w.y2 + ny, w.x2 - nx, w.y2 - ny);
    });
    snapRef.current = { key: snapKey, idx: new SegIndex(sg) };
  }
  const [dim, setDim] = useState<string | null>(null);

  const toW = (sx: number, sy: number, v = viewRef.current): V2 => [(sx - v.ox) / v.s, (v.oy - sy) / v.s];
  const toS = (x: number, y: number, v = viewRef.current): V2 => [x * v.s + v.ox, v.oy - y * v.s];

  const fit = () => {
    const el = cv.current; if (!el) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const u of unders) {
      const xs: number[] = [], ys: number[] = [];
      const step = Math.max(1, Math.floor(u.segs.length / 4 / 20000));
      for (let i = 0; i < u.segs.length; i += 4 * step) { xs.push(u.segs[i]); ys.push(u.segs[i + 1]); }
      xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
      x0 = Math.min(x0, xs[Math.floor(xs.length * 0.01)]); x1 = Math.max(x1, xs[Math.floor(xs.length * 0.99)]);
      y0 = Math.min(y0, ys[Math.floor(ys.length * 0.01)]); y1 = Math.max(y1, ys[Math.floor(ys.length * 0.99)]);
    }
    rooms.forEach((r) => { const b = bbox(r.poly); x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); });
    if (!Number.isFinite(x0)) { x0 = 0; y0 = 0; x1 = 12; y1 = 8; }
    const W = el.clientWidth, H = el.clientHeight, m = 40;
    const s = Math.min((W - 2 * m) / Math.max(1e-3, x1 - x0), (H - 2 * m) / Math.max(1e-3, y1 - y0));
    setView({ s, ox: (W - (x1 - x0) * s) / 2 - x0 * s, oy: H - ((H - (y1 - y0) * s) / 2 - y0 * s) });
  };
  useEffect(() => { const f = () => fit(); window.addEventListener('lp-fit', f); return () => window.removeEventListener('lp-fit', f); });
  useEffect(() => { fit(); }, [floorId]); // eslint-disable-line

  // ---------- drawing
  useEffect(() => {
    const el = cv.current; if (!el) return;
    const dpr = window.devicePixelRatio || 1, W = el.clientWidth, H = el.clientHeight;
    if (el.width !== Math.round(W * dpr) || el.height !== Math.round(H * dpr)) { el.width = Math.round(W * dpr); el.height = Math.round(H * dpr); }
    const g = el.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const v = view;
    const W2 = (fn: () => void) => { g.save(); g.setTransform(dpr * v.s, 0, 0, -dpr * v.s, dpr * v.ox, dpr * v.oy); fn(); g.restore(); };
    // background (grid + CAD underlays) is cached: large plans are only redrawn when the view or the plan changes
    const bgKey = [W, H, dpr, v.s, v.ox, v.oy, ...unders.map((u) => u.id + u.hidden.join('|') + u.opacity + u.segs.length + u.segs[0])].join(';');
    if (!bgRef.current || bgRef.current.key !== bgKey) {
      const bc = bgRef.current?.cv ?? document.createElement('canvas');
      bc.width = el.width; bc.height = el.height;
      const b = bc.getContext('2d')!;
      b.setTransform(dpr, 0, 0, dpr, 0, 0);
      b.fillStyle = '#fbfbf9'; b.fillRect(0, 0, W, H);
      const step = [0.5, 1, 2, 5, 10, 20, 50].find((s) => s * v.s > 40) || 100;
      const [gx0, gy1] = toW(0, 0, v), [gx1, gy0] = toW(W, H, v);
      b.strokeStyle = '#ecece8'; b.lineWidth = 1; b.beginPath();
      for (let x = Math.floor(gx0 / step) * step; x <= gx1; x += step) { const sx = x * v.s + v.ox; b.moveTo(sx, 0); b.lineTo(sx, H); }
      for (let y = Math.floor(gy0 / step) * step; y <= gy1; y += step) { const sy = v.oy - y * v.s; b.moveTo(0, sy); b.lineTo(W, sy); }
      b.stroke();
      for (const u of unders) { b.save(); b.setTransform(dpr * v.s, 0, 0, -dpr * v.s, dpr * v.ox, dpr * v.oy); b.strokeStyle = `rgba(70,74,80,${u.opacity})`; b.lineWidth = 1 / v.s; b.stroke(underlayPath(u)); b.restore(); }
      bgRef.current = { key: bgKey, cv: bc };
    }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(bgRef.current.cv, 0, 0); g.restore();
    // origin marker
    { const [ox, oy] = toS(0, 0, v); g.strokeStyle = '#c01628'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + 26, oy); g.moveTo(ox, oy); g.lineTo(ox, oy - 26); g.stroke(); g.fillStyle = '#c01628'; g.font = '11px Segoe UI'; g.textAlign = 'left'; g.fillText('0/0', ox + 4, oy + 13); }
    // rooms
    const sm = scaleMaxOf(p, floorId);
    for (const r of rooms) {
      const res = p.results[r.id];
      W2(() => {
        g.beginPath(); r.poly.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
        if (res && ui.showColors) {
          g.save(); g.clip();
          g.imageSmoothingEnabled = true;
          g.drawImage(resultImage(res, sm), res.disp.x0, res.disp.y0, res.disp.cols * res.disp.dx, res.disp.rows * res.disp.dx);
          g.restore();
        } else { g.fillStyle = 'rgba(138,74,29,0.07)'; g.fill(); }
        const selR = ui.sel?.kind === 'room' && ui.sel.id === r.id;
        g.strokeStyle = selR ? '#1b5ac2' : '#8a4a1d'; g.lineWidth = (selR ? 3 : 2) / v.s; g.stroke();
      });
      if (res && ui.showValues && ui.showColors) {
        const sp = Math.min(...[res.grid.xs[1] - res.grid.xs[0], res.grid.ys[1] - res.grid.ys[0]].filter((x) => x > 0), 99) * v.s;
        const st = sp >= 30 ? 1 : sp >= 15 ? 2 : sp >= 8 ? 4 : 0;
        if (st) {
          g.font = '11px Segoe UI, sans-serif'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.85)'; g.fillStyle = '#15171a';
          for (let j = 0; j < res.grid.ys.length; j += st) for (let i = 0; i < res.grid.xs.length; i += st) {
            const val = res.grid.vals[j * res.grid.xs.length + i]; if (val == null) continue;
            const [sx, sy] = toS(res.grid.xs[i], res.grid.ys[j], v);
            g.strokeText(fmt(val), sx, sy + 4); g.fillText(fmt(val), sx, sy + 4);
          }
        }
      }
    }
    // walls
    for (const w of walls) {
      const sel = ui.sel?.kind === 'wall' && ui.sel.id === w.id;
      const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1, nx = -(w.y2 - w.y1) / len * w.t / 2, ny = (w.x2 - w.x1) / len * w.t / 2;
      const [e1, e2] = wallEndExt(w, walls), ux = (w.x2 - w.x1) / len, uy = (w.y2 - w.y1) / len;
      const ax = w.x1 - ux * e1, ay = w.y1 - uy * e1, bx = w.x2 + ux * e2, by = w.y2 + uy * e2;
      W2(() => {
        g.beginPath(); g.moveTo(ax + nx, ay + ny); g.lineTo(bx + nx, by + ny); g.lineTo(bx - nx, by - ny); g.lineTo(ax - nx, ay - ny); g.closePath();
        g.fillStyle = sel ? 'rgba(27,90,194,0.55)' : 'rgba(55,58,64,0.78)'; g.fill();
        g.strokeStyle = sel ? '#1b5ac2' : '#15171a'; g.lineWidth = 1 / v.s; g.stroke();
      });
    }
    // furniture
    const taskById = new Map<string, { Em: number; U0: number; pts: [number, number, number][] }>();
    rooms.forEach((r) => p.results[r.id]?.tasks?.forEach((t) => taskById.set(t.id, t)));
    for (const f of furn) {
      const sel = ui.sel?.kind === 'furn' && ui.sel.id === f.id, tr = taskById.get(f.id);
      W2(() => {
        g.translate(f.x, f.y); g.rotate(f.rot * Math.PI / 180);
        g.fillStyle = f.z1 > 1.2 ? 'rgba(120,104,84,0.55)' : 'rgba(176,156,128,0.45)';
        g.strokeStyle = sel ? '#1b5ac2' : '#5c4d3a'; g.lineWidth = (sel ? 3 : 1.2) / v.s;
        g.beginPath(); g.rect(-f.w / 2, -f.d / 2, f.w, f.d); g.fill(); g.stroke();
        if (f.task) { g.setLineDash([4 / v.s, 3 / v.s]); g.strokeStyle = '#5c4d3a'; g.lineWidth = 1 / v.s; g.strokeRect(-f.w / 2 + 0.05, -f.d / 2 + 0.05, f.w - 0.1, f.d - 0.1); g.setLineDash([]); }
      });
      if (tr && ui.showValues && f.w * v.s > 50) {
        const [sx, sy] = toS(f.x, f.y, v), t = `Ē ${fmt(tr.Em)} lx`;
        g.font = '600 11px Segoe UI, sans-serif'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.9)'; g.strokeText(t, sx, sy + 4); g.fillStyle = '#15171a'; g.fillText(t, sx, sy + 4);
      }
    }
    // luminaires
    const multi = new Set(ui.multi);
    for (const l of lums) {
      const t = p.types.find((x) => x.id === l.typeId);
      const L = Math.max(t?.L || 0.2, 0.12), Wd = Math.max(t?.W || 0.2, 0.12), round = t && t.L <= 0.3 && Math.abs(t.L - t.W) < 0.01;
      const sel = (ui.sel?.kind === 'lum' && ui.sel.id === l.id) || multi.has(l.id);
      W2(() => {
        g.translate(l.x, l.y); g.rotate(l.rot * Math.PI / 180);
        g.fillStyle = '#fffdf0'; g.strokeStyle = sel ? '#1b5ac2' : '#15171a'; g.lineWidth = (sel ? 3 : 1.4) / v.s;
        g.beginPath();
        if (round) g.arc(0, 0, L / 2, 0, Math.PI * 2); else g.rect(-L / 2, -Wd / 2, L, Wd);
        g.fill(); g.stroke();
        g.beginPath(); g.moveTo(0, 0); g.lineTo(L / 2, 0); g.lineWidth = 1 / v.s; g.stroke();
      });
    }
    // UGR observers (computed values if available)
    for (const r of rooms) {
      const res = p.results[r.id];
      const obs = res?.ugr?.length ? res.ugr : (r.observers || []).map((o) => ({ ...o, ugr: undefined as number | null | undefined }));
      for (const o of obs) {
        const [sx, sy] = toS(o.x, o.y, v), a = -o.dir * Math.PI / 180;
        const lim = r.ugrLimit ?? 19, bad = o.ugr != null && o.ugr > lim;
        g.strokeStyle = bad ? '#c01628' : '#1b5ac2'; g.fillStyle = '#fff'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + Math.cos(a) * 22, sy + Math.sin(a) * 22); g.stroke();
        g.beginPath(); g.moveTo(sx + Math.cos(a) * 22, sy + Math.sin(a) * 22); g.lineTo(sx + Math.cos(a + 2.6) * 7 + Math.cos(a) * 22, sy + Math.sin(a + 2.6) * 7 + Math.sin(a) * 22); g.moveTo(sx + Math.cos(a) * 22, sy + Math.sin(a) * 22); g.lineTo(sx + Math.cos(a - 2.6) * 7 + Math.cos(a) * 22, sy + Math.sin(a - 2.6) * 7 + Math.sin(a) * 22); g.stroke();
        g.beginPath(); g.arc(sx, sy, 6, 0, Math.PI * 2); g.fill(); g.stroke();
        g.beginPath(); g.arc(sx, sy, 2.2, 0, Math.PI * 2); g.fillStyle = g.strokeStyle; g.fill();
        if (o.ugr !== undefined) {
          const t = o.ugr == null ? 'UGR < 10' : `UGR ${fmt(o.ugr, 1)}`;
          g.font = '600 12px Segoe UI, sans-serif'; g.textAlign = 'left'; g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,.9)'; g.strokeText(t, sx + 9, sy - 9);
          g.fillStyle = bad ? '#c01628' : '#15171a'; g.fillText(t, sx + 9, sy - 9);
        }
      }
    }
    // room labels
    g.textAlign = 'center';
    for (const r of rooms) {
      const [lx, ly] = labelPoint(r.poly), [sx, sy] = toS(lx, ly, v), res = p.results[r.id];
      if (v.s * Math.sqrt(Math.abs(areaOf(r.poly))) < 60) continue;
      const t1 = r.name, t2 = res ? `Ēm ${fmt(res.Em)} lx · U0 ${fmt(res.U0, 2)}` : `${fmt(Math.abs(areaOf(r.poly)), 1)} m²`;
      g.font = '600 13px Segoe UI, sans-serif'; g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,.9)'; g.fillStyle = '#15171a';
      g.strokeText(t1, sx, sy - 6); g.fillText(t1, sx, sy - 6);
      g.font = '12px Segoe UI, sans-serif'; g.strokeText(t2, sx, sy + 10); g.fillText(t2, sx, sy + 10);
    }
    // vertex handles of selected room
    if (ui.sel?.kind === 'room') {
      const r = rooms.find((x) => x.id === ui.sel!.id);
      r?.poly.forEach(([x, y]) => { const [sx, sy] = toS(x, y, v); g.fillStyle = '#fff'; g.strokeStyle = '#1b5ac2'; g.lineWidth = 1.5; g.fillRect(sx - 4, sy - 4, 8, 8); g.strokeRect(sx - 4, sy - 4, 8, 8); });
    }
    // draft
    if (ui.tool === 'wall' && draft.length && hover) {
      const [a, b] = wallAxis(draft[0], hover.w, ui.wallT, ui.wallAlign);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / len * ui.wallT / 2, ny = (b[0] - a[0]) / len * ui.wallT / 2;
      W2(() => { g.beginPath(); g.moveTo(a[0] + nx, a[1] + ny); g.lineTo(b[0] + nx, b[1] + ny); g.lineTo(b[0] - nx, b[1] - ny); g.lineTo(a[0] - nx, a[1] - ny); g.closePath(); g.fillStyle = 'rgba(27,90,194,0.35)'; g.fill(); });
      const [mx, my] = toS((draft[0][0] + hover.w[0]) / 2, (draft[0][1] + hover.w[1]) / 2, v);
      g.font = '12px Segoe UI'; g.fillStyle = '#1b5ac2'; g.textAlign = 'center'; g.fillText(`${fmt(Math.hypot(hover.w[0] - draft[0][0], hover.w[1] - draft[0][1]), 2)} m`, mx, my - 10);
    } else if (draft.length) {
      const pts = [...draft]; if (hover) pts.push(hover.w);
      let poly = pts;
      if (ui.tool === 'rect' && draft.length && hover) { const a = draft[0], b = hover.w; poly = [a, [b[0], a[1]], b, [a[0], b[1]]]; }
      g.strokeStyle = '#1b5ac2'; g.lineWidth = 2; g.setLineDash([6, 4]); g.beginPath();
      poly.forEach(([x, y], i) => { const [sx, sy] = toS(x, y, v); if (i) g.lineTo(sx, sy); else g.moveTo(sx, sy); });
      if (ui.tool === 'rect') g.closePath();
      g.stroke(); g.setLineDash([]);
      poly.forEach(([x, y]) => { const [sx, sy] = toS(x, y, v); g.fillStyle = '#1b5ac2'; g.fillRect(sx - 3, sy - 3, 6, 6); });
      if (ui.tool === 'rect' && poly.length === 4) {
        const [mx, my] = toS((poly[0][0] + poly[2][0]) / 2, (poly[0][1] + poly[2][1]) / 2, v);
        g.font = '600 12px Segoe UI'; g.fillStyle = '#1b5ac2'; g.textAlign = 'center'; g.fillText(`${fmt(Math.abs(poly[2][0] - poly[0][0]), 2)} × ${fmt(Math.abs(poly[2][1] - poly[0][1]), 2)} m`, mx, my);
      } else if (poly.length >= 2) {
        const a = poly[poly.length - 2], b = poly[poly.length - 1], [mx, my] = toS((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, v);
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
        g.font = '12px Segoe UI'; g.fillStyle = '#1b5ac2'; g.fillText(`${fmt(d, 2)} m`, mx, my - 8);
      }
    }
    if (hover) {
      const [sx, sy] = toS(hover.w[0], hover.w[1], v);
      if (hover.kind) {
        g.strokeStyle = '#c01628'; g.lineWidth = 2;
        const k = hover.kind;
        g.beginPath();
        if (k === 'Endpunkt') g.rect(sx - 6, sy - 6, 12, 12);
        else if (k === 'Mitte') { g.moveTo(sx, sy - 7); g.lineTo(sx + 7, sy + 5); g.lineTo(sx - 7, sy + 5); g.closePath(); }
        else if (k === 'Schnittpunkt') { g.moveTo(sx - 6, sy - 6); g.lineTo(sx + 6, sy + 6); g.moveTo(sx + 6, sy - 6); g.lineTo(sx - 6, sy + 6); }
        else if (k === 'Lot') { g.moveTo(sx - 7, sy + 6); g.lineTo(sx + 7, sy + 6); g.moveTo(sx, sy + 6); g.lineTo(sx, sy - 7); }
        else if (k === 'Auf Linie') { g.arc(sx, sy, 6, 0, Math.PI * 2); }
        else { g.moveTo(sx - 5, sy); g.lineTo(sx + 5, sy); g.moveTo(sx, sy - 5); g.lineTo(sx, sy + 5); }
        g.stroke();
        g.font = '600 11px Segoe UI'; g.textAlign = 'left'; g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.9)'; g.strokeText(k, sx + 10, sy + 16); g.fillStyle = '#c01628'; g.fillText(k, sx + 10, sy + 16);
      }
      if (ui.tool !== 'select') { g.strokeStyle = 'rgba(27,90,194,.45)'; g.lineWidth = 1; g.beginPath(); g.moveTo(sx, 0); g.lineTo(sx, H); g.moveTo(0, sy); g.lineTo(W, sy); g.stroke(); }
    }
    // scale bar
    const sb = [0.5, 1, 2, 5, 10, 20, 50, 100].find((s) => s * v.s > 80) || 200;
    g.fillStyle = '#15171a'; g.fillRect(16, H - 22, sb * v.s, 4); g.font = '12px Segoe UI'; g.textAlign = 'left'; g.fillText(`${sb} m`, 16, H - 28);
  });

  // ---------- events
  const lastPoint = (): V2 | null => draft[draft.length - 1] || null;
  const pick = (sx: number, sy: number, raw: V2, shift: boolean): { w: V2; snap: boolean; kind: string | null } => {
    const tol = 10 / viewRef.current.s;
    const h = findSnap(snapRef.current?.idx ?? null, raw[0], raw[1], tol, ui.tool === 'select' ? null : lastPoint(), shift);
    void sx; void sy;
    return { w: h.w, snap: !!h.kind && h.kind !== 'Winkel', kind: h.kind ? (h.kind === 'Winkel' ? `${h.ang}°` : h.kind) : null };
  };

  /** a point given by click or by typed dimensions, for the drawing tools */
  const applyPoint = (w: V2, dbl = false) => {
    const tool = ui.tool;
    if (tool === 'scale') { const nd = [...draft, w]; if (nd.length === 2) { setDraft([]); onScale(nd[0], nd[1]); } else setDraft(nd); return; }
    if (tool === 'room') {
      if (draft.length >= 3 && (dbl || Math.hypot(draft[0][0] - w[0], draft[0][1] - w[1]) < 1e-3)) { createRoom(draft); setDraft([]); return; }
      setDraft([...draft, w]); return;
    }
    if (tool === 'rect') {
      if (!draft.length) { setDraft([w]); return; }
      const a = draft[0];
      if (Math.abs(w[0] - a[0]) > 0.05 && Math.abs(w[1] - a[1]) > 0.05) createRoom([a, [w[0], a[1]], w, [a[0], w[1]]]);
      setDraft([]); setHover(null); return;
    }
    if (tool === 'wall') {
      if (dbl) { setDraft([]); return; }
      const last = draft[draft.length - 1];
      if (last) addWall(last, w);
      setDraft([w]); return;
    }
  };

  /** typed dimensions: length (and angle), rectangle size or coordinates */
  const applyDim = (text: string) => {
    const d = parseDim(text), last = lastPoint();
    if (!d) { store.ui({ status: 'Eingabe nicht verstanden. Beispiele: 3.25   3.25<90   6x4   2;3' }); return; }
    if (d.x != null && d.y != null) { applyPoint(last && ui.tool !== 'rect' && text.trim().startsWith('@') ? [last[0] + d.x, last[1] + d.y] : [d.x, d.y]); return; }
    if (!last) { store.ui({ status: 'Zuerst den Anfangspunkt anklicken oder Koordinaten eingeben, z. B. 0;0' }); return; }
    if (ui.tool === 'rect') {
      const sx2 = hover && hover.w[0] < last[0] ? -1 : 1, sy2 = hover && hover.w[1] < last[1] ? -1 : 1;
      const wd = d.w ?? d.len ?? 0, ht = d.h ?? d.len ?? 0;
      if (wd > 0 && ht > 0) applyPoint([last[0] + sx2 * wd, last[1] + sy2 * ht]);
      return;
    }
    if (d.len == null) { store.ui({ status: 'Länge eingeben, z. B. 3.25 oder 3.25<90' }); return; }
    let ang = d.ang;
    if (ang == null) {
      const tw = hover?.w ?? [last[0] + 1, last[1]];
      ang = Math.atan2(tw[1] - last[1], tw[0] - last[0]) * 180 / Math.PI;
    }
    const r = ang * Math.PI / 180;
    applyPoint([Math.round((last[0] + Math.cos(r) * d.len) * 1000) / 1000, Math.round((last[1] + Math.sin(r) * d.len) * 1000) / 1000]);
  };

  const hitLum = (w: V2) => {
    for (let i = lums.length - 1; i >= 0; i--) {
      const l = lums[i], t = p.types.find((x) => x.id === l.typeId);
      const L = Math.max(t?.L || 0.2, 0.2) / 2 + 6 / view.s, Wd = Math.max(t?.W || 0.2, 0.2) / 2 + 6 / view.s;
      const c = Math.cos(-l.rot * Math.PI / 180), s = Math.sin(-l.rot * Math.PI / 180), dx = w[0] - l.x, dy = w[1] - l.y;
      const u = dx * c - dy * s, vv = dx * s + dy * c;
      if (Math.abs(u) <= L && Math.abs(vv) <= Wd) return l;
    }
    return null;
  };

  const hitFurn = (w: V2) => {
    for (let i = furn.length - 1; i >= 0; i--) {
      const f = furn[i], c = Math.cos(-f.rot * Math.PI / 180), s = Math.sin(-f.rot * Math.PI / 180), dx = w[0] - f.x, dy = w[1] - f.y;
      const u = dx * c - dy * s, vv = dx * s + dy * c, m = 4 / view.s;
      if (Math.abs(u) <= f.w / 2 + m && Math.abs(vv) <= f.d / 2 + m) return f;
    }
    return null;
  };

  const onDown = (e: React.MouseEvent) => {
    const el = cv.current!; const r = el.getBoundingClientRect(); const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const raw = toW(sx, sy);
    el.focus();
    if (e.button === 1 || e.button === 2) { drag.current = { kind: 'pan', sx, sy, v0: view, w0: raw }; return; }
    const tool = ui.tool;
    if (tool === 'room' || tool === 'scale' || tool === 'rect') {
      const { w } = pick(sx, sy, raw, e.shiftKey);
      if (tool === 'room' && draft.length >= 3) { const [fx, fy] = toS(draft[0][0], draft[0][1]); if (Math.hypot(fx - sx, fy - sy) < 10) { applyPoint(draft[0]); return; } }
      if (tool === 'rect' && !draft.length) drag.current = { kind: 'rect', sx, sy, v0: view, w0: w };
      applyPoint(w, e.detail === 2 && tool === 'room');
      setDim(null);
      return;
    }
    if (tool === 'lum') { const { w } = pick(sx, sy, raw, false); placeLum(w[0], w[1]); return; }
    if (tool === 'obs') { addObserver(Math.round(raw[0] * 100) / 100, Math.round(raw[1] * 100) / 100); return; }
    if (tool === 'furn') { const { w } = pick(sx, sy, raw, false); addFurniture(w[0], w[1]); return; }
    if (tool === 'fill') { fillRoom(raw[0], raw[1]); return; }
    if (tool === 'wallpick') { wallFromPlan(raw[0], raw[1]); return; }
    if (tool === 'origin') { const { w } = pick(sx, sy, raw, false); setOrigin(w[0], w[1]); return; }
    if (tool === 'wall') { const { w } = pick(sx, sy, raw, e.shiftKey); applyPoint(w, e.detail === 2); setDim(null); return; }
    // select tool
    if (ui.sel?.kind === 'room') {
      const rm = rooms.find((x) => x.id === ui.sel!.id);
      const vi = rm?.poly.findIndex(([x, y]) => { const [a, b] = toS(x, y); return Math.hypot(a - sx, b - sy) < 8; }) ?? -1;
      if (rm && vi >= 0) { store.edit((q) => q); drag.current = { kind: 'vertex', sx, sy, v0: view, w0: raw, room: rm.id, vi }; return; }
    }
    const l = hitLum(raw);
    if (l) {
      if (e.shiftKey) {
        const m = new Set(ui.multi.length ? ui.multi : ui.sel?.kind === 'lum' ? [ui.sel.id] : []);
        if (m.has(l.id)) m.delete(l.id); else m.add(l.id);
        store.ui({ multi: [...m], sel: { kind: 'lum', id: l.id } });
        return;
      }
      const ids = ui.multi.includes(l.id) ? ui.multi : [l.id];
      if (!ui.multi.includes(l.id)) store.ui({ sel: { kind: 'lum', id: l.id }, multi: [] });
      drag.current = { kind: 'lum', sx, sy, v0: view, w0: raw, ids, orig: new Map(lums.filter((x) => ids.includes(x.id)).map((x) => [x.id, [x.x, x.y] as V2])), moved: false };
      return;
    }
    const fu = hitFurn(raw);
    if (fu) {
      store.ui({ sel: { kind: 'furn', id: fu.id }, multi: [] });
      drag.current = { kind: 'furn', sx, sy, v0: view, w0: raw, ids: [fu.id], orig: new Map([[fu.id, [fu.x, fu.y] as V2]]), moved: false };
      return;
    }
    const wl = [...walls].reverse().find((w) => { const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1, dx = raw[0] - w.x1, dy = raw[1] - w.y1, a = (dx * (w.x2 - w.x1) + dy * (w.y2 - w.y1)) / len, b = Math.abs(-dx * (w.y2 - w.y1) + dy * (w.x2 - w.x1)) / len; return a >= -0.02 && a <= len + 0.02 && b <= w.t / 2 + 4 / view.s; });
    if (wl) { store.ui({ sel: { kind: 'wall', id: wl.id }, multi: [] }); drag.current = { kind: 'pan', sx, sy, v0: view, w0: raw }; return; }
    const rm = roomAt(p, floorId, raw[0], raw[1]);
    store.ui({ sel: rm ? { kind: 'room', id: rm.id } : null, multi: [] });
    drag.current = { kind: 'pan', sx, sy, v0: view, w0: raw };
  };

  const onMove = (e: React.MouseEvent) => {
    const el = cv.current!; const r = el.getBoundingClientRect(); const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const raw = toW(sx, sy);
    const d = drag.current;
    if (d?.kind === 'pan') { setView({ ...d.v0, ox: d.v0.ox + sx - d.sx, oy: d.v0.oy + sy - d.sy }); return; }
    if (d?.kind === 'lum' && d.orig) {
      if (!d.moved && Math.hypot(sx - d.sx, sy - d.sy) < 4) return;
      if (!d.moved) { store.edit((q) => q); d.moved = true; }
      const sh = findSnap(snapRef.current?.idx ?? null, raw[0], raw[1], 8 / view.s, null, false), s = sh.kind === 'Endpunkt' || sh.kind === 'Mitte' || sh.kind === 'Schnittpunkt' ? sh.w : null;
      let dx = raw[0] - d.w0[0], dy = raw[1] - d.w0[1];
      if (s && d.ids!.length === 1) { const o = d.orig.get(d.ids![0])!; dx = s[0] - o[0]; dy = s[1] - o[1]; }
      else { dx = Math.round(dx * 100) / 100; dy = Math.round(dy * 100) / 100; }
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      updateLums(d.ids!, (l) => { const o = d.orig!.get(l.id)!; return { x: o[0] + dx, y: o[1] + dy }; }, false);
      return;
    }
    if (d?.kind === 'furn' && d.orig) {
      if (!d.moved && Math.hypot(sx - d.sx, sy - d.sy) < 4) return;
      if (!d.moved) { store.edit((q) => q); d.moved = true; }
      let dx = Math.round((raw[0] - d.w0[0]) * 100) / 100, dy = Math.round((raw[1] - d.w0[1]) * 100) / 100;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      const o = d.orig.get(d.ids![0])!;
      updateFurniture(d.ids!, { x: o[0] + dx, y: o[1] + dy }, false);
      return;
    }
    if (d?.kind === 'vertex') {
      const { w } = pick(sx, sy, raw, false);
      store.set((q) => ({ ...q, rooms: q.rooms.map((rr) => (rr.id === d.room ? { ...rr, poly: rr.poly.map((pt, i) => (i === d.vi ? w : pt)) } : rr)), results: Object.fromEntries(Object.entries(q.results).filter(([k]) => k !== d.room)) }));
      setHover({ w, snap: false });
      return;
    }
    if (ui.tool !== 'select' || d?.kind === 'rect') setHover(pick(sx, sy, raw, e.shiftKey)); else if (hover) setHover(null);
    store.ui({ status: `x ${fmt(raw[0], 2)} m   y ${fmt(raw[1], 2)} m` });
  };

  const onUp = (e: React.MouseEvent) => {
    const d = drag.current; drag.current = null;
    if (d?.kind === 'rect') {
      const el = cv.current!; const r = el.getBoundingClientRect(); const sx = e.clientX - r.left, sy = e.clientY - r.top;
      if (Math.hypot(sx - d.sx, sy - d.sy) > 8) applyPoint(pick(sx, sy, toW(sx, sy), false).w);
    }
  };

  const onWheel = (e: React.WheelEvent) => {
    const el = cv.current!; const r = el.getBoundingClientRect(); const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const f = Math.exp(-e.deltaY * 0.0015), s = Math.max(0.5, Math.min(5000, view.s * f)), k = s / view.s;
    setView({ s, ox: sx - (sx - view.ox) * k, oy: sy - (sy - view.oy) * k });
  };

  const onKey = (e: React.KeyboardEvent) => {
    const drawing = ui.tool === 'wall' || ui.tool === 'room' || ui.tool === 'rect' || ui.tool === 'scale';
    if (drawing && dim != null) {
      if (e.key === 'Enter') { e.preventDefault(); applyDim(dim); setDim(null); return; }
      if (e.key === 'Escape') { setDim(null); return; }
      if (e.key === 'Backspace') { setDim(dim.slice(0, -1) || null); return; }
      if (e.key === 'Tab') { e.preventDefault(); if (!dim.includes('<')) setDim(dim + '<'); return; }
      if (e.key.length === 1 && /[0-9.,;<xX*@\- ]/.test(e.key)) { setDim(dim + e.key); return; }
    }
    if (drawing && e.key.length === 1 && /[0-9.,@\-]/.test(e.key) && !e.ctrlKey) { setDim(e.key); return; }
    if (e.key === 'Escape') { setDraft([]); setHover(null); store.ui({ tool: 'select', sel: null, multi: [] }); }
    else if (e.key === 'Enter' && ui.tool === 'room' && draft.length >= 3) { createRoom(draft); setDraft([]); }
    else if (e.key === 'Enter' && ui.tool === 'wall') { setDraft([]); }
    else if (e.key === 'Backspace' && draft.length) { setDraft(draft.slice(0, -1)); }
    else if (e.key === 'Delete') deleteSelection();
    else if ((e.key === 'r' || e.key === 'R') && ui.sel?.kind === 'furn') updateFurniture([ui.sel.id], (f) => ({ rot: (f.rot + 90) % 360 }));
    else if (e.key.startsWith('Arrow') && ui.sel?.kind === 'furn') {
      e.preventDefault();
      const st = e.shiftKey ? 0.5 : 0.05;
      const dx = e.key === 'ArrowLeft' ? -st : e.key === 'ArrowRight' ? st : 0, dy = e.key === 'ArrowDown' ? -st : e.key === 'ArrowUp' ? st : 0;
      updateFurniture([ui.sel.id], (f) => ({ x: f.x + dx, y: f.y + dy }));
    }
    else if ((e.key === 'r' || e.key === 'R') && (ui.multi.length || ui.sel?.kind === 'lum')) {
      const ids = ui.multi.length ? ui.multi : [ui.sel!.id];
      updateLums(ids, (l) => ({ rot: (l.rot + 90) % 360 }));
    } else if (e.key.startsWith('Arrow') && (ui.multi.length || ui.sel?.kind === 'lum')) {
      e.preventDefault();
      const ids = ui.multi.length ? ui.multi : [ui.sel!.id], st = e.shiftKey ? 0.5 : 0.05;
      const dx = e.key === 'ArrowLeft' ? -st : e.key === 'ArrowRight' ? st : 0, dy = e.key === 'ArrowDown' ? -st : e.key === 'ArrowUp' ? st : 0;
      updateLums(ids, (l) => ({ x: l.x + dx, y: l.y + dy }));
    }
  };

  useEffect(() => { setDraft([]); setDim(null); }, [ui.tool]);

  return (
    <div className="plan">
      <canvas ref={cv} tabIndex={0} onMouseDown={onDown} onMouseMove={onMove} onMouseUp={onUp} onMouseLeave={() => { drag.current = null; setHover(null); }}
        onWheel={onWheel} onKeyDown={onKey} onContextMenu={(e) => e.preventDefault()}
        style={{ cursor: ui.tool === 'select' ? 'default' : 'crosshair' }} />
      <div className="hint">{hint(ui.tool, draft.length)}</div>
      {dim != null && (() => {
        const [hx, hy] = hover ? toS(hover.w[0], hover.w[1]) : [120, 120];
        const d = parseDim(dim);
        return <div className="dimbox" style={{ left: hx + 18, top: hy + 20 }}><b>{dim}</b><small>{!d ? 'Eingabe …' : d.x != null ? 'Koordinaten x;y' : d.w != null ? 'Rechteck Breite × Tiefe' : d.ang != null ? 'Länge und Winkel' : 'Länge in m, Richtung zur Maus (Tab: Winkel)'}</small><small>Enter übernimmt, Esc bricht ab</small></div>;
      })()}
      <button className="fitbtn" onClick={fit} title="Ganzen Plan zeigen">Alles zeigen</button>
    </div>
  );
}

const areaOf = (q: V2[]) => { let s = 0; for (let i = 0, j = q.length - 1; i < q.length; j = i++) s += q[j][0] * q[i][1] - q[i][0] * q[j][1]; return s / 2; };

function hint(tool: string, n: number) {
  switch (tool) {
    case 'room': return n === 0 ? 'Raum zeichnen: Ecken anklicken (rastet ein: Endpunkt, Mitte, Schnittpunkt, Linie, Lot). Oder Koordinaten tippen, z. B. 0;0 und Enter.' : n < 3 ? 'Raum zeichnen: Ecken anklicken (fängt an Planlinien). Shift = rechtwinklig. Rücktaste = letzten Punkt löschen.' : 'Ersten Punkt anklicken, Doppelklick oder Enter schliesst den Raum. Esc bricht ab.';
    case 'rect': return n === 0 ? 'Rechteckraum: erste Ecke anklicken (oder 0;0 tippen).' : 'Gegenecke anklicken oder Masse tippen, z. B. 6x4 und Enter (Richtung zur Maus).';
    case 'lum': return 'Leuchte setzen: in den Raum klicken. Typ links in der Leuchtenliste wählen.';
    case 'wall': return n === 0 ? 'Wand: Anfangspunkt anklicken (rastet ein: Endpunkt, Mitte, Schnittpunkt, Linie, Lot, beide Wandseiten) oder 0;0 tippen. Dicke, Höhe und Achse links unter „Wände“.' : 'Nächster Punkt: anklicken oder Länge tippen (z. B. 4.5, Tab für Winkel: 4.5<90) und Enter. Shift = rechtwinklig. Doppelklick oder Esc beendet.';
    case 'wallpick': return 'Wand übernehmen: im DWG zwischen die zwei Linien einer Wand klicken. Dicke und Verlauf werden erkannt, Ecken werden mit den Nachbarwänden verbunden. Höhe links unter „Wände“.';
    case 'fill': return 'Raum füllen: in einen von Wänden umschlossenen Bereich klicken. Der Raum entsteht an den Wandinnenseiten, mit der Wandhöhe als Raumhöhe.';
    case 'origin': return 'Nullpunkt: Punkt anklicken (z. B. Gebäudeecke). Plan, Wände, Räume und Leuchten dieses Geschosses werden verschoben, so dass er 0 / 0 wird.';
    case 'furn': return 'Möbel setzen: Vorlage links unter „Möbel“ wählen, dann in den Plan klicken. Danach ziehen, R dreht um 90°, Masse rechts ändern.';
    case 'obs': return 'UGR-Beobachter: Standort im Raum anklicken. Blickrichtung zeigt zur Raummitte und lässt sich rechts beim Raum ändern.';
    case 'scale': return n === 0 ? 'Massstab: ersten Punkt einer bekannten Strecke anklicken.' : 'Zweiten Punkt anklicken, dann die echte Länge eingeben.';
    default: return 'Auswahl: Raum, Möbel oder Leuchte anklicken. Leuchten ziehen, Shift+Klick für Mehrfachauswahl, R dreht, Pfeiltasten schieben, Entf löscht. Ziehen auf leerer Fläche oder rechte Maustaste verschiebt die Ansicht, Mausrad zoomt.';
  }
}
export { distToSeg, inside };
export type { Room };
