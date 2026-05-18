import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));

const sizes = [128, 48, 16];
for (const size of sizes) {
  const png = renderIcon(size);
  writeFileSync(join(here, `icon${size}.png`), png);
}

function renderIcon(size) {
  const width = size;
  const height = size;
  const data = Buffer.alloc(width * height * 4);
  const scale = size / 128;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const nx = (x + 0.5) / scale;
      const ny = (y + 0.5) / scale;
      const idx = (y * width + x) * 4;

      let color = [0, 0, 0, 0];
      const bgAlpha = roundedRectAlpha(nx, ny, 0, 0, 128, 128, 28);
      if (bgAlpha > 0) {
        const t = clamp((nx * 0.45 + ny * 0.55) / 128, 0, 1);
        color = mix([10, 132, 255, 255], [20, 184, 166, 255], t * 0.72);
        color[3] = Math.round(255 * bgAlpha);
      }

      const bubbleAlpha = chatBubbleAlpha(nx, ny);
      if (bubbleAlpha > 0) {
        color = over(color, [255, 255, 255, Math.round(246 * bubbleAlpha)]);
      }

      const dotA = circleAlpha(nx, ny, 49, 43, 5);
      const dotB = circleAlpha(nx, ny, 64, 43, 5);
      const dotC = circleAlpha(nx, ny, 79, 43, 5);
      if (dotA > 0) color = over(color, [37, 99, 235, Math.round(255 * dotA)]);
      if (dotB > 0) color = over(color, [20, 184, 166, Math.round(255 * dotB)]);
      if (dotC > 0) color = over(color, [37, 99, 235, Math.round(255 * dotC)]);

      const arrowAlpha = Math.max(
        lineAlpha(nx, ny, 64, 59, 64, 91, 10),
        lineAlpha(nx, ny, 49, 79, 64, 94, 10),
        lineAlpha(nx, ny, 79, 79, 64, 94, 10),
        lineAlpha(nx, ny, 35, 103, 93, 103, 10)
      );
      if (arrowAlpha > 0) color = over(color, [255, 255, 255, Math.round(255 * arrowAlpha)]);

      data[idx] = color[0];
      data[idx + 1] = color[1];
      data[idx + 2] = color[2];
      data[idx + 3] = color[3];
    }
  }

  return encodePng(width, height, data);
}

function chatBubbleAlpha(x, y) {
  const body = roundedRectAlpha(x, y, 29, 18, 99, 68, 13);
  const tail = triangleAlpha(x, y, [40, 64], [40, 83], [63, 65]);
  return Math.max(body, tail);
}

function roundedRectAlpha(x, y, left, top, right, bottom, radius) {
  const cx = clamp(x, left + radius, right - radius);
  const cy = clamp(y, top + radius, bottom - radius);
  const dist = Math.hypot(x - cx, y - cy) - radius;
  return smoothAlpha(dist);
}

function circleAlpha(x, y, cx, cy, radius) {
  return smoothAlpha(Math.hypot(x - cx, y - cy) - radius);
}

function lineAlpha(x, y, x1, y1, x2, y2, width) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : clamp(((x - x1) * dx + (y - y1) * dy) / lenSq, 0, 1);
  const px = x1 + dx * t;
  const py = y1 + dy * t;
  return smoothAlpha(Math.hypot(x - px, y - py) - width / 2);
}

function triangleAlpha(x, y, a, b, c) {
  const d1 = sign(x, y, a, b);
  const d2 = sign(x, y, b, c);
  const d3 = sign(x, y, c, a);
  const inside = (d1 <= 0 && d2 <= 0 && d3 <= 0) || (d1 >= 0 && d2 >= 0 && d3 >= 0);
  if (!inside) return 0;
  const edgeDist = Math.min(pointLineDistance(x, y, a, b), pointLineDistance(x, y, b, c), pointLineDistance(x, y, c, a));
  return clamp(edgeDist, 0, 1);
}

function sign(x, y, a, b) {
  return (x - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (y - b[1]);
}

function pointLineDistance(x, y, a, b) {
  const numerator = Math.abs((b[1] - a[1]) * x - (b[0] - a[0]) * y + b[0] * a[1] - b[1] * a[0]);
  const denominator = Math.hypot(b[1] - a[1], b[0] - a[0]);
  return denominator === 0 ? 0 : numerator / denominator;
}

function smoothAlpha(distance) {
  return clamp(0.5 - distance, 0, 1);
}

function mix(a, b, t) {
  return a.map((value, index) => Math.round(value + (b[index] - value) * t));
}

function over(bottom, top) {
  const ta = top[3] / 255;
  const ba = bottom[3] / 255;
  const outA = ta + ba * (1 - ta);
  if (outA === 0) return [0, 0, 0, 0];
  return [
    Math.round((top[0] * ta + bottom[0] * ba * (1 - ta)) / outA),
    Math.round((top[1] * ta + bottom[1] * ba * (1 - ta)) / outA),
    Math.round((top[2] * ta + bottom[2] * ba * (1 - ta)) / outA),
    Math.round(outA * 255)
  ];
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }

  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) {
    c ^= byte;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}
