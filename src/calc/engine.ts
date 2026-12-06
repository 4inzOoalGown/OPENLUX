/**
 * Lighting calculation for one room (vertical prism over a polygon).
 * Direct light: point-by-point from the luminous intensity distribution, large luminaires split into sub-sources.
 * Indirect light: radiosity over floor, ceiling, wall and furniture patches (ideal diffuse), numerically integrated
 * form factors with sub-division in the near field, occlusion by non-convex rooms and by furniture boxes.
 * Furniture tops can be evaluated as task areas.
 * Grid: EN 12464-1, p = 0.2 * 5^log10(d).
 */
import { compile, type Compiled } from '../photometry';
import { bbox, ccw, crosses, distToPoly, inside, isConvex } from '../geometry';
import type { Furniture, LumType, PatchOut, Room, RoomResult, SurfaceResult, TaskResult, UgrResult, V2 } from '../types';

const D2R = Math.PI / 180, R2D = 180 / Math.PI;

/** Guth position index, approximation of the CIE 117 table; alpha, beta in degrees. */
export function guthIndex(alpha: number, beta: number): number {
  return Math.exp((35.2 - 0.31889 * alpha - 1.22 * Math.exp(-2 * alpha / 9)) * 1e-3 * beta + (21 + 0.26667 * alpha - 0.002963 * alpha * alpha) * 1e-5 * beta * beta);
}

export interface CalcLum { x: number; y: number; z: number; rot: number; typeId: string }
export interface CalcInput { room: Room; lums: CalcLum[]; types: LumType[]; quality: number; furniture?: Furniture[] }

interface Patch { cx: number; cy: number; cz: number; du: number[]; dv: number[]; nx: number; ny: number; nz: number; A: number; rho: number; s: number; sz: number; box: number; face: number }

export function calcRoom(inp: CalcInput, progress?: (f: number, msg: string) => void): RoomResult {
  const t0 = performance.now();
  const R = inp.room;
  const poly: V2[] = ccw(R.poly);
  const H = R.height, hn = R.workplane, mf = R.mf;
  const convex = isConvex(poly);
  const E = poly.length;
  const ex = new Float64Array(E * 4);
  for (let i = 0; i < E; i++) { const a = poly[i], b = poly[(i + 1) % E]; ex[i * 4] = a[0]; ex[i * 4 + 1] = a[1]; ex[i * 4 + 2] = b[0]; ex[i * 4 + 3] = b[1]; }
  const vis = convex ? null : (ax: number, ay: number, bx: number, by: number) => {
    for (let i = 0; i < E; i++) if (crosses(ax, ay, bx, by, ex[i * 4], ex[i * 4 + 1], ex[i * 4 + 2], ex[i * 4 + 3])) return false;
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    return inside(poly, mx, my) || distToPoly(poly, mx, my) < 1e-6;
  };

  // ---- furniture boxes and 3D visibility
  const FB = (inp.furniture || []).filter((f) => f.w > 0.01 && f.d > 0.01 && f.z1 - f.z0 > 0.005);
  const B = FB.map((f) => {
    const c = Math.cos(f.rot * D2R), s = Math.sin(f.rot * D2R), hw = f.w / 2, hd = f.d / 2;
    const ex2 = Math.abs(c) * hw + Math.abs(s) * hd, ey2 = Math.abs(s) * hw + Math.abs(c) * hd;
    return { f, cx: f.x, cy: f.y, c, s, hw, hd, z0: Math.max(0, f.z0), z1: Math.min(H, f.z1), x0: f.x - ex2, x1: f.x + ex2, y0: f.y - ey2, y1: f.y + ey2 };
  });
  const inBox = (x: number, y: number, z: number) => {
    for (const b of B) {
      if (z < b.z0 || z > b.z1 || x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) continue;
      const lx = (x - b.cx) * b.c + (y - b.cy) * b.s, ly = -(x - b.cx) * b.s + (y - b.cy) * b.c;
      if (Math.abs(lx) <= b.hw && Math.abs(ly) <= b.hd) return true;
    }
    return false;
  };
  const blocked = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
    const sx0 = Math.min(ax, bx), sx1 = Math.max(ax, bx), sy0 = Math.min(ay, by), sy1 = Math.max(ay, by), sz0 = Math.min(az, bz), sz1 = Math.max(az, bz);
    for (const b of B) {
      if (sx1 < b.x0 || sx0 > b.x1 || sy1 < b.y0 || sy0 > b.y1 || sz1 < b.z0 || sz0 > b.z1) continue;
      const px = (ax - b.cx) * b.c + (ay - b.cy) * b.s, py = -(ax - b.cx) * b.s + (ay - b.cy) * b.c;
      const qx = (bx - b.cx) * b.c + (by - b.cy) * b.s, qy = -(bx - b.cx) * b.s + (by - b.cy) * b.c;
      let t0 = 1e-6, t1 = 1 - 1e-6;
      const slab = (p0: number, d: number, lo: number, hi: number) => {
        if (Math.abs(d) < 1e-12) return p0 >= lo && p0 <= hi;
        let ta = (lo - p0) / d, tb = (hi - p0) / d;
        if (ta > tb) { const t = ta; ta = tb; tb = t; }
        if (ta > t0) t0 = ta; if (tb < t1) t1 = tb;
        return t0 <= t1;
      };
      if (slab(px, qx - px, -b.hw, b.hw) && slab(py, qy - py, -b.hd, b.hd) && slab(az, bz - az, b.z0, b.z1)) return true;
    }
    return false;
  };
  const needVis = !!vis || B.length > 0;
  const visAll = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) =>
    (!vis || vis(ax, ay, bx, by)) && (!B.length || !blocked(ax, ay, az, bx, by, bz));

  // ---- sources
  const compiled = new Map<string, Compiled>();
  const typeById = new Map(inp.types.map((t) => [t.id, t]));
  type Src = { x: number; y: number; z: number; lxx: number; lxy: number; lyx: number; lyy: number; I: Compiled['I']; w: number };
  const S: Src[] = [];
  type Lw = { x: number; y: number; z: number; lxx: number; lxy: number; lyx: number; lyy: number; I: Compiled['I']; A: number };
  const LW: Lw[] = [];
  let totalFlux = 0, power = 0, nLum = 0;
  for (const l of inp.lums) {
    const T = typeById.get(l.typeId);
    if (!T) continue;
    let c = compiled.get(T.id);
    if (!c) { c = compile(T.phot); compiled.set(T.id, c); }
    nLum++; totalFlux += c.flux; power += T.watt || 0;
    const z = Math.min(H - 0.005, Math.max(hn + 0.02, l.z));
    const lxx = Math.cos(l.rot * D2R), lxy = Math.sin(l.rot * D2R), lyx = -lxy, lyy = lxx;
    LW.push({ x: l.x, y: l.y, z, lxx, lxy, lyx, lyy, I: c.I, A: Math.max(0.0025, (T.L || 0) * (T.W || 0)) });
    const nl = Math.max(1, Math.min(8, Math.round((T.L || 0) / 0.3))), nw = Math.max(1, Math.min(4, Math.round((T.W || 0) / 0.3)));
    for (let u = 0; u < nl; u++) for (let v = 0; v < nw; v++) {
      const ou = ((u + 0.5) / nl - 0.5) * (T.L || 0), ov = ((v + 0.5) / nw - 0.5) * (T.W || 0);
      let sx = l.x + ou * lxx + ov * lyx, sy = l.y + ou * lxy + ov * lyy;
      if (!inside(poly, sx, sy)) { sx = l.x; sy = l.y; }
      S.push({ x: sx, y: sy, z, lxx, lxy, lyx, lyy, I: c.I, w: 1 / (nl * nw) });
    }
  }
  const Ed = (px: number, py: number, pz: number, qx: number, qy: number, qz: number) => {
    let e = 0;
    for (let k = 0; k < S.length; k++) {
      const s = S[k];
      const dx = px - s.x, dy = py - s.y, dz = pz - s.z, r2 = dx * dx + dy * dy + dz * dz;
      if (r2 < 1e-8) continue;
      const r = Math.sqrt(r2), ci = -(qx * dx + qy * dy + qz * dz) / r;
      if (ci <= 0) continue;
      if (needVis && !visAll(s.x, s.y, s.z, px, py, pz)) continue;
      let cg = -dz / r; cg = cg > 1 ? 1 : cg < -1 ? -1 : cg;
      let C = Math.atan2(dx * s.lyx + dy * s.lyy, dx * s.lxx + dy * s.lxy) * R2D;
      if (C < 0) C += 360;
      e += s.w * s.I(C, Math.acos(cg) * R2D) * ci / r2;
    }
    return e;
  };

  // ---- patches
  const bb = bbox(poly);
  let wallLen = 0;
  for (let i = 0; i < E; i++) wallLen += Math.hypot(ex[i * 4 + 2] - ex[i * 4], ex[i * 4 + 3] - ex[i * 4 + 1]);
  const Afl = Math.abs(polyArea(poly));
  const At = 2 * Afl + wallLen * H;
  const target = inp.quality === 2 ? 1700 : inp.quality === 3 ? 2600 : 850;
  const sz = Math.max(0.12, Math.sqrt(At / target));
  const P: Patch[] = [];
  const surfNames: { name: string; rho: number }[] = [{ name: 'Boden', rho: R.rf }, { name: 'Decke', rho: R.rc }, { name: 'Wände', rho: R.rw }];
  // floor and ceiling
  const nxc = Math.max(1, Math.ceil((bb.x1 - bb.x0) / sz)), nyc = Math.max(1, Math.ceil((bb.y1 - bb.y0) / sz));
  const cw = (bb.x1 - bb.x0) / nxc, ch = (bb.y1 - bb.y0) / nyc;
  for (let i = 0; i < nxc; i++) for (let j = 0; j < nyc; j++) {
    let cnt = 0, sx = 0, sy = 0;
    for (let u = 0; u < 4; u++) for (let v = 0; v < 4; v++) {
      const x = bb.x0 + (i + (u + 0.5) / 4) * cw, y = bb.y0 + (j + (v + 0.5) / 4) * ch;
      if (inside(poly, x, y)) { cnt++; sx += x; sy += y; }
    }
    if (!cnt) continue;
    const A = cw * ch * cnt / 16, cx = sx / cnt, cy = sy / cnt, f = Math.sqrt(cnt / 16);
    if (!inBox(cx, cy, 0.01)) P.push({ cx, cy, cz: 0, du: [cw * f, 0, 0], dv: [0, ch * f, 0], nx: 0, ny: 0, nz: 1, A, rho: R.rf, s: 0, sz: Math.max(cw, ch), box: -1, face: 0 });
    if (!inBox(cx, cy, H - 0.01)) P.push({ cx, cy, cz: H, du: [cw * f, 0, 0], dv: [0, ch * f, 0], nx: 0, ny: 0, nz: -1, A, rho: R.rc, s: 1, sz: Math.max(cw, ch), box: -1, face: 1 });
  }
  // walls
  const wallId: number[] = [];
  for (let e = 0; e < E; e++) {
    const ax = ex[e * 4], ay = ex[e * 4 + 1], bx = ex[e * 4 + 2], by = ex[e * 4 + 3];
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 1e-6) continue;
    const tx = (bx - ax) / len, ty = (by - ay) / len, nx = -ty, ny = tx; // inward for CCW
    const nu = Math.max(1, Math.ceil(len / sz)), nv = Math.max(1, Math.ceil(H / sz));
    const du = [tx * len / nu, ty * len / nu, 0], dv = [0, 0, H / nv];
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const pcx = ax + du[0] * (i + 0.5), pcy = ay + du[1] * (i + 0.5), pcz = dv[2] * (j + 0.5);
      if (inBox(pcx + nx * 0.02, pcy + ny * 0.02, pcz)) continue;
      P.push({ cx: pcx, cy: pcy, cz: pcz, du, dv, nx, ny, nz: 0, A: (len / nu) * (H / nv), rho: R.rw, s: 2, sz: Math.max(len / nu, H / nv), box: -1, face: 2 + e });
      wallId.push(e);
    }
  }
  // furniture faces
  const szF = Math.min(sz, 0.4);
  B.forEach((b, bi) => {
    const ux = [b.c, b.s, 0], uy = [-b.s, b.c, 0], h = b.z1 - b.z0, zc = (b.z0 + b.z1) / 2, rho = b.f.rho;
    const face = (cen: number[], e1: number[], l1: number, e2: number[], l2: number, n: number[], fi: number) => {
      const n1 = Math.max(1, Math.ceil(l1 / szF)), n2 = Math.max(1, Math.ceil(l2 / szF));
      const du = e1.map((v) => v * l1 / n1), dv = e2.map((v) => v * l2 / n2);
      for (let i = 0; i < n1; i++) for (let j = 0; j < n2; j++) {
        const a = (i + 0.5) / n1 - 0.5, c = (j + 0.5) / n2 - 0.5;
        const x = cen[0] + e1[0] * l1 * a + e2[0] * l2 * c, y = cen[1] + e1[1] * l1 * a + e2[1] * l2 * c, z = cen[2] + e1[2] * l1 * a + e2[2] * l2 * c;
        if (!inside(poly, x, y)) continue;
        P.push({ cx: x, cy: y, cz: z, du, dv, nx: n[0], ny: n[1], nz: n[2], A: (l1 / n1) * (l2 / n2), rho, s: 3, sz: Math.max(l1 / n1, l2 / n2), box: bi, face: fi });
      }
    };
    face([b.cx, b.cy, b.z1], ux, 2 * b.hw, uy, 2 * b.hd, [0, 0, 1], 0);
    if (b.z0 > 0.02) face([b.cx, b.cy, b.z0], ux, 2 * b.hw, uy, 2 * b.hd, [0, 0, -1], 1);
    face([b.cx + ux[0] * b.hw, b.cy + ux[1] * b.hw, zc], uy, 2 * b.hd, [0, 0, 1], h, ux, 2);
    face([b.cx - ux[0] * b.hw, b.cy - ux[1] * b.hw, zc], uy, 2 * b.hd, [0, 0, 1], h, ux.map((v) => -v), 3);
    face([b.cx + uy[0] * b.hd, b.cy + uy[1] * b.hd, zc], ux, 2 * b.hw, [0, 0, 1], h, uy, 4);
    face([b.cx - uy[0] * b.hd, b.cy - uy[1] * b.hd, zc], ux, 2 * b.hw, [0, 0, 1], h, uy.map((v) => -v), 5);
  });
  if (B.length) surfNames.push({ name: 'Möbel', rho: FB.reduce((s0, f) => s0 + f.rho, 0) / FB.length });
  const N = P.length;
  progress?.(0.05, `${N} Flächenelemente`);

  // ---- direct light on patches
  const EdP = new Float64Array(N);
  for (let p = 0; p < N; p++) {
    const o = P[p], k = 3;
    let e = 0;
    for (let u = 0; u < k; u++) for (let v = 0; v < k; v++) {
      const fu = (u + 0.5) / k - 0.5, fv = (v + 0.5) / k - 0.5;
      const x = o.cx + o.du[0] * fu + o.dv[0] * fv, y = o.cy + o.du[1] * fu + o.dv[1] * fv, z = o.cz + o.du[2] * fu + o.dv[2] * fv;
      e += Ed(x + o.nx * 1e-4, y + o.ny * 1e-4, z + o.nz * 1e-4, o.nx, o.ny, o.nz);
    }
    EdP[p] = e / (k * k);
  }
  progress?.(0.15, 'Formfaktoren');

  // ---- form factors (row-normalised, enclosure)
  const F = new Float32Array(N * N);
  const nudge = 1e-4;
  for (let i = 0; i < N; i++) {
    const pi = P[i];
    let sum = 0;
    for (let j = 0; j < N; j++) {
      if (i === j) continue;
      const pj = P[j];
      if (pi.s === pj.s && pi.s < 2) continue;
      if (pi.s === 3 && pj.s === 3 && pi.box === pj.box && pi.face === pj.face) continue;
      if (pi.s === 2 && pj.s === 2 && Math.abs(pi.nx * pj.nx + pi.ny * pj.ny - 1) < 1e-9 && Math.abs((pj.cx - pi.cx) * pi.nx + (pj.cy - pi.cy) * pi.ny) < 1e-6) continue;
      const dx0 = pj.cx - pi.cx, dy0 = pj.cy - pi.cy, dz0 = pj.cz - pi.cz;
      const d = Math.sqrt(dx0 * dx0 + dy0 * dy0 + dz0 * dz0), m = Math.max(pi.sz, pj.sz);
      const k = d < 1.2 * m ? 4 : d < 2.5 * m ? 2 : 1;
      let s = 0;
      for (let u1 = 0; u1 < k; u1++) for (let v1 = 0; v1 < k; v1++) {
        const a1 = (u1 + 0.5) / k - 0.5, b1 = (v1 + 0.5) / k - 0.5;
        const x1 = pi.cx + pi.du[0] * a1 + pi.dv[0] * b1 + pi.nx * nudge, y1 = pi.cy + pi.du[1] * a1 + pi.dv[1] * b1 + pi.ny * nudge, z1 = pi.cz + pi.du[2] * a1 + pi.dv[2] * b1 + pi.nz * nudge;
        for (let u2 = 0; u2 < k; u2++) for (let v2 = 0; v2 < k; v2++) {
          const a2 = (u2 + 0.5) / k - 0.5, b2 = (v2 + 0.5) / k - 0.5;
          const x2 = pj.cx + pj.du[0] * a2 + pj.dv[0] * b2 + pj.nx * nudge, y2 = pj.cy + pj.du[1] * a2 + pj.dv[1] * b2 + pj.ny * nudge, z2 = pj.cz + pj.du[2] * a2 + pj.dv[2] * b2 + pj.nz * nudge;
          const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1, r2 = dx * dx + dy * dy + dz * dz;
          const c1 = pi.nx * dx + pi.ny * dy + pi.nz * dz, c2 = -(pj.nx * dx + pj.ny * dy + pj.nz * dz);
          if (c1 <= 0 || c2 <= 0 || r2 < 1e-12) continue;
          if (needVis && !visAll(x1, y1, z1, x2, y2, z2)) continue;
          s += c1 * c2 / (r2 * r2);
        }
      }
      const v = s * pj.A / (k * k) / (k * k) / Math.PI;
      F[i * N + j] = v; sum += v;
    }
    if (sum > 0) for (let j = 0; j < N; j++) F[i * N + j] /= sum;
    if (progress && i % 200 === 0) progress(0.15 + 0.45 * i / N, 'Formfaktoren');
  }

  // ---- radiosity, Gauss-Seidel
  const M = new Float64Array(N);
  for (let i = 0; i < N; i++) M[i] = P[i].rho * EdP[i];
  let it = 0;
  for (; it < 400; it++) {
    let mx = 0, mm = 0;
    for (let i = 0; i < N; i++) {
      let s = 0; const o = i * N;
      for (let j = 0; j < N; j++) s += F[o + j] * M[j];
      const nv = P[i].rho * (EdP[i] + s);
      mx = Math.max(mx, Math.abs(nv - M[i])); mm = Math.max(mm, nv); M[i] = nv;
    }
    if (mx <= 1e-6 * mm || mm === 0) break;
  }
  const EiP = new Float64Array(N);
  for (let i = 0; i < N; i++) { let s = 0; const o = i * N; for (let j = 0; j < N; j++) s += F[o + j] * M[j]; EiP[i] = s; }
  progress?.(0.65, 'Nutzebene');

  // ---- work plane
  const pointE = (x: number, y: number): [number, number] => [Ed(x, y, hn, 0, 0, 1) * mf, EinAt(x, y, hn, 0, 0, 1) * mf];

  /** indirect illuminance at a point with any normal (no maintenance factor) */
  const EinAt = (px: number, py: number, pz: number, qx: number, qy: number, qz: number) => {
    let s = 0, w = 0;
    for (let j = 0; j < N; j++) {
      const pj = P[j];
      const dx0 = pj.cx - px, dy0 = pj.cy - py, dz0 = pj.cz - pz;
      const d = Math.sqrt(dx0 * dx0 + dy0 * dy0 + dz0 * dz0), k = d < 1.2 * pj.sz ? 4 : d < 2.5 * pj.sz ? 2 : 1;
      let f = 0;
      for (let u = 0; u < k; u++) for (let v = 0; v < k; v++) {
        const a2 = (u + 0.5) / k - 0.5, b2 = (v + 0.5) / k - 0.5;
        const dx = dx0 + pj.du[0] * a2 + pj.dv[0] * b2 + pj.nx * nudge, dy = dy0 + pj.du[1] * a2 + pj.dv[1] * b2 + pj.ny * nudge, dz = dz0 + pj.du[2] * a2 + pj.dv[2] * b2 + pj.nz * nudge;
        const r2 = dx * dx + dy * dy + dz * dz, c1 = qx * dx + qy * dy + qz * dz, c2 = -(pj.nx * dx + pj.ny * dy + pj.nz * dz);
        if (c1 <= 0 || c2 <= 0) continue;
        if (needVis && !visAll(px, py, pz, px + dx, py + dy, pz + dz)) continue;
        f += c1 * c2 / (r2 * r2);
      }
      f *= pj.A / (k * k) / Math.PI;
      s += f * M[j]; w += f;
    }
    return w > 0 ? s / w : 0;
  };

  // ---- UGR at observer positions (CIE 117): UGR = 8 lg(0.25 / Lb * sum(L^2 w / p^2)),
  // Lb = indirect vertical illuminance at the eye / pi, initial values, Guth position index (Kim et al. approximation)
  const ugr: UgrResult[] = (R.observers || []).map((o) => {
    const h = Math.min(H - 0.05, Math.max(0.1, o.h));
    const vx = Math.cos(o.dir * D2R), vy = Math.sin(o.dir * D2R);
    const Lb = EinAt(o.x, o.y, h, vx, vy, 0) / Math.PI;
    let sum = 0, n = 0;
    for (const l of LW) {
      const dx = o.x - l.x, dy = o.y - l.y, dz = h - l.z, r2 = dx * dx + dy * dy + dz * dz, r = Math.sqrt(r2);
      const sx = -dx, sy = -dy, sz = -dz;
      const fwd = sx * vx + sy * vy, lat = -sx * vy + sy * vx;
      if (fwd <= 1e-6 || sz <= 1e-6) continue;
      if (needVis && !visAll(o.x, o.y, h, l.x, l.y, l.z)) continue;
      const cg = Math.min(1, Math.max(-1, -dz / r));
      if (cg <= 1e-4) continue;
      let C = Math.atan2(dx * l.lyx + dy * l.lyy, dx * l.lxx + dy * l.lxy) * R2D;
      if (C < 0) C += 360;
      const I = l.I(C, Math.acos(cg) * R2D);
      if (I <= 0) continue;
      const Ap = l.A * cg;
      const beta = Math.acos(Math.min(1, fwd / r)) * R2D, alpha = Math.atan2(Math.abs(lat), sz) * R2D;
      const p = guthIndex(alpha, beta);
      sum += (I * I / (Ap * r2)) / (p * p);
      n++;
    }
    const val = Lb > 0 && sum > 0 ? 8 * Math.log10(0.25 / Lb * sum) : null;
    return { ...o, h, ugr: val, Lb, n };
  });

  // EN 12464-1 grid inside the polygon, minus border zone
  const b = Math.max(0, R.border);
  const gx0 = bb.x0 + b, gx1 = bb.x1 - b, gy0 = bb.y0 + b, gy1 = bb.y1 - b;
  const dmax = Math.max(0.1, gx1 - gx0, gy1 - gy0);
  const p = Math.min(10, 0.2 * Math.pow(5, Math.log10(dmax)));
  const ngx = Math.max(1, Math.ceil((gx1 - gx0) / p)), ngy = Math.max(1, Math.ceil((gy1 - gy0) / p));
  const xs = Array.from({ length: ngx }, (_, i) => gx0 + (i + 0.5) * (gx1 - gx0) / ngx);
  const ys = Array.from({ length: ngy }, (_, j) => gy0 + (j + 0.5) * (gy1 - gy0) / ngy);
  const gv: (number | null)[] = [];
  let sd = 0, si = 0;
  const G: number[] = [];
  for (let j = 0; j < ngy; j++) for (let i = 0; i < ngx; i++) {
    const x = xs[i], y = ys[j];
    if (!inside(poly, x, y) || distToPoly(poly, x, y) < b - 1e-9 || inBox(x, y, hn)) { gv.push(null); continue; }
    const [d, e] = pointE(x, y);
    gv.push(d + e); G.push(d + e); sd += d; si += e;
  }
  progress?.(0.8, 'Falschfarben');
  // display grid
  const dd = Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0) / (inp.quality >= 2 ? 64 : 46);
  const cols = Math.max(1, Math.ceil((bb.x1 - bb.x0) / dd)), rows = Math.max(1, Math.ceil((bb.y1 - bb.y0) / dd));
  const disp: (number | null)[] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const x = bb.x0 + (i + 0.5) * dd, y = bb.y0 + (j + 0.5) * dd;
    if (!inside(poly, x, y) || inBox(x, y, hn)) { disp.push(null); continue; }
    const [d, e] = pointE(x, y); disp.push(d + e);
  }

  // ---- task areas on furniture tops (EN 12464-1 grid on the top surface)
  const tasks: TaskResult[] = B.filter((b) => b.f.task).map((b) => {
    const w = 2 * b.hw, dd2 = 2 * b.hd, dm = Math.max(w, dd2), pp = Math.min(10, 0.2 * Math.pow(5, Math.log10(Math.max(0.1, dm))));
    const nu = Math.max(1, Math.ceil(w / pp)), nv = Math.max(1, Math.ceil(dd2 / pp));
    const pts: [number, number, number][] = [];
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const lx = ((i + 0.5) / nu - 0.5) * w, ly = ((j + 0.5) / nv - 0.5) * dd2;
      const x = b.cx + lx * b.c - ly * b.s, y = b.cy + lx * b.s + ly * b.c, z = b.z1 + 1e-4;
      if (!inside(poly, x, y) || inBox(x, y, z + 0.001)) continue;
      pts.push([x, y, (Ed(x, y, z, 0, 0, 1) + EinAt(x, y, z, 0, 0, 1)) * mf]);
    }
    const vals = pts.map((q) => q[2]), Em_ = vals.length ? vals.reduce((a, c) => a + c, 0) / vals.length : 0;
    const mn = vals.length ? Math.min(...vals) : 0, mx = vals.length ? Math.max(...vals) : 0;
    return { id: b.f.id, name: b.f.name, Em: Em_, Emin: mn, Emax: mx, U0: Em_ > 0 ? mn / Em_ : 0, n: pts.length, pts };
  });

  // ---- summary
  const Em = G.length ? G.reduce((s, v) => s + v, 0) / G.length : 0;
  const Emin = G.length ? Math.min(...G) : 0, Emax = G.length ? Math.max(...G) : 0;
  const surfaces: SurfaceResult[] = surfNames.map((sn, k) => {
    let A = 0, Es = 0, mn = Infinity, mx = 0;
    P.forEach((q, i) => { if (q.s !== k) return; const e = (EdP[i] + EiP[i]) * mf; A += q.A; Es += e * q.A; mn = Math.min(mn, e); mx = Math.max(mx, e); });
    const Ea = A ? Es / A : 0;
    return { name: sn.name, rho: sn.rho, E: Ea, Emin: Number.isFinite(mn) ? mn : 0, Emax: mx, L: sn.rho * Ea / Math.PI };
  });
  let hit = 0;
  P.forEach((q, i) => { hit += EdP[i] * q.A; });
  const patchOut: PatchOut[] = P.map((q, i) => ({ c: [q.cx, q.cy, q.cz], du: q.du, dv: q.dv, n: [q.nx, q.ny, q.nz], L: q.rho * (EdP[i] + EiP[i]) * mf / Math.PI, s: q.s }));
  progress?.(1, 'fertig');
  return {
    roomId: R.id, time: new Date().toISOString(), n: nLum,
    Em, Emin, Emax, U0: Em > 0 ? Emin / Em : 0, Ud: Emax > 0 ? Emin / Emax : 0, p,
    grid: { xs, ys, vals: gv },
    disp: { x0: bb.x0, y0: bb.y0, dx: dd, cols, rows, vals: disp },
    surfaces, power, area: Afl,
    dirShare: sd + si > 0 ? sd / (sd + si) : 0, balance: totalFlux > 0 ? hit / totalFlux : 0,
    patches: N, seconds: (performance.now() - t0) / 1000, quality: inp.quality, patchOut, ugr, tasks,
  };
}

function polyArea(p: V2[]) {
  let s = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1];
  return s / 2;
}
