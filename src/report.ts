import type { Project, Room, RoomResult } from './types';
import { falseColor, fmt } from './util';
import { polarSvg } from './ui/Polar';
import { bbox, inside } from './geometry';

const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function planPng(p: Project, r: Room, res: RoomResult): string {
  const b = bbox(r.poly), W = 640, m = 24;
  const s = Math.min((W - 2 * m) / (b.x1 - b.x0), 460 / (b.y1 - b.y0)), H = Math.round((b.y1 - b.y0) * s + 2 * m);
  const cv = document.createElement('canvas'); cv.width = W * 2; cv.height = H * 2;
  const g = cv.getContext('2d')!; g.scale(2, 2); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  const X = (x: number) => m + (x - b.x0) * s, Y = (y: number) => H - m - (y - b.y0) * s;
  const sm = Math.max(res.Emax, r.targetEm * 1.4);
  const d = res.disp;
  for (let j = 0; j < d.rows; j++) for (let i = 0; i < d.cols; i++) {
    const v = d.vals[j * d.cols + i]; if (v == null) continue;
    const [R, G, B] = falseColor(v / sm); g.fillStyle = `rgb(${R},${G},${B})`;
    g.fillRect(X(d.x0 + i * d.dx), Y(d.y0 + (j + 1) * d.dx), d.dx * s + 0.8, d.dx * s + 0.8);
  }
  g.globalCompositeOperation = 'destination-in';
  g.beginPath(); r.poly.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); g.fillStyle = '#000'; g.fill();
  g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'source-over';
  g.strokeStyle = '#15171a'; g.lineWidth = 2; g.beginPath(); r.poly.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); g.stroke();
  p.furniture.filter((f) => f.floorId === r.floorId && inside(r.poly, f.x, f.y)).forEach((f) => {
    g.save(); g.translate(X(f.x), Y(f.y)); g.rotate(-f.rot * Math.PI / 180); g.fillStyle = 'rgba(176,156,128,0.35)'; g.strokeStyle = '#5c4d3a'; g.lineWidth = 1;
    g.fillRect(-f.w * s / 2, -f.d * s / 2, f.w * s, f.d * s); g.strokeRect(-f.w * s / 2, -f.d * s / 2, f.w * s, f.d * s); g.restore();
  });
  p.lums.filter((l) => l.floorId === r.floorId && inside(r.poly, l.x, l.y)).forEach((l) => {
    const t = p.types.find((q) => q.id === l.typeId); const L = Math.max(t?.L || 0.2, 0.15) * s, Wd = Math.max(t?.W || 0.2, 0.15) * s;
    g.save(); g.translate(X(l.x), Y(l.y)); g.rotate(-l.rot * Math.PI / 180); g.fillStyle = '#fffdf0'; g.strokeStyle = '#15171a'; g.lineWidth = 1.2; g.fillRect(-L / 2, -Wd / 2, L, Wd); g.strokeRect(-L / 2, -Wd / 2, L, Wd); g.restore();
  });
  g.font = '10px Segoe UI'; g.textAlign = 'center'; g.fillStyle = '#15171a';
  const gx = res.grid.xs, gy = res.grid.ys, sp = Math.min(gx[1] - gx[0] || 9, gy[1] - gy[0] || 9) * s, st = sp > 26 ? 1 : sp > 13 ? 2 : 3;
  for (let j = 0; j < gy.length; j += st) for (let i = 0; i < gx.length; i += st) { const v = res.grid.vals[j * gx.length + i]; if (v == null) continue; g.fillText(fmt(v), X(gx[i]), Y(gy[j]) + 3); }
  return cv.toDataURL('image/png');
}

export function buildReport(p: Project): string {
  const date = new Date().toLocaleDateString('de-CH');
  const usedTypes = p.types.filter((t) => p.lums.some((l) => l.typeId === t.id));
  let h = `<!DOCTYPE html><html lang="de-CH"><head><meta charset="utf-8"><title>${esc(p.name)}</title><style>
  body{font:11pt "Segoe UI",Arial,sans-serif;color:#15171a;margin:0}h1{font-size:22pt;margin:0 0 4pt}h2{font-size:15pt;margin:18pt 0 6pt;border-bottom:1.5pt solid #8a4a1d;padding-bottom:3pt}h3{font-size:12pt;margin:12pt 0 4pt}
  table{border-collapse:collapse;width:100%;font-size:9.5pt;margin:4pt 0}th,td{border-bottom:.5pt solid #ccc;padding:3pt 5pt;text-align:right}th:first-child,td:first-child{text-align:left}th{color:#555}
  .muted{color:#555;font-size:9pt}.room{page-break-before:always}.ok{color:#1d7a39;font-weight:600}.bad{color:#c01628;font-weight:600}.two{display:flex;gap:16pt;align-items:flex-start}.two>*{flex:1}img{max-width:100%}
  .vals td,.vals th{font-size:7.5pt;padding:1.5pt 3pt;text-align:center}</style></head><body>`;
  h += `<h1>Lichtberechnung</h1><p><b>${esc(p.name)}</b><br>${date}</p>`;
  h += `<h2>Übersicht</h2><table><thead><tr><th>Geschoss</th><th>Raum</th><th>Fläche</th><th>Leuchten</th><th>Ēm</th><th>gefordert</th><th>U0</th><th>UGR max</th><th>Leistung</th><th>W/m²</th></tr></thead><tbody>`;
  let tA = 0, tP = 0, tN = 0;
  for (const f of p.floors) for (const r of p.rooms.filter((x) => x.floorId === f.id)) {
    const res = p.results[r.id];
    if (res) { tA += res.area; tP += res.power; tN += res.n; }
    const um = res?.ugr?.length ? Math.max(...res.ugr.map((u) => u.ugr ?? 0)) : null, lim = r.ugrLimit ?? 19;
    const ugrCell = `<td class="${um == null ? '' : um <= lim ? 'ok' : 'bad'}">${um == null ? '–' : um < 10 ? '< 10' : fmt(um, 1)}</td>`;
    h += `<tr><td>${esc(f.name)}</td><td>${esc(r.name)}</td><td>${res ? fmt(res.area, 1) + ' m²' : '–'}</td><td>${res ? res.n : '–'}</td><td class="${res ? (res.Em >= r.targetEm ? 'ok' : 'bad') : ''}">${res ? fmt(res.Em) + ' lx' : 'nicht berechnet'}</td><td>${fmt(r.targetEm)} lx</td><td class="${res ? (res.U0 >= r.targetU0 ? 'ok' : 'bad') : ''}">${res ? fmt(res.U0, 2) : '–'}</td>${ugrCell}<td>${res ? fmt(res.power) + ' W' : '–'}</td><td>${res ? fmt(res.power / res.area, 1) : '–'}</td></tr>`;
  }
  h += `<tr><td><b>Total</b></td><td></td><td><b>${fmt(tA, 1)} m²</b></td><td><b>${tN}</b></td><td></td><td></td><td></td><td></td><td><b>${fmt(tP)} W</b></td><td><b>${tA ? fmt(tP / tA, 1) : '–'}</b></td></tr></tbody></table>`;
  h += `<h2>Leuchten</h2>`;
  for (const t of usedTypes) {
    const n = p.lums.filter((l) => l.typeId === t.id).length;
    h += `<div class="two"><div><h3>${esc(t.name)}</h3><table><tbody><tr><td>Hersteller</td><td>${esc(t.maker || '–')}</td></tr><tr><td>Lichtstrom</td><td>${fmt(t.flux)} lm</td></tr><tr><td>Leistung</td><td>${fmt(t.watt, 1)} W</td></tr><tr><td>Lichtausbeute</td><td>${t.watt ? fmt(t.flux / t.watt) + ' lm/W' : '–'}</td></tr><tr><td>Abmessungen</td><td>${fmt(t.L * 1000)} × ${fmt(t.W * 1000)} mm</td></tr><tr><td>Datenquelle</td><td>${t.source === 'ldt' ? 'EULUMDAT' : t.source === 'ies' ? 'IES' : t.source === 'manual' ? 'Eingabe' : 'generisch'}${t.fileName ? ' (' + esc(t.fileName) + ')' : ''}</td></tr><tr><td>Anzahl im Projekt</td><td>${n}</td></tr></tbody></table></div><div style="max-width:200pt">${polarSvg(t.phot, 220)}</div></div>`;
  }
  for (const f of p.floors) for (const r of p.rooms.filter((x) => x.floorId === f.id)) {
    const res = p.results[r.id];
    if (!res) continue;
    h += `<div class="room"><h2>${esc(r.name)} <span class="muted">${esc(f.name)}</span></h2>`;
    h += `<div class="two"><table><tbody><tr><td>Fläche</td><td>${fmt(res.area, 2)} m²</td></tr><tr><td>Raumhöhe</td><td>${fmt(r.height, 2)} m</td></tr><tr><td>Nutzebene, Randzone</td><td>${fmt(r.workplane, 2)} m, ${fmt(r.border, 2)} m</td></tr><tr><td>Reflexionsgrade Decke, Wände, Boden</td><td>${fmt(r.rc * 100)} %, ${fmt(r.rw * 100)} %, ${fmt(r.rf * 100)} %</td></tr><tr><td>Wartungsfaktor</td><td>${fmt(r.mf, 2)}</td></tr><tr><td>Leuchten</td><td>${res.n}, ${fmt(res.power)} W</td></tr></tbody></table>`;
    h += `<table><tbody><tr><td>Ēm (Wartungswert)</td><td class="${res.Em >= r.targetEm ? 'ok' : 'bad'}">${fmt(res.Em)} lx (gefordert ${fmt(r.targetEm)})</td></tr><tr><td>Emin, Emax</td><td>${fmt(res.Emin)} lx, ${fmt(res.Emax)} lx</td></tr><tr><td>U0 = Emin/Ēm</td><td class="${res.U0 >= r.targetU0 ? 'ok' : 'bad'}">${fmt(res.U0, 2)} (gefordert ${fmt(r.targetU0, 2)})</td></tr><tr><td>Emin/Emax</td><td>${fmt(res.Ud, 2)}</td></tr><tr><td>Leistungsdichte</td><td>${fmt(res.power / res.area, 2)} W/m², ${fmt(res.power / res.area / (res.Em / 100), 2)} W/m²/100 lx</td></tr></tbody></table></div>`;
    if (res.ugr?.length) {
      const lim = r.ugrLimit ?? 19;
      h += `<h3>UGR-Blendung (Grenzwert ${fmt(lim)})</h3><table><thead><tr><th>Beobachter</th><th>Position x / y</th><th>Augenhöhe</th><th>Blickrichtung</th><th>Lb</th><th>UGR</th></tr></thead><tbody>${res.ugr.map((u, i) => `<tr><td>${i + 1}</td><td>${fmt(u.x, 2)} / ${fmt(u.y, 2)} m</td><td>${fmt(u.h, 2)} m</td><td>${fmt(u.dir)}°</td><td>${fmt(u.Lb, 1)} cd/m²</td><td class="${u.ugr != null && u.ugr > lim ? 'bad' : 'ok'}">${u.ugr == null ? '< 10' : fmt(u.ugr, 1)}</td></tr>`).join('')}</tbody></table><p class="muted">UGR nach CIE 117 mit Neuwerten, Hintergrundleuchtdichte aus dem Indirektlicht am Auge, Positionsindex nach Guth (Näherungsformel).</p>`;
    }
    h += `<h3>Falschfarben und Rasterwerte auf der Nutzebene (lx)</h3><img src="${planPng(p, r, res)}">`;
    if (res.tasks?.length) {
      h += `<h3>Arbeitsflächen auf Möbeln</h3><table><thead><tr><th>Arbeitsfläche</th><th>Punkte</th><th>Ē</th><th>Emin</th><th>Emax</th><th>U0</th></tr></thead><tbody>${res.tasks.map((t) => `<tr><td>${esc(t.name)}</td><td>${t.n}</td><td class="${t.Em >= r.targetEm ? 'ok' : 'bad'}">${fmt(t.Em)} lx</td><td>${fmt(t.Emin)} lx</td><td>${fmt(t.Emax)} lx</td><td class="${t.U0 >= r.targetU0 ? 'ok' : 'bad'}">${fmt(t.U0, 2)}</td></tr>`).join('')}</tbody></table>`;
    }
    h += `<h3>Flächen</h3><table><thead><tr><th>Fläche</th><th>ρ</th><th>Ē</th><th>Emin</th><th>Emax</th><th>L̄ cd/m²</th></tr></thead><tbody>${res.surfaces.map((s) => `<tr><td>${s.name}</td><td>${fmt(s.rho * 100)} %</td><td>${fmt(s.E)} lx</td><td>${fmt(s.Emin)} lx</td><td>${fmt(s.Emax)} lx</td><td>${fmt(s.L, 1)}</td></tr>`).join('')}</tbody></table>`;
    const gx = res.grid.xs, gy = res.grid.ys;
    if (gx.length <= 22) {
      h += `<h3>Rasterwerte (Raster p = ${fmt(res.p, 2)} m, ${gx.length} × ${gy.length})</h3><table class="vals"><thead><tr><th>y \\ x</th>${gx.map((x) => `<th>${fmt(x, 2)}</th>`).join('')}</tr></thead><tbody>`;
      for (let j = gy.length - 1; j >= 0; j--) h += `<tr><th>${fmt(gy[j], 2)}</th>${gx.map((_, i) => `<td>${res.grid.vals[j * gx.length + i] == null ? '' : fmt(res.grid.vals[j * gx.length + i]!)}</td>`).join('')}</tr>`;
      h += `</tbody></table>`;
    }
    h += `<p class="muted">Verfahren: Direktlicht aus der Lichtverteilung (photometrisches Entfernungsgesetz), Indirektlicht mit Radiosity über ${res.patches} Flächenelemente, ideal diffuse Reflexion. Raster nach EN 12464-1. Direktanteil ${fmt(res.dirShare * 100)} %, Lichtstrombilanz ${fmt(res.balance * 100, 1)} %.</p></div>`;
  }
  h += `</body></html>`;
  return h;
}
