import { drawEmblem, type EmblemId } from './emblem'

/**
 * 차 가는 책 (#304 1단계의 그림용): 왼쪽 쪽에 유물, 오른쪽 쪽에 그 짝. 유물은 세 조각으로 깨져 있고, 주운 조각은 책의 파인 자국에 맞아 들어간다.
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
/** 허리띠처럼 옆으로 긴 유물은 옆으로 가른다 */
const LYING: readonly EmblemId[] = ['megingjord']

/** 조각 하나의 모양을 (x, y) 둘레에 두른다 */
function shard(g: Pen, id: EmblemId, i: number, x: number, y: number, size: number) {
  const top: readonly P[] = i ? CRACKS[i - 1]! : [[-1.6, -1.6], [1.6, -1.6]]
  const low: readonly P[] = i < 2 ? CRACKS[i]! : [[-1.6, 1.6], [1.6, 1.6]]
  g.beginPath()
  ;[...top, ...[...low].reverse()].forEach(([u, v], k) => {
    const [a, b] = LYING.includes(id) ? [v, u] : [u, v]
    if (k) g.lineTo(x + a * size, y + b * size)
    else g.moveTo(x + a * size, y + b * size)
  })
  g.closePath()
}

/** 유물 조각 하나: 금빛 물건 */
export function drawShard(g: Pen, id: EmblemId, i: number, x: number, y: number, size: number, bright = 1) {
  g.save()
  shard(g, id, i, x, y, size)
  g.clip()
  drawEmblem(g, id, x, y, size, { color: '#4a2408', fill: bright > 1 ? '#ffe27a' : '#ffbf2e', width: size * 0.09 })
  g.restore()
}

export interface Page {
  left?: EmblemId
  right?: EmblemId
  /** 맞춘 조각의 수: 왼쪽 셋을 먼저, 그다음 오른쪽 셋 */
  got: number
  /** 방금 맞춘 조각이 빛나는 정도 */
  fresh?: number
  /** 다 차서 두 쪽이 함께 빛나는 정도 (0~1) */
  whole?: number
}

/** 펼친 책을 (0, 0)부터 BOOK 크기로 그린다 */
export function drawBook(g: Pen, { left, right, got, fresh = 0, whole = 0 }: Page) {
  const { w, h } = BOOK
  g.save()
  if (whole) {
    g.shadowColor = '#ffc83c'
    g.shadowBlur = 46 * whole
  }
  g.beginPath()
  g.roundRect(0, 0, w, h, 10)
  g.fillStyle = '#4a2814'
  g.fill()
  if (whole) g.fill()
  g.shadowBlur = 0
  g.strokeStyle = whole ? '#ffd76a' : '#e0a040'
  g.lineWidth = 3
  g.stroke()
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
      for (const [cx, cy] of [[28, 36], [68, 34], [48, 79]] as const) {
        g.beginPath()
        g.roundRect(mid + s * cx - 16, cy - 16, 32, 32, 8)
        g.fillStyle = '#8d784f55'
        g.fill()
        g.stroke()
      }
      g.setLineDash([])
      continue
    }
    const [x, y, size] = [mid + s * 47, 58, 39]
    const have = Math.max(0, Math.min(3, s < 0 ? got : got - 3))
    // 파인 자국: 짝은 아직 옅다
    g.globalAlpha = s < 0 || have ? 0.95 : 0.6
    drawEmblem(g, id, x, y, size, { color: '#8a7349', fill: '#a8915f', width: 3.4, plain: true })
    g.globalAlpha = 1
    for (let i = 0; i < have; i++) {
      const last = fresh > 0 && (s < 0 ? got <= 3 && i === got - 1 : i === got - 4)
      g.save()
      if (last || whole) {
        g.shadowColor = '#fff2b0'
        g.shadowBlur = 16 * Math.max(fresh, whole)
      }
      drawShard(g, id, i, x, y, size, last || whole ? 2 : 1)
      g.restore()
    }
  }
  g.restore()
}
