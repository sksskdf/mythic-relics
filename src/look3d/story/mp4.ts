/** 부호화한 프레임을 mp4 하나로 묶는다. 고른 간격의 영상 한 줄만 다룬다 (소리 없음). 앞머리를 먼저 두어 받는 대로 틀 수 있다 */
export interface Chunk {
  data: Uint8Array
  key: boolean
}

const bytes = (...parts: (number[] | Uint8Array)[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}
const u32 = (...v: number[]) => v.flatMap((n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255])
const u16 = (...v: number[]) => v.flatMap((n) => [(n >>> 8) & 255, n & 255])
const word = (s: string) => [...s].map((c) => c.charCodeAt(0))
const box = (type: string, ...parts: (number[] | Uint8Array)[]) => {
  const body = bytes(...parts)
  return bytes(u32(body.length + 8), word(type), body)
}
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000)
const zero = (n: number) => new Array<number>(n).fill(0)

export function mp4(chunks: readonly Chunk[], avcC: Uint8Array, w: number, h: number, fps: number): Uint8Array {
  const [scale, tick] = [fps * 1000, 1000]
  const long = chunks.length * tick
  const head = (at: number) => {
    const entry = box('avc1', zero(6), u16(1), zero(16), u16(w, h), u32(0x480000, 0x480000, 0), u16(1), zero(32), u16(24, 0xffff), box('avcC', avcC), box('colr', word('nclx'), u16(1, 1, 1), [0]))
    const keys = chunks.flatMap((c, i) => (c.key ? [i + 1] : []))
    const table = box(
      'stbl',
      box('stsd', u32(0, 1), entry),
      box('stts', u32(0, 1, chunks.length, tick)),
      box('stss', u32(0, keys.length, ...keys)),
      box('stsc', u32(0, 1, 1, chunks.length, 1)),
      box('stsz', u32(0, 0, chunks.length, ...chunks.map((c) => c.data.length))),
      box('stco', u32(0, 1, at)),
    )
    const media = box(
      'mdia',
      box('mdhd', u32(0, 0, 0, scale, long), u16(0x55c4, 0)),
      box('hdlr', u32(0, 0), word('vide'), zero(12), [0]),
      box('minf', box('vmhd', u32(1, 0, 0)), box('dinf', box('dref', u32(0, 1), box('url ', u32(1)))), table),
    )
    const track = box('trak', box('tkhd', u32(3, 0, 0, 1, 0, long, 0, 0, 0, 0), MATRIX, u32(w * 65536, h * 65536)), media)
    return bytes(box('ftyp', word('isom'), u32(512), word('isomiso2avc1mp41')), box('moov', box('mvhd', u32(0, 0, 0, scale, long, 0x10000), u16(0x100), zero(10), MATRIX, zero(24), u32(2)), track))
  }
  const size = head(0).length
  return bytes(head(size + 8), box('mdat', ...chunks.map((c) => c.data)))
}
