#!/usr/bin/env node
/**
 * Generates the PWA / favicon PNGs: a "D" monogram on a Violet Dusk gradient.
 * Pure Node (zlib only, no image libraries): shapes are rasterised with 4x4
 * supersampling and written as RGBA PNGs.
 *
 *   node scripts/generate-icons.mjs
 *
 * Outputs public/icons/{icon,maskable}-{192,512}.png, src/app/icon.png and
 * src/app/apple-icon.png.
 */
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const HIGHLIGHT = [0x50, 0x2d, 0x55];
const SURFACE = [0x25, 0x20, 0x2b];
const BG = [0x16, 0x14, 0x19];
const PEACH = [0xf6, 0xdb, 0xc0];

// ---------------------------------------------------------------- PNG encoder

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- shapes (unit square 0..1)

function insideRoundedRect(x, y, r) {
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

/** "D" glyph of height h centred at (0.5 + nudge, 0.5). */
function insideD(x, y, h) {
  const w = 0.8 * h;
  const s = 0.2 * h; // stroke
  const rx = 0.5 * h;
  const x0 = 0.5 - w / 2 + 0.02 * h;
  const y0 = 0.5 - h / 2;
  const ex = x0 + w - rx;
  const cy = 0.5;
  const shape = (inset) => {
    const top = y0 + inset;
    const bottom = y0 + h - inset;
    if (y < top || y > bottom) return false;
    if (x >= x0 + inset && x <= ex) return true;
    if (x > ex) {
      const ax = rx - inset;
      const ay = h / 2 - inset;
      return ((x - ex) / ax) ** 2 + ((y - cy) / ay) ** 2 <= 1;
    }
    return false;
  };
  return shape(0) && !shape(s);
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function render(size, { rounded, glyph }) {
  const SS = 4;
  const out = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (px + (sx + 0.5) / SS) / size;
          const y = (py + (sy + 0.5) / SS) / size;
          if (rounded && !insideRoundedRect(x, y, 0.22)) continue;
          let c;
          if (insideD(x, y, glyph)) c = PEACH;
          else {
            // diagonal rose -> plum, darkening toward the app background at the far corner
            const t = Math.min(1, Math.max(0, (x + y) / 2));
            c = t < 0.75 ? mix(HIGHLIGHT, SURFACE, t / 0.75) : mix(SURFACE, BG, (t - 0.75) / 0.25 * 0.6);
            // soft highlight top-left
            const d = Math.hypot(x - 0.2, y - 0.15);
            const glow = Math.max(0, 0.16 * (1 - d / 0.6));
            c = mix(c, [255, 255, 255], glow);
          }
          r += c[0]; g += c[1]; b += c[2]; a += 1;
        }
      }
      const i = (py * size + px) * 4;
      const n = SS * SS;
      if (a > 0) {
        out[i] = Math.round(r / a);
        out[i + 1] = Math.round(g / a);
        out[i + 2] = Math.round(b / a);
      }
      out[i + 3] = Math.round((a / n) * 255);
    }
  }
  return encodePng(size, out);
}

const targets = [
  ["public/icons/icon-192.png", 192, { rounded: true, glyph: 0.5 }],
  ["public/icons/icon-512.png", 512, { rounded: true, glyph: 0.5 }],
  // Maskable: full bleed, glyph inside the 80% safe zone.
  ["public/icons/maskable-192.png", 192, { rounded: false, glyph: 0.4 }],
  ["public/icons/maskable-512.png", 512, { rounded: false, glyph: 0.4 }],
  // Next.js file-convention icons (favicon link + apple-touch-icon; iOS rounds corners itself).
  ["src/app/icon.png", 96, { rounded: true, glyph: 0.52 }],
  ["src/app/apple-icon.png", 180, { rounded: false, glyph: 0.46 }],
];

for (const [rel, size, opts] of targets) {
  const file = join(root, rel);
  mkdirSync(dirname(file), { recursive: true });
  const png = render(size, opts);
  writeFileSync(file, png);
  console.log(`${rel}  ${size}x${size}  ${png.length} bytes`);
}
