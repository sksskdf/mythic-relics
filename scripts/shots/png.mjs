// PNG 읽기: 새 의존성 없이 node 의 zlib 으로 푼다 (8비트 회색 · RGB · RGBA, 겹침 없음). 스크린숏 재기용
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'

/** 파일 경로나 버퍼를 받아 { width, height, data } (data 는 RGBA 한 줄로 이은 Uint8Array) 를 돌려준다 */
export function readPng(src) {
  const buf = typeof src === 'string' ? readFileSync(src) : src
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('PNG 가 아니다')
  let width = 0, height = 0, depth = 0, color = 0, interlace = 0
  const idat = []
  for (let o = 8; o < buf.length; ) {
    const len = buf.readUInt32BE(o)
    const type = buf.toString('latin1', o + 4, o + 8)
    const body = buf.subarray(o + 8, o + 8 + len)
    if (type === 'IHDR') {
      width = body.readUInt32BE(0)
      height = body.readUInt32BE(4)
      depth = body[8]
      color = body[9]
      interlace = body[12]
    } else if (type === 'IDAT') idat.push(body)
    else if (type === 'IEND') break
    o += 12 + len
  }
  const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[color]
  if (depth !== 8 || !ch || interlace) throw new Error(`읽지 못하는 PNG 꼴: 깊이 ${depth}, 색 ${color}, 겹침 ${interlace}`)
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * ch
  if (raw.length < (stride + 1) * height) throw new Error(`IDAT 이 짧다: ${raw.length} < ${(stride + 1) * height}`)
  const px = new Uint8Array(stride * height)
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]
    if (f > 4) throw new Error(`${y}번째 줄의 거르개 값이 ${f} 다 (0~4 여야)`)
    const src = y * (stride + 1) + 1
    const row = y * stride
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[row + x - ch] : 0
      const b = y ? px[row - stride + x] : 0
      const c = x >= ch && y ? px[row - stride + x - ch] : 0
      let v = raw[src + x]
      if (f === 1) v += a
      else if (f === 2) v += b
      else if (f === 3) v += (a + b) >> 1
      else if (f === 4) {
        const p = a + b - c
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      px[row + x] = v & 255
    }
  }
  const data = new Uint8Array(width * height * 4)
  for (let i = 0, j = 0; i < width * height; i++, j += ch) {
    const k = i * 4
    if (ch === 1 || ch === 2) {
      data[k] = data[k + 1] = data[k + 2] = px[j]
      data[k + 3] = ch === 2 ? px[j + 1] : 255
    } else {
      data[k] = px[j]
      data[k + 1] = px[j + 1]
      data[k + 2] = px[j + 2]
      data[k + 3] = ch === 4 ? px[j + 3] : 255
    }
  }
  return { width, height, data }
}
