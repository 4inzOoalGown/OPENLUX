import { readFileSync } from 'node:fs';
import { readDWG, guessUnits, UNIT_NAMES } from '../src/cad/import';

const file = process.argv[2];
const data = new Uint8Array(readFileSync(file));
const t0 = Date.now();
const cad = await readDWG(data);
const u = guessUnits(cad);
const per = new Map<number, number>();
cad.layerOf.forEach((k) => per.set(k, (per.get(k) || 0) + 1));
console.log(JSON.stringify({
  seconds: (Date.now() - t0) / 1000,
  segments: cad.segs.length / 4,
  layers: cad.layers.length,
  unitsHeader: cad.units, unitsUsed: UNIT_NAMES[u],
  extent: cad.ext,
  counts: cad.counts,
  topLayers: [...per].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${cad.layers[k]}: ${v}`),
}, null, 1));
