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

export interface WallRect { x1: number; y1: number; x2: number; y2: number; t: number }

/**
 * Finds the room enclosed by walls around a clicked point: the walls are rasterised, the free area is flood-filled
 * from the click, and the outer boundary is traced and simplified. Returns null if the area is not closed.
 */
export function regionFromWalls(walls: WallRect[], px: number, py: number, cell = 0.025): V2[] | null {
  if (!walls.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const w of walls) { x0 = Math.min(x0, w.x1, w.x2); y0 = Math.min(y0, w.y1, w.y2); x1 = Math.max(x1, w.x1, w.x2); y1 = Math.max(y1, w.y1, w.y2); }
  if (px < x0 || px > x1 || py < y0 || py > y1) return null;
  x0 -= 1; y0 -= 1; x1 += 1; y1 += 1;
  while (((x1 - x0) / cell) * ((y1 - y0) / cell) > 4e6) cell *= 1.5;
  const nx = Math.ceil((x1 - x0) / cell), ny = Math.ceil((y1 - y0) / cell);
  const blocked = new Uint8Array(nx * ny);
  for (const w of walls) {
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1); if (len < 1e-6) continue;
    const ux = (w.x2 - w.x1) / len, uy = (w.y2 - w.y1) / len, ht = w.t / 2 + cell * 0.75, ext = cell * 0.75;
    const bx0 = Math.min(w.x1, w.x2) - ht - ext, bx1 = Math.max(w.x1, w.x2) + ht + ext, by0 = Math.min(w.y1, w.y2) - ht - ext, by1 = Math.max(w.y1, w.y2) + ht + ext;
    for (let j = Math.max(0, Math.floor((by0 - y0) / cell)); j <= Math.min(ny - 1, Math.ceil((by1 - y0) / cell)); j++)
      for (let i = Math.max(0, Math.floor((bx0 - x0) / cell)); i <= Math.min(nx - 1, Math.ceil((bx1 - x0) / cell)); i++) {
        const cx = x0 + (i + 0.5) * cell - w.x1, cy = y0 + (j + 0.5) * cell - w.y1;
        const a = cx * ux + cy * uy, b = -cx * uy + cy * ux;
        if (a >= -ext && a <= len + ext && Math.abs(b) <= ht) blocked[j * nx + i] = 1;
      }
  }
  const si = Math.floor((px - x0) / cell), sj = Math.floor((py - y0) / cell);
  if (blocked[sj * nx + si]) return null;
  const fill = new Uint8Array(nx * ny), stack = [sj * nx + si];
  fill[sj * nx + si] = 1;
  while (stack.length) {
    const k = stack.pop()!, i = k % nx, j = (k - i) / nx;
    if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1) return null; // leaks to the outside
    for (const n of [k - 1, k + 1, k - nx, k + nx]) if (!fill[n] && !blocked[n]) { fill[n] = 1; stack.push(n); }
  }
  // boundary edges, counter-clockwise around filled cells, on the corner lattice
  const next = new Map<number, number[]>();
  const K = (i: number, j: number) => j * (nx + 1) + i;
  const add = (a: number, b: number) => { let l = next.get(a); if (!l) next.set(a, (l = [])); l.push(b); };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!fill[j * nx + i]) continue;
    if (!fill[(j - 1) * nx + i]) add(K(i, j), K(i + 1, j));
    if (!fill[j * nx + i + 1]) add(K(i + 1, j), K(i + 1, j + 1));
    if (!fill[(j + 1) * nx + i]) add(K(i + 1, j + 1), K(i, j + 1));
    if (!fill[j * nx + i - 1]) add(K(i, j + 1), K(i, j));
  }
  // trace all loops, keep the longest (outer boundary)
  let best: number[] = [];
  const used = new Set<string>();
  for (const [start, outs] of next) for (const first of outs) {
    if (used.has(start + '>' + first)) continue;
    const loop = [start]; let cur = first, prev = start; used.add(start + '>' + first);
    for (let guard = 0; cur !== start && guard < 4 * nx * ny; guard++) {
      loop.push(cur);
      const cand = (next.get(cur) || []).filter((n) => !used.has(cur + '>' + n));
      if (!cand.length) break;
      // at a pinch point prefer the sharpest left turn so loops stay separate
      let pick = cand[0];
      if (cand.length > 1) {
        const pi = prev % (nx + 1), pj = (prev - pi) / (nx + 1), ci = cur % (nx + 1), cj = (cur - ci) / (nx + 1);
        const dx = ci - pi, dy = cj - pj;
        pick = cand.find((n) => { const ni = n % (nx + 1), nj = (n - ni) / (nx + 1); return (ni - ci) === -dy && (nj - cj) === dx; }) ?? cand[0];
      }
      used.add(cur + '>' + pick); prev = cur; cur = pick;
    }
    if (loop.length > best.length) best = loop;
  }
  if (best.length < 4) return null;
  let pts: V2[] = best.map((k) => { const i = k % (nx + 1), j = (k - i) / (nx + 1); return [x0 + i * cell, y0 + j * cell]; });
  pts = simplifyClosed(pts, cell * 1.6);
  if (pts.length < 3) return null;
  return ccw(snapToFaces(ccw(pts), walls, cell));
}

type Line = { px: number; py: number; dx: number; dy: number };
const lineX = (a: Line, b: Line): V2 | null => {
  const den = a.dx * b.dy - a.dy * b.dx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((b.px - a.px) * b.dy - (b.py - a.py) * b.dx) / den;
  return [a.px + a.dx * t, a.py + a.dy * t];
};

/** moves every edge of the traced outline onto the wall face it follows, then rebuilds the corners as intersections */
function snapToFaces(poly: V2[], walls: WallRect[], cell: number): V2[] {
  const faces: (Line & { len: number })[] = [];
  for (const w of walls) {
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1); if (len < 1e-6) continue;
    const dx = (w.x2 - w.x1) / len, dy = (w.y2 - w.y1) / len, nx = -dy * w.t / 2, ny = dx * w.t / 2;
    faces.push({ px: w.x1 + nx, py: w.y1 + ny, dx, dy, len }, { px: w.x1 - nx, py: w.y1 - ny, dx, dy, len });
  }
  let edges: (Line & { snapped: boolean; L: number })[] = poly.map((p, i) => {
    const q = poly[(i + 1) % poly.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const dx = (q[0] - p[0]) / L, dy = (q[1] - p[1]) / L, mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    let best: (typeof faces)[number] | null = null, bd = cell * 3;
    for (const f of faces) {
      if (Math.abs(dx * f.dy - dy * f.dx) > 0.05) continue;
      const along = (mx - f.px) * f.dx + (my - f.py) * f.dy;
      if (along < -cell * 4 || along > f.len + cell * 4) continue;
      const dist = Math.abs(-(mx - f.px) * f.dy + (my - f.py) * f.dx);
      if (dist < bd) { bd = dist; best = f; }
    }
    return best ? { px: best.px, py: best.py, dx, dy, snapped: true, L } : { px: p[0], py: p[1], dx, dy, snapped: false, L };
  });
  // merge neighbouring edges on the same line, drop short corner chamfers between snapped edges
  for (let pass = 0; pass < 3; pass++) {
    const out: typeof edges = [];
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i], prev = out[out.length - 1];
      if (prev && Math.abs(prev.dx * e.dy - prev.dy * e.dx) < 1e-3 && Math.abs(-(e.px - prev.px) * prev.dy + (e.py - prev.py) * prev.dx) < cell) { prev.L += e.L; continue; }
      if (!e.snapped && prev?.snapped) {
        // run of short unsnapped edges (a stepped corner) between two snapped, non-parallel edges
        let j = i, len = 0;
        while (j < i + edges.length && !edges[j % edges.length].snapped && len < cell * 10) { len += edges[j % edges.length].L; j++; }
        const nxt = edges[j % edges.length];
        if (nxt.snapped && len < cell * 10 && Math.abs(prev.dx * nxt.dy - prev.dy * nxt.dx) > 0.1) { i = j - 1; continue; }
      }
      out.push({ ...e });
    }
    if (out.length > 2) {
      const f = out[0], l = out[out.length - 1];
      if (Math.abs(l.dx * f.dy - l.dy * f.dx) < 1e-3 && Math.abs(-(f.px - l.px) * l.dy + (f.py - l.py) * l.dx) < cell) { out.pop(); }
    }
    edges = out;
  }
  const res: V2[] = [];
  for (let i = 0; i < edges.length; i++) {
    const a = edges[(i - 1 + edges.length) % edges.length], b = edges[i];
    const x = lineX(a, b);
    if (x) res.push([Math.round(x[0] * 1000) / 1000, Math.round(x[1] * 1000) / 1000]);
  }
  // clean up: near-duplicate corners and corners on a straight line
  let clean = res;
  for (let pass = 0; pass < 3; pass++) {
    const o: V2[] = [];
    for (const q of clean) { const l = o[o.length - 1]; if (!l || Math.hypot(q[0] - l[0], q[1] - l[1]) > cell * 0.6) o.push(q); }
    if (o.length > 2 && Math.hypot(o[0][0] - o[o.length - 1][0], o[0][1] - o[o.length - 1][1]) <= cell * 0.6) o.pop();
    clean = o.filter((q, i) => {
      const a2 = o[(i - 1 + o.length) % o.length], b2 = o[(i + 1) % o.length];
      return distToSeg(q[0], q[1], a2, b2) > cell * 0.3;
    });
  }
  return clean.length >= 3 ? clean : poly;
}

function rdp(p: V2[], eps: number): V2[] {
  if (p.length < 3) return p;
  const [a, b] = [p[0], p[p.length - 1]];
  let idx = -1, dm = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = distToSeg(p[i][0], p[i][1], a, b); if (d > dm) { dm = d; idx = i; } }
  if (dm <= eps) return [a, b];
  return [...rdp(p.slice(0, idx + 1), eps).slice(0, -1), ...rdp(p.slice(idx), eps)];
}
function simplifyClosed(p: V2[], eps: number): V2[] {
  // split at the point farthest from the first one, simplify both halves
  let far = 0, dm = 0;
  for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]); if (d > dm) { dm = d; far = i; } }
  const a = rdp(p.slice(0, far + 1), eps), b = rdp([...p.slice(far), p[0]], eps);
  const out = [...a.slice(0, -1), ...b.slice(0, -1)];
  return out.map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000] as V2);
}

/** wall endpoints offset for left / right alignment relative to the drawing direction */
export function wallAxis(a: V2, b: V2, t: number, align: 'center' | 'left' | 'right'): [V2, V2] {
  if (align === 'center') return [a, b];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len, o = (align === 'left' ? 1 : -1) * t / 2;
  return [[a[0] + nx * o, a[1] + ny * o], [b[0] + nx * o, b[1] + ny * o]];
}

/** for drawing: how far a wall is extended at its start and end so joined corners are closed */
export function wallEndExt(w: WallRect & { id?: string }, all: (WallRect & { id?: string })[]): [number, number] {
  const joined = (x: number, y: number) => all.some((o) => o !== w && (Math.hypot(o.x1 - x, o.y1 - y) < 0.01 || Math.hypot(o.x2 - x, o.y2 - y) < 0.01));
  return [joined(w.x1, w.y1) ? w.t / 2 : 0, joined(w.x2, w.y2) ? w.t / 2 : 0];
}
