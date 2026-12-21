// usage: node zoom.mjs <beforeDir> <afterDir> <out.png> <frames> <w> <h> [center k|hero|mid] [scale] [dx] [dy] : strip.mjs 와 같고 창을 dx · dy 만큼 옮긴다
// 위 줄 = 앞(0e46133), 아래 줄 = 뒤. 각 칸은 그 판 rows.json 의 killAt(없으면 hero) 둘레를 잘라 최근접 확대. 왼쪽 띠: 앞 회색, 뒤 흰색
import { readFileSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { readPng } from '../../../scripts/shots/png.mjs'
const [bDir, aDir, out, fr, W, H, C = "k", S = "1", DX = "0", DY = "0"] = process.argv.slice(2)
const frames = fr.split(',').map(Number), w = +W, h = +H, s = +S
const GAP = 6, BAND = 10
const cw = w * s, ch = h * s
const OW = BAND + frames.length * (cw + GAP), OH = 2 * ch + GAP
const buf = Buffer.alloc(OW * OH * 4, 0)
for (let i = 0; i < OW * OH; i++) { buf[i * 4] = 20; buf[i * 4 + 1] = 12; buf[i * 4 + 2] = 28; buf[i * 4 + 3] = 255 }
const put = (x, y, r, g, b) => { const i = (y * OW + x) * 4; buf[i] = r; buf[i + 1] = g; buf[i + 2] = b }
;[bDir, aDir].forEach((dir, row) => {
  const rows = JSON.parse(readFileSync(`${dir}/rows.json`, 'utf8'))
  const oy = row * (ch + GAP)
  const bc = row ? 255 : 110
  for (let y = 0; y < ch; y++) for (let x = 0; x < BAND - 2; x++) put(x, oy + y, bc, bc, bc)
  // 같은 판 안에서는 f0 의 자리로 고정 (프레임마다 같은 창)
  const r0 = rows.find((r) => r.file === 'f000.png')
  const k = r0.killAt ?? r0.hero, hh = r0.hero
  const cx0 = C === "hero" ? hh.x : C === 'mid' ? Math.round((k.x + hh.x) / 2) : k.x
  const cy0 = C === "hero" ? hh.y - 10 : C === 'mid' ? Math.round((k.y + hh.y) / 2) - 10 : k.y - 10
  const cx = cx0 + +DX, cy = cy0 + +DY
  frames.forEach((f, j) => {
    const file = `f${String(f).padStart(3, '0')}.png`
    const img = readPng(`${dir}/${file}`)
    const x0 = Math.max(0, Math.min(img.width - w, cx - (w >> 1))), y0 = Math.max(0, Math.min(img.height - h, cy - (h >> 1)))
    const ox = BAND + j * (cw + GAP)
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const si = ((y0 + Math.floor(y / s)) * img.width + x0 + Math.floor(x / s)) * 4
      put(ox + x, oy + y, img.data[si], img.data[si + 1], img.data[si + 2])
    }
  })
  console.log(row ? 'after' : 'before', 'center', cx, cy, 'hero', hh, 'killAt', r0.killAt)
})
const raw = Buffer.alloc((OW * 4 + 1) * OH)
for (let y = 0; y < OH; y++) { raw[y * (OW * 4 + 1)] = 0; buf.copy(raw, y * (OW * 4 + 1) + 1, y * OW * 4, (y + 1) * OW * 4) }
const T = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0 }
const crc = (b) => { let x = 0xffffffff; for (const v of b) x = T[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0 }
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, 'latin1'), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]) }
const ih = Buffer.alloc(13); ih.writeUInt32BE(OW, 0); ih.writeUInt32BE(OH, 4); ih[8] = 8; ih[9] = 6
writeFileSync(out, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]))
console.log(out, OW, 'x', OH)
