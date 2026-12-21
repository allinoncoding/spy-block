import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const name = Buffer.from(type);
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  name.copy(chunk, 4);
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(Buffer.concat([name, data])), 8 + data.length);
  return chunk;
}

function pointInPolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segmentDistance(x, y, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
}

function roundedRect(x, y, left, top, right, bottom, radius) {
  const closestX = Math.max(left + radius, Math.min(right - radius, x));
  const closestY = Math.max(top + radius, Math.min(bottom - radius, y));
  return Math.hypot(x - closestX, y - closestY) <= radius;
}

function samplePixel(x, y) {
  const nx = x / 512;
  const ny = y / 512;
  const glow = Math.max(0, 1 - Math.hypot(nx - .38, ny - .23) / .7);
  let color = [7 + glow * 18, 10 + glow * 22, 14 + glow * 25, 255];

  const border = roundedRect(x, y, 14, 14, 498, 498, 108) && !roundedRect(x, y, 19, 19, 493, 493, 103);
  if (border) color = [116, 130, 142, 135];

  const chrome = [211, 220, 227, 255];
  const dark = [18, 23, 28, 255];
  const head = ((x - 256) ** 2) / (77 ** 2) + ((y - 283) ** 2) / (95 ** 2) <= 1;
  const shoulders = pointInPolygon(x, y, [[90, 468], [126, 392], [190, 354], [256, 414], [322, 354], [386, 392], [422, 468]]);
  const hatCrown = pointInPolygon(x, y, [[174, 231], [192, 106], [226, 84], [256, 119], [286, 84], [320, 106], [338, 231]]);
  const hatBrim = ((x - 256) ** 2) / (179 ** 2) + ((y - 230) ** 2) / (35 ** 2) <= 1;
  const suitGap = pointInPolygon(x, y, [[224, 371], [256, 414], [288, 371], [276, 468], [236, 468]]);
  if (head || shoulders || hatCrown || hatBrim) color = chrome;
  if (suitGap) color = dark;

  const leftLens = roundedRect(x, y, 184, 258, 247, 301, 16);
  const rightLens = roundedRect(x, y, 265, 258, 328, 301, 16);
  const bridge = roundedRect(x, y, 242, 271, 270, 284, 5);
  if (leftLens || rightLens || bridge) color = dark;

  const crossDistance = Math.min(
    segmentDistance(x, y, 126, 116, 386, 405),
    segmentDistance(x, y, 386, 116, 126, 405),
  );
  if (crossDistance <= 32) color = [126, 6, 25, 255];
  if (crossDistance <= 21) color = [241, 53, 69, 255];
  return color;
}

function makeIcon(size) {
  const scale = 2;
  const scanlines = [];
  for (let y = 0; y < size; y += 1) {
    const row = Buffer.alloc(1 + size * 4);
    row[0] = 0;
    for (let x = 0; x < size; x += 1) {
      const sum = [0, 0, 0, 0];
      for (let sy = 0; sy < scale; sy += 1) {
        for (let sx = 0; sx < scale; sx += 1) {
          const sample = samplePixel((x + (sx + .5) / scale) * 512 / size, (y + (sy + .5) / scale) * 512 / size);
          for (let channel = 0; channel < 4; channel += 1) sum[channel] += sample[channel];
        }
      }
      for (let channel = 0; channel < 4; channel += 1) row[1 + x * 4 + channel] = Math.round(sum[channel] / (scale * scale));
    }
    scanlines.push(row);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(Buffer.concat(scanlines), { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
  writeFileSync(resolve(scriptDir, `../assets/icon-${size}.png`), png);
}

makeIcon(192);
makeIcon(512);
console.log("Generated 192px and 512px app icons");
