import type { V2 } from './types';

export const area = (p: V2[]) => {
  let s = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += (p[j][0] * p[i][1] - p[i][0] * p[j][1]);
  return s / 2;
};

/** counter-clockwise copy */
export const ccw = (p: V2[]): V2[] => (area(p) < 0 ? [...p].reverse() : [...p]);

export function inside(p: V2[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

export function isConvex(p: V2[]): boolean {
  let sign = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], c = p[(i + 2) % p.length];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cr) < 1e-9) continue;
    const s = Math.sign(cr);
    if (sign === 0) sign = s; else if (s !== sign) return false;
  }
  return true;
}

export function distToSeg(x: number, y: number, a: V2, b: V2): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  let t = l2 ? ((x - a[0]) * dx + (y - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}

export const distToPoly = (p: V2[], x: number, y: number) => {
  let d = Infinity;
  for (let i = 0; i < p.length; i++) d = Math.min(d, distToSeg(x, y, p[i], p[(i + 1) % p.length]));
  return d;
};

export const bbox = (p: V2[]) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of p) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1 };
};

export const centroid = (p: V2[]): V2 => {
  let cx = 0, cy = 0, a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const f = p[j][0] * p[i][1] - p[i][0] * p[j][1];
    cx += (p[j][0] + p[i][0]) * f; cy += (p[j][1] + p[i][1]) * f; a += f;
  }
  if (Math.abs(a) < 1e-12) { const b = bbox(p); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; }
  return [cx / (3 * a), cy / (3 * a)];
};

/** a point guaranteed to be inside, for labels */
export function labelPoint(p: V2[]): V2 {
  const c = centroid(p);
  if (inside(p, c[0], c[1])) return c;
  const b = bbox(p);
  let best: V2 = c, bd = -1;
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
    const x = b.x0 + (b.x1 - b.x0) * i / 12, y = b.y0 + (b.y1 - b.y0) * j / 12;
    if (!inside(p, x, y)) continue;
    const d = distToPoly(p, x, y);
    if (d > bd) { bd = d; best = [x, y]; }
  }
  return best;
}

/** segment AB properly crosses segment CD (open at A and B) */
export function crosses(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): boolean {
  const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return false;
  const qx = cx - ax, qy = cy - ay;
  const t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den;
  return t > 1e-7 && t < 1 - 1e-7 && u > -1e-9 && u < 1 + 1e-9;
}

/** Standard UGR observers: at the middle of every wall of at least 1.5 m, 0.6 m into the room, looking inwards, seated eye height. */
export function standardObservers(poly: V2[], h = 1.2): { x: number; y: number; h: number; dir: number }[] {
  const p = ccw(poly), out: { x: number; y: number; h: number; dir: number }[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1.5) continue;
    const tx = (b[0] - a[0]) / len, ty = (b[1] - a[1]) / len, nx = -ty, ny = tx;
    const x = (a[0] + b[0]) / 2 + nx * 0.6, y = (a[1] + b[1]) / 2 + ny * 0.6;
    if (!inside(p, x, y)) continue;
    out.push({ x, y, h, dir: Math.atan2(ny, nx) * 180 / Math.PI });
  }
  return out;
}
