import type { DepthDef } from '../data/world'

/**
 * 지역마다 한눈에 알아볼 표지물: 코드로 찍은 작은 픽셀 그림 (원본 타일에 없는 것만).
 * 들판은 룬 돌, 눈길은 얼음 기둥, 올림포스는 대리석 기둥, 하데스는 비석, 무스펠헤임은 흑요석 가시.
 */

type Look = DepthDef['look'] | 'town' | 'elf' | 'mist' | 'coral' | 'abyss' | 'asgard'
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
  // 위가 둥근 선돌: 가장자리를 따라 도는 뱀 띠 무늬와 가운데 작은 룬 하나, 아래쪽 이끼
  return canvas(18, 30, (g) => {
    shadow(g, 9, 27, 8)
    const base = snow ? '#8c96b4' : '#8e8a78'
    const lite = snow ? '#c0cae4' : '#b4ae96'
    const dark = snow ? '#5a6480' : '#5c5848'
    const band = snow ? '#6fd0ff' : '#e0b060'
    // 바깥 모양: 줄마다 너비를 정해 둥근 머리와 넓은 밑동
    const half = (y: number) => (y < 2 ? 3 : y < 4 ? 5 : y < 7 ? 6 : 7)
    for (let y = 0; y < 26; y++) {
      const w = half(y)
      g.fillStyle = OUT
      g.fillRect(9 - w - 1, y + 1, w * 2 + 2, 1)
    }
    g.fillRect(9 - 3, 0, 6, 1)
    for (let y = 1; y < 26; y++) {
      const w = half(y)
      g.fillStyle = base
      g.fillRect(9 - w, y + 1, w * 2, 1)
      g.fillStyle = lite
      g.fillRect(9 - w, y + 1, 2, 1)
      g.fillStyle = dark
      g.fillRect(9 + w - 1, y + 1, 1, 1)
    }
    // 뱀 띠: 안쪽 테두리를 따라 도는 금빛(눈길은 푸른) 선
    g.fillStyle = band
    for (let y = 6; y < 23; y++) {
      g.fillRect(4, y, 1, 1)
      g.fillRect(13, y, 1, 1)
    }
    g.fillRect(5, 5, 1, 1)
    g.fillRect(12, 5, 1, 1)
    g.fillRect(6, 4, 6, 1)
    g.fillRect(5, 23, 3, 1)
    g.fillRect(11, 23, 2, 1)
    // 뱀 머리
    g.fillRect(8, 22, 3, 2)
    g.fillStyle = OUT
    g.fillRect(9, 22, 1, 1)
    // 가운데 룬 (ᛉ 모양)
    g.fillStyle = band
    g.fillRect(9, 9, 1, 9)
    g.fillRect(7, 10, 1, 2)
    g.fillRect(8, 12, 1, 1)
    g.fillRect(11, 10, 1, 2)
    g.fillRect(10, 12, 1, 1)
    // 밑동의 이끼 (눈길은 눈)
    g.fillStyle = snow ? '#ffffff' : '#5a8a3a'
    g.fillRect(2, 25, 5, 2)
    g.fillRect(11, 26, 5, 1)
    g.fillStyle = snow ? '#dce8f8' : '#7ab048'
    g.fillRect(3, 25, 3, 1)
    if (snow) {
      g.fillStyle = '#ffffff'
      g.fillRect(6, 0, 6, 2)
      g.fillRect(4, 2, 4, 1)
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

/** 둥근 덩이: 줄마다 칠하고 바깥 1px 테두리, 위·왼쪽 밝게, 아래·오른쪽 어둡게 */
function blob(g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, mid: string, lite: string, dark: string) {
  const inside = (x: number, y: number) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1
  for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++)
    for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
      if (inside(x, y)) {
        g.fillStyle = !inside(x, y + 1) || !inside(x + 1, y) ? dark : !inside(x, y - 1) || !inside(x - 1, y) ? lite : mid
        g.fillRect(x, y, 1, 1)
      } else if (inside(x + 1, y) || inside(x - 1, y) || inside(x, y + 1) || inside(x, y - 1)) {
        g.fillStyle = OUT
        g.fillRect(x, y, 1, 1)
      }
    }
}

/** 알프헤임: 빛나는 버섯 무더기 */
function mushrooms() {
  return canvas(24, 24, (g) => {
    shadow(g, 12, 21, 10)
    const one = (x: number, top: number, r: number, cap: [string, string, string]) => {
      box(g, x - 1, top + r - 1, 3, 21 - top - r + 1, '#e8dcc0')
      g.fillStyle = '#b8a888'
      g.fillRect(x + 1, top + r, 1, 21 - top - r)
      blob(g, x, top + r * 0.6, r, r * 0.65, ...cap)
      g.fillStyle = '#fff4ff'
      g.fillRect(x - 2, top + 1, 1, 1)
      g.fillRect(x + 1, top + 2, 1, 1)
    }
    one(6, 9, 4, ['#9a3aa8', '#d070e0', '#5a1e6a'])
    one(15, 3, 6, ['#2a9ab0', '#6ae8ff', '#1a5a7a'])
    one(20, 12, 3, ['#9a3aa8', '#d070e0', '#5a1e6a'])
    g.fillStyle = '#d8ff6a'
    for (const [x, y] of [[3, 4], [10, 1], [22, 7], [19, 2]] as const) g.fillRect(x, y, 1, 1)
  })
}

/** 알프헤임: 요정 등롱이 매달린 장대 */
function lantern() {
  return canvas(16, 32, (g) => {
    shadow(g, 6, 29, 5)
    box(g, 5, 4, 2, 25, '#4a3020')
    box(g, 5, 4, 8, 2, '#4a3020')
    g.fillStyle = OUT
    g.fillRect(11, 6, 1, 3)
    blob(g, 11.5, 12, 3.5, 4, '#d8ff6a', '#f8ffd0', '#8ab020')
    g.fillStyle = '#ffffff'
    g.fillRect(10, 10, 1, 2)
    g.fillStyle = '#5a7a26'
    g.fillRect(4, 27, 4, 2)
  })
}

/** 니플헤임: 얼음에 반쯤 묻힌 거인의 해골 */
function frozenSkull() {
  return canvas(26, 20, (g) => {
    shadow(g, 13, 17, 12)
    blob(g, 13, 10, 10, 8, '#d8d4c8', '#f4f0e8', '#9a9488')
    g.fillStyle = '#1a1420'
    g.fillRect(7, 8, 4, 4)
    g.fillRect(15, 8, 4, 4)
    g.fillRect(12, 13, 2, 2)
    g.fillStyle = '#8ad0f0'
    g.fillRect(8, 9, 1, 1)
    g.fillRect(16, 9, 1, 1)
    // 얼음이 아래를 덮는다
    for (let x = 1; x < 25; x++) {
      const h = 3 + ((x * 7) % 3)
      g.fillStyle = OUT
      g.fillRect(x, 18 - h - 1, 1, 1)
      g.fillStyle = x % 3 ? '#9fc4e8' : '#d0ecff'
      g.fillRect(x, 18 - h, 1, h)
    }
  })
}

/** 니플헤임: 연보라 서리 결정 */
function frostCrystal() {
  return canvas(18, 28, (g) => {
    shadow(g, 9, 25, 8)
    const spike = (x: number, w: number, top: number, lean: number) => {
      for (let y = top; y < 25; y++) {
        const k = Math.min(w, Math.ceil(((y - top) / (25 - top)) * w * 1.6))
        const cx = Math.round(x + lean * (25 - y) * 0.15)
        g.fillStyle = OUT
        g.fillRect(cx - k - 1, y, k * 2 + 2, 1)
        g.fillStyle = '#a89ad8'
        g.fillRect(cx - k, y, k * 2, 1)
        g.fillStyle = '#ece4ff'
        g.fillRect(cx - k, y, Math.max(1, k >> 1), 1)
      }
    }
    spike(5, 2, 10, -1)
    spike(13, 2, 8, 1)
    spike(9, 3, 1, 0)
  })
}

/** 아틀란티스: 붉은 산호 */
function coral() {
  return canvas(22, 26, (g) => {
    shadow(g, 11, 23, 9)
    const br = (pts: [number, number][]) => {
      for (const pass of [0, 1])
        for (let i = 0; i < pts.length - 1; i++) {
          const [ax, ay] = pts[i]!
          const [bx, by] = pts[i + 1]!
          const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 2
          for (let k = 0; k <= n; k++) {
            const x = Math.round(ax + ((bx - ax) * k) / n)
            const y = Math.round(ay + ((by - ay) * k) / n)
            g.fillStyle = pass ? '#ff6a6a' : OUT
            if (pass) {
              g.fillRect(x, y, 2, 2)
              g.fillStyle = '#ffb0a0'
              g.fillRect(x, y, 1, 1)
            } else g.fillRect(x - 1, y - 1, 4, 4)
          }
        }
    }
    br([[10, 23], [10, 12], [6, 6], [5, 2]])
    br([[10, 15], [15, 8], [17, 3]])
    br([[10, 18], [4, 13], [2, 9]])
    br([[15, 9], [19, 9]])
    g.fillStyle = '#ffe0d0'
    g.fillRect(5, 2, 1, 1)
    g.fillRect(17, 3, 1, 1)
  })
}

/** 아틀란티스: 진주를 문 큰 조개 */
function clam() {
  return canvas(24, 16, (g) => {
    shadow(g, 12, 13, 11)
    blob(g, 12, 10, 10, 4, '#6a9ab8', '#a8d0e8', '#3a5a80')
    blob(g, 12, 6, 10, 4.5, '#8ab8d8', '#c8e8ff', '#4a6a90')
    g.fillStyle = '#3a5a80'
    for (const x of [6, 9, 12, 15, 18]) g.fillRect(x, 3, 1, 5)
    blob(g, 12, 9, 2.5, 2.5, '#f4eef8', '#ffffff', '#c0b0d0')
  })
}

/** 타르타로스: 사슬이 걸린 검은 돌기둥 */
function chainPost() {
  return canvas(18, 34, (g) => {
    shadow(g, 9, 31, 8)
    box(g, 5, 3, 8, 28, '#3a2a3a')
    g.fillStyle = '#5a4a5a'
    g.fillRect(5, 3, 1, 28)
    g.fillStyle = '#ff3a3a'
    g.fillRect(8, 9, 2, 1)
    g.fillRect(9, 10, 1, 3)
    g.fillRect(8, 13, 2, 1)
    // 사슬 고리
    for (let i = 0; i < 5; i++) {
      const y = 6 + i * 4
      g.fillStyle = OUT
      g.fillRect(13 + (i % 2), y, 3, 3)
      g.fillStyle = '#8a8a9a'
      g.fillRect(14 + (i % 2), y + 1, 1, 1)
    }
    box(g, 2, 28, 14, 3, '#2a1a2a')
  })
}

/** 타르타로스: 뼈 무더기 */
function bones() {
  return canvas(22, 14, (g) => {
    shadow(g, 11, 11, 10)
    blob(g, 7, 7, 4, 3.5, '#d8d0c0', '#f4eee0', '#9a9080')
    g.fillStyle = '#1a1018'
    g.fillRect(5, 6, 1, 1)
    g.fillRect(8, 6, 1, 1)
    box(g, 11, 8, 9, 2, '#d8d0c0')
    box(g, 13, 4, 2, 7, '#c8c0b0')
    box(g, 3, 11, 8, 1, '#c8c0b0')
  })
}

/** 불타는 아스가르드: 무너진 황금 성벽 */
function goldWall() {
  // 부러진 황금 기둥: 위가 들쭉날쭉 부러지고, 금 간 틈에서 불씨가 샌다
  return canvas(20, 34, (g) => {
    shadow(g, 10, 31, 9)
    // 받침
    box(g, 2, 27, 16, 4, '#a8761e')
    g.fillStyle = '#e8b848'
    g.fillRect(2, 27, 16, 1)
    // 몸통 (위쪽은 부러진 자리)
    const top = [9, 8, 10, 7, 8, 11, 9, 10, 12, 10]
    for (let i = 0; i < 10; i++) {
      const x = 5 + i
      const y0 = top[i]!
      g.fillStyle = OUT
      g.fillRect(x, y0 - 1, 1, 28 - y0 + 1)
      g.fillStyle = i < 2 ? '#ffe48a' : i < 4 ? '#f0c040' : i < 7 ? '#d49a2a' : '#9a6418'
      g.fillRect(x, y0, 1, 27 - y0)
    }
    g.fillStyle = OUT
    g.fillRect(4, 7, 1, 21)
    g.fillRect(15, 9, 1, 19)
    // 세로 홈
    g.fillStyle = '#8a5a14'
    for (const x of [7, 10, 13]) g.fillRect(x, 13, 1, 13)
    // 부러진 단면
    g.fillStyle = '#fff2b0'
    for (let i = 0; i < 10; i++) g.fillRect(5 + i, top[i]!, 1, 1)
    // 금 간 틈과 불씨
    g.fillStyle = '#3a1a0a'
    g.fillRect(9, 16, 1, 6)
    g.fillRect(10, 19, 1, 4)
    g.fillStyle = '#ff7a1a'
    g.fillRect(9, 18, 1, 2)
    g.fillStyle = '#ffd44a'
    g.fillRect(9, 18, 1, 1)
    // 떨어진 조각
    box(g, 16, 25, 3, 2, '#d49a2a')
  })
}

/** 불타는 아스가르드: 무지개다리 조각 (빛을 머금은 금빛 결정: 금빛 숲과 어울리게 무지개색은 뺐다) */
function bifrost() {
  return canvas(16, 28, (g) => {
    shadow(g, 8, 25, 7)
    const cols = ['#8a5410', '#c8862a', '#f0c050', '#ffe48a', '#fff6d0', '#ffffff']
    for (let y = 2; y < 25; y++) {
      const k = Math.min(5, Math.ceil(((y - 2) / 23) * 9))
      g.fillStyle = OUT
      g.fillRect(8 - k - 1, y, k * 2 + 2, 1)
      for (let x = -k; x < k; x++) {
        g.fillStyle = cols[Math.floor(((x + k) / (2 * k)) * 6)]!
        g.fillRect(8 + x, y, 1, 1)
      }
    }
    g.fillStyle = '#ffffff'
    g.fillRect(6, 8, 1, 6)
  })
}

/** 불타는 아스가르드: 땅에 박힌 발키리의 둥근 방패 */
function shield() {
  return canvas(22, 24, (g) => {
    shadow(g, 11, 21, 10)
    // 비스듬히 박힌 원판
    for (let y = 0; y < 18; y++) {
      const t = (y - 8.5) / 9
      const k = Math.round(Math.sqrt(Math.max(0, 1 - t * t)) * 9)
      g.fillStyle = OUT
      g.fillRect(11 - k - 1, y + 2, k * 2 + 2, 1)
      for (let x = -k; x < k; x++) {
        const ring = Math.hypot(x / 9, t) > 0.78
        g.fillStyle = ring ? (x < 0 ? '#ffe48a' : '#c8862a') : x + y < 6 ? '#e04a3a' : '#a82a2a'
        g.fillRect(11 + x, y + 2, 1, 1)
      }
    }
    // 가운데 쇠붙이와 룬
    box(g, 9, 9, 4, 4, '#ffd44a')
    g.fillStyle = '#fff6d0'
    g.fillRect(10, 10, 1, 1)
    // 그을음과 땅에 묻힌 아래쪽
    g.fillStyle = 'rgba(30,10,0,0.6)'
    g.fillRect(14, 14, 3, 2)
    box(g, 3, 19, 16, 2, '#5a3a14')
  })
}

/** 타르타로스: 붉은 빛이 새는 현무암 기둥 무리 (하데스의 숲과 다르게) */
export function basalt(k: number) {
  const key = `basalt${k % 3}`
  let c = cache.get(key)
  if (c) return c
  const hs = [[22, 16, 26], [18, 28, 14], [26, 20, 12]][k % 3]!
  c = canvas(26, 34, (g) => {
    shadow(g, 13, 31, 12)
    hs.forEach((h, i) => {
      const x = 2 + i * 8 - (i === 2 ? 1 : 0)
      const top = 31 - h
      box(g, x, top, 8, h, '#2a2230')
      g.fillStyle = '#4a3e52'
      g.fillRect(x, top, 2, h)
      g.fillStyle = '#1a141e'
      g.fillRect(x + 6, top, 1, h)
      // 위쪽 육각 단면
      g.fillStyle = '#6a5a70'
      g.fillRect(x + 1, top, 6, 2)
      g.fillStyle = '#8a7a90'
      g.fillRect(x + 2, top, 3, 1)
      // 붉은 금
      g.fillStyle = '#ff3a3a'
      const cy = top + 4 + ((i * 5 + k) % Math.max(1, h - 8))
      g.fillRect(x + 3, cy, 1, 3)
      g.fillRect(x + 4, cy + 2, 1, 2)
      g.fillStyle = '#ffa0a0'
      g.fillRect(x + 3, cy + 1, 1, 1)
    })
    // 밑동의 붉은 빛
    g.fillStyle = 'rgba(255,40,40,0.35)'
    g.fillRect(1, 29, 24, 2)
  })
  cache.set(key, c)
  return c
}

/** 타르타로스 길가의 작은 소품: 붉은 결정, 흩어진 뼈, 부러진 사슬 */
export function abyssBit(k: number) {
  const key = `abit${k % 3}`
  let c = cache.get(key)
  if (c) return c
  c = canvas(14, 14, (g) => {
    if (k % 3 === 0) {
      shadow(g, 7, 12, 5)
      for (const [x, h] of [[4, 7], [7, 10], [10, 6]] as const) {
        g.fillStyle = OUT
        g.fillRect(x - 1, 12 - h - 1, 3, h + 1)
        g.fillStyle = '#c81a2a'
        g.fillRect(x, 12 - h, 1, h)
        g.fillStyle = '#ff7a7a'
        g.fillRect(x, 12 - h, 1, 2)
      }
    } else if (k % 3 === 1) {
      shadow(g, 7, 11, 6)
      box(g, 2, 8, 9, 2, '#d8d0c0')
      box(g, 5, 5, 2, 6, '#c8c0b0')
      blob(g, 10, 7, 2.5, 2, '#d8d0c0', '#f4eee0', '#9a9080')
    } else {
      shadow(g, 7, 12, 6)
      for (let i = 0; i < 4; i++) {
        g.fillStyle = OUT
        g.fillRect(1 + i * 3, 8 + (i % 2), 4, 3)
        g.fillStyle = '#8a8a9a'
        g.fillRect(2 + i * 3, 9 + (i % 2), 2, 1)
      }
    }
  })
  cache.set(key, c)
  return c
}

/** 지역의 표지물 그림 하나 (같은 지역 안에서 고르게 섞는다) */
export function landmarkArt(look: Look, k: number): HTMLCanvasElement | null {
  const kinds: Record<string, (() => HTMLCanvasElement)[]> = {
    field: [() => rune(false)],
    snow: [() => rune(true), ice, ice],
    marble: [() => column(false), () => column(true), () => column(true)],
    underworld: [() => tomb(false), () => tomb(true), () => tomb(false)],
    ember: [obsidian],
    elf: [mushrooms, lantern, mushrooms],
    mist: [frozenSkull, frostCrystal, frostCrystal],
    coral: [coral, clam, coral],
    abyss: [chainPost, bones, chainPost],
    asgard: [goldWall, bifrost, shield],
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
export const landmarkCount = (look: Look) => ({ field: 6, snow: 14, marble: 40, underworld: 30, ember: 14, elf: 22, mist: 18, coral: 26, abyss: 24, asgard: 22 })[look as string] ?? 0
/** 6~10 지역의 표지물은 색을 바꾸지 않고 제 색 그대로 */
export const ownColors = (look: string) => ['elf', 'mist', 'coral', 'abyss', 'asgard'].includes(look)
