/**
 * Reads DWG (LibreDWG, WebAssembly) and DXF (dxf-parser) files and flattens all
 * model-space geometry (blocks resolved) into 2D line segments with layer names.
 */
import DxfParser from 'dxf-parser';

export interface CadData {
  segs: Float32Array;
  layerOf: Uint16Array;
  layers: string[];
  /** INSUNITS code: 1 inch, 2 feet, 4 mm, 5 cm, 6 m, 0 unknown */
  units: number;
  ext: { x0: number; y0: number; x1: number; y1: number };
  counts: Record<string, number>;
}

type P = { x: number; y: number };
type Ent =
  | { t: 'line'; a: P; b: P; layer: string }
  | { t: 'poly'; pts: (P & { bulge?: number })[]; closed: boolean; layer: string }
  | { t: 'arc'; c: P; r: number; a0: number; a1: number; layer: string }
  | { t: 'ellipse'; c: P; maj: P; ratio: number; a0: number; a1: number; layer: string }
  | { t: 'insert'; name: string; p: P; sx: number; sy: number; rot: number; cols: number; rows: number; cs: number; rs: number; layer: string };
interface Doc { ents: Ent[]; blocks: Map<string, { base: P; ents: Ent[] }>; units: number; counts: Record<string, number> }

// affine [a b c d e f]: x' = a x + c y + e, y' = b x + d y + f
type M = [number, number, number, number, number, number];
const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const tr = (x: number, y: number): M => [1, 0, 0, 1, x, y];
const rotm = (a: number): M => [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0];
const scl = (x: number, y: number): M => [x, 0, 0, y, 0, 0];

function flatten(doc: Doc): CadData {
  const out: number[] = [], lay: number[] = [], layers: string[] = [], li = new Map<string, number>();
  const L = (n: string) => { let i = li.get(n); if (i == null) { i = layers.length; layers.push(n); li.set(n, i); } return i; };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const MAX = 2_000_000;
  const seg = (m: M, a: P, b: P, l: number) => {
    if (out.length >= MAX * 4) return;
    const ax = m[0] * a.x + m[2] * a.y + m[4], ay = m[1] * a.x + m[3] * a.y + m[5];
    const bx = m[0] * b.x + m[2] * b.y + m[4], by = m[1] * b.x + m[3] * b.y + m[5];
    if (![ax, ay, bx, by].every(Number.isFinite)) return;
    out.push(ax, ay, bx, by); lay.push(l);
    x0 = Math.min(x0, ax, bx); y0 = Math.min(y0, ay, by); x1 = Math.max(x1, ax, bx); y1 = Math.max(y1, ay, by);
  };
  const arcPts = (c: P, r: number, a0: number, a1: number): P[] => {
    let sw = a1 - a0; while (sw <= 0) sw += Math.PI * 2;
    const n = Math.max(6, Math.ceil(sw / (Math.PI / 18)));
    return Array.from({ length: n + 1 }, (_, i) => { const a = a0 + sw * i / n; return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) }; });
  };
  const walk = (ents: Ent[], m: M, inherit: string | null, depth: number) => {
    for (const e of ents) {
      const ln = e.layer === '0' && inherit ? inherit : e.layer || '0';
      const l = L(ln);
      if (e.t === 'line') seg(m, e.a, e.b, l);
      else if (e.t === 'poly') {
        const n = e.pts.length;
        for (let i = 0; i < (e.closed ? n : n - 1); i++) {
          const a = e.pts[i], b = e.pts[(i + 1) % n], bu = a.bulge || 0;
          if (Math.abs(bu) > 1e-9) {
            const th = 4 * Math.atan(bu), dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
            if (d < 1e-12) continue;
            const r = d / (2 * Math.sin(th / 2)), h = r * Math.cos(th / 2);
            const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, c = { x: mx - h * dy / d, y: my + h * dx / d };
            const sa = Math.atan2(a.y - c.y, a.x - c.x), steps = Math.max(4, Math.ceil(Math.abs(th) / (Math.PI / 18)));
            let prev = a;
            for (let k = 1; k <= steps; k++) { const ang = sa + th * k / steps; const q = k === steps ? b : { x: c.x + Math.abs(r) * Math.cos(ang), y: c.y + Math.abs(r) * Math.sin(ang) }; seg(m, prev, q, l); prev = q; }
          } else seg(m, a, b, l);
        }
      } else if (e.t === 'arc') {
        const pts = arcPts(e.c, e.r, e.a0, e.a1);
        for (let i = 1; i < pts.length; i++) seg(m, pts[i - 1], pts[i], l);
      } else if (e.t === 'ellipse') {
        const mr = Math.hypot(e.maj.x, e.maj.y), ang = Math.atan2(e.maj.y, e.maj.x), mi = mr * e.ratio;
        let sw = e.a1 - e.a0; while (sw <= 0) sw += Math.PI * 2;
        const n = Math.max(12, Math.ceil(sw / (Math.PI / 24)));
        let prev: P | null = null;
        for (let i = 0; i <= n; i++) {
          const t = e.a0 + sw * i / n, lx = mr * Math.cos(t), ly = mi * Math.sin(t);
          const q = { x: e.c.x + lx * Math.cos(ang) - ly * Math.sin(ang), y: e.c.y + lx * Math.sin(ang) + ly * Math.cos(ang) };
          if (prev) seg(m, prev, q, l); prev = q;
        }
      } else if (e.t === 'insert' && depth < 8) {
        const blk = doc.blocks.get(e.name);
        if (!blk || /^\*[DdTt]/.test(e.name)) continue;
        for (let c = 0; c < Math.max(1, e.cols); c++) for (let r = 0; r < Math.max(1, e.rows); r++) {
          const mm = mul(m, mul(tr(e.p.x, e.p.y), mul(rotm(e.rot), mul(tr(c * e.cs, r * e.rs), mul(scl(e.sx || 1, e.sy || 1), tr(-blk.base.x, -blk.base.y))))));
          walk(blk.ents, mm, ln, depth + 1);
        }
      }
    }
  };
  walk(doc.ents, [1, 0, 0, 1, 0, 0], null, 0);
  return {
    segs: new Float32Array(out), layerOf: new Uint16Array(lay), layers, units: doc.units,
    ext: { x0, y0, x1, y1 }, counts: doc.counts,
  };
}

const pt = (p: any): P => ({ x: +(p?.x ?? 0), y: +(p?.y ?? 0) });
const cnt = (c: Record<string, number>, t: string) => { c[t] = (c[t] || 0) + 1; };

// ---------------- DXF
export function readDXF(text: string): CadData {
  const dxf: any = new DxfParser().parseSync(text);
  if (!dxf) throw new Error('DXF-Datei nicht lesbar');
  const counts: Record<string, number> = {};
  const conv = (es: any[]): Ent[] => {
    const r: Ent[] = [];
    for (const e of es || []) {
      cnt(counts, e.type);
      if (e.inPaperSpace) continue;
      const layer = e.layer || '0';
      switch (e.type) {
        case 'LINE': if (e.vertices?.length >= 2) r.push({ t: 'line', a: pt(e.vertices[0]), b: pt(e.vertices[1]), layer }); break;
        case 'LWPOLYLINE': case 'POLYLINE':
          if (e.vertices?.length >= 2) r.push({ t: 'poly', pts: e.vertices.map((v: any) => ({ ...pt(v), bulge: v.bulge || 0 })), closed: !!e.shape, layer }); break;
        case 'ARC': r.push({ t: 'arc', c: pt(e.center), r: e.radius, a0: e.startAngle, a1: e.endAngle, layer }); break;
        case 'CIRCLE': r.push({ t: 'arc', c: pt(e.center), r: e.radius, a0: 0, a1: Math.PI * 2, layer }); break;
        case 'ELLIPSE': r.push({ t: 'ellipse', c: pt(e.center), maj: pt(e.majorAxisEndPoint), ratio: e.axisRatio, a0: e.startAngle ?? 0, a1: e.endAngle ?? Math.PI * 2, layer }); break;
        case 'SPLINE': { const ps = (e.fitPoints?.length ? e.fitPoints : e.controlPoints) || []; if (ps.length >= 2) r.push({ t: 'poly', pts: ps.map(pt), closed: !!e.closed, layer }); break; }
        case 'INSERT': r.push({ t: 'insert', name: e.name, p: pt(e.position), sx: e.xScale ?? 1, sy: e.yScale ?? 1, rot: (e.rotation || 0) * Math.PI / 180, cols: e.columnCount || 1, rows: e.rowCount || 1, cs: e.columnSpacing || 0, rs: e.rowSpacing || 0, layer }); break;
      }
    }
    return r;
  };
  const blocks = new Map<string, { base: P; ents: Ent[] }>();
  for (const [name, b] of Object.entries<any>(dxf.blocks || {})) blocks.set(name, { base: pt(b.position), ents: conv(b.entities || []) });
  const ents = conv(dxf.entities || []);
  return flatten({ ents, blocks, units: +(dxf.header?.$INSUNITS ?? 0), counts });
}

// ---------------- DWG
let dwgLib: any = null;
export async function readDWG(data: Uint8Array): Promise<CadData> {
  const mod: any = await import('@mlightcad/libredwg-web');
  if (!dwgLib) dwgLib = await mod.LibreDwg.create('.');
  const dwg = dwgLib.dwg_read_data(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), mod.Dwg_File_Type.DWG);
  if (!dwg) throw new Error('DWG-Datei nicht lesbar');
  const db: any = dwgLib.convert(dwg);
  try { dwgLib.dwg_free(dwg); } catch { /* ignore */ }
  const counts: Record<string, number> = {};
  const conv = (es: any[]): Ent[] => {
    const r: Ent[] = [];
    for (const e of es || []) {
      cnt(counts, e.type);
      if (e.isInPaperSpace) continue;
      const layer = e.layer || '0';
      switch (e.type) {
        case 'LINE': r.push({ t: 'line', a: pt(e.startPoint), b: pt(e.endPoint), layer }); break;
        case 'LWPOLYLINE': if (e.vertices?.length >= 2) r.push({ t: 'poly', pts: e.vertices.map((v: any) => ({ ...pt(v), bulge: v.bulge || 0 })), closed: !!(e.flag & 1) || !!(e.flag & 512), layer }); break;
        case 'POLYLINE2D': case 'POLYLINE3D': if (e.vertices?.length >= 2) r.push({ t: 'poly', pts: e.vertices.map((v: any) => ({ ...pt(v), bulge: v.bulge || 0 })), closed: !!(e.flag & 1), layer }); break;
        case 'ARC': r.push({ t: 'arc', c: pt(e.center), r: e.radius, a0: e.startAngle, a1: e.endAngle, layer }); break;
        case 'CIRCLE': r.push({ t: 'arc', c: pt(e.center), r: e.radius, a0: 0, a1: Math.PI * 2, layer }); break;
        case 'ELLIPSE': r.push({ t: 'ellipse', c: pt(e.center), maj: pt(e.majorAxisEndPoint), ratio: e.axisRatio, a0: e.startAngle ?? 0, a1: e.endAngle ?? Math.PI * 2, layer }); break;
        case 'SPLINE': { const ps = (e.fitPoints?.length ? e.fitPoints : e.controlPoints) || []; if (ps.length >= 2) r.push({ t: 'poly', pts: ps.map(pt), closed: !!(e.flag & 1), layer }); break; }
        case 'INSERT': r.push({ t: 'insert', name: e.name, p: pt(e.insertionPoint), sx: e.xScale ?? 1, sy: e.yScale ?? 1, rot: e.rotation || 0, cols: e.columnCount || 1, rows: e.rowCount || 1, cs: e.columnSpacing || 0, rs: e.rowSpacing || 0, layer }); break;
      }
    }
    return r;
  };
  const blocks = new Map<string, { base: P; ents: Ent[] }>();
  for (const b of db.tables?.BLOCK_RECORD?.entries || []) {
    if (!b?.name || /^\*(Model|Paper)_Space/i.test(b.name)) continue;
    blocks.set(b.name, { base: pt(b.basePoint), ents: conv(b.entities || []) });
  }
  const ents = conv((db.entities || []).filter((e: any) => !e.isInPaperSpace));
  return flatten({ ents, blocks, units: +(db.header?.INSUNITS ?? 0), counts });
}

export const UNIT_NAMES: Record<number, string> = { 0: 'unbekannt', 1: 'Zoll', 2: 'Fuss', 4: 'mm', 5: 'cm', 6: 'm' };
export const UNIT_FACTOR: Record<number, number> = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1 };

/** Guess units from the drawing size when the header says nothing. */
export function guessUnits(d: CadData): number {
  if (UNIT_FACTOR[d.units]) return d.units;
  const span = Math.max(d.ext.x1 - d.ext.x0, d.ext.y1 - d.ext.y0);
  if (span > 2000) return 4;
  if (span > 200) return 5;
  return 6;
}
