/**
 * 6~10 지역은 앞 다섯 지역의 그림을 색만 바꿔 다시 쓴다.
 * 한 번만 픽셀을 돌려 구워 두고 (HSL 색상 돌리기 + 채도·밝기 곱하기), 그 뒤로는 구운 그림을 그린다.
 */
export interface Tone {
  /** 색상을 돌리는 각도 (도) */
  hue: number
  sat: number
  lit: number
}

function shift(d: Uint8ClampedArray, t: Tone) {
  const hs = t.hue / 360
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue
    const r = d[i]! / 255
    const gg = d[i + 1]! / 255
    const b = d[i + 2]! / 255
    const mx = Math.max(r, gg, b)
    const mn = Math.min(r, gg, b)
    let h = 0
    let s = 0
    let l = (mx + mn) / 2
    if (mx !== mn) {
      const dd = mx - mn
      s = l > 0.5 ? dd / (2 - mx - mn) : dd / (mx + mn)
      h = mx === r ? (gg - b) / dd + (gg < b ? 6 : 0) : mx === gg ? (b - r) / dd + 2 : (r - gg) / dd + 4
      h /= 6
    }
    h = (h + hs + 1) % 1
    s = Math.min(1, s * t.sat)
    l = Math.min(1, l * t.lit)
    let ro = l
    let go = l
    let bo = l
    if (s > 0) {
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s
      const p = 2 * l - q
      const f = (tt: number) => {
        tt = (tt + 1) % 1
        if (tt < 1 / 6) return p + (q - p) * 6 * tt
        if (tt < 1 / 2) return q
        if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6
        return p
      }
      ro = f(h + 1 / 3)
      go = f(h)
      bo = f(h - 1 / 3)
    }
    d[i] = ro * 255
    d[i + 1] = go * 255
    d[i + 2] = bo * 255
  }
}

/** 캔버스를 그 자리에서 바꾼다 */
export function toneCanvas(c: HTMLCanvasElement, t: Tone) {
  const g = c.getContext('2d')!
  const im = g.getImageData(0, 0, c.width, c.height)
  shift(im.data, t)
  g.putImageData(im, 0, 0)
}

const copies = new WeakMap<CanvasImageSource, Map<string, HTMLCanvasElement>>()
/** 그림 하나의 색을 바꾼 복사본 (그림·색마다 한 번만 만든다) */
export function toned(src: HTMLImageElement | HTMLCanvasElement, t: Tone): HTMLCanvasElement {
  const key = `${t.hue}:${t.sat}:${t.lit}`
  let m = copies.get(src)
  if (!m) copies.set(src, (m = new Map()))
  let c = m.get(key)
  if (c) return c
  c = document.createElement('canvas')
  c.width = src.width
  c.height = src.height
  const g = c.getContext('2d')!
  g.imageSmoothingEnabled = false
  g.drawImage(src, 0, 0)
  toneCanvas(c, t)
  m.set(key, c)
  return c
}
