// news-image-20261205 — draws a 1024x1024 newspaper front page summing up
// the world news of Saturday 5 December 2026.
// Node 22+ standard library only. No network, no randomness, no timestamps:
// running it twice writes byte-identical PNGs.
import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------- palette
const PAPER: RGB = [247, 241, 222];
const INK: RGB = [25, 25, 25];
const RED: RGB = [176, 42, 32];
const BLUE: RGB = [31, 78, 121];
const GRAY: RGB = [107, 101, 88];
const LIGHT: RGB = [233, 225, 201];
const SKY: RGB = [168, 205, 225];
const SEA: RGB = [38, 84, 124];
const SAND: RGB = [214, 186, 138];
const GREEN: RGB = [74, 124, 72];
const ORANGE: RGB = [224, 110, 30];
const YELLOW: RGB = [240, 196, 60];
const DARK: RGB = [52, 52, 52];
const WHITE: RGB = [252, 250, 244];

type RGB = [number, number, number];

// ---------------------------------------------------------------- canvas
const px = new Uint8Array(W * H * 3);
// Clip rectangle: drawing primitives never write outside it. Scenes set it
// to their own box so illustrations cannot spill onto the page.
let clipX0 = 0;
let clipY0 = 0;
let clipX1 = W;
let clipY1 = H;
function setClip(x: number, y: number, w: number, h: number): void {
  clipX0 = Math.max(0, Math.floor(x));
  clipY0 = Math.max(0, Math.floor(y));
  clipX1 = Math.min(W, Math.ceil(x + w));
  clipY1 = Math.min(H, Math.ceil(y + h));
}
function clearClip(): void {
  clipX0 = 0;
  clipY0 = 0;
  clipX1 = W;
  clipY1 = H;
}
function fillAll(c: RGB): void {
  for (let i = 0; i < W * H; i++) {
    px[i * 3] = c[0];
    px[i * 3 + 1] = c[1];
    px[i * 3 + 2] = c[2];
  }
}
function setPixel(x: number, y: number, c: RGB): void {
  if (x < clipX0 || y < clipY0 || x >= clipX1 || y >= clipY1) return;
  const i = (y * W + x) * 3;
  px[i] = c[0];
  px[i + 1] = c[1];
  px[i + 2] = c[2];
}
function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(clipX0, Math.floor(x));
  const y0 = Math.max(clipY0, Math.floor(y));
  const x1 = Math.min(clipX1, Math.ceil(x + w));
  const y1 = Math.min(clipY1, Math.ceil(y + h));
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const i = (yy * W + xx) * 3;
      px[i] = c[0];
      px[i + 1] = c[1];
      px[i + 2] = c[2];
    }
  }
}
function hline(x: number, y: number, w: number, c: RGB): void {
  fillRect(x, y, w, 1, c);
}
function vline(x: number, y: number, h: number, c: RGB): void {
  fillRect(x, y, 1, h, c);
}
function strokeRect(x: number, y: number, w: number, h: number, c: RGB, t = 1): void {
  fillRect(x, y, w, t, c);
  fillRect(x, y + h - t, w, t, c);
  fillRect(x, y, t, h, c);
  fillRect(x + w - t, y, t, h, c);
}
function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0;
  let y = y0;
  for (;;) {
    setPixel(x, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
}
function fillCircle(cx: number, cy: number, r: number, c: RGB): void {
  for (let y = -r; y <= r; y++) {
    const half = Math.floor(Math.sqrt(r * r - y * y));
    for (let x = -half; x <= half; x++) setPixel(cx + x, cy + y, c);
  }
}
function ring(cx: number, cy: number, r: number, c: RGB): void {
  for (let a = 0; a < 360; a += 2) {
    const t = (a * Math.PI) / 180;
    setPixel(Math.round(cx + r * Math.cos(t)), Math.round(cy + r * Math.sin(t)), c);
  }
}
function fillTriangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
  const minX = Math.max(0, Math.min(x0, x1, x2));
  const maxX = Math.min(W - 1, Math.max(x0, x1, x2));
  const minY = Math.max(0, Math.min(y0, y1, y2));
  const maxY = Math.min(H - 1, Math.max(y0, y1, y2));
  const d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
  if (d === 0) return;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const a = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / d;
      const b = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / d;
      const cc = 1 - a - b;
      if (a >= 0 && b >= 0 && cc >= 0) setPixel(x, y, c);
    }
  }
}

// ---------------------------------------------------------------- 5x7 font
// Each glyph is 7 rows of 5 cells; '#' is ink, '.' is blank.
const FONT: Record<string, string[]> = {
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".####", "#....", "#....", "#.###", "#...#", "#...#", ".###."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
  J: ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  N: ["#...#", "##..#", "##..#", "#.#.#", "#..##", "#..##", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  Q: [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
  X: ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  Z: ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
  a: [".....", ".....", ".###.", "....#", ".####", "#...#", ".####"],
  b: ["#....", "#....", "####.", "#...#", "#...#", "#...#", "####."],
  c: [".....", ".....", ".####", "#....", "#....", "#....", ".####"],
  d: ["....#", "....#", ".####", "#...#", "#...#", "#...#", ".####"],
  e: [".....", ".....", ".###.", "#...#", "#####", "#....", ".###."],
  f: ["..##.", ".#..#", ".#...", "####.", ".#...", ".#...", ".#..."],
  g: [".....", ".....", ".####", "#...#", "#...#", ".####", "....#", ".###."],
  h: ["#....", "#....", "####.", "#...#", "#...#", "#...#", "#...#"],
  i: ["..#..", ".....", ".##..", "..#..", "..#..", "..#..", ".###."],
  j: ["...#.", ".....", "..##.", "...#.", "...#.", "...#.", "...#.", ".##.."],
  k: ["#....", "#....", "#..#.", "#.#..", "##...", "#.#..", "#..#."],
  l: [".##..", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
  m: [".....", ".....", "##.#.", "#.#.#", "#.#.#", "#.#.#", "#.#.#"],
  n: [".....", ".....", "####.", "#...#", "#...#", "#...#", "#...#"],
  o: [".....", ".....", ".###.", "#...#", "#...#", "#...#", ".###."],
  p: [".....", ".....", "####.", "#...#", "#...#", "####.", "#....", "#...."],
  q: [".....", ".....", ".####", "#...#", "#...#", ".####", "....#", "....#"],
  r: [".....", ".....", "#.##.", "##..#", "#....", "#....", "#...."],
  s: [".....", ".....", ".####", "#....", ".###.", "....#", "####."],
  t: [".#...", ".#...", "####.", ".#...", ".#...", ".#..#", "..##."],
  u: [".....", ".....", "#...#", "#...#", "#...#", "#..##", ".##.#"],
  v: [".....", ".....", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  w: [".....", ".....", "#...#", "#.#.#", "#.#.#", "#.#.#", ".#.#."],
  x: [".....", ".....", "#...#", ".#.#.", "..#..", ".#.#.", "#...#"],
  y: [".....", ".....", "#...#", "#...#", "#...#", ".####", "....#", ".###."],
  z: [".....", ".....", "#####", "...#.", "..#..", ".#...", "#####"],
  "0": [".###.", "#..##", "#.#.#", "##..#", "#...#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "...#.", "..#..", "..#..", "..#.."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."],
  ".": [".....", ".....", ".....", ".....", ".....", ".##..", ".##.."],
  ",": [".....", ".....", ".....", ".....", ".##..", ".##..", ".#...", "#...."],
  ":": [".....", ".##..", ".##..", ".....", ".##..", ".##..", "....."],
  ";": [".....", ".##..", ".##..", ".....", ".##..", ".##..", ".#...", "#...."],
  "'": ["..#..", "..#..", ".#...", ".....", ".....", ".....", "....."],
  "!": ["..#..", "..#..", "..#..", "..#..", "..#..", ".....", "..#.."],
  "?": [".###.", "#...#", "....#", "...#.", "..#..", ".....", "..#.."],
  "-": [".....", ".....", ".....", ".###.", ".....", ".....", "....."],
  "(": ["...#.", "..#..", ".#...", ".#...", ".#...", "..#..", "...#."],
  ")": [".#...", "..#..", "...#.", "...#.", "...#.", "..#..", ".#..."],
  "/": ["....#", "....#", "...#.", "...#.", "..#..", ".#...", "#...."],
  "&": [".###.", "#...#", "#.#..", ".#...", "#.#.#", "#..#.", ".##.#"],
  "%": ["##..#", "##.#.", "...#.", "..#..", ".#...", "#.##.", "#..##"],
  "+": [".....", "..#..", "..#..", ".###.", "..#..", "..#..", "....."],
  "=": [".....", ".....", ".###.", ".....", ".###.", ".....", "....."],
  '"': [".#.#.", ".#.#.", ".#.#.", ".....", ".....", ".....", "....."],
  "—": [".....", ".....", ".....", "#####", ".....", ".....", "....."],
};

function glyphRows(ch: string): string[] {
  const g = FONT[ch];
  if (g) return g;
  return FONT["?"];
}
function textWidth(s: string, scale: number): number {
  if (s.length === 0) return 0;
  return s.length * 6 * scale - scale;
}
function drawText(x: number, y: number, s: string, scale: number, c: RGB): void {
  let cx = x;
  for (const ch of s) {
    const rows = glyphRows(ch);
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let col = 0; col < 5; col++) {
        if (row[col] === "#") {
          fillRect(cx + col * scale, y + r * scale, scale, scale, c);
        }
      }
    }
    cx += 6 * scale;
  }
}
function drawTextCentered(y: number, s: string, scale: number, c: RGB): void {
  drawText(Math.round((W - textWidth(s, scale)) / 2), y, s, scale, c);
}
function wrapText(s: string, scale: number, maxW: number): string[] {
  const words = s.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur === "" ? w : cur + " " + w;
    if (textWidth(t, scale) <= maxW) {
      cur = t;
    } else {
      if (cur !== "") lines.push(cur);
      cur = w;
    }
  }
  if (cur !== "") lines.push(cur);
  return lines;
}
function drawPara(x: number, y: number, s: string, scale: number, maxW: number, c: RGB, lh: number): number {
  const lines = wrapText(s, scale, maxW);
  for (let i = 0; i < lines.length; i++) {
    drawText(x, y + i * lh, lines[i], scale, c);
  }
  return lines.length;
}

// ---------------------------------------------------------------- PNG codec
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t.push(c >>> 0);
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  const crc = crc32(Buffer.concat([Buffer.from(type, "ascii"), data]));
  out.writeUInt32BE(crc, 8 + data.length);
  return out;
}
function encodePNG(): Buffer {
  const stride = W * 3;
  const raw = Buffer.alloc(H * (stride + 1));
  const prev = Buffer.alloc(stride);
  for (let y = 0; y < H; y++) {
    const rowStart = y * stride;
    const row = Buffer.from(px.subarray(rowStart, rowStart + stride));
    // filter 0 (none) vs filter 2 (up): pick the one with the smaller
    // sum of absolute signed byte values. Deterministic.
    let sum0 = 0;
    for (let i = 0; i < stride; i++) {
      const b = row[i];
      sum0 += b < 128 ? b : 256 - b;
    }
    const up = Buffer.alloc(stride);
    let sumUp = 0;
    for (let i = 0; i < stride; i++) {
      const v = (row[i] - prev[i]) & 0xff;
      up[i] = v;
      sumUp += v < 128 ? v : 256 - v;
    }
    const off = y * (stride + 1);
    if (sumUp < sum0) {
      raw[off] = 2;
      up.copy(raw, off + 1);
    } else {
      raw[off] = 0;
      row.copy(raw, off + 1);
    }
    row.copy(prev);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- scenes
// Each scene draws a small hand-drawn vector illustration inside (x, y, w, h).

function sceneTunnel(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [58, 52, 46]);
  fillRect(x, y + Math.floor(h * 0.62), w, h - Math.floor(h * 0.62), [88, 84, 78]);
  // tunnel mouth
  fillRect(x + Math.floor(w * 0.08), y + Math.floor(h * 0.1), Math.floor(w * 0.84), Math.floor(h * 0.62), [24, 22, 20]);
  // road dashes
  for (let i = 0; i < 6; i++) {
    fillRect(x + 8 + i * Math.floor(w / 6), y + Math.floor(h * 0.8), Math.floor(w / 12), 4, YELLOW);
  }
  // truck
  const tx = x + Math.floor(w * 0.16);
  const ty = y + Math.floor(h * 0.52);
  fillRect(tx, ty, Math.floor(w * 0.42), Math.floor(h * 0.2), [150, 150, 145]);
  fillRect(tx + Math.floor(w * 0.42), ty + Math.floor(h * 0.06), Math.floor(w * 0.14), Math.floor(h * 0.14), [200, 90, 40]);
  fillCircle(tx + Math.floor(w * 0.1), ty + Math.floor(h * 0.22), 6, INK);
  fillCircle(tx + Math.floor(w * 0.34), ty + Math.floor(h * 0.22), 6, INK);
  fillCircle(tx + Math.floor(w * 0.5), ty + Math.floor(h * 0.22), 6, INK);
  // flames
  const fx = x + Math.floor(w * 0.55);
  const fy = y + Math.floor(h * 0.5);
  fillTriangle(fx, fy, fx + 14, fy - 34, fx + 28, fy, ORANGE);
  fillTriangle(fx + 18, fy, fx + 32, fy - 26, fx + 46, fy, YELLOW);
  fillTriangle(fx + 40, fy, fx + 52, fy - 18, fx + 64, fy, ORANGE);
  // smoke
  fillCircle(x + Math.floor(w * 0.62), y + Math.floor(h * 0.22), 16, [120, 118, 112]);
  fillCircle(x + Math.floor(w * 0.72), y + Math.floor(h * 0.14), 12, [140, 138, 132]);
  fillCircle(x + Math.floor(w * 0.8), y + Math.floor(h * 0.08), 9, [160, 158, 152]);
}

function sceneJet(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, Math.floor(h * 0.62), SKY);
  fillRect(x, y + Math.floor(h * 0.62), w, h - Math.floor(h * 0.62), SEA);
  fillCircle(x + Math.floor(w * 0.8), y + Math.floor(h * 0.18), 14, YELLOW);
  // waves
  for (let i = 0; i < 4; i++) {
    const wy = y + Math.floor(h * 0.68) + i * 12;
    for (let wx = x + 6; wx < x + w - 10; wx += 26) {
      hline(wx, wy, 14, WHITE);
    }
  }
  // jet silhouette
  const jx = x + Math.floor(w * 0.18);
  const jy = y + Math.floor(h * 0.3);
  fillTriangle(jx, jy, jx + 78, jy + 10, jx, jy + 20, DARK);
  fillTriangle(jx + 30, jy + 2, jx + 52, jy + 10, jx + 30, jy + 18, DARK);
  fillTriangle(jx + 8, jy + 20, jx + 22, jy + 30, jx + 30, jy + 20, DARK);
  fillTriangle(jx + 58, jy + 10, jx + 84, jy + 14, jx + 58, jy + 18, DARK);
  // dotted flight path
  for (let i = 0; i < 5; i++) {
    fillCircle(jx + 96 + i * 10, jy + 16 + i * 3, 2, INK);
  }
  // rescue boat
  const bx = x + Math.floor(w * 0.6);
  const by = y + Math.floor(h * 0.78);
  fillRect(bx, by, 44, 12, WHITE);
  fillRect(bx + 18, by - 18, 4, 18, INK);
  fillTriangle(bx + 22, by - 18, bx + 22, by - 4, bx + 38, by - 4, RED);
}

function sceneKyiv(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [226, 214, 180]);
  // skyline
  const base = y + h;
  const heights = [0.42, 0.58, 0.36, 0.66, 0.48, 0.6, 0.4];
  let bx = x + 4;
  for (let i = 0; i < heights.length; i++) {
    const bw = Math.floor((w - 8) / heights.length);
    const bh = Math.floor(h * heights[i]);
    fillRect(bx, base - bh - 8, bw - 2, bh, [96, 92, 86]);
    // windows
    for (let wy = base - bh + 2; wy < base - 14; wy += 12) {
      for (let wx = bx + 3; wx < bx + bw - 6; wx += 9) {
        fillRect(wx, wy, 4, 5, YELLOW);
      }
    }
    bx += bw;
  }
  // dome on one tower
  fillCircle(x + Math.floor(w * 0.62), y + Math.floor(h * 0.3), 10, BLUE);
  fillRect(x, base - 8, w, 8, DARK);
  // explosion burst
  const ex = x + Math.floor(w * 0.3);
  const ey = y + Math.floor(h * 0.3);
  fillCircle(ex, ey, 22, ORANGE);
  fillCircle(ex, ey, 14, YELLOW);
  for (let a = 0; a < 8; a++) {
    const t = (a * Math.PI) / 4;
    line(ex, ey, Math.round(ex + 34 * Math.cos(t)), Math.round(ey + 34 * Math.sin(t)), ORANGE);
  }
  // smoke
  fillCircle(ex + 8, ey - 26, 10, GRAY);
  fillCircle(ex + 20, ey - 38, 8, GRAY);
}

function sceneMine(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, Math.floor(h * 0.55), SKY);
  fillRect(x, y + Math.floor(h * 0.55), w, h - Math.floor(h * 0.55), SAND);
  fillCircle(x + Math.floor(w * 0.82), y + Math.floor(h * 0.14), 12, YELLOW);
  // mountains
  fillTriangle(x, y + Math.floor(h * 0.55), x + Math.floor(w * 0.3), y + Math.floor(h * 0.18), x + Math.floor(w * 0.58), y + Math.floor(h * 0.55), [139, 110, 78]);
  fillTriangle(x + Math.floor(w * 0.45), y + Math.floor(h * 0.55), x + Math.floor(w * 0.72), y + Math.floor(h * 0.26), x + w, y + Math.floor(h * 0.55), [160, 128, 90]);
  // open pit terraces
  fillRect(x + Math.floor(w * 0.1), y + Math.floor(h * 0.62), Math.floor(w * 0.5), 8, [120, 92, 60]);
  fillRect(x + Math.floor(w * 0.16), y + Math.floor(h * 0.72), Math.floor(w * 0.42), 8, [120, 92, 60]);
  fillRect(x + Math.floor(w * 0.22), y + Math.floor(h * 0.82), Math.floor(w * 0.34), 8, [120, 92, 60]);
  // haul truck
  const tx = x + Math.floor(w * 0.58);
  const ty = y + Math.floor(h * 0.74);
  fillRect(tx, ty, 46, 18, YELLOW);
  fillRect(tx + 46, ty + 6, 14, 12, YELLOW);
  fillCircle(tx + 10, ty + 20, 6, INK);
  fillCircle(tx + 36, ty + 20, 6, INK);
  fillCircle(tx + 52, ty + 20, 5, INK);
  // fence
  const fy = y + Math.floor(h * 0.94);
  hline(x + 4, fy, w - 8, INK);
  for (let fx = x + 8; fx < x + w - 4; fx += 18) vline(fx, fy - 10, 10, INK);
}

function sceneAsteroid(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [16, 18, 34]);
  // stars
  const stars: Array<[number, number]> = [
    [0.1, 0.12], [0.3, 0.08], [0.55, 0.16], [0.78, 0.1], [0.9, 0.3],
    [0.2, 0.3], [0.44, 0.3], [0.66, 0.42], [0.08, 0.55], [0.88, 0.62],
    [0.36, 0.6], [0.58, 0.78], [0.14, 0.82], [0.82, 0.86],
  ];
  for (const [sx, sy] of stars) {
    fillRect(x + Math.floor(w * sx), y + Math.floor(h * sy), 3, 3, WHITE);
  }
  // Earth, small, top right
  fillCircle(x + Math.floor(w * 0.84), y + Math.floor(h * 0.2), 12, [70, 130, 190]);
  fillCircle(x + Math.floor(w * 0.84) - 4, y + Math.floor(h * 0.2) - 3, 5, GREEN);
  // asteroid
  const ax = x + Math.floor(w * 0.36);
  const ay = y + Math.floor(h * 0.58);
  fillCircle(ax, ay, 30, [150, 146, 138]);
  fillCircle(ax - 12, ay - 8, 7, [120, 116, 108]);
  fillCircle(ax + 10, ay + 10, 5, [120, 116, 108]);
  fillCircle(ax + 14, ay - 12, 4, [170, 166, 158]);
  // spacecraft
  const sx = x + Math.floor(w * 0.62);
  const sy = y + Math.floor(h * 0.3);
  fillRect(sx - 26, sy - 4, 52, 8, BLUE);
  fillRect(sx - 8, sy - 12, 16, 24, [200, 200, 195]);
  fillRect(sx - 26, sy + 2, 52, 3, [140, 170, 210]);
  // sampling arm reaching the rock
  line(sx - 6, sy + 12, ax + 18, ay - 18, WHITE);
  fillCircle(ax + 18, ay - 18, 4, YELLOW);
}

function scenePapua(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, Math.floor(h * 0.5), SKY);
  fillRect(x, y + Math.floor(h * 0.5), w, h - Math.floor(h * 0.5), [120, 160, 90]);
  fillCircle(x + Math.floor(w * 0.8), y + Math.floor(h * 0.16), 13, YELLOW);
  // hills
  fillCircle(x + Math.floor(w * 0.2), y + Math.floor(h * 0.62), 46, GREEN);
  fillCircle(x + Math.floor(w * 0.7), y + Math.floor(h * 0.66), 54, [58, 108, 58]);
  // houses
  const houses: Array<[number, number]> = [[0.14, 0.68], [0.32, 0.74], [0.56, 0.72], [0.74, 0.78]];
  for (const [hx, hy] of houses) {
    const px0 = x + Math.floor(w * hx);
    const py0 = y + Math.floor(h * hy);
    fillRect(px0, py0, 22, 14, [210, 190, 150]);
    fillTriangle(px0 - 3, py0, px0 + 11, py0 - 12, px0 + 25, py0, RED);
  }
  // smoke columns
  fillCircle(x + Math.floor(w * 0.3), y + Math.floor(h * 0.42), 10, GRAY);
  fillCircle(x + Math.floor(w * 0.36), y + Math.floor(h * 0.32), 8, GRAY);
  fillCircle(x + Math.floor(w * 0.66), y + Math.floor(h * 0.46), 9, GRAY);
  // crowd dots
  for (let i = 0; i < 8; i++) {
    fillCircle(x + 12 + i * 14, y + Math.floor(h * 0.92), 3, INK);
  }
}

function sceneJobs(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, LIGHT);
  // office building
  const bx = x + Math.floor(w * 0.08);
  const by = y + Math.floor(h * 0.18);
  const bw = Math.floor(w * 0.42);
  const bh = Math.floor(h * 0.72);
  fillRect(bx, by, bw, bh, [120, 122, 118]);
  for (let wy = by + 8; wy < by + bh - 6; wy += 16) {
    for (let wx = bx + 6; wx < bx + bw - 8; wx += 14) {
      fillRect(wx, wy, 8, 9, YELLOW);
    }
  }
  fillRect(bx, by + bh, bw, 6, DARK);
  // chart panel
  const cx = x + Math.floor(w * 0.58);
  const cy = y + Math.floor(h * 0.22);
  const cw = Math.floor(w * 0.36);
  const ch = Math.floor(h * 0.6);
  fillRect(cx, cy, cw, ch, WHITE);
  strokeRect(cx, cy, cw, ch, INK, 1);
  // bars, flat then dipping
  const bars = [0.62, 0.6, 0.58, 0.5, 0.42, 0.4];
  for (let i = 0; i < bars.length; i++) {
    const bh2 = Math.floor(ch * bars[i]);
    fillRect(cx + 6 + i * Math.floor((cw - 12) / 6), cy + ch - 6 - bh2, Math.floor((cw - 12) / 6) - 4, bh2, BLUE);
  }
  // red down arrow
  line(cx + 8, cy + 10, cx + cw - 10, cy + 22, RED);
  fillTriangle(cx + cw - 10, cy + 22, cx + cw - 20, cy + 20, cx + cw - 12, cy + 30, RED);
}

// ---------------------------------------------------------------- stories
interface Story {
  kicker: string;
  headline: string;
  body: string;
  scene: (x: number, y: number, w: number, h: number) => void;
}

const LEAD: Story = {
  kicker: "CHINA  -  TOP STORY",
  headline: "TUNNEL FIRE KILLS 26 IN CHINA",
  body: "A truck fire in a highway tunnel in Fujian killed 26 people, most overcome by smoke. The blaze spread to other vehicles on Friday evening. Rescuers battled thick smoke through the night.",
  scene: sceneTunnel,
};

const STORIES: Story[] = [
  {
    kicker: "MIDDLE EAST",
    headline: "U.S. F-16 DOWN IN THE GULF",
    body: "A U.S. F-16 crashed near the Strait of Hormuz on Friday. Its pilot was rescued at sea as tensions with Iran run high.",
    scene: sceneJet,
  },
  {
    kicker: "EUROPE",
    headline: "KYIV HIT AS WAR GRINDS ON",
    body: "Russian strikes hit Kyiv on Friday, killing at least four and wounding a dozen.",
    scene: sceneKyiv,
  },
  {
    kicker: "PAKISTAN",
    headline: "GUNMEN SEIZE 30 AT MINE",
    body: "Gunmen stormed the Reko Diq mine in Balochistan, killing five and taking 30 hostage.",
    scene: sceneMine,
  },
  {
    kicker: "SPACE",
    headline: "CHINA SAMPLES TINY ASTEROID",
    body: "China's Tianwen-2 probe touched asteroid Kamo'oalewa and took its first samples.",
    scene: sceneAsteroid,
  },
  {
    kicker: "INDONESIA",
    headline: "62 KILLED IN PAPUA UNREST",
    body: "At least 62 people have died in a week of unrest in Indonesia's Papua region.",
    scene: scenePapua,
  },
  {
    kicker: "ECONOMY",
    headline: "U.S. JOBS STALL IN NOVEMBER",
    body: "U.S. employers shed 6,000 jobs in November while the jobless rate fell to 4.0%. Hiring has stalled even as unemployment stays low.",
    scene: sceneJobs,
  },
];

// ---------------------------------------------------------------- layout
function drawFrontPage(): void {
  fillAll(PAPER);
  // frame
  strokeRect(10, 10, W - 20, H - 20, INK, 3);
  strokeRect(18, 18, W - 36, H - 36, INK, 1);

  // ---- masthead
  drawTextCentered(34, "THE WORLD TODAY", 8, INK);
  fillRect(36, 100, W - 72, 4, INK);
  drawTextCentered(112, "Saturday 5 December 2026", 4, RED);
  fillRect(36, 148, W - 72, 1, INK);
  drawTextCentered(156, "THE DAY'S WORLD NEWS IN ONE PAGE", 2, GRAY);
  fillRect(36, 178, W - 72, 4, INK);

  // ---- lead story
  const lx = 36;
  const lw = W - 72;
  drawText(lx, 194, LEAD.kicker, 2, RED);
  drawText(lx, 216, LEAD.headline, 4, INK);
  // body left, illustration right
  drawPara(lx, 258, LEAD.body, 2, 560, INK, 18);
  setClip(636, 252, 352, 140);
  LEAD.scene(636, 252, 352, 140);
  clearClip();
  strokeRect(636, 252, 352, 140, INK, 1);
  fillRect(36, 408, W - 72, 2, INK);

  // ---- grid of six stories: 2 columns x 3 rows
  const gridX = 36;
  const gridY = 424;
  const colW = 476;
  const rowH = 176;
  const gutter = 8;
  for (let i = 0; i < STORIES.length; i++) {
    const s = STORIES[i];
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cx = gridX + col * (colW + gutter);
    const cy = gridY + row * rowH;
    // illustration on the left
    setClip(cx, cy + 8, 140, 150);
    s.scene(cx, cy + 8, 140, 150);
    clearClip();
    strokeRect(cx, cy + 8, 140, 150, INK, 1);
    // text on the right
    const tx = cx + 152;
    const tw = colW - 152 - 8;
    drawText(tx, cy + 10, s.kicker, 2, RED);
    const hl = wrapText(s.headline, 3, tw);
    for (let j = 0; j < hl.length; j++) {
      drawText(tx, cy + 32 + j * 23, hl[j], 3, INK);
    }
    const bodyY = cy + 32 + hl.length * 23 + 10;
    drawPara(tx, bodyY, s.body, 2, tw, INK, 16);
    // row divider
    if (row < 2) {
      fillRect(cx, cy + rowH - 2, colW, 1, LIGHT);
    }
  }
  // column divider
  vline(gridX + colW + 2, gridY, rowH * 3 - 4, LIGHT);

  // ---- footer
  fillRect(36, 956, W - 72, 1, INK);
  drawTextCentered(
    968,
    "Sources: BBC - Reuters - Xinhua - CNSA - U.S. Bureau of Labor Statistics",
    2,
    GRAY,
  );
}

// ---------------------------------------------------------------- main
function main(): void {
  drawFrontPage();
  const png = encodePNG();
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "entry.png"), png);
}

main();
