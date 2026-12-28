import { RISE_RULE } from '../data/fist'
import { PAIRS, type ShardGod } from '../game/shards'
import { BOOK, drawBook, halo, type Page } from './grow-book'
import type { PagesPicture } from './shard-light'
import './shard-book.css'

/**
 * 끝의 세 쪽 (#379): 판이 끝나면 토르 · 아테나 · 헤르메스의 쪽이 차례로 넘어가고, 페이지를 연 뒤에 된 신의 쪽만 금빛이다.
 * 쪽마다 그 신의 두 유물이 있다: 된 신의 것은 다 차 있고, 아닌 신의 것은 빈 자국이다. 글은 없다.
 * 책 둘레의 금빛은 책과 따로다: 쪽을 따라 접히지 않고, 금빛 쪽이 넘어온 만큼 차오르고 떠난 만큼 스러진다 (#408).
 */

export const GODS: readonly ShardGod[] = ['thor', 'athena', 'hermes']
/** 첫 쪽이 넘어가기 시작하는 때, 쪽과 쪽 사이, 한 쪽이 넘어가는 시간 (이야기 영상의 것) */
export const PAGES = { first: 0.1, each: RISE_RULE.page, leaf: 0.6 }
/** 책 둘레에 금빛이 번질 자리 (shard-book.css) */
const ROOM = 40
const NEAR = 1e-6

/** t 초에 몇 쪽째이고(0이면 아직 빈 책), 그 쪽이 얼마나 넘어왔나 */
export function pageAt(t: number): { n: number; k: number } {
  const n = Math.max(0, Math.min(GODS.length, Math.floor((t - PAGES.first + NEAR) / PAGES.each) + 1))
  const k = n ? Math.min(1, (t - PAGES.first - (n - 1) * PAGES.each) / PAGES.leaf) : 1
  return { n, k: Math.max(0, k) ** 2 * (3 - 2 * Math.max(0, k)) }
}

export class LastPages implements PagesPicture {
  readonly root = document.createElement('div')
  private readonly canvas = document.createElement('canvas')
  /** 빈 책과 세 신의 책. 넘어가는 동안에는 칠해 둔 이 넷과 금빛을 옮겨 놓기만 한다 */
  private readonly books = [0, 1, 2, 3].map(() => document.createElement('canvas'))
  /** 된 신의 책 둘레로 번지는 금빛. 책이 덮는 안쪽은 비어 있다 */
  private readonly glow = document.createElement('canvas')
  /** 책마다 금빛이 있으면 1, 없으면 0 */
  private lit = [0, 0, 0, 0]
  private t = 0
  private on = false
  private key = ''
  private dots = 0
  /** 칠한 수 */
  painted = 0

  /** to 의 끝에 놓인다. open 을 부르기 전에는 보이지 않는다 */
  constructor(to: Element) {
    this.root.className = 'last-pages'
    this.root.setAttribute('role', 'img')
    this.root.setAttribute('aria-label', '책: 세 신의 쪽')
    this.root.append(this.canvas)
    this.root.style.visibility = 'hidden'
    to.append(this.root)
  }
  get done() {
    return this.on && this.t >= PAGES.first + GODS.length * PAGES.each - NEAR
  }
  open(gods: readonly ShardGod[]) {
    Object.assign(this, { t: 0, on: true, key: '' })
    this.dots = Math.min(4, (this.root.getBoundingClientRect().width / BOOK.w || 1) * Math.min(3, devicePixelRatio))
    for (const c of [this.canvas, this.glow, ...this.books]) Object.assign(c, { width: Math.round((BOOK.w + ROOM * 2) * this.dots), height: Math.round((BOOK.h + ROOM * 2) * this.dots) })
    this.lit = [0, ...GODS.map((god) => +gods.includes(god))]
    this.books.forEach((c, i) => drawBook(this.pen(c), i ? pageOf(GODS[i - 1]!, !!this.lit[i]) : { got: 0 }))
    if (gods.length) this.gild()
    this.root.style.visibility = ''
    this.draw()
  }
  update(dt: number) {
    if (!this.on) return
    this.t += dt
    this.draw()
  }
  close() {
    this.on = false
    this.root.style.visibility = 'hidden'
  }

  /** 책의 왼쪽 위를 (0, 0)으로, 책의 1픽셀을 1로 놓은 펜 */
  private pen(c: HTMLCanvasElement) {
    const g = c.getContext('2d')!
    g.setTransform(this.dots, 0, 0, this.dots, ROOM * this.dots, ROOM * this.dots)
    return g
  }
  /** 금빛을 굽는다. 안쪽을 남겨 두면 반씩 놓은 두 쪽이 맞닿는 책등에 금빛 줄이 비친다. 책과 같은 꼴로 지워, 지운 끝이 책의 테 밑에 숨는다 */
  private gild() {
    const g = this.pen(this.glow)
    halo(g, this.dots)
    g.save()
    g.globalCompositeOperation = 'destination-out'
    g.beginPath()
    g.roundRect(0, 0, BOOK.w, BOOK.h, 10)
    g.fill()
    g.restore()
  }
  private draw() {
    const { n, k } = pageAt(this.t)
    // 다 넘어온 첫 장은 꼭 그린다: 바로 앞 장도 넷째 자리까지 적으면 1.0000일 수 있다
    const key = k < 1 ? `${n} ${k.toFixed(4)}` : `${n}`
    if (key === this.key) return
    this.key = key
    this.painted++
    const g = this.canvas.getContext('2d')!
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, this.canvas.width, this.canvas.height)
    this.pen(this.canvas)
    const { w, h } = BOOK
    const put = (c: HTMLCanvasElement) => g.drawImage(c, -ROOM, -ROOM, w + ROOM * 2, h + ROOM * 2)
    // 금빛은 자르지 않고 책 밑에 먼저 놓는다. 빈 책의 앞에는 쪽이 없다
    const light = (this.lit[n - 1] ?? 0) * (1 - k) + this.lit[n]! * k
    if (light > 0) {
      g.globalAlpha = light
      put(this.glow)
      g.globalAlpha = 1
    }
    if (k >= 1) return put(this.books[n]!)
    /** 한쪽 쪽만, 책등 쪽으로 눌러 그린다 (story/screen.ts 의 leaf) */
    const half = (i: number, side: -1 | 1, squeeze = 1) => {
      g.save()
      g.translate(w / 2, 0)
      g.scale(squeeze, 1)
      g.translate(-w / 2, 0)
      g.beginPath()
      // 책의 테가 제 네모 밖으로 나가는 만큼(두께 3의 반)은 남긴다
      g.rect(side < 0 ? -2 : w / 2, -2, w / 2 + 2, h + 4)
      g.clip()
      put(this.books[i]!)
      g.restore()
    }
    half(n - 1, -1)
    half(n, 1)
    const c = Math.cos(Math.PI * k)
    if (c > 0) half(n - 1, 1, Math.max(0.02, c))
    else half(n, -1, Math.max(0.02, -c))
  }
}

/** 그 신의 쪽. 된 신이면 두 유물이 다 차고 금빛이다 */
export function pageOf(god: ShardGod, lit: boolean): Page {
  const [left, right] = PAIRS[god]
  return { left, right, got: 0, seats: lit ? [0, 1, 2, 3, 4, 5].map((seat) => ({ id: seat < 3 ? left : right, seat })) : [], whole: lit ? 1 : 0 }
}
