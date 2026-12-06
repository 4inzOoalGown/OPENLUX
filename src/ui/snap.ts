/** Object snapping for drawing: endpoints, midpoints, intersections, on line, perpendicular, angle steps. */
import type { V2 } from '../types';

export type SnapKind = 'Endpunkt' | 'Schnittpunkt' | 'Mitte' | 'Lot' | 'Auf Linie' | 'Winkel' | 'Raster';
export interface SnapHit { w: V2; kind: SnapKind | null; ang?: number }

export class SegIndex {
  segs: number[] = [];
  cell: number;
  map = new Map<string, number[]>();
  constructor(segs: number[], cell = 1) {
    this.cell = cell;
    this.segs = segs;
    for (let k = 0; k < segs.length / 4; k++) {
      const x1 = segs[k * 4], y1 = segs[k * 4 + 1], x2 = segs[k * 4 + 2], y2 = segs[k * 4 + 3];
      const i0 = Math.floor(Math.min(x1, x2) / cell), i1 = Math.floor(Math.max(x1, x2) / cell), j0 = Math.floor(Math.min(y1, y2) / cell), j1 = Math.floor(Math.max(y1, y2) / cell);
      if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) { this.addKey('big', k); continue; }
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) this.addKey(i + ',' + j, k);
    }
  }
  private addKey(key: string, k: number) { let a = this.map.get(key); if (!a) this.map.set(key, (a = [])); a.push(k); }
  near(x: number, y: number, r: number): number[] {
    const out = new Set<number>(this.map.get('big') || []);
    for (let i = Math.floor((x - r) / this.cell); i <= Math.floor((x + r) / this.cell); i++)
      for (let j = Math.floor((y - r) / this.cell); j <= Math.floor((y + r) / this.cell); j++) this.map.get(i + ',' + j)?.forEach((k) => out.add(k));
    return [...out];
  }
}

const footOn = (x: number, y: number, ax: number, ay: number, bx: number, by: number): [number, number, number] => {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
  return [ax + t * dx, ay + t * dy, t];
};

/** finds the best snap point near (x, y); tol in m; last = previous point of the drawing (for perpendicular and angles) */
export function findSnap(idx: SegIndex | null, x: number, y: number, tol: number, last: V2 | null, ortho: boolean): SnapHit {
  const cands: { w: V2; kind: SnapKind; pr: number; d: number }[] = [];
  if (idx) {
    const S = idx.segs, near = idx.near(x, y, tol * 3).filter((k) => {
      const [fx, fy] = footOn(x, y, S[k * 4], S[k * 4 + 1], S[k * 4 + 2], S[k * 4 + 3]);
      return Math.hypot(fx - x, fy - y) < tol * 3;
    }).slice(0, 60);
    for (const k of near) {
      const ax = S[k * 4], ay = S[k * 4 + 1], bx = S[k * 4 + 2], by = S[k * 4 + 3];
      for (const [px, py] of [[ax, ay], [bx, by]]) { const d = Math.hypot(px - x, py - y); if (d < tol) cands.push({ w: [px, py], kind: 'Endpunkt', pr: 1, d }); }
      const mx = (ax + bx) / 2, my = (ay + by) / 2, dm = Math.hypot(mx - x, my - y);
      if (dm < tol) cands.push({ w: [mx, my], kind: 'Mitte', pr: 3, d: dm });
      if (last) {
        const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
        if (l2 > 1e-8) {
          const t = ((last[0] - ax) * dx + (last[1] - ay) * dy) / l2;
          if (t > -0.001 && t < 1.001) { const px = ax + t * dx, py = ay + t * dy, d = Math.hypot(px - x, py - y); if (d < tol && Math.hypot(px - last[0], py - last[1]) > 1e-3) cands.push({ w: [px, py], kind: 'Lot', pr: 4, d }); }
        }
      }
      const [fx, fy] = footOn(x, y, ax, ay, bx, by), df = Math.hypot(fx - x, fy - y);
      if (df < tol) cands.push({ w: [fx, fy], kind: 'Auf Linie', pr: 5, d: df });
    }
    // intersections of nearby lines
    for (let a = 0; a < near.length; a++) for (let b = a + 1; b < near.length; b++) {
      const i = near[a], j = near[b];
      const ax = S[i * 4], ay = S[i * 4 + 1], rx = S[i * 4 + 2] - ax, ry = S[i * 4 + 3] - ay;
      const cx = S[j * 4], cy = S[j * 4 + 1], sx = S[j * 4 + 2] - cx, sy = S[j * 4 + 3] - cy;
      const den = rx * sy - ry * sx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((cx - ax) * sy - (cy - ay) * sx) / den, u = ((cx - ax) * ry - (cy - ay) * rx) / den;
      if (t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6) continue;
      const px = ax + t * rx, py = ay + t * ry, d = Math.hypot(px - x, py - y);
      if (d < tol) cands.push({ w: [px, py], kind: 'Schnittpunkt', pr: 2, d });
    }
  }
  if (cands.length) {
    cands.sort((p, q) => p.pr - q.pr || p.d - q.d);
    return { w: cands[0].w, kind: cands[0].kind };
  }
  if (last) {
    const dx = x - last[0], dy = y - last[1], len = Math.hypot(dx, dy);
    if (len > 1e-6) {
      const ang = Math.atan2(dy, dx) * 180 / Math.PI;
      const step = ortho ? 90 : 15, snapA = Math.round(ang / step) * step;
      if (ortho || Math.abs(ang - snapA) < 2.5) {
        const l = Math.round(len * 100) / 100, r = snapA * Math.PI / 180;
        return { w: [last[0] + Math.cos(r) * l, last[1] + Math.sin(r) * l], kind: 'Winkel', ang: ((snapA % 360) + 360) % 360 };
      }
    }
  }
  return { w: [Math.round(x * 100) / 100, Math.round(y * 100) / 100], kind: null };
}

/** parses typed dimensions: "3.25" length, "3.25<45" length and angle, "6x4" rectangle, "2;3" coordinates */
export function parseDim(s: string): { len?: number; ang?: number; w?: number; h?: number; x?: number; y?: number } | null {
  const t = s.trim().replace(/,/g, '.').replace(/\s+/g, ' ');
  let m = t.match(/^(-?\d*\.?\d+)\s*[x*×]\s*(-?\d*\.?\d+)$/i);
  if (m) return { w: +m[1], h: +m[2] };
  m = t.match(/^(-?\d*\.?\d+)\s*[;/ ]\s*(-?\d*\.?\d+)$/);
  if (m) return { x: +m[1], y: +m[2] };
  m = t.match(/^(\d*\.?\d+)\s*(?:<\s*(-?\d*\.?\d+))?$/);
  if (m) return { len: +m[1], ang: m[2] != null ? +m[2] : undefined };
  return null;
}
