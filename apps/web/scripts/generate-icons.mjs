/**
 * Zero-dependency PNG generator for Veridger PWA icons (180x180, 192x192, 512x512, maskable 512x512).
 * Draws Veridger's calibrated emerald-green rounded mark + geometric white V + ledger bar with anti-aliasing.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.resolve(__dirname, '..', 'public');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY);
}

function renderVeridgerPng(size, maskable = false) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const bgR = 21, bgG = 128, bgB = 61; // Veridger #15803D
  const scale = maskable ? 0.72 : 1.0;
  const offset = ((1 - scale) * size) / 2;

  const toLocal = (v) => (v - offset) / (size * scale);

  // Normalized geometry in 0..1 coordinates (matching VeridgerLogo 32x32 viewBox)
  const v1x = 9.5 / 32, v1y = 10.5 / 32;
  const v2x = 15.2 / 32, v2y = 22.5 / 32;
  const v3x = 22.5 / 32, v3y = 9.5 / 32;
  const l1x = 18.5 / 32, l1y = 21.5 / 32;
  const l2x = 23.5 / 32, l2y = 21.5 / 32;
  const vHalfW = 1.45 / 32;
  const lHalfW = 1.25 / 32;
  const aa = 1.3 / (size * scale);

  const cornerRadius = maskable ? 0 : size * 0.22;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    const ny = toLocal(y + 0.5);

    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const nx = toLocal(x + 0.5);

      // Rounded rect alpha
      let bgAlpha = 1;
      if (cornerRadius > 0) {
        const rx = Math.max(cornerRadius - (x + 0.5), x + 0.5 - (size - cornerRadius), 0);
        const ry = Math.max(cornerRadius - (y + 0.5), y + 0.5 - (size - cornerRadius), 0);
        const cornerDist = Math.hypot(rx, ry) - cornerRadius;
        if (cornerDist > 0.8) bgAlpha = 0;
        else if (cornerDist > -0.8) bgAlpha = Math.max(0, Math.min(1, (0.8 - cornerDist) / 1.6));
      }

      if (bgAlpha <= 0) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      // Compute foreground white mark coverage
      const d1 = distToSegment(nx, ny, v1x, v1y, v2x, v2y) - vHalfW;
      const d2 = distToSegment(nx, ny, v2x, v2y, v3x, v3y) - vHalfW;
      const d3 = distToSegment(nx, ny, l1x, l1y, l2x, l2y) - lHalfW;
      const d = Math.min(d1, d2, d3);

      let fgMix = 0;
      if (d <= -aa) fgMix = 1;
      else if (d < aa) fgMix = (aa - d) / (2 * aa);

      raw[idx] = Math.round(bgR + (255 - bgR) * fgMix);
      raw[idx + 1] = Math.round(bgG + (255 - bgG) * fgMix);
      raw[idx + 2] = Math.round(bgB + (255 - bgB) * fgMix);
      raw[idx + 3] = Math.round(bgAlpha * 255);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

fs.mkdirSync(publicDir, { recursive: true });
fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), renderVeridgerPng(180, true));
fs.writeFileSync(path.join(publicDir, 'pwa-192x192.png'), renderVeridgerPng(192, false));
fs.writeFileSync(path.join(publicDir, 'pwa-512x512.png'), renderVeridgerPng(512, false));
fs.writeFileSync(path.join(publicDir, 'pwa-maskable-512x512.png'), renderVeridgerPng(512, true));
console.log('[veridger-web] Generated custom PWA PNG icons in public/');
