import { drawEmblem, EMBLEM_COLOR } from './emblem'

/**
 * 책에 꽂히는 유물의 그림 (#304). 문양(emblem.ts)을 그대로 쓰되, 메긴교르드만 감긴 띠와 큰 고리쇠로 여기서 그린다:
 * 띠의 한 토막은 책에서 연필이나 건전지로 보였다.
 */

export type Piece = 'mjolnir' | 'megingjord' | 'aegis' | 'sleipnir' | 'hermes' | 'nike'
type Pen = CanvasRenderingContext2D
export interface Ink {
  color: string
  fill: string
  /** 어두운 안쪽 (띠의 뒤) */
  deep?: string
  width: number
  plain?: boolean
}

/** 유물마다의 빛깔: 바탕, 달아올랐을 때, 줄, 어두운 안쪽, 둘레의 빛 */
export const TINT: Record<Piece, { fill: string; hot: string; line: string; deep: string; glow: string }> = {
  mjolnir: { fill: '#ffbf2e', hot: '#ffe58a', line: '#4a2408', deep: '#a8660f', glow: EMBLEM_COLOR.mjolnir },
  megingjord: { fill: '#f0823a', hot: '#ffc08a', line: '#4a1c06', deep: '#8a3c10', glow: '#ff9433' },
  aegis: { fill: '#6ea2ff', hot: '#bcd6ff', line: '#0c2050', deep: '#2b51a4', glow: EMBLEM_COLOR.aegis },
  sleipnir: { fill: '#b98cff', hot: '#e6d8ff', line: '#28104c', deep: '#6c46a8', glow: EMBLEM_COLOR.sleipnir },
  hermes: { fill: '#a6dc4a', hot: '#e2ffa8', line: '#1f3a08', deep: '#5c8a1c', glow: EMBLEM_COLOR.hermes },
  nike: { fill: '#eaeff8', hot: '#ffffff', line: '#1e2838', deep: '#8593ab', glow: EMBLEM_COLOR.nike },
}

export function drawArt(g: Pen, id: Piece, x: number, y: number, size: number, ink: Ink) {
  if (id !== 'megingjord') return drawEmblem(g, id, x, y, size, ink)
  g.save()
  g.translate(x, y)
  g.scale(size, size)
  g.lineWidth = ink.width / size
  g.lineJoin = g.lineCap = 'round'
  g.strokeStyle = ink.color
  g.fillStyle = ink.fill
  belt(g, ink)
  g.restore()
}

/** 허리에 두른 모양으로 감긴 넓은 띠. 위에서 조금 내려다봐 뒤쪽의 안이 보이고, 앞 한가운데에 큰 고리쇠, 그 밑으로 구멍 난 끝이 늘어진다 */
function belt(g: Pen, { deep, fill, color, plain }: Ink) {
  const [rx, ry, top, tall] = [1.04, 0.36, -0.42, 0.52]
  const paint = (f: string) => {
    g.fillStyle = f
    g.fill()
    g.stroke()
  }
  // 뒤쪽의 안면
  g.beginPath()
  g.ellipse(0, top, rx, ry, 0, Math.PI, Math.PI * 2)
  g.ellipse(0, top + tall * 0.8, rx * 0.97, ry, 0, Math.PI * 2, Math.PI, true)
  g.closePath()
  paint(deep ?? fill)
  // 늘어진 끝: 고리쇠 밑에서 오른쪽으로 비스듬히
  g.beginPath()
  g.moveTo(0.02, 0.3)
  g.lineTo(0.5, 0.24)
  g.lineTo(0.74, 0.96)
  g.lineTo(0.62, 1.18)
  g.lineTo(0.36, 1.06)
  g.closePath()
  paint(fill)
  if (!plain)
    for (const [u, v] of [[0.44, 0.66], [0.53, 0.92]] as const) {
      g.beginPath()
      g.arc(u, v, 0.055, 0, 7)
      g.fillStyle = color
      g.fill()
    }
  // 앞쪽 띠
  g.beginPath()
  g.ellipse(0, top, rx, ry, 0, Math.PI, 0, true)
  g.ellipse(0, top + tall, rx * 0.97, ry, 0, 0, Math.PI)
  g.closePath()
  paint(fill)
  if (!plain) {
    // 띠를 따라 도는 바느질 두 줄
    g.save()
    g.lineWidth *= 0.5
    g.setLineDash([0.09, 0.09])
    for (const d of [0.1, tall - 0.1]) {
      g.beginPath()
      g.ellipse(0, top + d, rx * 0.96, ry, 0, Math.PI * 0.98, Math.PI * 0.02, true)
      g.stroke()
    }
    g.restore()
  }
  // 고리쇠: 네모난 테와 가운데의 침
  const [w, h, cy] = [0.4, 0.42, top + ry + tall / 2 - 0.02]
  g.beginPath()
  g.roundRect(-w, cy - h, w * 2, h * 2, 0.14)
  g.roundRect(-w + 0.17, cy - h + 0.17, w * 2 - 0.34, h * 2 - 0.34, 0.05)
  g.fillStyle = fill
  g.fill('evenodd')
  g.stroke()
  g.beginPath()
  g.roundRect(-w + 0.1, cy - 0.075, w * 1.75, 0.15, 0.07)
  paint(fill)
}
