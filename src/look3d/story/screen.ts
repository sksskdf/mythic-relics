import { TINT, type Piece } from '../grow-art'
import { BOOK, drawBook, drawGhost, drawShard, SLOT, type Page } from '../grow-book'
import type { Hue } from '../marks'

/** 숲 위에 얹는 것: 고르는 동안의 어둠, 솟은 조각과 이름, 책으로 가는 빛, 책과 레벨과 체력. 꼴과 자리는 인트로의 화면(intro/screen.ts)을 따른다 */

/** 유물마다 땅에 켜는 빛 */
export const HUE: Record<Piece, Hue> = { mjolnir: [2.2, 1.35, 0.35], megingjord: [2.3, 0.85, 0.2], aegis: [0.16, 0.5, 2.5], sleipnir: [1.15, 0.42, 2.4], hermes: [0.75, 1.75, 0.16], nike: [1.7, 1.8, 2] }
const NAME: Record<Piece, string> = { mjolnir: '묠니르', megingjord: '메긴교르드', aegis: '아이기스', sleipnir: '슬레이프니르', hermes: '헤르메스의 신발', nike: '니케의 날개' }

export interface Rise {
  id: Piece
  i: number
  /** 화면의 자리와 세계의 자리 */
  x: number
  y: number
  mx: number
  mz: number
  /** 솟은 정도와 가라앉은 정도, 떠서 흔들리는 높이(미터) */
  k: number
  gone: number
  bob: number
}
export interface Mote {
  x: number
  y: number
  t: number
  life: number
  gain: number
  turn: number
}
export interface View {
  black: number
  dark: number
  level: number
  hp: number
  book: Page
  /** 책이 커진 정도 (0 제 크기 ~ 1 두 배 남짓) */
  zoom: number
  hero: { x: number; y: number }
  rises: Rise[]
  motes: Mote[]
  /** 책으로 날아가는 조각 */
  shard: { id: Piece; i: number; x: number; y: number; size: number; k: number } | null
  /** 조각이 꽂힌 순간의 번쩍임 */
  spark: number
  /** 책장이 넘어간 정도 */
  turn: number
  /** 어둠 속에서 밝게 남길 다른 자리와 반지름 (픽셀) */
  clear: { x: number; y: number; r: number }[]
  /** 1미터의 픽셀 */
  px: number
  /** 글을 가린다: 처음 보는 눈에게 그림만 보일 때 */
  mute?: boolean
}

const TYPE = "Pretendard, 'Malgun Gothic', sans-serif"
const unit = (w: number, h: number) => Math.max(0.8, Math.min(w / 1280, h / 720))
/** 솟은 조각의 반 크기 (미터) */
const BIG = 0.72

export interface Box {
  x: number
  y: number
  s: number
}
/** 책이 놓이는 자리: 왼쪽 아래 귀퉁이에 붙은 채 커진다 */
export function bookBox(w: number, h: number, zoom: number): Box {
  const u = unit(w, h)
  const s = u * (1 + 1.2 * zoom)
  return { x: 18 * u, y: h - 84 * u - BOOK.h * s, s }
}
/** 유물이 놓이는 자리의 가운데와 크기 */
export const slotAt = (b: Box, side: -1 | 1) => ({ x: b.x + (BOOK.w / 2 + side * SLOT.x) * b.s, y: b.y + SLOT.y * b.s, size: SLOT.size * b.s })

const beams = new Map<Piece, HTMLCanvasElement>()
/** 빛기둥 한 줄기: 가운데가 밝고 옆과 위와 발치로 부드럽게 옅어진다 */
function beam(id: Piece) {
  const old = beams.get(id)
  if (old) return old
  const [w, h] = [64, 256]
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
  const g = c.getContext('2d')!
  const image = g.createImageData(w, h)
  const rgb = [1, 3, 5].map((i) => parseInt(TINT[id].fill.slice(i, i + 2), 16))
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [u, up] = [Math.abs(x - w / 2 + 0.5) / (w / 2), 1 - y / h]
      const side = 0.7 * Math.max(0, 1 - (u / 0.72) ** 4) + 0.5 * Math.exp(-((u / 0.2) ** 2))
      const foot = Math.min(1, up / (0.1 * Math.sqrt(Math.max(0.05, 1 - u * u))))
      image.data.set([...rgb, 150 * side * (1 - up) ** 1.15 * foot * foot], (y * w + x) * 4)
    }
  g.putImageData(image, 0, 0)
  beams.set(id, c)
  return c
}
let veil: HTMLCanvasElement | null = null

export function paint(g: CanvasRenderingContext2D, w: number, h: number, v: View, half = false, first: () => void = () => {}) {
  const u = unit(w, h)
  const edge = half ? w / 4 : 0
  const round = (x: number, y: number, a: number, b: number, r: number) => {
    g.beginPath()
    g.roundRect(x, y, a, b, r)
  }
  const text = (s: string, x: number, y: number, size: number, weight: number, color: string, align: CanvasTextAlign = 'left', thick = false) => {
    if (v.mute) return
    g.font = `${weight} ${size * u}px ${TYPE}`
    g.textAlign = align
    g.textBaseline = 'middle'
    if (thick) {
      g.lineJoin = 'round'
      g.lineWidth = 6 * u
      g.strokeStyle = '#050a14'
      g.strokeText(s, x, y)
    }
    g.shadowColor = '#03070f'
    g.shadowBlur = 5 * u
    g.fillStyle = color
    g.fillText(s, x, y)
    g.fillText(s, x, y)
    g.shadowBlur = 0
  }

  // ===== 고르는 동안: 주인공과 조각의 둘레만 밝게 남는다 =====
  if (v.dark > 0) {
    veil ??= document.createElement('canvas')
    if (veil.width !== w || veil.height !== h) Object.assign(veil, { width: w, height: h })
    const c = veil.getContext('2d')!
    c.globalCompositeOperation = 'source-over'
    c.clearRect(0, 0, w, h)
    c.fillStyle = `rgba(3, 7, 20, ${0.72 * v.dark})`
    c.fillRect(0, 0, w, h)
    c.globalCompositeOperation = 'destination-out'
    const hole = (x: number, y: number, r: number, k = 1) => {
      const f = c.createRadialGradient(x, y, r * 0.5, x, y, r)
      f.addColorStop(0, `rgba(0,0,0,${k})`)
      f.addColorStop(1, 'rgba(0,0,0,0)')
      c.fillStyle = f
      c.fillRect(x - r, y - r, r * 2, r * 2)
    }
    hole(v.hero.x, v.hero.y, 1.7 * v.px)
    for (const r of v.rises) hole(r.x, r.y + 0.3 * v.px, 1.9 * v.px, r.k * (1 - r.gone))
    for (const o of v.clear) hole(o.x, o.y, o.r)
    g.drawImage(veil, 0, 0)
  }

  // ===== 솟은 조각 =====
  // 빛기둥: 곧게 서서 위로 옅어진다. 셋의 높이가 같다
  for (const r of v.rises) {
    const k = r.k * (1 - r.gone)
    const [foot, tall, wide] = [r.y + 0.72 * v.px, 3.1 * v.px * k, 0.95 * v.px]
    if (k <= 0) continue
    g.save()
    g.globalCompositeOperation = 'lighter'
    g.globalAlpha = k
    g.drawImage(beam(r.id), r.x - wide, foot - tall, wide * 2, tall)
    g.restore()
  }
  for (const r of v.rises) {
    const size = BIG * v.px * (0.4 + 0.6 * r.k)
    // 솟을 때는 땅에서 올라오고, 안 고른 것은 빛이 꺼지며 도로 가라앉는다
    const y = r.y + ((1 - r.k) * 1.1 + r.gone * 0.9 - r.bob) * v.px
    g.save()
    if (r.gone > 0 || r.k < 1) {
      // 땅 밑은 보이지 않는다
      g.beginPath()
      g.rect(0, 0, w, r.y + 0.72 * v.px)
      g.clip()
    }
    g.globalAlpha = r.k * (1 - r.gone * 0.75)
    drawGhost(g, r.id, r.x, y, size, 0.8)
    // 이미 모은 조각은 반쯤 밝다
    g.globalAlpha *= 0.42
    for (let i = 0; i < r.i; i++) drawShard(g, r.id, i, r.x, y, size)
    g.globalAlpha = r.k * (1 - r.gone * 0.75)
    if (r.gone <= 0) {
      g.shadowColor = TINT[r.id].glow
      g.shadowBlur = 0.42 * v.px
      drawShard(g, r.id, r.i, r.x, y, size, 2)
    }
    drawShard(g, r.id, r.i, r.x, y, size, r.gone > 0 ? 1 : 2)
    g.restore()
    g.globalAlpha = r.k * (1 - r.gone)
    text(NAME[r.id], r.x, r.y + 1.32 * v.px, 25, 700, TINT[r.id].hot, 'center', true)
    g.globalAlpha = 1
  }

  first()

  // ===== 책 =====
  const box = bookBox(w, h, v.zoom)
  box.x += edge
  // 몬스터에게서 나온 빛이 책의 테로 날아간다
  for (const m of v.motes) {
    if (m.t < 0) continue
    const [tx, ty] = [box.x + BOOK.w * box.s * (0.35 + m.turn * 0.5), box.y]
    const spot = (k: number) => {
      const e = k * k * (3 - 2 * k)
      return [m.x + (tx - m.x) * e + Math.sin(Math.PI * k) * m.turn * 160 * u, m.y + (ty - m.y) * e - Math.sin(Math.PI * k) * 95 * u] as const
    }
    const k = m.t / m.life
    g.lineCap = 'round'
    for (let i = 7; i >= 0; i--) {
      const [a, b] = [spot(Math.max(0, k - i * 0.028)), spot(Math.max(0, k - (i + 1) * 0.028))]
      g.globalAlpha = (1 - i / 8) * 0.85
      g.strokeStyle = i ? '#ffc83c' : '#fff3c4'
      g.shadowColor = '#ffb020'
      g.shadowBlur = 14 * u
      g.lineWidth = (11 - i) * u
      g.beginPath()
      g.moveTo(...a)
      g.lineTo(...b)
      g.stroke()
    }
    const [x, y] = spot(k)
    g.globalAlpha = 1
    g.fillStyle = '#fffbe8'
    g.beginPath()
    g.arc(x, y, 6 * u, 0, 7)
    g.fill()
    g.shadowBlur = 0
  }
  g.save()
  const jolt = v.spark > 0.6 ? Math.sin(v.spark * 60) * 3 * u * (v.spark - 0.6) : 0
  g.translate(box.x + jolt, box.y)
  g.scale(box.s, box.s)
  if (v.turn > 0) leaf(g, v.book, v.turn)
  else drawBook(g, { ...v.book, fresh: v.spark })
  g.restore()
  // 꽂힌 자리에서 빛살이 튄다
  if (v.spark > 0 && v.book.got > 0) {
    const s = slotAt(box, v.book.got > 3 ? 1 : -1)
    const k = 1 - v.spark
    g.save()
    g.globalAlpha = v.spark ** 1.5
    g.strokeStyle = '#fff6d0'
    g.shadowColor = '#ffc83c'
    g.shadowBlur = 12 * u
    g.lineCap = 'round'
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.2
      const [r0, r1] = [s.size * (0.95 + k * 0.7), s.size * (1.25 + k * 0.9 + (i % 2) * 0.22)]
      g.lineWidth = (5 - 3 * k) * u
      g.beginPath()
      g.moveTo(s.x + Math.cos(a) * r0, s.y + Math.sin(a) * r0)
      g.lineTo(s.x + Math.cos(a) * r1, s.y + Math.sin(a) * r1)
      g.stroke()
    }
    g.restore()
  }
  if (v.shard) {
    const { id, i, x, y, size } = v.shard
    g.save()
    g.shadowColor = TINT[id].glow
    g.shadowBlur = 26 * u
    drawShard(g, id, i, x, y, size, 2)
    drawShard(g, id, i, x, y, size, 2)
    g.restore()
  }

  // ===== 레벨과 체력 =====
  const [x, y, a, b] = [16 * u + edge, h - 40 * u, 300 * u, 16 * u]
  text(`레벨 ${v.level}`, x, y - 18 * u, 17, 600, '#eef3fa')
  text(`${Math.round(v.hp * 120)} / 120`, x + a, y - 18 * u, 17, 600, '#eef3fa', 'right')
  round(x - 1.5 * u, y - 1.5 * u, a + 3 * u, b + 3 * u, (b + 3 * u) / 2)
  g.fillStyle = '#7f93ad'
  g.fill()
  round(x, y, a, b, b / 2)
  g.fillStyle = '#060b16'
  g.fill()
  g.save()
  round(x, y, a, b, b / 2)
  g.clip()
  g.fillStyle = '#f1f5fb'
  g.fillRect(x, y, a * v.hp, b)
  g.restore()

  if (v.black > 0) {
    g.globalAlpha = v.black
    g.fillStyle = '#000'
    g.fillRect(0, 0, w, h)
    g.globalAlpha = 1
  }
}

/** 책장이 넘어가 빈 쪽이 나온다 (k 0~1) */
function leaf(g: CanvasRenderingContext2D, old: Page, k: number) {
  const { w, h } = BOOK
  const blank: Page = { got: 0 }
  const half = (page: Page, side: -1 | 1, squeeze = 1) => {
    g.save()
    g.translate(w / 2, 0)
    g.scale(squeeze, 1)
    g.translate(-w / 2, 0)
    g.beginPath()
    g.rect(side < 0 ? -30 : w / 2, -30, w / 2 + 30, h + 60)
    g.clip()
    drawBook(g, page)
    g.restore()
  }
  if (k >= 1) return drawBook(g, blank)
  half(old, -1)
  half(blank, 1)
  const c = Math.cos(Math.PI * k)
  if (c > 0) half(old, 1, Math.max(0.02, c))
  else half(blank, -1, Math.max(0.02, -c))
}
