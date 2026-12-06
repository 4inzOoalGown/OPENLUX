import { calcRoom, guthIndex } from '../src/calc/engine';
import { manualPhot, parseLDT, compile, genericCatalog } from '../src/photometry';
import { SegIndex, findSnap, parseDim } from '../src/ui/snap';
import { parseZPF } from '../src/library';
import { regionFromWalls, area as polyArea2 } from '../src/geometry';
import type { LumType, Room } from '../src/types';

let fails = 0;
const check = (name: string, got: number, want: number, tolPct: number) => {
  const dev = Math.abs(got - want) / Math.abs(want) * 100;
  const ok = dev <= tolPct;
  if (!ok) fails++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}: ${got.toFixed(3)} (Soll ${want.toFixed(3)}, Abw. ${dev.toFixed(2)} %, Toleranz ${tolPct} %)`);
};
const room = (poly: [number, number][], o: Partial<Room> = {}): Room => ({ id: 'r', floorId: 'f', name: 'T', poly, height: 3, workplane: 0.8, border: 0.5, rc: 0, rw: 0, rf: 0, mf: 1, targetEm: 500, targetU0: 0.6, ...o });
const type = (id: string, flux: number, mode: 'lambert' | 'deep', L = 0, W = 0): LumType => ({ id, name: id, maker: '', flux, watt: 20, L, W, phot: manualPhot({ mode, n: 3 }, flux), source: 'manual' });

// 1) point source, no reflections: E = I0 / h^2 under the luminaire, I0 = Phi (n+1) / (2 pi)
{
  const t = type('d', 2000, 'deep');
  const res = calcRoom({ room: room([[0, 0], [8, 0], [8, 6], [0, 6]]), lums: [{ x: 4, y: 3, z: 2.95, rot: 0, typeId: 'd' }], types: [t], quality: 1 });
  const gx = res.grid.xs, gy = res.grid.ys;
  const i = gx.findIndex((x) => Math.abs(x - 4) < 1e-6), j = gy.findIndex((y) => Math.abs(y - 3) < 1e-6);
  const h = 2.95 - 0.8, I0 = 2000 * 4 / (2 * Math.PI);
  check('Direktlicht unter der Leuchte', res.grid.vals[j * gx.length + i]!, I0 / h / h, 0.2);
  const dx = gx[i + 1] - 4, r = Math.hypot(dx, h);
  check('Direktlicht schräg (cos^3 · cos / r²)', res.grid.vals[j * gx.length + i + 1]!, I0 * Math.pow(h / r, 4) / r / r, 0.3);
  check('Lichtstrombilanz direkt', res.balance, 1, 0.5);
}

// 2) energy conservation: uniform reflectance rho in a closed room -> mean irradiance = Phi / ((1 - rho) A)
for (const poly of [[[0, 0], [8, 0], [8, 6], [0, 6]], [[0, 0], [8, 0], [8, 3], [4, 3], [4, 7], [0, 7]]] as [number, number][][]) {
  const t = type('p', 3600, 'lambert', 0.6, 0.6);
  const rho = 0.5;
  const lums = poly.length === 4 ? [[2, 1.5], [6, 1.5], [2, 4.5], [6, 4.5]] : [[2, 1.5], [6, 1.5], [2, 5]];
  const res = calcRoom({ room: room(poly, { rc: rho, rw: rho, rf: rho }), lums: lums.map(([x, y]) => ({ x, y, z: 2.95, rot: 0, typeId: 'p' })), types: [t], quality: 1 });
  let EA = 0, A = 0;
  res.patchOut!.forEach((q) => { const a = Math.hypot(...cross(q.du, q.dv)); A += a; EA += q.L * Math.PI / rho * a; });
  check(`Energieerhaltung ${poly.length === 4 ? 'Rechteck' : 'L-Raum'}`, EA / A, lums.length * 3600 / ((1 - rho) * A), 1.5);
}

// 3) occlusion in an L-shaped room: a point behind the inner corner gets no direct light
{
  const t = type('d', 2000, 'deep');
  const L: [number, number][] = [[0, 0], [10, 0], [10, 3], [3, 3], [3, 10], [0, 10]];
  const res = calcRoom({ room: room(L, { border: 0 }), lums: [{ x: 9, y: 1.5, z: 2.95, rot: 0, typeId: 'd' }], types: [t], quality: 1 });
  const gx = res.grid.xs, gy = res.grid.ys;
  let hidden = 0, maxHidden = 0;
  for (let j = 0; j < gy.length; j++) for (let i = 0; i < gx.length; i++) {
    const v = res.grid.vals[j * gx.length + i];
    if (v == null) continue;
    if (gy[j] > 6 && gx[i] < 2) { hidden++; maxHidden = Math.max(maxHidden, v); }
  }
  console.log(`${maxHidden === 0 && hidden > 0 ? 'OK  ' : 'FAIL'} Abschattung im L-Raum: ${hidden} Punkte hinter der Ecke, max ${maxHidden.toFixed(3)} lx (Soll 0 ohne Reflexion)`);
  if (!(maxHidden === 0 && hidden > 0)) fails++;
}

// 4) EULUMDAT parser: lambertian 3000 lm
{
  const g = Array.from({ length: 19 }, (_, i) => i * 5);
  const ldt = ['Test', '1', '1', '1', '0', '19', '5', 'R', 'Lambert 3000', '1', 't.ldt', 'd', '600', '600', '50', '600', '600', '0', '0', '0', '0', '100', '100', '1', '0', '1', '1', 'LED', '3000', '4000', '80', '30', ...Array(10).fill('0.5'), '0', ...g.map(String), ...g.map((x) => (1000 / Math.PI * Math.cos(x * Math.PI / 180)).toFixed(3))].join('\n');
  const t = parseLDT(ldt);
  check('LDT Lichtstrom integriert', compile(t.phot).flux, 3000, 0.3);
  check('LDT Leistung', t.watt, 30, 0.01);
}

// 5) sample office, reflections on, compare with the validated single-file prototype (Em 596 lx)
{
  const t = type('p', 3600, 'lambert', 0.6, 0.6);
  const lums = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) lums.push({ x: (i + 0.5) * 2, y: (j + 0.5) * 2, z: 2.95, rot: 0, typeId: 'p' });
  const res = calcRoom({ room: room([[0, 0], [8, 0], [8, 6], [0, 6]], { rc: 0.7, rw: 0.5, rf: 0.2, mf: 0.8 }), lums, types: [t], quality: 1 });
  check('Büro 8 × 6 m, 12 Panels, Ēm', res.Em, 596, 2);
  console.log(`     Emin ${res.Emin.toFixed(0)}, Emax ${res.Emax.toFixed(0)}, U0 ${res.U0.toFixed(2)}, ${res.patches} Patches, ${res.seconds.toFixed(2)} s`);
}

// 6) UGR: Guth position index against the CIE 117 table (straight ahead, H/R = 0.5 -> 2.86)
check('Guth-Index H/R 0.5, T/R 0', guthIndex(0, Math.atan(0.5) * 180 / Math.PI), 2.86, 2);
check('Guth-Index im Blickzentrum', guthIndex(0, 0), 1, 0.001);

// 7) UGR: engine sum against an independent hand calculation for one luminaire, and plausibility for an office
{
  const t = type('p', 3600, 'lambert', 0.6, 0.6);
  const obs = { x: 4, y: 0.6, h: 1.2, dir: 90 };
  const res = calcRoom({ room: room([[0, 0], [8, 0], [8, 6], [0, 6]], { rc: 0.7, rw: 0.5, rf: 0.2, observers: [obs] }), lums: [{ x: 4, y: 3, z: 2.95, rot: 0, typeId: 'p' }], types: [t], quality: 1 });
  const u = res.ugr![0];
  const dx = 4 - 4, dy = 3 - 0.6, dz = 2.95 - 1.2, r = Math.hypot(dx, dy, dz);
  const cg = dz / r, I0 = 3600 / Math.PI, I = I0 * cg, Ap = 0.36 * cg;
  const beta = Math.acos(dy / r) * 180 / Math.PI, p = guthIndex(0, beta);
  const want = 8 * Math.log10(0.25 / u.Lb * (I * I / (Ap * r * r)) / (p * p));
  check('UGR eine Leuchte gegen Handrechnung', u.ugr!, want, 0.1);

  const lums = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) lums.push({ x: (i + 0.5) * 2, y: (j + 0.5) * 2, z: 2.95, rot: 0, typeId: 'p' });
  const office = calcRoom({ room: room([[0, 0], [8, 0], [8, 6], [0, 6]], { rc: 0.7, rw: 0.5, rf: 0.2, mf: 0.8, observers: [{ x: 4, y: 0.6, h: 1.2, dir: 90 }, { x: 0.6, y: 3, h: 1.2, dir: 0 }] }), lums, types: [t], quality: 1 });
  const g = office.ugr!.map((x) => x.ugr!);
  const okRange = g.every((v) => v > 16 && v < 25);
  console.log(`${okRange ? 'OK  ' : 'FAIL'} UGR Büro mit Opal-Panels (Leuchtdichte ca. 3200 cd/m²): ${g.map((v) => v.toFixed(1)).join(' / ')} (plausibel 16 bis 25)`);
  if (!okRange) fails++;
  const back = calcRoom({ room: room([[0, 0], [8, 0], [8, 6], [0, 6]], { rc: 0.7, rw: 0.5, rf: 0.2, observers: [{ x: 4, y: 5.4, h: 1.2, dir: 90 }] }), lums: [{ x: 4, y: 3, z: 2.95, rot: 0, typeId: 'p' }], types: [t], quality: 1 });
  const ok2 = back.ugr![0].ugr === null && back.ugr![0].n === 0;
  console.log(`${ok2 ? 'OK  ' : 'FAIL'} UGR Leuchte hinter dem Beobachter zählt nicht`);
  if (!ok2) fails++;
}

// 8) furniture: shadow under a table, task area on its top, energy conservation with furniture
{
  const t = type('d', 2000, 'deep');
  const desk = { id: 'desk', floorId: 'f', kind: 'desk', name: 'Tisch', x: 2, y: 2, w: 1.6, d: 0.8, z0: 0.72, z1: 0.75, rot: 0, rho: 0.5, task: true };
  const res = calcRoom({ room: room([[0, 0], [4, 0], [4, 4], [0, 4]], { workplane: 0.5, border: 0 }), lums: [{ x: 2, y: 2, z: 2.95, rot: 0, typeId: 'd' }], types: [t], quality: 1, furniture: [desk] });
  const gx = res.grid.xs, gy = res.grid.ys;
  let under = -1;
  gy.forEach((y, j) => gx.forEach((x, i) => { if (Math.abs(x - 2) < 0.5 && Math.abs(y - 2) < 0.3) under = Math.max(under, res.grid.vals[j * gx.length + i] ?? -1); }));
  const ok1 = under === 0;
  console.log(`${ok1 ? 'OK  ' : 'FAIL'} Schatten unter dem Tisch ohne Reflexion: ${under.toFixed(3)} lx (Soll 0)`);
  if (!ok1) fails++;
  const I0 = 2000 * 4 / (2 * Math.PI), h = 2.95 - 0.75;
  let dev = 0;
  for (const [x, y, e] of res.tasks![0].pts) { const r = Math.hypot(x - 2, y - 2, h); const want = I0 * Math.pow(h / r, 4) / (r * r); dev = Math.max(dev, Math.abs(e - want) / want * 100); }
  const ok2 = dev < 0.3 && res.tasks![0].n > 0;
  console.log(`${ok2 ? 'OK  ' : 'FAIL'} Arbeitsfläche Tischplatte gegen Handrechnung: ${res.tasks![0].n} Punkte, grösste Abweichung ${dev.toFixed(3)} %`);
  if (!ok2) fails++;
  check('Lichtstrombilanz mit Möbeln', res.balance, 1, 1);
}
{
  const t = type('p', 3600, 'lambert', 0.6, 0.6);
  const rho = 0.5;
  const furn = [
    { id: 'a', floorId: 'f', kind: 'desk', name: 'Tisch', x: 2.5, y: 2, w: 1.6, d: 0.8, z0: 0.72, z1: 0.75, rot: 0, rho, task: true },
    { id: 'b', floorId: 'f', kind: 'cab', name: 'Schrank', x: 6, y: 0.3, w: 0.8, d: 0.42, z0: 0, z1: 2, rot: 0, rho, task: false },
    { id: 'c', floorId: 'f', kind: 'wall', name: 'Stellwand', x: 4, y: 4, w: 1.6, d: 0.05, z0: 0, z1: 1.5, rot: 30, rho, task: false },
  ];
  const lums = [[2, 1.5], [6, 1.5], [2, 4.5], [6, 4.5]];
  const res = calcRoom({ room: room([[0, 0], [8, 0], [8, 6], [0, 6]], { rc: rho, rw: rho, rf: rho }), lums: lums.map(([x, y]) => ({ x, y, z: 2.95, rot: 0, typeId: 'p' })), types: [t], quality: 1, furniture: furn });
  let absorbed = 0;
  res.patchOut!.forEach((q) => { const a = Math.hypot(...cross(q.du, q.dv)); absorbed += (1 - rho) * q.L * Math.PI / rho * a; });
  check('Energieerhaltung mit Möbeln (absorbiert = abgegeben)', absorbed, lums.length * 3600, 2);
  console.log(`     Tisch: Ēm ${res.tasks![0].Em.toFixed(0)} lx, U0 ${res.tasks![0].U0.toFixed(2)}, ${res.patches} Patches, ${res.seconds.toFixed(2)} s`);
}

// 9) rooms from walls: inner faces of the walls, closed check
{
  const chain = (pts: [number, number][], t: number) => pts.map((p, i) => { const q = pts[(i + 1) % pts.length]; return { x1: p[0], y1: p[1], x2: q[0], y2: q[1], t }; });
  const rect = regionFromWalls(chain([[0, 0], [6, 0], [6, 4], [0, 4]], 0.2), 3, 2)!;
  check('Raum aus Wänden, Rechteck 6 × 4 m, Wand 20 cm: Fläche', Math.abs(polyArea2(rect)), 5.8 * 3.8, 1.5);
  const okRect = rect.length === 4;
  console.log(`${okRect ? 'OK  ' : 'FAIL'} Raum aus Wänden, Rechteck: ${rect.length} Ecken ${rect.map((p) => p.map((v) => v.toFixed(2)).join('/')).join(' ')}`);
  if (!okRect) fails++;
  const L = regionFromWalls(chain([[0, 0], [10, 0], [10, 3], [3, 3], [3, 10], [0, 10]], 0.2), 1.5, 1.5)!;
  const want = 9.8 * 2.8 + 2.8 * 7.0;
  check('Raum aus Wänden, L-Form: Fläche', Math.abs(polyArea2(L)), want, 1.5);
  const okL = L.length === 6;
  console.log(`${okL ? 'OK  ' : 'FAIL'} Raum aus Wänden, L-Form: ${L.length} Ecken ${L.map((p) => p.map((v) => v.toFixed(3)).join('/')).join(' ')}`);
  if (!okL) fails++;
  const open = regionFromWalls([{ x1: 0, y1: 0, x2: 6, y2: 0, t: 0.2 }, { x1: 6, y1: 0, x2: 6, y2: 4, t: 0.2 }, { x1: 6, y1: 4, x2: 0, y2: 4, t: 0.2 }, { x1: 0, y1: 4, x2: 0, y2: 1, t: 0.2 }], 3, 2);
  console.log(`${open === null ? 'OK  ' : 'FAIL'} Offene Wand (Lücke 1 m) ergibt keinen Raum`);
  if (open !== null) fails++;
}

// 10) generic catalogue: flux and beam angle as declared
{
  const cat = genericCatalog();
  let worst = 0;
  for (const t of cat) worst = Math.max(worst, Math.abs(compile(t.phot).flux - t.flux) / t.flux * 100);
  console.log(`${worst < 0.5 ? 'OK  ' : 'FAIL'} Leuchtenkatalog: ${cat.length} Leuchten, Lichtstrom höchstens ${worst.toFixed(2)} % neben der Angabe`);
  if (worst >= 0.5) fails++;
  const dl = compile(cat.find((t) => t.id === 'gen-dl-3000-60')!.phot);
  check('Downlight 60°: Lichtstärke bei 30° = halber Spitzenwert', dl.I(0, 30) / dl.I(0, 0), 0.5, 1);
}

// 11) snapping and typed dimensions
{
  const idx = new SegIndex([0, 0, 4, 0, 2, -1, 2, 3, 4, 0, 4, 3]);
  const e = findSnap(idx, 3.97, 0.03, 0.1, null, false), x = findSnap(idx, 2.03, 0.02, 0.1, null, false);
  const l = findSnap(idx, 3.0, 1.03, 0.1, [1, 1], false), o = findSnap(idx, 1.5, 0.05, 0.1, null, false);
  const ok = e.kind === 'Endpunkt' && e.w[0] === 4 && x.kind === 'Schnittpunkt' && Math.abs(x.w[0] - 2) < 1e-9 && Math.abs(x.w[1]) < 1e-9 && o.kind === 'Auf Linie' && Math.abs(o.w[1]) < 1e-9;
  console.log(`${ok ? 'OK  ' : 'FAIL'} Fangpunkte: ${e.kind} ${e.w}, ${x.kind} ${x.w}, ${o.kind} ${o.w.map((v) => v.toFixed(2))}, Nähe Lot: ${l.kind}`);
  if (!ok) fails++;
  const a = findSnap(null, 3.0, 0.05, 0.1, [0, 0], false);
  const okA = a.kind === 'Winkel' && a.ang === 0 && a.w[1] === 0;
  console.log(`${okA ? 'OK  ' : 'FAIL'} Winkelraster 15°: ${a.ang}° bei ${a.w}`);
  if (!okA) fails++;
  const d1 = parseDim('3,25'), d2 = parseDim('4.5<90'), d3 = parseDim('6x4'), d4 = parseDim('2;3');
  const okD = d1?.len === 3.25 && d2?.len === 4.5 && d2?.ang === 90 && d3?.w === 6 && d3?.h === 4 && d4?.x === 2 && d4?.y === 3;
  console.log(`${okD ? 'OK  ' : 'FAIL'} Masseingabe: 3,25 / 4.5<90 / 6x4 / 2;3 richtig gelesen`);
  if (!okD) fails++;
}

// 12) Zumtobel product file (.zpf): EULUMDAT inside XML
{
  const g = Array.from({ length: 19 }, (_, i) => i * 5);
  const ldt = ['ZUMTOBEL', '1', '1', '1', '0', '19', '5', 'D1', 'TEST LED3000', '4711', 't.ldt', 'd', '600', '600', '50', '600', '600', '0', '0', '0', '0', '100', '100', '1', '0', '1', '1', 'LED', '3000', '4000', '80', '25', ...Array(10).fill('0.5'), '0', ...g.map(String), ...g.map((x) => (1000 / Math.PI * Math.cos(x * Math.PI / 180)).toFixed(3))].join('\n');
  const xml = `<?xml version="1.0" encoding="utf-8"?>\n<zopf version="3.1.0"><Products><Product id="1"><ProductName>TEST A LED3000-840</ProductName><ProductOrderNo>42999999</ProductOrderNo><ProductManufacturer id="1">Zumtobel</ProductManufacturer><ProductTechnicalData><TotPower>24.5</TotPower></ProductTechnicalData></Product></Products><Photometries><Photometry id="X"><ContentType>EULUM</ContentType><File>42999999_(STD).ldt</File><Data><![CDATA[${ldt}]]></Data></Photometry></Photometries></zopf>`;
  const t = parseZPF(xml, '1.zpf')[0];
  const okZ = t.maker === 'Zumtobel' && t.name === 'TEST A LED3000-840 (42999999)' && t.watt === 24.5 && Math.abs(compile(t.phot).flux - 3000) < 5;
  console.log(`${okZ ? 'OK  ' : 'FAIL'} Zumtobel-ZPF: ${t.maker} | ${t.name} | ${t.watt} W | ${compile(t.phot).flux.toFixed(0)} lm`);
  if (!okZ) fails++;
}

function cross(a: number[], b: number[]): [number, number, number] { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
console.log(fails ? `\n${fails} Test(s) fehlgeschlagen` : '\nAlle Tests bestanden');
if (fails) process.exit(1);
