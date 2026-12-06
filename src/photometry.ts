import type { LumType, ManualSpec, Phot, Sym } from './types';
import { uid } from './util';

const D2R = Math.PI / 180;

export interface Compiled {
  I: (C: number, g: number) => number;
  flux: number;
  down: number;
}

const NC = 144, NG = 360; // 2.5 deg C, 0.5 deg gamma

/** Compiles a distribution into a fast lookup table I(C, gamma) in cd. */
export function compile(p: Phot): Compiled {
  const fold: (c: number) => number = ({
    full: (c: number) => c,
    axial: () => 0,
    sym2: (c: number) => (c > 180 ? 360 - c : c),
    sym3: (c: number) => (c < 90 ? 180 - c : c > 270 ? 540 - c : c),
    sym4: (c: number) => { c = c > 180 ? 360 - c : c; return c > 90 ? 180 - c : c; },
  } as Record<Sym, (c: number) => number>)[p.sym] || ((c: number) => c);
  const { cs, gs, vals: V } = p;
  const nc = cs.length, ng = gs.length;
  const seg = (a: number[], v: number) => { let j = 0; while (j < a.length - 2 && v > a[j + 1]) j++; return j; };
  const slowG = (row: number[], g: number) => {
    if (ng === 1) return row[0];
    if (g < gs[0]) return gs[0] <= 1e-6 ? row[0] : 0;
    if (g > gs[ng - 1]) return gs[ng - 1] >= 180 - 1e-6 ? row[ng - 1] : 0;
    const j = seg(gs, g), t = (g - gs[j]) / ((gs[j + 1] - gs[j]) || 1);
    return row[j] + (row[j + 1] - row[j]) * t;
  };
  const slow = (C: number, g: number) => {
    let c = fold(((C % 360) + 360) % 360);
    if (nc === 1) return slowG(V[0], g);
    if (p.sym === 'full' && c > cs[nc - 1]) {
      const span = 360 + cs[0] - cs[nc - 1], t = (c - cs[nc - 1]) / (span || 1);
      return slowG(V[nc - 1], g) * (1 - t) + slowG(V[0], g) * t;
    }
    if (c < cs[0]) c = cs[0];
    if (c > cs[nc - 1]) c = cs[nc - 1];
    const j = seg(cs, c), t = (c - cs[j]) / ((cs[j + 1] - cs[j]) || 1);
    return slowG(V[j], g) * (1 - t) + slowG(V[j + 1], g) * t;
  };
  const T = new Float32Array((NC + 1) * (NG + 1));
  for (let i = 0; i <= NC; i++) for (let j = 0; j <= NG; j++) T[i * (NG + 1) + j] = Math.max(0, slow(i * 2.5, j * 0.5));
  const I = (C: number, g: number) => {
    const fc = C / 2.5, fg = g * 2;
    let i = fc | 0, j = fg | 0;
    if (i >= NC) i = NC - 1; if (i < 0) i = 0;
    if (j >= NG) j = NG - 1; if (j < 0) j = 0;
    const tc = fc - i, tg = fg - j, k = i * (NG + 1) + j;
    return (T[k] * (1 - tg) + T[k + 1] * tg) * (1 - tc) + (T[k + NG + 1] * (1 - tg) + T[k + NG + 2] * tg) * tc;
  };
  let flux = 0, down = 0;
  for (let i = 0; i < NC; i++) for (let j = 0; j < NG; j++) {
    const g = (j + 0.5) * 0.5, v = I((i + 0.5) * 2.5, g) * Math.sin(g * D2R) * (0.5 * D2R) * (2.5 * D2R);
    flux += v; if (g < 90) down += v;
  }
  return { I, flux, down: flux > 0 ? down / flux : 0 };
}

const nf = (v: unknown) => { const x = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? x : NaN; };

export function parseLDT(txt: string, fileName = ''): LumType {
  const L = txt.split(/\r?\n/);
  let i = 0;
  const ln = () => (L[i++] ?? '').trim(), nm = () => nf(ln());
  const man = ln(); nm();
  const isym = nm(), Mc = nm(); nm(); const Ng = nm(); nm();
  ln(); const name = ln(); ln(); ln(); ln();
  const len = nm(), wid = nm(); nm(); const la = nm(), lb = nm();
  ln(); ln(); ln(); ln(); nm();
  const lorl = nm(); const conv = nm() || 1; nm();
  const sets = Math.abs(Math.round(nm())) || 1, fl: number[] = [], w: number[] = [];
  for (let k = 0; k < sets; k++) ln();
  for (let k = 0; k < sets; k++) ln();
  for (let k = 0; k < sets; k++) fl.push(nm());
  for (let k = 0; k < sets; k++) ln();
  for (let k = 0; k < sets; k++) ln();
  for (let k = 0; k < sets; k++) w.push(nm());
  for (let k = 0; k < 10; k++) ln();
  const t = L.slice(i).join(' ').trim().split(/\s+/).map(nf);
  if (!(Mc >= 1 && Ng >= 2)) throw new Error('Kopfzeilen der LDT-Datei nicht lesbar');
  const cA = t.slice(0, Mc), gA = t.slice(Mc, Mc + Ng), d = t.slice(Mc + Ng);
  let cl: number[];
  if (isym === 1) cl = [0];
  else if (isym === 2) cl = cA.slice(0, Mc / 2 + 1);
  else if (isym === 3) { const k = cA.findIndex((c) => Math.abs(c - 90) < 1e-6); cl = cA.slice(k, k + Mc / 2 + 1); }
  else if (isym === 4) cl = cA.slice(0, Mc / 4 + 1);
  else cl = cA;
  if (d.length < cl.length * Ng || d.slice(0, cl.length * Ng).some((v) => !Number.isFinite(v))) throw new Error('Lichtstärkewerte unvollständig');
  const lampFlux = fl.reduce((s, x) => s + (Number.isFinite(x) ? x : 0), 0) || 1000;
  const f = lampFlux / 1000 * conv;
  const vals = cl.map((_, c) => gA.map((_, g) => d[c * Ng + g] * f));
  const sym = (['full', 'axial', 'sym2', 'sym3', 'sym4'] as Sym[])[isym] || 'full';
  const phot: Phot = { cs: cl, gs: gA, vals, sym };
  const cmp = compile(phot);
  const declared = lampFlux * (Number.isFinite(lorl) && lorl > 0 ? lorl : 100) / 100;
  return {
    id: uid('t'), name: name || man || fileName || 'LDT-Leuchte', maker: man,
    flux: Number.isFinite(declared) && declared > 0 ? declared : cmp.flux,
    watt: w.reduce((s, x) => s + (Number.isFinite(x) ? x : 0), 0),
    L: ((la || len || 0) / 1000), W: ((lb || wid || la || len || 0) / 1000),
    phot, source: 'ldt', fileName,
  };
}

export function parseIES(txt: string, fileName = ''): LumType {
  const lines = txt.split(/\r?\n/);
  let name = '', maker = '', cat = '', k = 0;
  for (; k < lines.length; k++) {
    const l = lines[k].trim(), m = l.match(/^\[(\w+)\]\s*(.*)$/);
    if (m) {
      if (/^LUMINAIRE$/i.test(m[1])) name = m[2].trim();
      if (/^LUMCAT$/i.test(m[1])) cat = m[2].trim();
      if (/MANUFAC/i.test(m[1])) maker = m[2];
    }
    if (/^TILT\s*=/i.test(l)) break;
  }
  if (k >= lines.length) throw new Error('TILT-Zeile fehlt');
  const tilt = lines[k].split('=')[1].trim().toUpperCase();
  const t = lines.slice(k + 1).join(' ').trim().split(/[\s,]+/).map(nf);
  let p = 0;
  if (tilt === 'INCLUDE') { p++; const n = t[p++]; p += 2 * n; }
  const nL = t[p++], lpl = t[p++], mult = t[p++], nv = t[p++], nh = t[p++], pt = t[p++], un = t[p++], wd = t[p++], lg = t[p++];
  p++; const bf = t[p++]; p++; const watts = t[p++];
  if (pt !== 1) throw new Error('Nur Photometrie Typ C wird unterstützt');
  const vA = t.slice(p, p + nv); p += nv;
  const hA = t.slice(p, p + nh); p += nh;
  const cd = t.slice(p, p + nv * nh);
  if (cd.length < nv * nh) throw new Error('Lichtstärkewerte unvollständig');
  const vals = hA.map((_, i) => vA.map((_, j) => cd[i * nv + j] * mult * (bf || 1)));
  const f = un === 1 ? 0.3048 : 1, first = hA[0], last = hA[nh - 1];
  const sym: Sym = nh === 1 ? 'axial' : last === 90 ? 'sym4' : first === 90 && last === 270 ? 'sym3' : last === 180 ? 'sym2' : 'full';
  const phot: Phot = { cs: hA, gs: vA, vals, sym };
  const cmp = compile(phot);
  return {
    id: uid('t'), name: (name && cat && !name.includes(cat) ? `${name} (${cat})` : name || cat) || fileName || 'IES-Leuchte', maker,
    flux: lpl > 0 ? cmp.flux : cmp.flux, watt: Number.isFinite(watts) ? watts : 0,
    L: Math.abs(lg) * f, W: Math.abs(wd) * f, phot, source: 'ies', fileName,
  };
}

export function parseLumFile(txt: string, fileName: string): LumType {
  if (/\.ies$/i.test(fileName) || /^IESNA|^\s*TILT\s*=/im.test(txt)) return parseIES(txt, fileName);
  return parseLDT(txt, fileName);
}

/** Builds a distribution from a manual specification, scaled to the given luminaire flux. */
export function manualPhot(spec: ManualSpec, flux: number): Phot {
  if (spec.mode === 'table' && spec.table && spec.table.length >= 2) {
    const rows = [...spec.table].sort((a, b) => a.g - b.g);
    const gs = rows.map((r) => r.g);
    const c0 = rows.map((r) => Math.max(0, r.c0) * flux / 1000), c90 = rows.map((r) => Math.max(0, r.c90) * flux / 1000);
    return { cs: [0, 90], gs, vals: [c0, c90], sym: 'sym4' };
  }
  const gs = Array.from({ length: 181 }, (_, i) => i);
  const n = spec.n ?? 3, down = spec.down ?? 0.7;
  const fn = (g: number) => {
    const r = g * D2R, c = Math.cos(r);
    switch (spec.mode) {
      case 'deep': return g < 90 ? Math.pow(c, n) : 0;
      case 'wide': return g < 90 ? Math.pow(c, 0.6) : 0;
      case 'dirind': return g < 90 ? down * c : (1 - down) * -c;
      default: return g < 90 ? c : 0;
    }
  };
  const row = gs.map(fn);
  const base: Phot = { cs: [0], gs, vals: [row], sym: 'axial' };
  const s = flux / compile(base).flux;
  return { cs: [0], gs, vals: [row.map((v) => v * s)], sym: 'axial' };
}

export function genericTypes(): LumType[] {
  const mk = (name: string, flux: number, watt: number, L: number, W: number, spec: ManualSpec): LumType => ({
    id: uid('t'), name, maker: 'Generisch (Beispiel)', flux, watt, L, W, phot: manualPhot(spec, flux), source: 'generic', manual: spec,
  });
  return [
    mk('LED-Panel 62 × 62 cm, breitstrahlend', 3600, 29, 0.6, 0.6, { mode: 'lambert' }),
    mk('Downlight Ø 20 cm, tiefstrahlend', 2000, 17, 0.18, 0.18, { mode: 'deep', n: 3 }),
    mk('Lichtband 1.5 m, breitstrahlend', 5200, 38, 1.5, 0.1, { mode: 'wide' }),
  ];
}

/** cos^n exponent for a beam angle (full angle at 50 % of the peak intensity) */
export const nForBeam = (beamDeg: number) => Math.log(0.5) / Math.log(Math.cos(beamDeg / 2 * Math.PI / 180));

/**
 * Catalogue of generic luminaires with typical data-sheet values (flux, power, size, beam angle),
 * e.g. 625 panels 3600 to 4300 lm at 110 to 130 lm/W, high bays 15 000 to 30 000 lm at 100 to 150 lm/W.
 * Not real products: for a binding design load the manufacturer's LDT or IES file.
 */
export function genericCatalog(): LumType[] {
  const G = 'Generisch (typische Werte)';
  const mk = (key: string, name: string, flux: number, watt: number, L: number, W: number, spec: ManualSpec): LumType =>
    ({ id: 'gen-' + key, name, maker: G, flux, watt, L, W, phot: manualPhot(spec, flux), source: 'generic', manual: spec });
  const beam = (b: number): ManualSpec => ({ mode: 'deep', n: nForBeam(b) });
  return [
    mk('panel-opal', 'LED-Panel 625 × 625 opal, 120°', 3600, 30, 0.6, 0.6, { mode: 'lambert' }),
    mk('panel-prism', 'LED-Panel 625 × 625 Mikroprisma UGR<19, 90°', 4300, 36, 0.6, 0.6, beam(90)),
    mk('panel-1200', 'LED-Panel 1200 × 300 opal', 4000, 33, 1.2, 0.3, { mode: 'lambert' }),
    mk('linear-prism', 'Anbau-Langfeldleuchte 1500 mm Mikroprisma, 90°', 5200, 38, 1.5, 0.08, beam(90)),
    mk('linear-opal', 'Anbau-Langfeldleuchte 1500 mm opal', 5000, 38, 1.5, 0.08, { mode: 'lambert' }),
    mk('band', 'Lichtband 1500 mm, breitstrahlend', 5200, 38, 1.5, 0.1, { mode: 'wide' }),
    mk('pend-70', 'Pendelleuchte 1500 mm direkt/indirekt 70/30', 6000, 45, 1.5, 0.2, { mode: 'dirind', down: 0.7 }),
    mk('pend-50', 'Pendelleuchte 1500 mm direkt/indirekt 50/50', 8000, 60, 1.5, 0.25, { mode: 'dirind', down: 0.5 }),
    mk('floor-ind', 'Stehleuchte direkt/indirekt 20/80', 10000, 80, 0.4, 0.4, { mode: 'dirind', down: 0.2 }),
    mk('dl-1000', 'Downlight Ø 150, 1000 lm, 100°', 1000, 9, 0.15, 0.15, beam(100)),
    mk('dl-2000', 'Downlight Ø 200, 2000 lm, 100°', 2000, 18, 0.2, 0.2, beam(100)),
    mk('dl-3000-60', 'Downlight Ø 200, 3000 lm, 60°', 3000, 25, 0.2, 0.2, beam(60)),
    mk('dl-refl-40', 'Downlight Reflektor, 2000 lm, 40°', 2000, 20, 0.15, 0.15, beam(40)),
    mk('spot-25', 'Stromschienenstrahler 25°, 2500 lm', 2500, 25, 0.1, 0.1, beam(25)),
    mk('spot-15', 'Stromschienenstrahler 15°, 1500 lm', 1500, 15, 0.08, 0.08, beam(15)),
    mk('round-350', 'Decken- und Wandleuchte rund Ø 350 opal', 2500, 22, 0.35, 0.35, { mode: 'lambert' }),
    mk('wet-1500', 'Feuchtraumleuchte 1500 mm IP65', 4800, 36, 1.5, 0.1, { mode: 'wide' }),
    mk('hb-15k', 'Hallenstrahler 15 000 lm, 90°', 15000, 110, 0.4, 0.4, beam(90)),
    mk('hb-20k', 'Hallenstrahler 20 000 lm, 70°', 20000, 150, 0.45, 0.45, beam(70)),
    mk('hb-30k', 'Hallenstrahler 30 000 lm, 110°', 30000, 220, 0.5, 0.5, beam(110)),
  ];
}
