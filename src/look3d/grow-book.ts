import { drawArt, TINT, type Piece } from './grow-art'

/**
 * 차 가는 책 (#304): 왼쪽 쪽에 유물, 오른쪽 쪽에 그 짝. 유물은 세 조각으로 깨져 있고, 주운 조각은 책의 파인 자국에 맞아 들어간다.
 * 책의 꼴과 빈칸 여섯은 인트로의 책 메뉴를 따른다.
 */

type Pen = CanvasRenderingContext2D
type P = readonly [number, number]
export const BOOK = { w: 204, h: 124 }

/** 유물을 가르는 금 둘 (문양의 반을 1로 친 자리, 아래가 +y). 조각은 위에서 아래로 셋이다 */
const CRACKS: readonly (readonly P[])[] = [
  [[-1.6, -0.62], [-0.75, -0.36], [-0.4, -0.62], [0.0, -0.2], [0.34, -0.5], [0.8, -0.16], [1.6, -0.4]],
  [[-1.6, 0.2], [-0.7, 0.42], [-0.32, 0.12], [0.06, 0.48], [0.42, 0.16], [0.86, 0.44], [1.6, 0.2]],
]
/** 허리띠처럼 옆으로 긴 유물은 옆으로 가른다: 고리쇠가 가운데 조각이다 */
const SIDE: readonly (readonly P[])[] = [
  [[-0.5, -1.6], [-0.36, -0.7], [-0.62, -0.3], [-0.4, 0.05], [-0.6, 0.4], [-0.4, 1.6]],
  [[0.5, -1.6], [0.38, -0.7], [0.62, -0.35], [0.44, 0.02], [0.64, 0.3], [0.2, 0.5], [0.02, 1.6]],
]
const lying = (id: Piece) => id === 'megingjord'
/** 니케의 날개는 깃을 따라 가른다: 깃 둘, 깃 둘, 깃 하나이고, 토막마다 깃의 뿌리와 끝이 함께 있다. 가로 금으로 자르면 첫 토막이 발톱으로 보였다. 어깨에서만 들쭉날쭉하다 */
const FEATHER: readonly (readonly P[])[] = [
  [[-1.6, -0.3], [-0.92, -0.2], [-0.72, -0.38], [-0.45, -0.24], [-0.3, -0.29], [-0.09, -0.36], [0.11, -0.41], [0.27, -0.41], [0.4, -0.36], [0.52, -0.28], [0.62, -0.2], [0.82, -0.09], [1.02, -0.06], [1.6, 0.1]],
  [[-1.6, 0.2], [-0.95, 0.32], [-0.78, 0.17], [-0.58, 0.31], [-0.45, 0.29], [-0.28, 0.26], [-0.11, 0.25], [-0.02, 0.27], [0.08, 0.335], [0.2, 0.47], [0.33, 0.63], [0.52, 0.74], [0.9, 0.85], [1.6, 0.95]],
]
const cutsOf = (id: Piece) => (lying(id) ? SIDE : id === 'nike' ? FEATHER : CRACKS)

const MIDDLE: readonly P[] = [[0, -0.75], [0, -0.08], [0, 0.7]]
const MIDDLE_SIDE: readonly P[] = [[-0.82, 0], [0, 0.05], [0.8, 0.1]]
const MIDDLE_FEATHER: readonly P[] = [[0.1, -0.62], [-0.05, 0], [-0.4, 0.62]]
/** 조각의 가운데 (문양의 반을 1로 친 자리): 날아가고 놓일 때 여기를 잡는다 */
export const middle = (id: Piece, i: number): P => (lying(id) ? MIDDLE_SIDE : id === 'nike' ? MIDDLE_FEATHER : MIDDLE)[i]!

/** 조각 하나의 모양을 (x, y) 둘레에 두른다 */
function shard(g: Pen, id: Piece, i: number, x: number, y: number, size: number) {
  const cuts = cutsOf(id)
  const edge = (s: number): P[] => (lying(id) ? [[s * 1.8, -1.6], [s * 1.8, 1.6]] : [[-1.6, s * 1.8], [1.6, s * 1.8]])
  const top = i ? cuts[i - 1]! : edge(-1)
  const low = i < 2 ? cuts[i]! : edge(1)
  g.beginPath()
  ;[...top, ...[...low].reverse()].forEach(([u, v], k) => (k ? g.lineTo(x + u * size, y + v * size) : g.moveTo(x + u * size, y + v * size)))
  g.closePath()
}

/** 유물 조각 하나. bright 가 1을 넘으면 달아올라 있다 */
export function drawShard(g: Pen, id: Piece, i: number, x: number, y: number, size: number, bright = 1) {
  const t = TINT[id]
  g.save()
  shard(g, id, i, x, y, size)
  g.clip()
  drawArt(g, id, x, y, size, { color: t.line, fill: bright > 1 ? t.hot : t.fill, deep: t.deep, width: size * 0.09 })
  g.restore()
}
/** 아직 없는 나머지를 옅은 빛으로 비춘다: 조각이 무엇의 조각인지 알게 한다 */
export function drawGhost(g: Pen, id: Piece, x: number, y: number, size: number, alpha: number) {
  const t = TINT[id]
  g.save()
  g.globalAlpha *= alpha
  drawArt(g, id, x, y, size, { color: t.glow, fill: '#0b1220', deep: '#0b1220', width: size * 0.07, plain: true })
  g.restore()
}

const dents = new Map<Piece, HTMLCanvasElement>()
/** 책장에 파인 자국. 금 둘이 셋으로 갈라 두어 빈칸을 셀 수 있다. 금은 유물의 모양 안에만 있어야 해서 따로 그려 둔다 */
export function dent(to: Pen, id: Piece, cx: number, cy: number, half: number) {
  const side = 480
  let c = dents.get(id)
  if (!c) {
    c = document.createElement('canvas')
    c.width = c.height = side
    dents.set(id, c)
    const [g, x, y, size] = [c.getContext('2d')!, side / 2, side / 2, side / 3]
    drawArt(g, id, x, y, size, { color: '#7d673f', fill: '#a8915f', deep: '#8a7349', width: size * 0.077, plain: true })
    g.globalCompositeOperation = 'source-atop'
    g.lineJoin = 'round'
    g.lineWidth = size * 0.07
    g.strokeStyle = '#54411f'
    crack(g, id, x, y, size)
  }
  to.drawImage(c, cx - half * 1.5, cy - half * 1.5, half * 3, half * 3)
}
function crack(g: Pen, id: Piece, x: number, y: number, size: number) {
  for (const i of [0, 1]) {
    const cut = cutsOf(id)[i]!
    g.beginPath()
    cut.forEach(([u, v], k) => (k ? g.lineTo(x + u * size, y + v * size) : g.moveTo(x + u * size, y + v * size)))
    g.stroke()
  }
}
/** 자국이 제 빛깔로 달아오른다. i 가 있으면 그 조각만 */
export function glowing(g: Pen, id: Piece, i: number | null, x: number, y: number, size: number, k: number) {
  const t = TINT[id]
  g.save()
  if (i !== null) {
    shard(g, id, i, x, y, size)
    g.clip()
  }
  g.globalAlpha = k
  g.shadowColor = t.glow
  g.shadowBlur = 22
  for (let n = 0; n < 2; n++) drawArt(g, id, x, y, size, { color: t.fill, fill: '#fff6dc', deep: '#f2dcae', width: 4, plain: true })
  g.restore()
}

export interface Page {
  left?: Piece
  right?: Piece
  /** 맞춘 조각의 수: 왼쪽 셋을 먼저, 그다음 오른쪽 셋. seats 가 있으면 보지 않는다 */
  got: number
  /** 칸마다 앉은 것 (0~2 왼쪽, 3~5 오른쪽). 그 쪽의 유물은 제 토막으로, 다른 유물은 작은 온 문양으로 앉는다 */
  seats?: readonly { id: Piece; seat: number }[]
  /** 오른쪽 쪽에 유물이 둘 넘게 앉을 때: 빈 쪽의 세 자리에 차례로 앉는다 */
  others?: readonly { id: Piece; got: number }[]
  /** 방금 맞춘 조각이 빛나는 정도 */
  fresh?: number
  /** 다 차서 두 쪽이 함께 빛나는 정도 (0~1) */
  whole?: number
  /** 다음 조각이 들어갈 자리가 반짝이는 정도 (0~1): 왼쪽, 오른쪽 */
  wink?: readonly [number, number]
  /** 오른쪽 짝의 자국이 통째로 반짝이는 정도 (0~1) */
  call?: number
  /** 몬스터에게서 되찾은 빛: 책의 테가 이만큼(0~1) 밝다 */
  light?: number
}
/** 빈 쪽의 세 자리. 유물이 앉으면 서로 닿지 않게 조금 벌린다. SEAT 는 거기 앉는 유물의 반 */
const EMPTY = [[28, 36], [68, 34], [48, 79]] as const
const SEATS = [[25, 36], [68, 35], [47, 80]] as const
const SEAT = 21
/** 유물이 놓이는 자리 (책 안의 픽셀): 책등에서 옆으로, 위에서 아래로, 그리고 문양의 반 */
export const SLOT = { x: 47, y: 58, size: 39 }

/** 제 자국이 없는 유물이 앉는 작은 온 문양의 반. 휴대폰의 책(가로 164)에서 13픽셀이다 */
export const SMALL = 16
/** 작은 문양은 토막의 한가운데에서 이만큼 비켜 앉는다. 토막의 사이가 문양보다 좁아 그대로 두면 서로 겹친다 */
const ASIDE: readonly P[] = [[-17, 0], [17, 0], [-17, 1]]
const ASIDE_SIDE: readonly P[] = [[3, -9], [0, 12], [-5, -9]]
/** 칸의 한가운데 (책 안의 픽셀). of 는 그 쪽의 유물이다: 없으면 빈 책의 네모 칸이다 */
export function seatAt(of: Piece | undefined, seat: number, small = false): P {
  const [mid, s, i] = [BOOK.w / 2, seat < 3 ? -1 : 1, seat % 3]
  if (!of) return [mid + s * EMPTY[i]![0], EMPTY[i]![1]]
  // 니케의 쪽에서도 작은 문양은 세로로 고르게 선다: 토막의 가운데가 책등 쪽으로 쏠려 있다
  const [u, v] = small && !lying(of) ? MIDDLE[i]! : middle(of, i)
  const [dx, dy] = small ? (lying(of) ? ASIDE_SIDE : ASIDE)[i]! : [0, 0]
  return [mid + s * SLOT.x + u * SLOT.size + dx, SLOT.y + v * SLOT.size + dy]
}
/** 작은 온 문양 */
export function drawSmall(g: Pen, id: Piece, x: number, y: number, bright = 1, size = SMALL) {
  const t = TINT[id]
  drawArt(g, id, x, y, size, { color: t.line, fill: bright > 1 ? t.hot : t.fill, deep: t.deep, width: size * 0.09 })
}

/** 책의 테를 왼쪽 아래에서부터 시계 방향으로 k 만큼 따라간다 */
export function rim(g: Pen, k: number) {
  const { w, h } = BOOK
  const path: P[] = [[0, h], [0, 0], [w, 0], [w, h], [0, h]]
  let left = k * 2 * (w + h)
  g.beginPath()
  g.moveTo(...path[0]!)
  for (let i = 1; i < path.length && left > 0; i++) {
    const [a, b] = [path[i - 1]!, path[i]!]
    const long = Math.hypot(b[0] - a[0], b[1] - a[1])
    const f = Math.min(1, left / long)
    g.lineTo(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f)
    left -= long
  }
}

/** 신이 된 책의 둘레로 번지는 금빛. dots 는 책의 1픽셀이 캔버스의 몇 점인가이고, 책 밖 40픽셀 안에서 다 옅어진다 */
export function halo(g: Pen, dots: number) {
  g.save()
  g.shadowColor = g.fillStyle = '#ffc83c'
  g.beginPath()
  g.roundRect(0, 0, BOOK.w, BOOK.h, 10)
  for (const blur of [30, 30, 14]) {
    g.shadowBlur = blur * dots
    g.fill()
  }
  g.restore()
}

/** 펼친 책을 (0, 0)부터 BOOK 크기로 그린다 */
export function drawBook(g: Pen, { left, right, others, got, seats, fresh = 0, whole = 0, wink = [0, 0], call = 0, light = 0 }: Page) {
  const { w, h } = BOOK
  g.save()
  // 칸을 받는 책의 둘레는 부르는 쪽이 halo 로 먼저 깐다: 이 번짐은 화면의 배율을 따르지 않아 작은 책에서 네모나게 잘린다
  if (whole && !seats) {
    g.shadowColor = '#ffc83c'
    g.shadowBlur = 46 * whole
  }
  g.beginPath()
  g.roundRect(0, 0, w, h, 10)
  g.fillStyle = '#4a2814'
  g.fill()
  if (whole) g.fill()
  g.shadowBlur = 0
  g.strokeStyle = whole ? '#ffd76a' : '#a8702c'
  g.lineWidth = 3
  g.stroke()
  if (light > 0) {
    g.save()
    g.shadowColor = '#ffc83c'
    g.shadowBlur = 12
    g.lineWidth = 5
    g.lineJoin = g.lineCap = 'round'
    g.strokeStyle = '#ffd95e'
    rim(g, Math.min(1, light))
    g.stroke()
    g.stroke()
    g.restore()
  }
  for (const s of [-1, 1]) {
    const [mid, out] = [w / 2, w / 2 + s * (w / 2 - 9)]
    g.beginPath()
    g.moveTo(mid, 14)
    g.quadraticCurveTo(mid + s * 38, 1, out, 10)
    g.lineTo(out, h - 12)
    g.quadraticCurveTo(mid + s * 38, h - 20, mid, h - 6)
    g.closePath()
    const page = g.createLinearGradient(mid, 0, out, 0)
    page.addColorStop(0, whole ? '#ffe9a8' : '#a08a62')
    page.addColorStop(0.22, whole ? '#fff0c4' : '#dccba2')
    page.addColorStop(1, '#cdb98c')
    g.fillStyle = page
    g.fill()
    const id = s < 0 ? left : right
    if (!id) {
      g.setLineDash([5, 4])
      g.lineWidth = 2
      g.strokeStyle = '#7a6440'
      for (const [i, [cx, cy]] of (s > 0 && others ? SEATS : EMPTY).entries()) {
        const o = s > 0 ? others?.[i] : undefined
        if (o) {
          g.save()
          g.setLineDash([])
          g.globalAlpha = 0.55
          dent(g, o.id, mid + s * cx, cy, SEAT)
          g.globalAlpha = 1
          for (let n = 0; n < o.got; n++) drawShard(g, o.id, n, mid + s * cx, cy, SEAT)
          g.restore()
          continue
        }
        g.beginPath()
        g.roundRect(mid + s * cx - 16, cy - 16, 32, 32, 8)
        g.fillStyle = '#8d784f55'
        g.fill()
        g.stroke()
      }
      g.setLineDash([])
      continue
    }
    const [x, y, size] = [mid + s * SLOT.x, SLOT.y, SLOT.size]
    const mine = seats?.filter((o) => o.seat < 3 === s < 0)
    const have = mine ? mine.filter((o) => o.id === id).length : Math.max(0, Math.min(3, s < 0 ? got : got - 3))
    // 파인 자국: 짝은 아직 옅다. 금이 셋으로 갈라 두어 빈칸을 셀 수 있다
    g.globalAlpha = s < 0 || have ? 0.95 : 0.5 + 0.45 * call
    dent(g, id, x, y, size)
    g.globalAlpha = 1
    const beat = wink[s < 0 ? 0 : 1]
    if (s > 0 && call > 0) {
      // 짝을 부르는 자국은 테두리만 빛난다: 속까지 밝으면 이미 다 찬 것으로 보인다
      g.save()
      g.globalAlpha = 0.25 + 0.75 * call
      g.shadowColor = '#ff7a1c'
      g.shadowBlur = 14
      for (let i = 0; i < 2; i++) drawArt(g, id, x, y, size, { color: '#ff8a2c', fill: 'transparent', deep: 'transparent', width: 3.4, plain: true })
      g.restore()
    }
    else if (beat > 0 && have < 3) glowing(g, id, have, x, y, size, beat)
    for (const o of mine ?? []) {
      if (o.id === id) drawShard(g, id, o.seat % 3, x, y, size, whole > 0.5 ? 2 : 1)
      else drawSmall(g, o.id, ...seatAt(id, o.seat, true), whole > 0.5 ? 2 : 1)
    }
    for (let i = 0; !mine && i < have; i++) {
      const last = fresh > 0 && (s < 0 ? got <= 3 && i === got - 1 : i === got - 4)
      g.save()
      if (last || whole) {
        g.shadowColor = last ? '#fff2b0' : TINT[id].glow
        g.shadowBlur = 16 * Math.max(fresh, whole)
      }
      drawShard(g, id, i, x, y, size, last || whole > 0.5 ? 2 : 1)
      g.restore()
    }
  }
  g.restore()
}
