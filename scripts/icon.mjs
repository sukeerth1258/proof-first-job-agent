// Draws the wax-seal mark. Used for the extension's icons and the site's touch icon.
import { deflateSync } from "node:zlib";

const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
const chunk = (type, data) => { const t = Buffer.concat([Buffer.from(type), data]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(data.length); c.writeUInt32BE(crc(t)); return Buffer.concat([n, t, c]); };
/** Distance from a point to a line segment, for the tick. */
const seg = (x, y, [ax, ay], [bx, by]) => { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - ax - t * dx, y - ay - t * dy); };
function colour(x, y, plain) {
  const r = Math.hypot(x, y), a = Math.atan2(y, x), edge = 0.9 + 0.035 * Math.sin(a * 5 + 0.6) + 0.025 * Math.sin(a * 9 + 2);
  if (r > edge) return plain ? [0x4a, 0x10, 0x25, 0] : [0, 0, 0, 0];
  if (Math.min(seg(x, y, [-0.3, 0.02], [-0.08, 0.26]), seg(x, y, [-0.08, 0.26], [0.34, -0.24])) < 0.075) return [0xff, 0xf8, 0xef, 255];
  if (Math.abs(r - 0.66) < 0.028) return [0xc9, 0x9a, 0xa5, 255];
  return y + x * 0.5 < -0.35 ? [0x8b, 0x30, 0x4b, 255] : [0x65, 0x1b, 0x32, 255];
}
export function icon(size) {
  const rows = [], N = 4;
  for (let py = 0; py < size; py++) {
    const row = Buffer.alloc(1 + size * 4);
    for (let px = 0; px < size; px++) {
      let R = 0, G = 0, B = 0, A = 0;
      for (let i = 0; i < N * N; i++) { const [r, g, b, a] = colour(((px + ((i % N) + 0.5) / N) / size) * 2 - 1, ((py + (Math.floor(i / N) + 0.5) / N) / size) * 2 - 1); R += r * a; G += g * a; B += b * a; A += a; }
      row.set(A ? [R / A, G / A, B / A, A / (N * N)].map(Math.round) : [0, 0, 0, 0], 1 + px * 4);
    }
    rows.push(row);
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(Buffer.concat(rows))), chunk("IEND", Buffer.alloc(0))]);
}
