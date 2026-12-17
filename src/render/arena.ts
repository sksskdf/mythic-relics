/**
 * 수호자의 터: 수호자마다 다른 바닥 무늬와 둘레에 선 것.
 * 바닥(arenaFloor)은 땅 조각에 한 번 구워 두고, 둘레에 선 것(arenaPost)은 화면에서 매번 그린다.
 * 좌표는 낮은 해상도 픽셀. 붉은 예고 원과 헷갈리지 않게 바닥에는 붉은색을 크게 쓰지 않는다.
 */

type G = CanvasRenderingContext2D
const OUT = '#0d0816'

function ell(g: G, cx: number, cy: number, rx: number, ry: number) {
  g.beginPath()
  g.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2)
  g.fill()
}

/** 타원 안의 점을 고르게 뽑는다 */
function inside(rnd: () => number, rx: number, ry: number, k = 1): [number, number] {
  const a = rnd() * Math.PI * 2
  const r = Math.sqrt(rnd()) * k
  return [Math.cos(a) * rx * r, Math.sin(a) * ry * r]
}

/** 굵기가 줄어드는 곡선 (뿌리, 균열, 용암 줄기) */
function vein(g: G, pts: [number, number][], w0: number, w1: number, color: string) {
  g.fillStyle = color
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i]!
    const [bx, by] = pts[i + 1]!
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)))
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      const k = (i + t) / (pts.length - 1)
      const w = Math.max(1, Math.round(w0 + (w1 - w0) * k))
      g.fillRect(Math.round(ax + (bx - ax) * t - w / 2), Math.round(ay + (by - ay) * t - w / 2), w, w)
    }
  }
}

/** 가운데에서 바깥으로 구불구불 뻗는 줄 */
function crackPath(rnd: () => number, cx: number, cy: number, a: number, len: number, wob: number): [number, number][] {
  const pts: [number, number][] = []
  let x = cx
  let y = cy
  const n = 6
  for (let i = 0; i <= n; i++) {
    pts.push([x, y])
    const aa = a + (rnd() - 0.5) * wob
    x += (Math.cos(aa) * len) / n
    y += (Math.sin(aa) * len * 0.62) / n
  }
  return pts
}

export function arenaFloor(g: G, marks: string, cx: number, cy: number, rx: number, ry: number, rnd: () => number) {
  g.globalAlpha = 1
  switch (marks) {
    case 'field': {
      // 트롤 왕의 다져진 흙마당: 발자국, 부러진 통나무, 뼈다귀
      g.fillStyle = '#5a3e26'
      ell(g, cx, cy, rx, ry)
      g.fillStyle = '#7a5838'
      ell(g, cx, cy, rx - 3, ry - 2)
      for (let i = 0; i < 70; i++) {
        const [x, y] = inside(rnd, rx - 8, ry - 6)
        g.fillStyle = rnd() < 0.5 ? '#6a4a2e' : '#8a6844'
        ell(g, cx + x, cy + y, 3 + rnd() * 8, 2 + rnd() * 4)
      }
      // 커다란 발자국 줄
      for (let i = 0; i < 9; i++) {
        const t = i / 8
        const x = cx - rx * 0.7 + t * rx * 1.4
        const y = cy + Math.sin(t * 5) * ry * 0.3 + (i % 2 ? 5 : -5)
        g.fillStyle = '#4e3420'
        ell(g, x, y, 4, 2.5)
        g.fillRect(Math.round(x) - 4, Math.round(y) - 4, 2, 2)
        g.fillRect(Math.round(x) - 1, Math.round(y) - 5, 2, 2)
        g.fillRect(Math.round(x) + 2, Math.round(y) - 4, 2, 2)
      }
      // 통나무 몇 개와 뼈
      for (let i = 0; i < 4; i++) {
        const [x, y] = inside(rnd, rx * 0.8, ry * 0.8)
        const X = Math.round(cx + x)
        const Y = Math.round(cy + y)
        g.fillStyle = OUT
        g.fillRect(X - 9, Y - 3, 19, 6)
        g.fillStyle = '#7a4a24'
        g.fillRect(X - 8, Y - 2, 17, 4)
        g.fillStyle = '#a06a34'
        g.fillRect(X - 8, Y - 2, 17, 1)
        g.fillStyle = '#d8b888'
        g.fillRect(X + 7, Y - 2, 2, 4)
      }
      for (let i = 0; i < 10; i++) bone(g, cx + inside(rnd, rx * 0.85, ry * 0.85)[0], cy + inside(rnd, rx * 0.85, ry * 0.85)[1], rnd() < 0.5)
      break
    }
    case 'snow': {
      // 흐룽니르의 얼음판: 빛 줄무늬와 가운데에서 갈라진 금
      g.fillStyle = '#6a8cb4'
      ell(g, cx, cy, rx, ry)
      g.fillStyle = '#a8cce8'
      ell(g, cx, cy, rx - 3, ry - 2)
      g.fillStyle = '#c4e0f4'
      ell(g, cx - rx * 0.1, cy - ry * 0.12, rx * 0.8, ry * 0.7)
      // 비스듬한 빛 줄무늬
      g.fillStyle = 'rgba(255,255,255,0.45)'
      for (let i = 0; i < 9; i++) {
        const x0 = cx - rx * 0.8 + i * rx * 0.2
        for (let k = 0; k < 18; k++) {
          const x = x0 + k * 2
          const y = cy - ry * 0.6 + k * 3
          if (Math.hypot((x - cx) / rx, (y - cy) / ry) < 0.85 && i % 3 !== 1) g.fillRect(Math.round(x), Math.round(y), 2, 1)
        }
      }
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + rnd() * 0.4
        const p = crackPath(rnd, cx, cy, a, rx * (0.55 + rnd() * 0.35), 1.1)
        vein(g, p, 2, 1, '#4a6c9c')
        vein(g, p.map(([x, y]) => [x + 1, y - 1] as [number, number]), 1, 1, '#f0faff')
      }
      g.fillStyle = '#e8f6ff'
      for (let i = 0; i < 40; i++) {
        const [x, y] = inside(rnd, rx - 6, ry - 4)
        g.fillRect(Math.round(cx + x), Math.round(cy + y), 1, 1)
      }
      break
    }
    case 'marble': {
      // 탈로스의 청동 상감: 겹고리와 바퀴살, 가운데 청동 해
      for (const k of [0.92, 0.62, 0.34]) {
        g.fillStyle = OUT
        g.globalAlpha = 0.5
        ell(g, cx, cy + 1, rx * k + 1, ry * k + 1)
        g.globalAlpha = 1
        g.fillStyle = '#b07a2a'
        ell(g, cx, cy, rx * k, ry * k)
        g.fillStyle = '#ffd86a'
        ell(g, cx, cy - 1, rx * k - 1, ry * k - 1)
        g.fillStyle = k === 0.34 ? '#f4ead6' : '#fff8ea'
        ell(g, cx, cy, rx * k - 3, ry * k - 2.5)
      }
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        const p: [number, number][] = [
          [cx + Math.cos(a) * rx * 0.36, cy + Math.sin(a) * ry * 0.36],
          [cx + Math.cos(a) * rx * 0.88, cy + Math.sin(a) * ry * 0.88],
        ]
        vein(g, p, 2, 2, '#b07a2a')
        vein(g, p.map(([x, y]) => [x, y - 1] as [number, number]), 1, 1, '#ffd86a')
      }
      // 청동 해와 깨진 거상 조각
      g.fillStyle = '#7a5418'
      ell(g, cx, cy, 15, 10)
      g.fillStyle = '#d8a040'
      ell(g, cx, cy - 1, 13, 8)
      g.fillStyle = '#ffe08a'
      ell(g, cx - 3, cy - 3, 5, 3)
      for (let i = 0; i < 3; i++) {
        const [x, y] = inside(rnd, rx * 0.85, ry * 0.85)
        bronzeChunk(g, Math.round(cx + x), Math.round(cy + y), rnd)
      }
      break
    }
    case 'underworld': {
      // 타나토스의 묘지 마당: 어두운 판석 사이로 보랏빛 넋이 새어 나온다
      slabs(g, cx, cy, rx, ry, ['#3a2c4a', '#4a3a5e'], rnd)
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + rnd()
        const p = crackPath(rnd, cx + Math.cos(a) * rx * 0.2, cy + Math.sin(a) * ry * 0.2, a, rx * 0.6, 1.4)
        vein(g, p, 3, 1, '#1a1024')
        vein(g, p, 1, 1, '#b06aff')
      }
      g.fillStyle = 'rgba(176,106,255,0.25)'
      ell(g, cx, cy, rx * 0.3, ry * 0.3)
      g.fillStyle = 'rgba(176,106,255,0.35)'
      ell(g, cx, cy, rx * 0.14, ry * 0.14)
      for (let i = 0; i < 8; i++) bone(g, cx + inside(rnd, rx * 0.85, ry * 0.85)[0], cy + inside(rnd, rx * 0.85, ry * 0.85)[1], i % 3 === 0)
      break
    }
    case 'ember': {
      // 수르트의 흑요석 바닥: 가운데에서 사방으로 갈라진 용암 줄기
      g.fillStyle = '#120a0c'
      ell(g, cx, cy, rx, ry)
      g.fillStyle = '#221418'
      ell(g, cx, cy, rx - 3, ry - 2)
      for (let i = 0; i < 40; i++) {
        const [x, y] = inside(rnd, rx - 8, ry - 6)
        g.fillStyle = rnd() < 0.5 ? '#2e1c20' : '#1a0e12'
        ell(g, cx + x, cy + y, 4 + rnd() * 9, 3 + rnd() * 5)
      }
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + rnd() * 0.3
        const p = crackPath(rnd, cx, cy, a, rx * (0.6 + rnd() * 0.35), 0.9)
        vein(g, p, 5, 2, '#5a1a0a')
        vein(g, p, 3, 1, '#ff6a1a')
        vein(g, p, 1, 1, '#ffe07a')
      }
      g.fillStyle = '#5a1a0a'
      ell(g, cx, cy, 13, 9)
      g.fillStyle = '#ff6a1a'
      ell(g, cx, cy, 10, 7)
      g.fillStyle = '#ffd04a'
      ell(g, cx, cy - 1, 6, 4)
      break
    }
    case 'elf': {
      // 사슴뿔 현자의 세계수 뿌리: 이끼 바닥 위로 굵은 뿌리가 마당을 가로지른다
      g.fillStyle = '#1e3a2a'
      ell(g, cx, cy, rx, ry)
      g.fillStyle = '#2e5a3a'
      ell(g, cx, cy, rx - 3, ry - 2)
      for (let i = 0; i < 60; i++) {
        const [x, y] = inside(rnd, rx - 6, ry - 4)
        g.fillStyle = rnd() < 0.5 ? '#3a6e44' : '#264a32'
        ell(g, cx + x, cy + y, 3 + rnd() * 7, 2 + rnd() * 4)
      }
      // 뿌리는 마당 뒤쪽(위) 한 곳에서 부채처럼 뻗어 나온다
      const ox = cx + rx * 0.05
      const oy = cy - ry * 1.05
      for (let i = 0; i < 6; i++) {
        const a = Math.PI * (0.18 + (i / 5) * 0.64) + (rnd() - 0.5) * 0.15
        const pts: [number, number][] = []
        for (let k = 0; k <= 7; k++) {
          const t = k / 7
          const bend = Math.sin(t * 3 + i) * 10
          pts.push([ox + Math.cos(a) * rx * 1.9 * t + bend, oy + Math.sin(a) * ry * 1.9 * t])
        }
        vein(g, pts, 11, 3, OUT)
        vein(g, pts, 9, 2, '#5a3a24')
        vein(g, pts.map(([x, y]) => [x - 1, y - 2] as [number, number]), 3, 1, '#8a6040')
      }
      // 빛나는 이끼 점
      for (let i = 0; i < 26; i++) {
        const [x, y] = inside(rnd, rx - 8, ry - 6)
        g.fillStyle = rnd() < 0.5 ? '#d8ff6a' : '#7affd0'
        g.fillRect(Math.round(cx + x), Math.round(cy + y), 1, 1)
      }
      break
    }
    case 'mist': {
      // 베르겔미르의 서리 마당: 얼어붙은 바닥에 서리 글자 고리
      g.fillStyle = '#4a4a6a'
      ell(g, cx, cy, rx, ry)
      g.fillStyle = '#7a7aa0'
      ell(g, cx, cy, rx - 3, ry - 2)
      g.fillStyle = '#9696c0'
      ell(g, cx, cy, rx * 0.86, ry * 0.86)
      for (const k of [0.7, 0.42]) {
        g.fillStyle = '#5a5a84'
        ell(g, cx, cy, rx * k, ry * k)
        g.fillStyle = '#9696c0'
        ell(g, cx, cy, rx * k - 3, ry * k - 2)
        const n = Math.round(k * 26)
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2
          const x = Math.round(cx + Math.cos(a) * (rx * k - 1.5))
          const y = Math.round(cy + Math.sin(a) * (ry * k - 1))
          g.fillStyle = '#ece4ff'
          if (i % 3 === 0) g.fillRect(x - 1, y - 2, 3, 1), g.fillRect(x, y - 2, 1, 4)
          else if (i % 3 === 1) g.fillRect(x - 1, y - 1, 3, 3)
        }
      }
      for (let i = 0; i < 12; i++) {
        const [x, y] = inside(rnd, rx - 10, ry - 8)
        g.fillStyle = '#ffffff'
        ell(g, cx + x, cy + y, 5 + rnd() * 6, 2)
        g.fillStyle = '#c8c8ec'
        ell(g, cx + x + 1, cy + y + 1, 4 + rnd() * 4, 1)
      }
      break
    }
    case 'coral': {
      // 트리톤의 얕은 물웅덩이: 모래 둘레 안으로 찰랑이는 물
      g.fillStyle = '#c8b890'
      ell(g, cx, cy, rx, ry)
      g.fillStyle = '#e0d0a8'
      ell(g, cx, cy, rx - 2, ry - 2)
      g.fillStyle = '#2a7a90'
      ell(g, cx, cy, rx - 8, ry - 6)
      g.fillStyle = '#3aa0b4'
      ell(g, cx, cy, rx - 10, ry - 8)
      g.fillStyle = '#4ec0cc'
      ell(g, cx - rx * 0.08, cy - ry * 0.1, rx * 0.7, ry * 0.6)
      // 물결 줄
      g.fillStyle = 'rgba(220,255,255,0.6)'
      for (let i = 0; i < 34; i++) {
        const [x, y] = inside(rnd, rx - 16, ry - 12)
        const w = 4 + Math.floor(rnd() * 8)
        g.fillRect(Math.round(cx + x), Math.round(cy + y), w, 1)
        g.fillRect(Math.round(cx + x) + 1, Math.round(cy + y) - 1, w - 2, 1)
      }
      // 물속 조개와 모래톱
      for (let i = 0; i < 6; i++) {
        const [x, y] = inside(rnd, rx * 0.7, ry * 0.7)
        g.fillStyle = '#e8d8b0'
        ell(g, cx + x, cy + y, 6 + rnd() * 5, 3)
        g.fillStyle = '#ffb0a0'
        g.fillRect(Math.round(cx + x) - 1, Math.round(cy + y) - 1, 3, 2)
      }
      break
    }
    case 'abyss': {
      // 닉스의 별빛 소용돌이: 검은 바닥 위로 별 가루가 빙글 돈다
      g.fillStyle = '#05020a'
      ell(g, cx, cy, rx, ry)
      g.fillStyle = '#120818'
      ell(g, cx, cy, rx - 3, ry - 2)
      // 은하 빛 무리
      for (const [k, c] of [[0.85, '#1e1030'], [0.6, '#2a1644'], [0.34, '#3a1e5a']] as const) {
        g.fillStyle = c
        ell(g, cx, cy, rx * k, ry * k)
      }
      for (let arm = 0; arm < 4; arm++) {
        for (let k = 0; k < 260; k++) {
          const t = k / 120
          const a = arm * (Math.PI / 2) + t * Math.PI * 2.4
          const r = 6 + t * 0.95
          const x = cx + Math.cos(a) * rx * r * t + (rnd() - 0.5) * 8
          const y = cy + Math.sin(a) * ry * r * t + (rnd() - 0.5) * 5
          if (Math.hypot((x - cx) / rx, (y - cy) / ry) > 0.92) continue
          const p = rnd()
          g.fillStyle = p < 0.18 ? '#ffffff' : p < 0.55 ? '#c89aff' : p < 0.8 ? '#7a4ab0' : '#4a2a6a'
          g.fillRect(Math.round(x), Math.round(y), p < 0.06 ? 2 : 1, 1)
        }
      }
      // 큰 별 몇 개
      for (let i = 0; i < 8; i++) {
        const [x, y] = inside(rnd, rx * 0.8, ry * 0.8)
        const X = Math.round(cx + x)
        const Y = Math.round(cy + y)
        g.fillStyle = '#ffffff'
        g.fillRect(X, Y - 1, 1, 3)
        g.fillRect(X - 1, Y, 3, 1)
      }
      g.fillStyle = '#2a1a44'
      ell(g, cx, cy, 9, 6)
      g.fillStyle = '#05020a'
      ell(g, cx, cy, 6, 4)
      break
    }
    case 'asgard': {
      // 요르문간드의 금빛 해 무늬 바닥
      g.fillStyle = '#6a4a1a'
      ell(g, cx, cy, rx, ry)
      g.fillStyle = '#9a742a'
      ell(g, cx, cy, rx - 3, ry - 2)
      for (let i = 0; i < 24; i++) {
        const a0 = (i / 24) * Math.PI * 2
        const a1 = ((i + 1) / 24) * Math.PI * 2
        g.fillStyle = i % 2 ? '#c8962a' : '#e8b83a'
        g.beginPath()
        g.moveTo(cx, cy)
        g.lineTo(cx + Math.cos(a0) * (rx - 6), cy + Math.sin(a0) * (ry - 5))
        g.lineTo(cx + Math.cos(a1) * (rx - 6), cy + Math.sin(a1) * (ry - 5))
        g.closePath()
        g.fill()
      }
      g.fillStyle = '#6a4a1a'
      ell(g, cx, cy, rx * 0.4, ry * 0.4)
      g.fillStyle = '#ffd86a'
      ell(g, cx, cy, rx * 0.4 - 2, ry * 0.4 - 2)
      g.fillStyle = '#fff0a8'
      ell(g, cx, cy - 1, rx * 0.22, ry * 0.2)
      // 그을린 자국 (불타는 아스가르드)
      for (let i = 0; i < 7; i++) {
        const [x, y] = inside(rnd, rx * 0.8, ry * 0.8)
        g.fillStyle = 'rgba(30,14,6,0.45)'
        ell(g, cx + x, cy + y, 6 + rnd() * 8, 3 + rnd() * 3)
      }
      break
    }
    default:
      slabs(g, cx, cy, rx, ry, ['#8a8098', '#a49ab4'], rnd)
  }
}

function slabs(g: G, cx: number, cy: number, rx: number, ry: number, col: [string, string], rnd: () => number) {
  for (let gy = -ry; gy <= ry; gy += 7) {
    const row = Math.round((gy + ry) / 7)
    for (let gx = -rx + (row % 2 ? 5 : 0); gx <= rx; gx += 10) {
      const d = Math.hypot(gx / rx, gy / ry)
      if (d > 0.93) continue
      if (d > 0.78 && rnd() < (d - 0.78) * 5) continue
      const bx = Math.round(cx + gx)
      const by = Math.round(cy + gy)
      g.fillStyle = OUT
      g.globalAlpha = 0.55
      g.fillRect(bx - 5, by - 3, 10, 7)
      g.globalAlpha = 1
      g.fillStyle = rnd() < 0.5 ? col[0] : col[1]
      g.fillRect(bx - 4, by - 2, 9, 6)
      g.fillStyle = 'rgba(255,255,255,0.1)'
      g.fillRect(bx - 4, by - 2, 9, 1)
    }
  }
}

function bone(g: G, x: number, y: number, skull: boolean) {
  const X = Math.round(x)
  const Y = Math.round(y)
  g.fillStyle = OUT
  if (skull) {
    g.fillRect(X - 3, Y - 3, 7, 6)
    g.fillStyle = '#e8e0cc'
    g.fillRect(X - 2, Y - 2, 5, 4)
    g.fillStyle = OUT
    g.fillRect(X - 1, Y - 1, 1, 1)
    g.fillRect(X + 1, Y - 1, 1, 1)
  } else {
    g.fillRect(X - 4, Y - 1, 9, 3)
    g.fillStyle = '#e8e0cc'
    g.fillRect(X - 3, Y, 7, 1)
    g.fillRect(X - 4, Y - 1, 2, 3)
    g.fillRect(X + 3, Y - 1, 2, 3)
  }
}

function bronzeChunk(g: G, x: number, y: number, rnd: () => number) {
  g.fillStyle = OUT
  g.fillRect(x - 6, y - 4, 13, 8)
  g.fillStyle = '#8a5a1a'
  g.fillRect(x - 5, y - 3, 11, 6)
  g.fillStyle = '#c88a2a'
  g.fillRect(x - 5, y - 3, 11, 2)
  g.fillStyle = '#4a8a6a'
  g.fillRect(x - 3 + Math.floor(rnd() * 4), y, 3, 2)
}

/** 둘레에 선 것 하나: 수호자가 깨어 있으면 불이나 빛이 켜진다 */
export function arenaPost(g: G, marks: string, x: number, y: number, lit: boolean, time: number, i: number, fire: HTMLImageElement | HTMLCanvasElement) {
  const flame = (fx: number, fy: number, glow: string) => {
    if (!lit) return
    const f = Math.floor(time * 12 + fx) % 12
    g.drawImage(fire, f * 8, 0, 8, 12, fx - 4, fy - 11, 8, 12)
    halo(fx, fy - 4, glow, 14)
  }
  const halo = (hx: number, hy: number, col: string, r: number) => {
    g.globalCompositeOperation = 'lighter'
    const gl = g.createRadialGradient(hx, hy, 1, hx, hy, r)
    gl.addColorStop(0, col)
    gl.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = gl
    g.fillRect(hx - r, hy - r, r * 2, r * 2)
    g.globalCompositeOperation = 'source-over'
  }
  g.fillStyle = 'rgba(8,6,16,0.38)'
  ell(g, x, y + 1, 6, 2.5)
  const pulse = 0.5 + 0.5 * Math.sin(time * 3 + i)
  switch (marks) {
    case 'field': {
      // 해골을 꽂은 뾰족 말뚝
      g.fillStyle = OUT
      g.fillRect(x - 3, y - 22, 6, 23)
      g.fillStyle = '#7a4a24'
      g.fillRect(x - 2, y - 20, 4, 20)
      g.fillStyle = '#a06a34'
      g.fillRect(x - 2, y - 20, 1, 20)
      g.fillStyle = '#5a3418'
      g.fillRect(x - 2, y - 9, 4, 2)
      g.fillStyle = OUT
      g.fillRect(x - 1, y - 25, 3, 3)
      g.fillStyle = '#7a4a24'
      g.fillRect(x, y - 24, 1, 3)
      g.fillStyle = OUT
      g.fillRect(x - 4, y - 19, 8, 7)
      g.fillStyle = '#e8e0cc'
      g.fillRect(x - 3, y - 18, 6, 5)
      g.fillStyle = OUT
      g.fillRect(x - 2, y - 17, 1, 2)
      g.fillRect(x + 1, y - 17, 1, 2)
      g.fillRect(x - 1, y - 14, 3, 1)
      if (i % 2 === 0) flame(x, y - 26, 'rgba(255,140,60,0.4)')
      break
    }
    case 'snow':
    case 'mist': {
      // 얼음 송곳 무더기
      const cols = marks === 'snow' ? ['#4a7aa8', '#9ad0f4', '#e8f8ff'] : ['#5a5a8a', '#b4b0e8', '#f4f0ff']
      for (const [ox, h, w] of [[-4, 14, 4], [3, 22, 5], [-1, 28, 5]] as const) {
        g.fillStyle = OUT
        g.beginPath()
        g.moveTo(x + ox - w - 1, y + 1)
        g.lineTo(x + ox, y - h - 1)
        g.lineTo(x + ox + w + 1, y + 1)
        g.fill()
        g.fillStyle = cols[0]!
        g.beginPath()
        g.moveTo(x + ox - w, y)
        g.lineTo(x + ox, y - h)
        g.lineTo(x + ox + w, y)
        g.fill()
        g.fillStyle = cols[1]!
        g.beginPath()
        g.moveTo(x + ox - w + 1, y)
        g.lineTo(x + ox, y - h + 1)
        g.lineTo(x + ox, y)
        g.fill()
        g.fillStyle = cols[2]!
        g.fillRect(x + ox - 1, y - h + 4, 1, Math.round(h * 0.4))
      }
      if (lit) halo(x, y - 14, marks === 'snow' ? `rgba(140,210,255,${0.25 + 0.2 * pulse})` : `rgba(190,170,255,${0.25 + 0.2 * pulse})`, 18)
      break
    }
    case 'marble': {
      // 부러진 대리석 기둥 위의 청동 화로
      g.fillStyle = OUT
      g.fillRect(x - 6, y - 24, 12, 25)
      g.fillStyle = '#e8dfcc'
      g.fillRect(x - 5, y - 22, 10, 22)
      g.fillStyle = '#fff8ea'
      g.fillRect(x - 5, y - 22, 3, 22)
      g.fillStyle = '#b8ac94'
      for (let k = -2; k <= 4; k += 3) g.fillRect(x + k, y - 22, 1, 22)
      g.fillStyle = OUT
      g.fillRect(x - 7, y - 27, 14, 5)
      g.fillStyle = '#b07a2a'
      g.fillRect(x - 6, y - 26, 12, 3)
      g.fillStyle = '#ffd86a'
      g.fillRect(x - 6, y - 26, 12, 1)
      flame(x, y - 28, 'rgba(255,190,80,0.45)')
      break
    }
    case 'underworld': {
      // 비석과 보랏빛 넋불
      g.fillStyle = OUT
      g.fillRect(x - 6, y - 17, 12, 18)
      g.fillRect(x - 5, y - 19, 10, 2)
      g.fillStyle = '#6a6278'
      g.fillRect(x - 5, y - 16, 10, 16)
      g.fillRect(x - 4, y - 18, 8, 2)
      g.fillStyle = '#8a82a0'
      g.fillRect(x - 5, y - 16, 2, 16)
      g.fillStyle = '#3a3248'
      g.fillRect(x - 1, y - 14, 2, 7)
      g.fillRect(x - 3, y - 12, 6, 2)
      if (lit) {
        const fy = y - 24 + Math.round(Math.sin(time * 4 + i) * 2)
        g.fillStyle = '#b06aff'
        ell(g, x, fy, 3, 4)
        g.fillStyle = '#f0d8ff'
        ell(g, x, fy + 1, 1.5, 2)
        halo(x, fy, 'rgba(176,106,255,0.45)', 14)
      }
      break
    }
    case 'ember': {
      // 흑요석 가시와 그 끝의 불
      g.fillStyle = OUT
      g.beginPath()
      g.moveTo(x - 7, y + 1)
      g.lineTo(x, y - 28)
      g.lineTo(x + 7, y + 1)
      g.fill()
      g.fillStyle = '#2a1a22'
      g.beginPath()
      g.moveTo(x - 6, y)
      g.lineTo(x, y - 26)
      g.lineTo(x + 6, y)
      g.fill()
      g.fillStyle = '#5a3a4a'
      g.beginPath()
      g.moveTo(x - 5, y)
      g.lineTo(x, y - 24)
      g.lineTo(x - 1, y)
      g.fill()
      g.fillStyle = '#ff6a1a'
      g.fillRect(x + 1, y - 12, 1, 6)
      g.fillRect(x + 2, y - 7, 1, 4)
      flame(x, y - 27, 'rgba(255,110,40,0.5)')
      break
    }
    case 'elf': {
      // 빛나는 큰 버섯
      g.fillStyle = OUT
      g.fillRect(x - 3, y - 14, 6, 15)
      g.fillStyle = '#e8dcc0'
      g.fillRect(x - 2, y - 13, 4, 13)
      g.fillStyle = OUT
      ell(g, x, y - 16, 11, 7)
      g.fillStyle = '#a03ac0'
      ell(g, x, y - 16, 10, 6)
      g.fillStyle = lit ? '#e070f0' : '#b058d0'
      ell(g, x - 1, y - 18, 7, 3.5)
      g.fillStyle = '#fff4ff'
      g.fillRect(x - 5, y - 18, 2, 2)
      g.fillRect(x + 3, y - 17, 2, 1)
      g.fillRect(x, y - 20, 1, 1)
      if (lit) {
        halo(x, y - 16, `rgba(224,112,240,${0.25 + 0.2 * pulse})`, 18)
        g.fillStyle = '#d8ff6a'
        const s = (time * 0.7 + i * 0.37) % 1
        g.fillRect(x - 6 + i * 2, Math.round(y - 22 - s * 16), 1, 1)
      }
      break
    }
    case 'coral': {
      // 붉은 산호 가지와 거품
      const br = (bx: number, by: number, h: number, dir: number) => {
        g.fillStyle = OUT
        g.fillRect(bx - 2, by - h - 1, 4, h + 2)
        g.fillStyle = '#ff6a6a'
        g.fillRect(bx - 1, by - h, 2, h)
        g.fillStyle = '#ffb0a0'
        g.fillRect(bx - 1, by - h, 1, 2)
        g.fillStyle = OUT
        g.fillRect(bx + dir * 2 - 1, by - h + 3, 4, 3)
        g.fillStyle = '#ff6a6a'
        g.fillRect(bx + dir * 2, by - h + 4, 2, 1)
      }
      br(x, y, 20, 1)
      br(x - 4, y, 13, -1)
      br(x + 4, y, 10, 1)
      if (lit) {
        g.fillStyle = '#e0ffff'
        for (let k = 0; k < 3; k++) {
          const s = (time * 0.6 + k * 0.33 + i * 0.21) % 1
          g.fillRect(x - 3 + k * 3, Math.round(y - 22 - s * 20), 2, 2)
        }
        halo(x, y - 14, 'rgba(140,240,255,0.3)', 16)
      }
      break
    }
    case 'abyss': {
      // 검은 오벨리스크와 붉은 별 눈
      g.fillStyle = OUT
      g.beginPath()
      g.moveTo(x - 6, y + 1)
      g.lineTo(x - 4, y - 28)
      g.lineTo(x, y - 32)
      g.lineTo(x + 4, y - 28)
      g.lineTo(x + 6, y + 1)
      g.fill()
      g.fillStyle = '#2a1a34'
      g.beginPath()
      g.moveTo(x - 5, y)
      g.lineTo(x - 3, y - 27)
      g.lineTo(x, y - 30)
      g.lineTo(x + 3, y - 27)
      g.lineTo(x + 5, y)
      g.fill()
      g.fillStyle = '#4a3058'
      g.fillRect(x - 3, y - 26, 2, 25)
      g.fillStyle = lit ? '#ff3a5a' : '#6a2a3a'
      g.fillRect(x - 1, y - 20, 3, 1)
      g.fillRect(x, y - 21, 1, 3)
      if (lit) halo(x, y - 20, `rgba(255,58,90,${0.3 + 0.25 * pulse})`, 14)
      break
    }
    case 'asgard': {
      // 금빛 룬 돌과 금빛 불
      g.fillStyle = OUT
      g.fillRect(x - 6, y - 20, 12, 21)
      g.fillStyle = '#8a6a2a'
      g.fillRect(x - 5, y - 19, 10, 19)
      g.fillStyle = '#c8962a'
      g.fillRect(x - 5, y - 19, 3, 19)
      g.fillStyle = lit ? '#ffe86a' : '#5a4418'
      g.fillRect(x, y - 16, 1, 9)
      g.fillRect(x - 2, y - 14, 2, 1)
      g.fillRect(x + 1, y - 11, 2, 1)
      flame(x, y - 21, 'rgba(255,210,90,0.45)')
      break
    }
    default:
      flame(x, y - 20, 'rgba(255,90,60,0.4)')
  }
}
