// Writes test luminaire files like manufacturers deliver them: EULUMDAT with C0-C180 symmetry and IES LM-63-2002 quadrant symmetry.
import { writeFileSync } from 'node:fs';
const dir = process.argv[2];
const g = Array.from({ length: 37 }, (_, i) => i * 5);
const cs = Array.from({ length: 24 }, (_, i) => i * 15);
const I = (c, gm) => gm >= 90 ? 0 : 250 * Math.cos(gm * Math.PI / 180) * (1 + 0.6 * Math.sin(gm * Math.PI / 180) ** 2 * Math.abs(Math.cos(c * Math.PI / 180)));
const sets = cs.filter((c) => c <= 180);
const ldt = ['Testwerk Licht AG', '1', '2', '24', '15', '37', '5', 'Messung 4711', 'Testwerk Lichtband TLB 1500 LED840', 'TLB-1500-840', 'tlb1500.ldt', 'Labor/2026', '1500', '60', '80', '1480', '50', '0', '0', '0', '0', '100', '100', '1', '0', '1', '1', 'LED 840', '4850', '4000', '80', '36.5',
  ...Array(10).fill('0.6'), ...cs.map(String), ...g.map(String), ...sets.flatMap((c) => g.map((gm) => I(c, gm).toFixed(1)))].join('\r\n');
writeFileSync(`${dir}/Testwerk_TLB1500.ldt`, ldt, 'latin1');
const hs = [0, 15, 30, 45, 60, 75, 90];
const ies = ['IESNA:LM-63-2002', '[TEST] 2026', '[MANUFAC] Testwerk Licht AG', '[LUMCAT] DL-200', '[LUMINAIRE] Testwerk Downlight DL 200 LED830', 'TILT=NONE',
  '1 -1 1 37 7 1 2 0.2 0.2 0.1', '1 1 18.0', g.join(' '), hs.join(' '),
  ...hs.map(() => g.map((gm) => (gm >= 90 ? 0 : 2400 / Math.PI * 4 / 2 * Math.cos(gm * Math.PI / 180) ** 3).toFixed(2)).join(' '))].join('\r\n');
writeFileSync(`${dir}/Testwerk_DL200.ies`, ies, 'latin1');
const zpf = `<?xml version="1.0" encoding="utf-8"?>
<zopf version="3.1.0"><Products><Product id="1"><ProductName>TESTWERK PANEL LED3600-840</ProductName><ProductOrderNo>42000001</ProductOrderNo><ProductManufacturer id="1">Zumtobel</ProductManufacturer><ProductTechnicalData><TotPower>27.5</TotPower></ProductTechnicalData></Product></Products><Photometries><Photometry id="P"><ContentType>EULUM</ContentType><File>42000001_(STD).ldt</File><Data><![CDATA[${ldt}]]></Data></Photometry></Photometries></zopf>`;
writeFileSync(`${dir}/42000001.zpf`, zpf, 'utf8');
console.log('ok');
