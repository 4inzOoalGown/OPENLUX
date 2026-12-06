// Draws the app icon (lamp over a lit plane) as a 256 x 256 PNG without extra dependencies: node build/make-icon.cjs
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

const S = 256, px = Buffer.alloc(S * S * 4);
const mix = (a, b, t) => a + (b - a) * t;
const blend = (x, y, r, g, b, a) => {
  if (x < 0 || y < 0 || x >= S || y >= S || a <= 0) return;
  const o = (y * S + x) * 4, A = px[o + 3] / 255, na = a + A * (1 - a);
  px[o] = Math.round((r * a + px[o] * A * (1 - a)) / na); px[o + 1] = Math.round((g * a + px[o + 1] * A * (1 - a)) / na);
  px[o + 2] = Math.round((b * a + px[o + 2] * A * (1 - a)) / na); px[o + 3] = Math.round(na * 255);
};
// rounded square background, deep brown
for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
  const r = 46, dx = Math.max(r - x, x - (S - 1 - r), 0), dy = Math.max(r - y, y - (S - 1 - r), 0), d = Math.hypot(dx, dy);
  const a = Math.min(1, Math.max(0, r - d + 0.5));
  const t = y / S;
  blend(x, y, mix(92, 58, t), mix(52, 33, t), mix(24, 16, t), a);
}
// light cone and pool
for (let y = 70; y < 230; y++) for (let x = 0; x < S; x++) {
  const t = (y - 70) / 160, half = 22 + t * 92, dx = Math.abs(x - 128);
  if (dx < half) blend(x, y, 255, 214, 120, 0.42 * (1 - dx / half) * (1 - t * 0.35));
}
for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
  const e = ((x - 128) / 100) ** 2 + ((y - 206) / 22) ** 2;
  if (e < 1) blend(x, y, 255, 236, 170, 0.85 * (1 - e));
}
// luminaire body
for (let y = 52; y < 74; y++) for (let x = 70; x < 186; x++) {
  const edge = Math.min(x - 70, 185 - x, y - 52, 73 - y);
  blend(x, y, 246, 244, 236, Math.min(1, edge + 0.6));
}
for (let y = 68; y < 74; y++) for (let x = 76; x < 180; x++) blend(x, y, 255, 250, 210, 1);
// suspension
for (let y = 26; y < 52; y++) for (let x = 126; x < 130; x++) blend(x, y, 230, 226, 216, 1);

// PNG encoding
const raw = Buffer.alloc((S * 4 + 1) * S);
for (let y = 0; y < S; y++) { raw[y * (S * 4 + 1)] = 0; px.copy(raw, y * (S * 4 + 1) + 1, y * S * 4, (y + 1) * S * 4); }
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4); ihdr[8] = 8; ihdr[9] = 6;
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
fs.writeFileSync(path.join(__dirname, 'icon.png'), png);
console.log('build/icon.png', png.length, 'Bytes');
