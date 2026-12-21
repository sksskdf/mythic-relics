// usage: node follow.mjs <dir> <out.png> <frames> <w> <h> <scale> [pick: k|hero|x,y]
// 처치가 난 몸 하나를 따라간다: f0 에서 처치 자리(또는 준 점)에 가장 가까운 죽는 몸을 고르고, 다음 프레임부터는 앞 프레임 자리에 가장 가까운 몸을 가운데에 두고 자른다(몸이 없어지면 앞 자리)
import { readFileSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { readPng } from '../../../scripts/shots/png.mjs'
const [dir, out, fr, W, H, S, P = 'k'] = process.argv.slice(2)
const frames = fr.split(',').map(Number), w = +W, h = +H, s = +S, GAP = 6
const rows = JSON.parse(readFileSync(`${dir}/rows.json`, 'utf8'))
const cw = w * s, ch = h * s, OW = frames.length * (cw + GAP) - GAP, OH = ch
const buf = Buffer.alloc(OW * OH * 4)
for (let i = 0; i < OW * OH; i++) { buf[i * 4] = 20; buf[i * 4 + 1] = 12; buf[i * 4 + 2] = 28; buf[i * 4 + 3] = 255 }
const r0 = rows.find((r) => r.file === 'f000.png')
let cur = P === 'k' ? [r0.killAt.x, r0.killAt.y - 20] : P === 'hero' ? [r0.hero.x, r0.hero.y] : P.split(',').map(Number)
let first = true
frames.forEach((f, j) => {
  const file = `f${String(f).padStart(3, '0')}.png`
  const r = rows.find((x) => x.file === file)
  const bs = (r.detail?.deathBody || []).map((b) => b.screen)
  if (bs.length) {
    bs.sort((a, b) => Math.hypot(a[0] - cur[0], a[1] - cur[1]) - Math.hypot(b[0] - cur[0], b[1] - cur[1]))
    if (first || Math.hypot(bs[0][0] - cur[0], bs[0][1] - cur[1]) < 60) cur = bs[0]
  }
  first = false
  const img = readPng(`${dir}/${file}`)
  const x0 = Math.max(0, Math.min(img.width - w, Math.round(cur[0] - w / 2))), y0 = Math.max(0, Math.min(img.height - h, Math.round(cur[1] - h / 2)))
  const ox = j * (cw + GAP)
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const si = ((y0 + Math.floor(y / s)) * img.width + x0 + Math.floor(x / s)) * 4, di = (y * OW + ox + x) * 4
    buf[di] = img.data[si]; buf[di + 1] = img.data[si + 1]; buf[di + 2] = img.data[si + 2]
  }
  console.log(file, 'age', r.age, 'center', cur.join(','))
})
const raw = Buffer.alloc((OW * 4 + 1) * OH)
for (let y = 0; y < OH; y++) buf.copy(raw, y * (OW * 4 + 1) + 1, y * OW * 4, (y + 1) * OW * 4)
const T = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0 }
const crc = (b) => { let x = 0xffffffff; for (const v of b) x = T[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0 }
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, 'latin1'), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]) }
const ih = Buffer.alloc(13); ih.writeUInt32BE(OW, 0); ih.writeUInt32BE(OH, 4); ih[8] = 8; ih[9] = 6
writeFileSync(out, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]))
