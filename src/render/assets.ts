/**
 * 그림 파일을 한 번에 읽어 둔다. 모두 Ninja Adventure 묶음(CC0)에서 왔다: `src/assets/CREDITS.md`.
 * 게임 규칙은 이 파일을 모른다. 화면(scene·altar·ui)만 쓴다.
 */
import { toned } from './tone'

const urls = import.meta.glob('../assets/img/**/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

/** 'actor/knight' 같은 이름 → 주소 */
export const IMG_URL: Record<string, string> = Object.fromEntries(
  Object.entries(urls).map(([k, v]) => [k.replace('../assets/img/', '').replace('.png', ''), v]),
)

const images = new Map<string, HTMLImageElement>()
const tonedImages = new Map<string, HTMLCanvasElement>()

/** 'boss/troll~200,1.1,0.8'처럼 물결 뒤에 색상·채도·밝기를 붙이면 색을 바꾼 그림을 준다 (6~10 지역) */
export function img(name: string): HTMLImageElement | HTMLCanvasElement {
  const cut = name.indexOf('~')
  if (cut > 0) {
    let c = tonedImages.get(name)
    if (!c) {
      const [hue, sat, lit] = name.slice(cut + 1).split(',').map(Number)
      c = toned(img(name.slice(0, cut)), { hue: hue!, sat: sat!, lit: lit! })
      tonedImages.set(name, c)
    }
    return c
  }
  const i = images.get(name)
  if (!i) throw new Error(`그림이 없다: ${name}`)
  return i
}

export function loadAll(): Promise<void> {
  return Promise.all(
    Object.entries(IMG_URL).map(
      ([name, url]) =>
        new Promise<void>((res) => {
          const i = new Image()
          i.onload = () => res()
          i.onerror = () => res()
          i.src = url
          images.set(name, i)
        }),
    ),
  ).then(() => undefined)
}

/** 잘라 낸 한 장을 캔버스로 (흰 번쩍임·테두리 같은 변형을 미리 구워 둘 때 쓴다) */
const baked = new Map<string, HTMLCanvasElement>()
export type Variant = 'plain' | 'flash' | 'gold' | 'red' | 'dark' | 'light' | 'hero' | 'herohurt' | 'stone'
const EDGE: Partial<Record<Variant, string>> = { gold: '#ffd84a', red: '#ff4a4a', dark: '#120a16', light: '#fff1c0', hero: '#ffffff', herohurt: '#ff5a5a', stone: '#2a2a2a' }
/** 주인공 기사: 회녹색 갑옷을 은청색으로 바꿔 바위·땅과 겹치지 않게 한다 */
const HERO_RECOLOR: Record<string, [number, number, number]> = {
  '141,151,127': [196, 214, 240],
  '95,113,96': [84, 116, 196],
  '78,72,74': [52, 62, 120],
  '59,54,67': [40, 40, 92],
}
/** 주인공 얼굴처럼 통째로 쓰는 그림에도 같은 은청색 갑옷을 입힌다 */
export function heroTint(name: string): HTMLCanvasElement {
  const im = img(name)
  const c = document.createElement('canvas')
  c.width = im.width
  c.height = im.height
  const g = c.getContext('2d')!
  g.drawImage(im, 0, 0)
  const d = g.getImageData(0, 0, c.width, c.height)
  for (let i = 0; i < d.data.length; i += 4) {
    const to = HERO_RECOLOR[`${d.data[i]},${d.data[i + 1]},${d.data[i + 2]}`]
    if (to && d.data[i + 3]) [d.data[i], d.data[i + 1], d.data[i + 2]] = to
  }
  g.putImageData(d, 0, 0)
  return c
}
export function frame(name: string, sx: number, sy: number, w: number, h: number, variant: Variant = 'plain'): HTMLCanvasElement {
  const key = `${name}:${sx}:${sy}:${w}:${h}:${variant}`
  let c = baked.get(key)
  if (c) return c
  const pad = EDGE[variant] ? 1 : 0
  c = document.createElement('canvas')
  c.width = w + pad * 2
  c.height = h + pad * 2
  const g = c.getContext('2d')!
  g.imageSmoothingEnabled = false
  g.drawImage(img(name), sx, sy, w, h, pad, pad, w, h)
  if (variant === 'hero' || variant === 'herohurt') {
    const d = g.getImageData(0, 0, c.width, c.height)
    for (let i = 0; i < d.data.length; i += 4) {
      const to = HERO_RECOLOR[`${d.data[i]},${d.data[i + 1]},${d.data[i + 2]}`]
      if (to && d.data[i + 3]) [d.data[i], d.data[i + 1], d.data[i + 2]] = to
    }
    g.putImageData(d, 0, 0)
  }
  if (variant === 'stone') {
    // 메두사에게 굳은 적: 잿빛 돌
    const d = g.getImageData(0, 0, c.width, c.height)
    for (let i = 0; i < d.data.length; i += 4) {
      const l = d.data[i]! * 0.3 + d.data[i + 1]! * 0.59 + d.data[i + 2]! * 0.11
      const v = Math.round(70 + l * 0.55)
      d.data[i] = v
      d.data[i + 1] = v + 4
      d.data[i + 2] = v - 6
    }
    g.putImageData(d, 0, 0)
  }
  if (variant === 'flash') {
    g.globalCompositeOperation = 'source-atop'
    g.fillStyle = '#ffffff'
    g.fillRect(0, 0, c.width, c.height)
  } else if (pad) {
    // 1픽셀 테두리: 모양을 네 방향으로 밀어 색칠한 뒤 원래 그림을 위에 얹는다
    const sil = document.createElement('canvas')
    sil.width = c.width
    sil.height = c.height
    const s = sil.getContext('2d')!
    s.drawImage(c, 0, 0)
    s.globalCompositeOperation = 'source-atop'
    s.fillStyle = EDGE[variant]!
    s.fillRect(0, 0, sil.width, sil.height)
    const out = document.createElement('canvas')
    out.width = c.width
    out.height = c.height
    const o = out.getContext('2d')!
    for (const [dx, dy] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ] as const)
      o.drawImage(sil, dx, dy)
    o.drawImage(c, 0, 0)
    c = out
  }
  baked.set(key, c)
  return c
}

/** 쓰러져 누울 몸의 낱장: 한 장을 가로만 10칸으로 눌러 그리고 짙은 테 1칸을 둘러 12x18 로 굽는다 (제 그림의 색 그대로, 불투명). 90° 돌려 그리면 가로 18 · 세로 12칸의 납작한 몸이 된다 */
export function lieFrame(name: string, sx: number, sy: number, w: number, h: number): HTMLCanvasElement {
  const key = `${name}:${sx}:${sy}:${w}:${h}:lie`
  let c = baked.get(key)
  if (c) return c
  const lw = 10
  c = document.createElement('canvas')
  c.width = lw + 2
  c.height = h + 2
  const g = c.getContext('2d')!
  g.imageSmoothingEnabled = false
  g.drawImage(img(name), sx, sy, w, h, 1, 1, lw, h)
  // 1픽셀 테두리: frame() 의 'dark' 와 같다 (모양을 네 방향으로 밀어 색칠한 뒤 원래 그림을 위에 얹는다)
  const sil = document.createElement('canvas')
  sil.width = c.width
  sil.height = c.height
  const s = sil.getContext('2d')!
  s.drawImage(c, 0, 0)
  s.globalCompositeOperation = 'source-atop'
  s.fillStyle = EDGE.dark!
  s.fillRect(0, 0, sil.width, sil.height)
  const out = document.createElement('canvas')
  out.width = c.width
  out.height = c.height
  const o = out.getContext('2d')!
  for (const [dx, dy] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ] as const)
    o.drawImage(sil, dx, dy)
  o.drawImage(c, 0, 0)
  baked.set(key, out)
  return out
}

/** 그림에서 가장 많이 쓰인 진한 색 하나 (부서질 때 조각 색) */
const mainColors = new Map<string, string>()
export function mainColor(name: string, sx: number, sy: number, w: number, h: number): string {
  const key = `${name}:${sx}:${sy}`
  const have = mainColors.get(key)
  if (have) return have
  const c = frame(name, sx, sy, w, h)
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
  const count = new Map<string, number>()
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < 200) continue
    const r = d[i]!
    const gg = d[i + 1]!
    const b = d[i + 2]!
    const lum = r + gg + b
    if (lum < 120 || lum > 700) continue
    const k = `#${((1 << 24) | (r << 16) | (gg << 8) | b).toString(16).slice(1)}`
    count.set(k, (count.get(k) ?? 0) + 1)
  }
  let best = '#c0c0c0'
  let n = 0
  for (const [k, v] of count)
    if (v > n) {
      n = v
      best = k
    }
  mainColors.set(key, best)
  return best
}
