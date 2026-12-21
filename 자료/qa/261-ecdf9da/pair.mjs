// usage: node pair.mjs <before.png> <after.png> <out.png> <x0> <y0> <w> <h> <scale> : 같은 자리를 잘라 왼쪽 앞 · 오른쪽 뒤로 붙인다
import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { readPng } from '../../../scripts/shots/png.mjs'
const [b, a, out, X, Y, W, H, S] = process.argv.slice(2)
const x0 = +X, y0 = +Y, w = +W, h = +H, s = +S, GAP = 8
const OW = 2 * w * s + GAP, OH = h * s
const buf = Buffer.alloc(OW * OH * 4)
for (let i = 0; i < OW * OH; i++) { buf[i * 4] = 20; buf[i * 4 + 1] = 12; buf[i * 4 + 2] = 28; buf[i * 4 + 3] = 255 }
;[b, a].forEach((f, j) => {
  const img = readPng(f), ox = j * (w * s + GAP)
  for (let y = 0; y < OH; y++) for (let x = 0; x < w * s; x++) {
    const si = ((y0 + Math.floor(y / s)) * img.width + x0 + Math.floor(x / s)) * 4, di = (y * OW + ox + x) * 4
    buf[di] = img.data[si]; buf[di + 1] = img.data[si + 1]; buf[di + 2] = img.data[si + 2]
  }
})
const raw = Buffer.alloc((OW * 4 + 1) * OH)
for (let y = 0; y < OH; y++) buf.copy(raw, y * (OW * 4 + 1) + 1, y * OW * 4, (y + 1) * OW * 4)
const T = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0 }
const crc = (q) => { let x = 0xffffffff; for (const v of q) x = T[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0 }
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, 'latin1'), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]) }
const ih = Buffer.alloc(13); ih.writeUInt32BE(OW, 0); ih.writeUInt32BE(OH, 4); ih[8] = 8; ih[9] = 6
writeFileSync(out, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]))
