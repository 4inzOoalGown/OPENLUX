import { useMemo } from 'react';
import { compile } from '../photometry';
import type { Phot } from '../types';

const D2R = Math.PI / 180;

export function polarSvg(phot: Phot, size = 260): string {
  const c0 = compile(phot), k = c0.flux > 0 ? 1000 / c0.flux : 1;
  const W = size, c = W / 2, R = W / 2 - 22;
  let mx = 0;
  for (let g = 0; g <= 180; g++) for (const C of [0, 90, 180, 270]) mx = Math.max(mx, c0.I(C, g) * k);
  const step = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000].find((v) => mx / v <= 5) || Math.ceil(mx / 5);
  const top = Math.ceil(mx / step) * step || 1;
  let h = `<g fill="none" stroke="#cfd0cb">`;
  for (let r = step; r <= top; r += step) h += `<circle cx="${c}" cy="${c}" r="${(r / top) * R}"/>`;
  for (let a = 0; a < 180; a += 30) { const x = Math.sin(a * D2R) * R, y = Math.cos(a * D2R) * R; h += `<line x1="${c - x}" y1="${c - y}" x2="${c + x}" y2="${c + y}"/>`; }
  h += '</g>';
  const curve = (C1: number, C2: number, dash: boolean, col: string) => {
    let d = '';
    for (let g = 0; g <= 180; g += 2) { const r = (c0.I(C1, g) * k / top) * R; d += (d ? 'L' : 'M') + (c + Math.sin(g * D2R) * r).toFixed(1) + ' ' + (c + Math.cos(g * D2R) * r).toFixed(1); }
    for (let g = 180; g >= 0; g -= 2) { const r = (c0.I(C2, g) * k / top) * R; d += 'L' + (c - Math.sin(g * D2R) * r).toFixed(1) + ' ' + (c + Math.cos(g * D2R) * r).toFixed(1); }
    return `<path d="${d}Z" fill="none" stroke="${col}" stroke-width="2"${dash ? ' stroke-dasharray="6 4"' : ''}/>`;
  };
  h += curve(90, 270, true, '#1b5ac2') + curve(0, 180, false, '#8a4a1d');
  for (let r = step; r <= top; r += step * (top / step > 3 ? 2 : 1)) h += `<text x="${c + 4}" y="${c + (r / top) * R - 3}" font-size="10" fill="#555b63">${r}</text>`;
  h += `<text x="${c}" y="${W - 4}" text-anchor="middle" font-size="11" fill="#15171a">0°</text><text x="${c}" y="12" text-anchor="middle" font-size="11" fill="#15171a">180°</text><text x="${W - 2}" y="${c + 4}" text-anchor="end" font-size="11" fill="#15171a">90°</text><text x="4" y="14" font-size="10" fill="#555b63">cd/klm</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${W}" width="${W}" height="${W}" font-family="Segoe UI, sans-serif">${h}</svg>`;
}

export default function Polar({ phot }: { phot: Phot }) {
  const svg = useMemo(() => polarSvg(phot), [phot]);
  return <div className="polar" dangerouslySetInnerHTML={{ __html: svg }} />;
}
