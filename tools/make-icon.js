#!/usr/bin/env node
// Draws the app icon: a 'spaghetti' M (one continuous round-ended stroke with two round arches) inside a
// stopwatch outline. Drawn from scratch in the spirit of Muni's 1970s lettering, not traced from SFMTA's logo. One geometry, three outputs:
//   resources/images/menu_icon.png   25×25, black on transparent, hard edges (the watch's app menu)
//   site/icon.svg                    for the web page and README
//   site/icon-144.png                144×144 (app stores, link previews)
//   docs/store/icon-80.png           80×80 (app store's small icon)
// No dependencies: shapes are rasterised here by supersampling, and the PNG is written with zlib.
//   node tools/make-icon.js
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// Geometry on a 100×100 canvas.
const RING = { cx: 50, cy: 57, r: 37, w: 8 };                       // stopwatch body
const CROWN = { x: 40, y: 4, w: 20, h: 9, rx: 3 };                  // top button
const STEM = { x: 46, y: 12, w: 8, h: 8 };
const LUG = { a: [79, 24], b: [86, 17], w: 8 };                     // side button at 45°
// The M: up the left stem, over an arch, down the middle and back up, over the second arch, down.
const M_X = [31, 50, 69], M_TOP = 52, M_BOT = 73, M_R = 9.5;
function arch(cx) {
  const out = [];
  for (let i = 0; i <= 16; i++) { const t = Math.PI * (1 - i / 16); out.push([cx + M_R * Math.cos(t), M_TOP - M_R * Math.sin(t)]); }
  return out;
}
const M = { w: 9, pts: [[M_X[0], M_BOT], ...arch(M_X[0] + M_R), [M_X[1], M_BOT], [M_X[1], M_TOP], ...arch(M_X[1] + M_R), [M_X[2], M_BOT]] };

function distSeg(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
}
function inRoundRect(px, py, r) {
  const qx = Math.max(r.x + r.rx - px, 0, px - (r.x + r.w - r.rx)), qy = Math.max(r.y + r.rx - py, 0, py - (r.y + r.h - r.rx));
  return Math.hypot(qx, qy) <= r.rx;
}
function inside(px, py) {
  if (Math.abs(Math.hypot(px - RING.cx, py - RING.cy) - RING.r) <= RING.w / 2) return true;
  if (inRoundRect(px, py, CROWN)) return true;
  if (px >= STEM.x && px <= STEM.x + STEM.w && py >= STEM.y && py <= STEM.y + STEM.h) return true;
  if (distSeg(px, py, LUG.a, LUG.b) <= LUG.w / 2) return true;
  for (let i = 0; i + 1 < M.pts.length; i++) if (distSeg(px, py, M.pts[i], M.pts[i + 1]) <= M.w / 2) return true;
  return false;
}

// coverage per pixel, size×size, ss×ss samples each
function raster(size, ss) {
  const out = new Float32Array(size * size), k = 100 / size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let n = 0;
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) if (inside((x + (i + 0.5) / ss) * k, (y + (j + 0.5) / ss) * k)) n++;
    out[y * size + x] = n / (ss * ss);
  }
  return out;
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
// RGBA PNG; rgb is the ink colour, alpha from coverage
function png(size, cov, rgb, hard) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const o = y * (size * 4 + 1) + 1 + x * 4, a = cov[y * size + x];
      raw[o] = rgb[0]; raw[o + 1] = rgb[1]; raw[o + 2] = rgb[2];
      raw[o + 3] = hard ? (a >= 0.5 ? 255 : 0) : Math.round(a * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function svg(ink) {
  const d = `M${M_X[0]} ${M_BOT}V${M_TOP}a${M_R} ${M_R} 0 0 1 ${2 * M_R} 0V${M_BOT}V${M_TOP}a${M_R} ${M_R} 0 0 1 ${2 * M_R} 0V${M_BOT}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" role="img" aria-label="WalkToMUNI">
  <g fill="none" stroke="${ink}" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="${RING.cx}" cy="${RING.cy}" r="${RING.r}" stroke-width="${RING.w}"/>
    <line x1="${LUG.a[0]}" y1="${LUG.a[1]}" x2="${LUG.b[0]}" y2="${LUG.b[1]}" stroke-width="${LUG.w}"/>
    <path d="${d}" stroke-width="${M.w}"/>
  </g>
  <rect x="${CROWN.x}" y="${CROWN.y}" width="${CROWN.w}" height="${CROWN.h}" rx="${CROWN.rx}" fill="${ink}"/>
  <rect x="${STEM.x}" y="${STEM.y}" width="${STEM.w}" height="${STEM.h}" fill="${ink}"/>
</svg>
`;
}

const root = path.join(__dirname, '..');
const RED = [0xbf, 0x1e, 0x2e];
fs.mkdirSync(path.join(root, 'resources', 'images'), { recursive: true });
const small = raster(25, 8);
fs.writeFileSync(path.join(root, 'resources', 'images', 'menu_icon.png'), png(25, small, [0, 0, 0], true));
fs.writeFileSync(path.join(root, 'site', 'icon.svg'), svg('#bf1e2e'));
fs.writeFileSync(path.join(root, 'site', 'icon-144.png'), png(144, raster(144, 4), RED, false));
fs.mkdirSync(path.join(root, 'docs', 'store'), { recursive: true });
fs.writeFileSync(path.join(root, 'docs', 'store', 'icon-80.png'), png(80, raster(80, 4), RED, false));
if (process.argv.includes('--show')) {
  for (let y = 0; y < 25; y++) console.log(Array.from({ length: 25 }, (_, x) => small[y * 25 + x] >= 0.5 ? '██' : '··').join(''));
}
console.log('wrote resources/images/menu_icon.png, site/icon.svg, site/icon-144.png, docs/store/icon-80.png');
