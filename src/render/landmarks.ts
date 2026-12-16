import type { DepthDef } from '../data/world'

/**
 * 지역마다 한눈에 알아볼 표지물: 코드로 찍은 작은 픽셀 그림 (원본 타일에 없는 것만).
 * 들판은 룬 돌, 눈길은 얼음 기둥, 올림포스는 대리석 기둥, 하데스는 비석, 무스펠헤임은 흑요석 가시.
 */

type Look = DepthDef['look'] | 'town'
const OUT = '#0d0816'
const cache = new Map<string, HTMLCanvasElement>()

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  g.imageSmoothingEnabled = false
  draw(g)
  return c
}

/** 칠한 네모에 1px 검은 테두리 */
function box(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string) {
  g.fillStyle = OUT
  g.fillRect(x - 1, y - 1, w + 2, h + 2)
  g.fillStyle = fill
  g.fillRect(x, y, w, h)
}

function shadow(g: CanvasRenderingContext2D, cx: number, y: number, rx: number) {
  g.fillStyle = 'rgba(8,6,16,0.35)'
  g.beginPath()
  g.ellipse(cx, y, rx, Math.max(2, rx * 0.35), 0, 0, Math.PI * 2)
  g.fill()
}

/** 대리석 기둥 (broken이면 위가 부러짐) */
function column(broken: boolean) {
  const h = broken ? 22 : 38
  return canvas(20, h + 8, (g) => {
    shadow(g, 10, h + 5, 9)
    const top = broken ? 6 : 4
    // 받침
    box(g, 3, h, 14, 4, '#e8e0cc')
    g.fillStyle = '#b8ac94'
    g.fillRect(3, h + 3, 14, 1)
    // 몸통과 홈
    box(g, 5, top + 4, 10, h - top - 4, '#f2ecdc')
    g.fillStyle = '#cfc4ac'
    g.fillRect(7, top + 5, 1, h - top - 6)
    g.fillRect(10, top + 5, 1, h - top - 6)
    g.fillRect(13, top + 5, 2, h - top - 6)
    g.fillStyle = '#ffffff'
    g.fillRect(5, top + 5, 1, h - top - 6)
    if (broken) {
      // 들쭉날쭉한 부러진 자리
      g.fillStyle = OUT
      g.fillRect(5, top + 3, 3, 1)
      g.fillRect(9, top + 2, 3, 1)
      g.fillStyle = '#d8ceb8'
      g.fillRect(5, top + 4, 3, 1)
      g.fillRect(8, top + 3, 4, 2)
      g.fillRect(12, top + 4, 3, 1)
      // 떨어진 조각
      box(g, 15, h + 1, 4, 3, '#e8e0cc')
    } else {
      // 머리 장식
      box(g, 3, top, 14, 4, '#e8e0cc')
      g.fillStyle = '#ffffff'
      g.fillRect(3, top, 14, 1)
      g.fillStyle = '#b8ac94'
      g.fillRect(4, top + 3, 2, 1)
      g.fillRect(14, top + 3, 2, 1)
    }
  })
}

/** 하데스의 비석 */
function tomb(cross: boolean) {
  return canvas(16, 22, (g) => {
    shadow(g, 8, 19, 7)
    if (cross) {
      box(g, 6, 3, 4, 16, '#8a7ea8')
      box(g, 2, 7, 12, 4, '#8a7ea8')
      g.fillStyle = '#b4a8d0'
      g.fillRect(6, 3, 1, 16)
      g.fillRect(2, 7, 12, 1)
    } else {
      g.fillStyle = OUT
      g.fillRect(2, 5, 12, 15)
      g.fillRect(3, 4, 10, 1)
      g.fillRect(4, 3, 8, 1)
      g.fillStyle = '#7a6e98'
      g.fillRect(3, 5, 10, 14)
      g.fillRect(4, 4, 8, 1)
      g.fillStyle = '#a498c4'
      g.fillRect(3, 5, 1, 14)
      g.fillRect(4, 4, 8, 1)
      // 새긴 줄
      g.fillStyle = '#4a3e66'
      g.fillRect(6, 8, 4, 1)
      g.fillRect(5, 10, 6, 1)
      g.fillRect(6, 12, 4, 1)
    }
    // 이끼 낀 흙
    g.fillStyle = '#3a2c4c'
    g.fillRect(1, 18, 14, 2)
  })
}

/** 북유럽 룬 돌 (들판), 눈 덮이면 눈길 */
function rune(snow: boolean) {
  return canvas(16, 28, (g) => {
    shadow(g, 8, 25, 7)
    g.fillStyle = OUT
    g.fillRect(3, 3, 10, 22)
    g.fillRect(4, 2, 8, 1)
    g.fillStyle = snow ? '#8c96b4' : '#8a8a7a'
    g.fillRect(4, 3, 8, 21)
    g.fillStyle = snow ? '#b4bed8' : '#aaa894'
    g.fillRect(4, 3, 2, 21)
    g.fillStyle = snow ? '#5a6480' : '#5e5e50'
    g.fillRect(11, 4, 1, 20)
    // 빛나는 룬
    g.fillStyle = snow ? '#8fe0ff' : '#7ae0a0'
    g.fillRect(7, 7, 1, 8)
    g.fillRect(8, 8, 2, 1)
    g.fillRect(8, 11, 2, 1)
    g.fillRect(7, 17, 3, 1)
    g.fillRect(8, 18, 1, 3)
    if (snow) {
      g.fillStyle = '#ffffff'
      g.fillRect(4, 2, 8, 2)
      g.fillRect(3, 4, 3, 1)
      g.fillRect(2, 23, 12, 2)
    }
  })
}

/** 얼음 기둥 (눈길) */
function ice() {
  return canvas(18, 30, (g) => {
    shadow(g, 9, 27, 8)
    const spike = (x: number, w: number, top: number) => {
      for (let y = top; y < 27; y++) {
        const k = Math.min(w, Math.ceil(((y - top) / (27 - top)) * w * 1.6))
        g.fillStyle = OUT
        g.fillRect(x - k - 1, y, k * 2 + 2, 1)
        g.fillStyle = '#9fdcff'
        g.fillRect(x - k, y, k * 2, 1)
        g.fillStyle = '#e6f8ff'
        g.fillRect(x - k, y, Math.max(1, k >> 1), 1)
      }
    }
    spike(5, 3, 12)
    spike(12, 3, 9)
    spike(9, 4, 2)
  })
}

/** 흑요석 가시와 갈라진 용암 (무스펠헤임) */
function obsidian() {
  return canvas(18, 28, (g) => {
    shadow(g, 9, 25, 8)
    const spike = (x: number, w: number, top: number) => {
      for (let y = top; y < 25; y++) {
        const k = Math.min(w, Math.ceil(((y - top) / (25 - top)) * w * 1.5))
        g.fillStyle = OUT
        g.fillRect(x - k - 1, y, k * 2 + 2, 1)
        g.fillStyle = '#2a1a2a'
        g.fillRect(x - k, y, k * 2, 1)
        g.fillStyle = '#5a3a5a'
        g.fillRect(x - k, y, 1, 1)
      }
    }
    spike(6, 3, 8)
    spike(11, 4, 1)
    g.fillStyle = '#ff8a2a'
    g.fillRect(10, 12, 1, 4)
    g.fillRect(11, 16, 1, 3)
    g.fillRect(2, 24, 4, 1)
    g.fillStyle = '#ffd25a'
    g.fillRect(10, 14, 1, 1)
  })
}

/** 지역의 표지물 그림 하나 (같은 지역 안에서 고르게 섞는다) */
export function landmarkArt(look: Look, k: number): HTMLCanvasElement | null {
  const kinds: Record<string, (() => HTMLCanvasElement)[]> = {
    field: [() => rune(false)],
    snow: [() => rune(true), ice, ice],
    marble: [() => column(false), () => column(true), () => column(true)],
    underworld: [() => tomb(false), () => tomb(true), () => tomb(false)],
    ember: [obsidian],
  }
  const list = kinds[look]
  if (!list) return null
  const i = k % list.length
  const key = `${look}${i}`
  let c = cache.get(key)
  if (!c) {
    c = list[i]!()
    cache.set(key, c)
  }
  return c
}

/** 지역 하나에 몇 개 세울지 */
export const landmarkCount = (look: Look) => ({ field: 6, snow: 14, marble: 40, underworld: 30, ember: 14 })[look as string] ?? 0
