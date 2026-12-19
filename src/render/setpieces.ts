/**
 * 지역 6~10만의 그림: 아스가르드의 금빛 나무, 지역마다 길가에 하나씩 서 있는 큰 볼거리,
 * 타르타로스의 끝없는 골짜기와 그 위를 가로지르는 사슬.
 * 모두 코드로 찍은 낮은 해상도 픽셀 그림이고, 색을 바꾸지 않은 제 색으로 쓴다.
 */

const OUT = '#0d0816'
const cache = new Map<string, HTMLCanvasElement>()
type G = CanvasRenderingContext2D

function canvas(key: string, w: number, h: number, draw: (g: G) => void) {
  let c = cache.get(key)
  if (c) return c
  c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  g.imageSmoothingEnabled = false
  draw(g)
  cache.set(key, c)
  return c
}

function ell(g: G, cx: number, cy: number, rx: number, ry: number, col: string) {
  g.fillStyle = col
  g.beginPath()
  g.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2)
  g.fill()
}

function shadow(g: G, cx: number, y: number, rx: number) {
  g.fillStyle = 'rgba(8,6,16,0.35)'
  g.beginPath()
  g.ellipse(cx, y, rx, Math.max(2, rx * 0.32), 0, 0, Math.PI * 2)
  g.fill()
}

/** 겹친 둥근 덩이에 테두리·그늘·빛을 넣는다 (나무갓, 바위) */
function clump(g: G, blobs: [number, number, number][], dark: string, mid: string, lite: string) {
  for (const [x, y, r] of blobs) ell(g, x, y, r + 1, r * 0.85 + 1, OUT)
  for (const [x, y, r] of blobs) ell(g, x, y + 1, r, r * 0.85, dark)
  for (const [x, y, r] of blobs) ell(g, x - 1, y - 1, r * 0.8, r * 0.68, mid)
  for (const [x, y, r] of blobs) ell(g, x - r * 0.35, y - r * 0.35, r * 0.32, r * 0.26, lite)
}

/** 불타는 아스가르드의 금빛 사과나무 (이둔의 정원) */
export function goldTree(k: number) {
  const v = k % 3
  return canvas(`gold${v}`, 40, 50, (g) => {
    shadow(g, 20, 46, 13)
    // 하얀 줄기와 갈래
    g.fillStyle = OUT
    g.fillRect(16, 26, 8, 21)
    g.fillStyle = '#e8e0d0'
    g.fillRect(17, 27, 6, 19)
    g.fillStyle = '#b8a890'
    g.fillRect(21, 28, 2, 18)
    g.fillStyle = '#ffffff'
    g.fillRect(17, 28, 1, 16)
    g.fillStyle = OUT
    g.fillRect(12, 25, 6, 3)
    g.fillRect(23, 23, 6, 3)
    g.fillStyle = '#e8e0d0'
    g.fillRect(13, 26, 5, 1)
    g.fillRect(23, 24, 5, 1)
    // 금빛 잎 덩이
    const blobs: [number, number, number][] =
      v === 0
        ? [[20, 14, 11], [10, 20, 8], [30, 19, 9], [20, 24, 9]]
        : v === 1
          ? [[18, 12, 10], [28, 16, 9], [11, 21, 8], [24, 24, 8]]
          : [[21, 15, 12], [11, 18, 7], [31, 22, 7], [18, 25, 8]]
    clump(g, blobs, '#a8701a', '#f0b82a', '#fff09a')
    // 빛나는 사과
    const apples = [[12, 18], [27, 14], [20, 22], [31, 21], [16, 10]]
    for (const [ax, ay] of apples) {
      g.fillStyle = OUT
      g.fillRect(ax! - 1, ay! - 1, 4, 4)
      g.fillStyle = '#ff5a3a'
      g.fillRect(ax!, ay!, 2, 2)
      g.fillStyle = '#ffd0a0'
      g.fillRect(ax!, ay!, 1, 1)
    }
    // 그을린 잎 몇 장 (불타는 아스가르드)
    g.fillStyle = '#5a2a10'
    g.fillRect(29 - v * 3, 26, 2, 2)
    g.fillRect(8 + v, 24, 2, 1)
  })
}

/** 지역마다 길가에 하나씩 서 있는 큰 볼거리 */
export function setPiece(marks: string): HTMLCanvasElement | null {
  switch (marks) {
    case 'elf':
      // 달빛 샘: 둥근 돌 우물에 빛나는 물, 둘레에 반딧불 버섯
      return canvas('sp-elf', 64, 52, (g) => {
        shadow(g, 32, 44, 28)
        ell(g, 32, 38, 27, 12, OUT)
        ell(g, 32, 37, 26, 11, '#6a7a8a')
        ell(g, 32, 35, 26, 10, '#9aaab8')
        ell(g, 32, 35, 20, 7, OUT)
        ell(g, 32, 35, 19, 6, '#3ad8c8')
        ell(g, 30, 34, 13, 4, '#9afff0')
        ell(g, 27, 33, 5, 1.5, '#ffffff')
        // 돌 줄눈
        g.fillStyle = '#5a6a7a'
        for (const x of [9, 17, 26, 38, 47, 55]) g.fillRect(x, 39 + (x > 20 && x < 44 ? 2 : 0), 1, 3)
        // 물에서 피어오르는 빛 기둥
        g.globalAlpha = 0.35
        g.fillStyle = '#9afff0'
        g.fillRect(24, 4, 16, 30)
        g.globalAlpha = 0.5
        g.fillRect(28, 0, 8, 34)
        g.globalAlpha = 1
        for (const [x, y] of [[22, 12], [40, 8], [30, 18], [35, 24], [26, 26]]) {
          g.fillStyle = '#ffffff'
          g.fillRect(x!, y!, 1, 1)
        }
        // 버섯
        for (const [x, c] of [[6, '#e070f0'], [58, '#7affd0'], [52, '#e070f0']] as const) {
          g.fillStyle = OUT
          g.fillRect(x - 1, 32, 3, 8)
          ell(g, x, 32, 5, 3.5, OUT)
          ell(g, x, 32, 4, 2.5, c)
          g.fillStyle = '#e8dcc0'
          g.fillRect(x, 34, 1, 5)
        }
      })
    case 'mist':
      // 얼어붙은 거인의 해골: 반쯤 묻혀 눈구멍에 서리가 낀다
      return canvas('sp-mist', 72, 50, (g) => {
        shadow(g, 36, 44, 32)
        ell(g, 36, 28, 25, 20, OUT)
        ell(g, 36, 28, 24, 19, '#b8bcd0')
        ell(g, 33, 24, 19, 14, '#dcdeee')
        ell(g, 30, 19, 8, 5, '#f4f4ff')
        // 눈구멍과 코
        ell(g, 27, 29, 6, 5, OUT)
        ell(g, 45, 29, 6, 5, OUT)
        ell(g, 27, 30, 4, 3, '#3a4a7a')
        ell(g, 45, 30, 4, 3, '#3a4a7a')
        g.fillStyle = '#9ad8ff'
        g.fillRect(26, 30, 2, 1)
        g.fillRect(44, 30, 2, 1)
        g.fillStyle = OUT
        g.fillRect(35, 34, 3, 4)
        // 이빨과 반쯤 묻은 턱
        g.fillStyle = OUT
        g.fillRect(20, 39, 33, 6)
        g.fillStyle = '#e8e8f4'
        for (let x = 21; x < 52; x += 4) g.fillRect(x, 40, 3, 4)
        // 눈 쌓인 머리와 고드름
        ell(g, 34, 11, 16, 4, '#ffffff')
        g.fillStyle = '#c8e8ff'
        for (const x of [18, 24, 47, 52]) g.fillRect(x, 33, 1, 4)
        // 둘레 눈더미
        ell(g, 12, 43, 10, 4, '#e8ecf8')
        ell(g, 60, 43, 11, 4, '#e8ecf8')
        ell(g, 36, 46, 22, 3, '#f4f6ff')
      })
    case 'coral':
      // 가라앉은 바다 신의 석상 머리: 산호가 자라고 거품이 오른다
      return canvas('sp-coral', 64, 60, (g) => {
        shadow(g, 32, 55, 28)
        // 기울어진 얼굴
        g.fillStyle = OUT
        g.fillRect(12, 14, 40, 42)
        g.fillStyle = '#c8d4cc'
        g.fillRect(13, 15, 38, 40)
        g.fillStyle = '#e8f0ea'
        g.fillRect(13, 15, 12, 40)
        g.fillStyle = '#98aaa4'
        g.fillRect(45, 15, 6, 40)
        // 왕관
        g.fillStyle = OUT
        g.fillRect(11, 6, 42, 10)
        for (const x of [12, 22, 32, 42]) g.fillRect(x, 1, 8, 6)
        g.fillStyle = '#d8a83a'
        g.fillRect(12, 7, 40, 8)
        for (const x of [13, 23, 33, 43]) g.fillRect(x, 2, 6, 5)
        g.fillStyle = '#ffe07a'
        g.fillRect(12, 7, 40, 2)
        // 감은 눈, 코, 수염
        g.fillStyle = '#5a6a64'
        g.fillRect(18, 26, 9, 2)
        g.fillRect(37, 26, 9, 2)
        g.fillRect(31, 28, 3, 9)
        g.fillStyle = '#a8b8b0'
        for (let y = 42; y < 55; y += 3) g.fillRect(16 + (y % 2), y, 32, 2)
        g.fillStyle = '#7a8a84'
        g.fillRect(24, 39, 16, 2)
        // 금과 이끼
        g.fillStyle = '#5a6a64'
        g.fillRect(40, 16, 1, 9)
        g.fillRect(41, 24, 1, 6)
        g.fillStyle = '#4a9a6a'
        g.fillRect(13, 46, 6, 9)
        g.fillRect(19, 51, 4, 4)
        // 산호
        for (const [x, h] of [[8, 18], [55, 22], [50, 12]] as const) {
          g.fillStyle = OUT
          g.fillRect(x - 2, 56 - h, 4, h)
          g.fillStyle = '#ff6a6a'
          g.fillRect(x - 1, 57 - h, 2, h - 1)
          g.fillStyle = OUT
          g.fillRect(x + 1, 58 - h + 4, 4, 3)
          g.fillStyle = '#ff6a6a'
          g.fillRect(x + 2, 59 - h + 4, 2, 1)
        }
        g.fillStyle = '#e0ffff'
        for (const [x, y] of [[54, 20], [56, 14], [53, 8], [9, 30]]) g.fillRect(x!, y!, 2, 2)
      })
    case 'abyss':
      // 사슬에 묶인 티탄의 손: 골짜기에서 솟은 거대한 손목에 끊어진 사슬
      return canvas('sp-abyss', 64, 66, (g) => {
        shadow(g, 32, 61, 26)
        // 팔뚝
        g.fillStyle = OUT
        g.fillRect(20, 30, 24, 32)
        g.fillStyle = '#6a5a7a'
        g.fillRect(21, 31, 22, 31)
        g.fillStyle = '#8a7a9a'
        g.fillRect(21, 31, 6, 31)
        // 펼친 손과 손가락
        ell(g, 32, 26, 15, 11, OUT)
        ell(g, 32, 26, 14, 10, '#7a6a8a')
        for (const [x, h] of [[19, 16], [26, 22], [33, 24], [40, 20]] as const) {
          g.fillStyle = OUT
          g.fillRect(x - 1, 26 - h, 7, h)
          g.fillStyle = '#7a6a8a'
          g.fillRect(x, 27 - h, 5, h - 1)
          g.fillStyle = '#9a8aaa'
          g.fillRect(x, 27 - h, 2, h - 1)
          g.fillStyle = '#4a3a5a'
          g.fillRect(x, 27 - Math.round(h * 0.5), 5, 1)
        }
        // 엄지
        g.fillStyle = OUT
        g.fillRect(43, 20, 9, 7)
        g.fillStyle = '#7a6a8a'
        g.fillRect(44, 21, 7, 5)
        // 손목의 쇠고랑과 끊어진 사슬
        g.fillStyle = OUT
        g.fillRect(18, 40, 28, 8)
        g.fillStyle = '#4a4a5a'
        g.fillRect(19, 41, 26, 6)
        g.fillStyle = '#9a9aaa'
        g.fillRect(19, 41, 26, 1)
        for (let i = 0; i < 5; i++) link(g, 46 + i * 4, 46 + i * 3, i % 2 === 0)
        for (let i = 0; i < 4; i++) link(g, 14 - i * 4, 46 + i * 3, i % 2 === 0)
        // 붉은 빛줄기 (갈라진 손바닥)
        g.fillStyle = '#ff3a5a'
        g.fillRect(30, 24, 1, 5)
        g.fillRect(31, 28, 3, 1)
        g.fillRect(34, 29, 1, 4)
      })
    case 'asgard':
      // 쓰러진 오딘의 옥좌: 금빛 등받이에 까마귀 둘
      return canvas('sp-asgard', 60, 60, (g) => {
        shadow(g, 30, 55, 26)
        // 받침 계단
        g.fillStyle = OUT
        g.fillRect(4, 46, 52, 10)
        g.fillStyle = '#c8962a'
        g.fillRect(5, 47, 50, 4)
        g.fillStyle = '#9a6a1a'
        g.fillRect(5, 51, 50, 4)
        g.fillStyle = '#ffe07a'
        g.fillRect(5, 47, 50, 1)
        // 등받이
        g.fillStyle = OUT
        g.fillRect(14, 6, 32, 36)
        g.fillRect(10, 2, 40, 8)
        g.fillStyle = '#e8b83a'
        g.fillRect(15, 7, 30, 34)
        g.fillRect(11, 3, 38, 6)
        g.fillStyle = '#ffe07a'
        g.fillRect(15, 7, 4, 34)
        g.fillRect(11, 3, 38, 1)
        g.fillStyle = '#a8701a'
        g.fillRect(41, 7, 4, 34)
        // 눈 하나 (오딘의 상징)
        ell(g, 30, 20, 6, 4, OUT)
        ell(g, 30, 20, 5, 3, '#ffffff')
        ell(g, 30, 20, 2, 2, '#4ab0ff')
        // 앉는 자리
        g.fillStyle = OUT
        g.fillRect(10, 38, 40, 9)
        g.fillStyle = '#c8962a'
        g.fillRect(11, 39, 38, 7)
        g.fillStyle = '#7a1a2a'
        g.fillRect(14, 39, 32, 4)
        // 까마귀 후긴과 무닌
        for (const x of [9, 47]) {
          g.fillStyle = OUT
          g.fillRect(x, 0, 6, 6)
          g.fillRect(x + (x < 30 ? -2 : 6), 2, 2, 2)
          g.fillStyle = '#2a2a3a'
          g.fillRect(x + 1, 1, 4, 4)
          g.fillStyle = '#ffd84a'
          g.fillRect(x + (x < 30 ? -1 : 6), 3, 1, 1)
          g.fillStyle = '#ffffff'
          g.fillRect(x + 2, 2, 1, 1)
        }
        // 금 간 자리와 그을음
        g.fillStyle = '#5a3a10'
        g.fillRect(36, 26, 1, 8)
        g.fillRect(37, 33, 2, 1)
        g.fillStyle = 'rgba(30,14,6,0.5)'
        g.fillRect(16, 30, 8, 6)
      })
  }
  return null
}

/** 사슬 고리 하나 */
function link(g: G, x: number, y: number, flat: boolean) {
  g.fillStyle = OUT
  if (flat) {
    g.fillRect(x - 3, y - 2, 6, 4)
    g.fillStyle = '#8a8a9a'
    g.fillRect(x - 2, y - 1, 4, 2)
    g.fillStyle = '#2a2a3a'
    g.fillRect(x - 1, y - 1, 2, 1)
  } else {
    g.fillRect(x - 1, y - 3, 3, 6)
    g.fillStyle = '#aaaabc'
    g.fillRect(x, y - 2, 1, 4)
  }
}

/**
 * 타르타로스의 끝없는 골짜기: 걸을 수 없는 깊은 곳을 검은 틈으로 파내고
 * 가장자리에 붉은 빛, 바닥 없는 어둠에 붉은 별, 그 위로 늘어진 큰 사슬을 건다.
 * deep(x, y): 그 자리가 길에서 멀리 떨어진 깊은 곳인가
 */
export function chasm(g: G, w: number, h: number, cell: number, deep: (cx: number, cy: number) => boolean, rnd: () => number) {
  const cols = Math.ceil(w / cell)
  const rows = Math.ceil(h / cell)
  const cells: [number, number][] = []
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) if (deep(cx, cy)) cells.push([cx * cell + 8, cy * cell + 8])
  const pass = (r: number, col: string, dy = 0) => {
    g.fillStyle = col
    for (const [x, y] of cells) {
      g.beginPath()
      g.ellipse(x, y + dy, r, r * 0.8, 0, 0, Math.PI * 2)
      g.fill()
    }
  }
  // 바위 벼랑 → 달아오른 테 → 검은 틈 (아래로 갈수록 깊어 보이게 조금씩 내린다)
  pass(14, '#2a1a24')
  pass(12, '#5a1a1a', 1)
  pass(11, '#14060c', 2)
  pass(9, '#05020a', 4)
  // 벼랑 끝의 붉은 빛 점
  g.fillStyle = '#ff5a3a'
  for (const [x, y] of cells)
    if (rnd() < 0.18) {
      const a = rnd() * Math.PI * 2
      g.fillRect(Math.round(x + Math.cos(a) * 11), Math.round(y + Math.sin(a) * 8 + 1), 1, 1)
    }
  // 바닥 없는 어둠의 붉은 별
  for (const [x, y] of cells) {
    if (rnd() < 0.08) {
      g.fillStyle = rnd() < 0.5 ? '#ff3a5a' : '#8a2a4a'
      g.fillRect(Math.round(x + (rnd() - 0.5) * 10), Math.round(y + 4 + (rnd() - 0.5) * 6), 1, 1)
    }
  }
  // 골짜기 위로 늘어진 큰 사슬 몇 줄
  const n = Math.min(10, Math.floor(cells.length / 40))
  for (let i = 0; i < n; i++) {
    const a = cells[Math.floor(rnd() * cells.length)]!
    const b = cells.find(([x, y]) => Math.abs(x - a[0]) > 60 && Math.abs(x - a[0]) < 140 && Math.abs(y - a[1]) < 40)
    if (!b) continue
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    const steps = Math.floor(len / 4)
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      const sag = Math.sin(t * Math.PI) * len * 0.18
      link(g, Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t + sag), s % 2 === 0)
    }
  }
}
