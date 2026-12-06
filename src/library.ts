/** Luminaire library: manufacturer data collected once, kept on this PC and usable in every project. */
import { useSyncExternalStore } from 'react';
import type { LumType } from './types';
import { parseLumFile, compile, genericCatalog } from './photometry';
import { decodeText, uid } from './util';

export interface LibEntry extends LumType { added: string; from?: string; lmw?: number }
export interface RawLumFile { name: string; from?: string; data: Uint8Array }

let lib: LibEntry[] = [];
let loaded = false;
const subs = new Set<() => void>();
const emit = () => { lib = [...lib]; subs.forEach((f) => f()); };

export const useLibrary = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => lib);

export async function loadLibrary() {
  if (loaded || !window.lp?.libLoad) return lib;
  try { const arr = JSON.parse(await window.lp.libLoad()); if (Array.isArray(arr)) lib = arr; } catch { lib = []; }
  loaded = true; emit();
  return lib;
}
const save = async () => { if (window.lp?.libSave) await window.lp.libSave(JSON.stringify(lib)); };

const key = (t: LumType) => `${(t.maker || '').trim().toLowerCase()}|${t.name.trim().toLowerCase()}|${Math.round(t.flux)}|${Math.round(t.watt * 10)}`;

/** adds types to the library, skipping ones that are already in it; returns the number added */
export async function addToLibrary(types: LumType[], from?: string): Promise<number> {
  await loadLibrary();
  const have = new Set(lib.map(key));
  let n = 0;
  for (const t of types) {
    if (have.has(key(t))) continue;
    const flux = compile(t.phot).flux;
    lib.push({ ...t, id: uid('lib'), added: new Date().toISOString(), from, lmw: t.watt > 0 ? flux / t.watt : undefined });
    have.add(key(t)); n++;
  }
  if (n) { lib.sort((a, b) => (a.maker || '').localeCompare(b.maker || '', 'de') || a.name.localeCompare(b.name, 'de')); emit(); await save(); }
  return n;
}

export async function removeFromLibrary(ids: string[]) {
  lib = lib.filter((t) => !ids.includes(t.id)); emit(); await save();
}

/** parses raw LDT/IES files; returns the types and the files that could not be read */
export function parseLumFiles(files: RawLumFile[]): { ok: LumType[]; bad: string[] } {
  const ok: LumType[] = [], bad: string[] = [];
  for (const f of files) {
    try {
      const txt = decodeText(f.data);
      if (/\.zpf$/i.test(f.name) || /^\s*(<\?xml[^>]*>\s*)?<zopf[\s>]/.test(txt)) { ok.push(...parseZPF(txt, f.name)); continue; }
      const t = parseLumFile(txt, f.name);
      if (!t.maker && f.from) t.maker = guessMaker(f.from);
      ok.push(t);
    } catch (e) { bad.push(`${f.name}: ${(e as Error).message}`); }
  }
  return { ok, bad };
}

const MAKERS = ['Zumtobel', 'Regent', 'Ribag', 'Trilux', 'Waldmann', 'Thorn', 'XAL', 'Nimbus', 'Fagerhult', 'Glamox', 'Philips', 'Signify', 'Ledvance', 'Osram', 'Siteco', 'Performance in Lighting', 'Molto Luce', 'Steinel', 'Hoffmeister', 'ERCO', 'iGuzzini', 'Sammode'];
function guessMaker(from: string) {
  const f = from.toLowerCase();
  return MAKERS.find((m) => f.includes(m.toLowerCase())) || '';
}

export const MAKER_LINKS: { name: string; url: string; note: string }[] = [
  { name: 'Zumtobel', url: 'https://www.zumtobel.com/com-de/produkte.html', note: 'Produktfamilie öffnen, Artikelliste aufklappen, bei jeder Leuchte auf „Z→“ klicken (.zpf), die Dateien ins Programm ziehen' },
  { name: 'Regent (CH)', url: 'https://www.regent.ch', note: 'Produktseite, Downloads, EULUMDAT' },
  { name: 'Ribag (CH)', url: 'https://www.ribag.com', note: 'Produktseite, Downloads, LDT' },
  { name: 'Trilux', url: 'https://www.trilux.com', note: 'Produktseite, Lichttechnische Daten' },
  { name: 'Waldmann', url: 'https://www.waldmann.com', note: 'Produktseite, Downloads' },
  { name: 'Thorn', url: 'https://www.thornlighting.com', note: 'Produktseite, Photometrie' },
  { name: 'XAL', url: 'https://www.xal.com', note: 'Produktseite, Downloads' },
  { name: 'Nimbus', url: 'https://www.nimbus-group.com', note: 'Produktseite, Downloads' },
  { name: 'Fagerhult', url: 'https://www.fagerhult.com', note: 'Produktseite, Downloads' },
  { name: 'Glamox', url: 'https://www.glamox.com', note: 'Produktseite, Downloads' },
  { name: 'Signify / Philips', url: 'https://www.lighting.philips.com', note: 'Produktseite, Photometrie' },
  { name: 'Ledvance', url: 'https://www.ledvance.com', note: 'Produktseite, Downloads' },
];

/** built-in generic luminaires, always shown in the library, not removable */
let builtins: LibEntry[] | null = null;
export function builtinLibrary(): LibEntry[] {
  if (!builtins) builtins = genericCatalog().map((t) => ({ ...t, added: '', lmw: t.watt > 0 ? compile(t.phot).flux / t.watt : undefined }));
  return builtins;
}

/**
 * Zumtobel product file (.zpf, XML): contains the EULUMDAT data of the luminaire in <Photometry><Data><![CDATA[...]]>.
 * Name, manufacturer and power come from the product data.
 */
export function parseZPF(xml: string, fileName = ''): LumType[] {
  const tag = (t: string) => (xml.match(new RegExp(`<${t}[^>]*>([^<]*)</${t}>`)) || [])[1]?.trim() || '';
  const name = tag('ProductName'), maker = tag('ProductManufacturer') || 'Zumtobel', order = tag('ProductOrderNo');
  const power = parseFloat(tag('TotPower').replace(',', '.'));
  const out: LumType[] = [];
  const re = /<ContentType>\s*EULUM\s*<\/ContentType>\s*<File>([^<]*)<\/File>\s*<Data><!\[CDATA\[([\s\S]*?)\]\]><\/Data>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const t = parseLumFile(m[2], m[1] || fileName);
    t.name = (name || t.name) + (order ? ` (${order})` : '');
    t.maker = maker;
    if (Number.isFinite(power) && power > 0) t.watt = power;
    t.fileName = fileName || m[1];
    out.push(t);
    break; // first operating mode (standard)
  }
  if (!out.length) throw new Error('keine EULUMDAT-Lichtverteilung in der ZPF-Datei');
  return out;
}
