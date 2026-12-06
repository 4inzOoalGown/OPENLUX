export const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export const fmt = (x: number | null | undefined, d = 0) =>
  x == null || !Number.isFinite(x) ? '–' : x.toLocaleString('de-CH', { maximumFractionDigits: d, minimumFractionDigits: d });

export const num = (v: unknown) => {
  const x = parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(x) ? x : NaN;
};

export function bytesToB64(u8: Uint8Array): string {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, Array.from(u8.subarray(i, i + CH)));
  return btoa(s);
}
export function b64ToBytes(b64: string): Uint8Array {
  const s = atob(b64);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}
export const f32ToB64 = (a: Float32Array) => bytesToB64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
export const b64ToF32 = (s: string) => { const b = b64ToBytes(s); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4); };
export const u16ToB64 = (a: Uint16Array) => bytesToB64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
export const b64ToU16 = (s: string) => { const b = b64ToBytes(s); return new Uint16Array(b.buffer, b.byteOffset, b.byteLength / 2); };

export const decodeText = (data: Uint8Array) => {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(data); } catch { return new TextDecoder('windows-1252').decode(data); }
};

export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** classic false-colour ramp for illuminance */
const RAMP: [number, number[]][] = [[0, [27, 58, 138]], [0.25, [31, 155, 209]], [0.5, [51, 179, 90]], [0.75, [242, 201, 76]], [1, [224, 72, 47]]];
export function falseColor(t: number): [number, number, number] {
  t = clamp(t, 0, 1);
  for (let i = 1; i < RAMP.length; i++) if (t <= RAMP[i][0]) {
    const [a0, c0] = RAMP[i - 1], [a1, c1] = RAMP[i], u = (t - a0) / (a1 - a0);
    return [0, 1, 2].map((k) => Math.round(c0[k] + (c1[k] - c0[k]) * u)) as [number, number, number];
  }
  return [224, 72, 47];
}
