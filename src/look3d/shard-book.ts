import type { Cue } from '../audio/audio'
import type { FistEvent, GrowEvent, GrowView } from '../game/fist-cue'
import { PARTS, SEATS, SHARD_IDS, type ShardId } from '../game/shards'
import { TINT, drawArt } from './grow-art'
import { BOOK, drawBook, drawShard, drawSmall, glowing, halo, middle, rim, seatAt, SLOT, SMALL } from './grow-book'
import { beat, EMBLEM, flat, HELD } from './shard-ground'
import type { BookPicture, Framing } from './shard-light'
import './shard-book.css'

/**
 * 여섯 칸 책 (#379): 주운 조각이 날아와 꽂히고, 유물이 터질 때 그 그림이 빛난다. 옛 책 메뉴(book-menu.ts)의 자리에 선다.
 * 무엇이 어디에 앉는지는 GrowView 의 seats 와 사건의 번호를 그대로 쓴다. 여기서 셈하지 않는다.
 *
 * 책은 바뀐 때에만 칠한다. 깜빡임 · 커지기 · 날아가기 · 번쩍임은 칠해 둔 판의 짙기와 자리만 옮긴다. 캔버스는 붙여 둔 채로 고쳐 그린다: 떼었다 붙이면 느린 기기에서 숲까지 멎는다.
 */

type Pen = CanvasRenderingContext2D
type Seat = Pick<GrowView['seats'][number], 'id' | 'part' | 'seat'>
type Heard = GrowEvent | Extract<FistEvent, { type: 'fistBurst' }> | { type: 'swing' }

/** 책 둘레에 빛이 번질 자리 (shard-book.css 의 40) */
const ROOM = 40
/** 커진 책: 제 크기에 더하는 몫. 짧은 변이 short 아래인 화면과, 가로도 세로도 small 에 못 미치는 창에서는 덜 커진다 */
const GROW = { wide: 1.2, slim: 0.6, short: 500, small: [1000, 800] } as const
const most = () => (Math.min(innerWidth, innerHeight) < GROW.short || (innerWidth < GROW.small[0] && innerHeight < GROW.small[1]) ? GROW.slim : GROW.wide)
/** 커지는 시간, 꽂힌 뒤 커진 채 머무는 시간, 돌아오는 시간. 꽂히고 나가는 첫 주먹에 유물이 차례로 켜지는 것이 커진 책에서 보인다 */
const ZOOM = { up: 0.3, stay: 1, down: 0.3 }
/** 터진 유물이 밝은 시간. 끝의 fade 동안 옅어진다 */
export const LIT = { t: 0.2, fade: 0.08 }
/** 꽂힐 때의 빛살, 책이 찰 때의 번쩍임. 번쩍이는 동안 조각이 새 자리로 모인다 */
const SPARK = 0.55
const RITE = 0.3
/** 막 꽂힌 토막이 하얗게 달아 있다가 식는 시간 */
const COOL = 0.6
/** 테두리로 가는 빛: 하나가 쓰러질 때마다 each 개까지 gap 초 사이로 잇달아 난다. 가는 시간, 꼬리(그 시간의 몫)와 그것을 나눈 수, 한꺼번에 있는 수. 떠날 때는 제 크기의 small 배고 grow 초에 걸쳐 다 자란다 */
const MOTE = { each: 6, gap: 0.075, life: 0.55, tail: 0.22, bits: 2, most: 24, high: 0.7, small: 0.3, grow: 0.1 }
/** 빛의 굵기와 꼬리 토막 하나의 길이: 누르고 늘이기 앞의 제 크기 (화면의 점. 번짐은 뺀 것이다). shard-book.css 가 --bead 와 --tail 로 받는다 */
export const BEAD = { wide: 9, long: 100 }
/** 꼬리의 토막이 이음매에서 겹치는 길이 (화면의 점). 맞대기만 하면 끝마다 반씩만 칠해져 실금이 보인다 */
const LAP = 0.3
/** 화면을 흔드는 세기: 꽂힐 때, 신이 될 때 */
const QUAKE = { set: 0.35, god: 0.9 }
/** 날아가는 조각과 빛살을 그려 두는 판의 반 (화면의 점. shard-book.css 의 160) */
const CARD = 80

const clamp = (k: number) => Math.max(0, Math.min(1, k))
const smooth = (k: number) => clamp(k) ** 2 * (3 - 2 * clamp(k))
const lerp = (a: number, b: number, k: number) => a + (b - a) * k

/** 자리에서 읽은 두 쪽의 유물. 왼쪽은 0번에 앉은 것이다: 첫 유물, 신이 된 뒤에는 그 신의 유물 */
export interface Sides {
  left: ShardId | undefined
  right: ShardId | undefined
}
export const sidesOf = ({ seats, mate }: Pick<GrowView, 'seats' | 'mate'>): Sides => ({ left: seats.find((s) => s.seat === 0)?.id, right: mate ?? undefined })
const ofSeat = (sides: Sides, seat: number) => (seat < PARTS ? sides.left : sides.right)
/** 다섯이 앉고 남은 한 칸 */
export const lastSeat = (seats: readonly { seat: number }[]) => [0, 1, 2, 3, 4, 5].find((n) => !seats.some((s) => s.seat === n))!

/**
 * 지금 깜빡이는 칸들. 셋이 솟아 있으면 그 유물의 큰 자국에서 그 토막의 칸, 다섯이 찼으면 남은 한 칸이다.
 * 제 자국이 없거나 그 쪽이 다 차서 다른 데 앉을 유물은 깜빡이지 않는다
 */
export function winks(view: Pick<GrowView, 'phase' | 'spots' | 'seats' | 'mate'>): number[] {
  const { phase, spots, seats } = view
  if (seats.length === SEATS - 1) return [lastSeat(seats)]
  if (phase !== 'rise' && phase !== 'up') return []
  const { left, right } = sidesOf(view)
  return spots.flatMap(({ id, part }) => {
    const seat = id === left ? part : id === right ? PARTS + part : -1
    return seat < 0 || seats.some((s) => s.seat === seat) ? [] : [seat]
  })
}
/** 첫 유물이 셋이고 짝이 아직 없다: 짝의 자국이 또렷하게 켜져 있다 (8번 그림) */
export function calls({ seats, mate }: Pick<GrowView, 'seats' | 'mate'>): boolean {
  const left = seats.find((s) => s.seat === 0)?.id
  return !!mate && seats.length < SEATS && seats.filter((s) => s.seat < PARTS && s.id === left).length === PARTS && !seats.some((s) => s.id === mate)
}

interface Flight {
  id: ShardId
  part: number
  seat: number
  x: number
  y: number
  t: number
  long: number
}
interface Mote {
  x: number
  y: number
  t: number
  gain: number
  turn: number
}

export class ShardBook implements BookPicture {
  readonly root = document.createElement('div')
  readonly sounds: [cue: Cue, rate: number][] = []
  /** 이번 장에 화면을 흔들 세기 */
  quake = 0
  /** 책을 칠한 수 */
  painted = 0

  // 만든 차례로 쌓인다. 테두리로 가는 빛은 책의 뒤로 지나간다: 앞에 두면 유물과 빈칸을 가린다.
  // 빛마다 머리 다음이 제 꼬리다: 꼬리의 밝은 끝이 머리의 번짐을 덮어야 둘이 갈라져 보이지 않는다
  private readonly tails: HTMLElement[] = []
  private readonly motes = Array.from({ length: MOTE.most }, () => {
    const head = this.part(this.root, 'i', 'mote')
    for (let n = 0; n < MOTE.bits; n++) this.tails.push(this.part(this.root, 'i', n ? 'tail far' : 'tail'))
    return head
  })
  private readonly pages = this.part(this.root, 'div', 'pages')
  private readonly base = this.part(this.pages, 'canvas', 'base') as HTMLCanvasElement
  private readonly wink = this.part(this.pages, 'canvas', 'wink') as HTMLCanvasElement
  private readonly flash = this.part(this.pages, 'div', 'flash')
  private readonly spark = this.part(this.root, 'canvas', 'spark') as HTMLCanvasElement
  private readonly hot = this.part(this.root, 'canvas', 'hot') as HTMLCanvasElement
  private readonly fly = this.part(this.root, 'canvas', 'fly') as HTMLCanvasElement
  /** 테두리와 켜진 그림을 뺀 책 */
  private readonly still = document.createElement('canvas')
  private readonly glows = new Map<string, HTMLCanvasElement>()

  private view: GrowView | null = null
  /**
   * 사건으로 받은 데까지의 테두리의 몫 (#386). 사건은 주먹이 닿아 보일 때 오니 규칙의 rim 보다 늦다.
   * null 이면 다음 걸음에 규칙의 것으로 맞춘다
   */
  private told: number | null = null
  /** 다 차서 아직 안 꽂았나. 꽂힌 뒤에도 받은 몫이 다시 1이 되니 몫으로는 못 가른다. null 이면 다음 걸음에 규칙의 것으로 정한다 */
  private brim: boolean | null = null
  private lit = new Map<ShardId, number>()
  private flight: Flight | null = null
  private lights: Mote[] = []
  private turn = 0
  /** 커진 뒤 흐른 시간. 날아오는 동안에는 줄기 시작하지 않는다 */
  private grown: { t: number; until: number } | null = null
  /** 꽂힌 자리의 빛살 */
  private burst: { seat: number; t: number } | null = null
  /** 막 꽂혀 식어 가는 토막 */
  private cooling: (Seat & { t: number }) | null = null
  /** 책이 찬 뒤 흐른 시간과, 신이 됐으면 옮겨 앉기 앞의 자리 */
  private rite: { t: number; from: { seats: Seat[]; sides: Sides } | null } | null = null
  private keys = { still: '', base: '', wink: '', fly: '', hot: '' }
  private wrote = new Map<HTMLElement, string>()
  /** 화면에서 책이 선 데: 왼쪽, 아래쪽, 책의 1픽셀이 화면의 몇 점인가 */
  private box = { x: 18, y: 636, s: 1 }
  private dots = 0
  private dry = false

  /** before 의 앞에 놓인다. show 를 부르기 전에는 보이지 않는다 */
  constructor(before: Element) {
    this.root.className = 'shard-book'
    this.root.style.cssText = `--bead:${BEAD.wide}px;--tail:${BEAD.long}px`
    this.root.setAttribute('role', 'img')
    this.root.setAttribute('aria-label', '책: 유물 조각 여섯 칸')
    before.before(this.root)
    this.show(0)
  }
  private part(to: HTMLElement, tag: string, name: string) {
    const e = document.createElement(tag)
    e.className = name
    to.append(e)
    return e
  }
  private last = -1
  show(k: number) {
    const now = Math.round(k * 100) / 100
    if (now === this.last) return
    this.last = now
    // 보이는 동안에는 visibility 를 적지 않는다: 적으면 고르는 창이 hud 를 감춰도 책만 비친다
    Object.assign(this.root.style, { opacity: `${now}`, visibility: now ? '' : 'hidden', transform: now < 1 ? `translateY(${((1 - now) * 14).toFixed(1)}px)` : '' })
  }

  // ===== 한 걸음 =====
  update(shown: readonly { type: string }[], view: GrowView, dt: number) {
    const was = this.view
    this.quake = 0
    this.later(dt)
    // 같은 물건을 고쳐 가며 주니 값을 베낀다
    this.view = { ...view, seats: view.seats.map((s) => ({ ...s })), spots: view.spots.map((s) => ({ ...s })) }
    this.told ??= view.rim
    this.brim ??= view.rim >= 1
    // 한 걸음에 쓰러진 것들이 남은 자리를 나눠 갖는다: 날던 빛을 걷으면 허공에서 사라진다
    const fell = shown.filter((e) => e.type === 'rimGain').length
    const each = Math.max(1, Math.min(MOTE.each, Math.floor((MOTE.most - this.lights.length) / fell)))
    for (const e of shown as readonly Heard[]) {
      if (e.type === 'fistBurst') {
        if (!e.ghost) this.lit.set(e.relic, LIT.t)
      } else if (e.type === 'swing') {
        for (const id of ['megingjord', 'nike'] as const) if (view.seats.some((s) => s.id === id)) this.lit.set(id, LIT.t)
      } else if (e.type === 'rimGain') {
        const gain = Math.max(0, e.rim - this.told) / each
        for (let i = 0; i < each; i++) this.lights.push({ x: e.x, y: e.y, t: -i * MOTE.gap, gain, turn: ((this.turn++ * 0.618) % 1) - 0.5 })
        // 그래도 넘치면 먼저 난 것부터 걷는다. 걷은 것은 닿은 것으로 친다
        this.lights = this.lights.slice(-MOTE.most)
        // 유물에 쓰러진 놈의 빛이, 앞서 주먹에 쓰러진 놈의 빛보다 먼저 오기도 한다: 늦게 온 작은 몫에 뒤로 가지 않는다
        this.told = Math.max(this.told, e.rim)
      } else if (e.type === 'rimFull') {
        // 고르는 동안 다음 떼를 다 잡아 두었으면 빛 없이 찬다
        this.told = 1
        this.brim = true
        this.sounds.push(['levelUp', 1])
      } else if (e.type === 'shardTake') {
        this.flight = { id: e.id, part: e.part, seat: e.seat, x: e.x, y: e.y, t: 0, long: e.fly }
        this.grown = { t: 0, until: Infinity }
      } else if (e.type === 'shardSet') {
        this.flight = null
        this.lights = []
        this.told = view.rim
        this.brim = false
        this.burst = { seat: e.seat, t: 0 }
        this.cooling = { id: e.id, part: e.part, seat: e.seat, t: 0 }
        this.grown ??= { t: ZOOM.up, until: 0 }
        this.grown.until = this.grown.t + ZOOM.stay
        this.sounds.push(['unlock', 1])
        this.quake = Math.max(this.quake, QUAKE.set)
      } else if (e.type === 'bookGod') {
        const set = (shown as readonly Heard[]).find((o) => o.type === 'shardSet')
        const seats = [...(was?.seats ?? []), ...(set?.type === 'shardSet' && (was?.seats.length ?? 0) < SEATS ? [{ id: set.id, part: set.part, seat: set.seat }] : [])]
        this.rite = { t: 0, from: e.god && was ? { seats, sides: sidesOf(was) } : null }
        if (e.god) {
          this.quake = QUAKE.god
          // 이 장부터 조각들이 새 자리로 옮겨 간다: 막 꽂힌 자리에 단 것이 남으면 빈 데가 빛난다
          this.cooling = null
          // 이제 볼 책은 등에서 펼쳐지는 것이다: 방금 꽂히며(shardSet) 정한 1초를 머물지 않고 곧바로 작아진다
          if (this.grown) this.grown.until = this.grown.t
        }
      }
    }
  }
  /** 이어 가는 것들을 dt 만큼 흘린다 */
  private later(dt: number) {
    for (const [id, t] of this.lit) t - dt > 1e-9 ? this.lit.set(id, t - dt) : this.lit.delete(id)
    for (const m of this.lights) m.t += dt
    this.lights = this.lights.filter((m) => m.t < MOTE.life - 1e-9)
    if (this.grown && (this.grown.t += dt) > this.grown.until + ZOOM.down) this.grown = null
    // 꽂히는 사건이 오지 않으면(쓰러짐) 책도 돌아온다
    if (this.flight && (this.flight.t += dt) > this.flight.long + 0.2) {
      this.flight = null
      if (this.grown) this.grown.until = this.grown.t
    }
    if (this.burst && (this.burst.t += dt) >= SPARK) this.burst = null
    if (this.cooling && (this.cooling.t += dt) >= COOL - 1e-9) this.cooling = null
    if (this.rite && (this.rite.t += dt) >= RITE) this.rite = null
  }

  // ===== 그리기 =====
  draw(eye: Framing) {
    const { view } = this
    if (!view) return
    if (this.lights.length || this.flight || this.dry || !this.dots) this.measure()
    this.paint(view)
    const big = this.zoom
    this.write(this.pages, `transform:scale(${big.toFixed(4)})`)
    this.write(this.wink, `opacity:${this.keys.wink ? (this.dry ? 1 : beat(view.t)).toFixed(2) : 0}`)
    this.write(this.flash, `opacity:${(this.dry ? 0.9 : this.white).toFixed(2)}`)
    this.rays()
    this.cool()
    this.shard(eye)
    this.streaks(eye, view)
  }
  /** 테두리로 가는 빛. 꼬리는 지나온 길을 토막으로 이어 휜다: 토막마다 곧고, 이음매는 머리가 지나간 자리에 있다 */
  private streaks(eye: Framing, view: GrowView) {
    const at = this.screen(eye)
    this.motes.forEach((head, i) => {
      const tail = this.tails.slice(i * MOTE.bits, (i + 1) * MOTE.bits)
      const m = this.lights[i]
      if (!m || m.t < 0) {
        for (const e of [head, ...tail]) this.write(e, `opacity:${this.dry ? 1 : 0}`)
        return
      }
      const from = at(m.x, m.y, MOTE.high)
      const [ex, ey] = edge(this.told ?? view.rim)
      const to = this.spot(ex, ey)
      const spot = (k: number) => {
        const [e, arch] = [smooth(k), Math.sin(Math.PI * clamp(k))]
        return [lerp(from.x, to.x, e) + arch * m.turn * 120, lerp(from.y, to.y, e) - arch * 70] as const
      }
      const fat = lerp(MOTE.small, 1, clamp(m.t / MOTE.grow))
      // 갓 떠난 빛의 꼬리는 떠난 자리까지다. 그만큼을 토막이 나눠 가지니 그때도 끝이 가늘다
      const gone = m.t / MOTE.life
      const way = Array.from({ length: MOTE.bits + 1 }, (_, n) => spot(gone - (Math.min(MOTE.tail, gone) * n) / MOTE.bits))
      for (const [n, e] of [head, ...tail].entries()) {
        // 머리는 첫 토막이 보는 쪽을 본다
        const [[x, y], [px, py]] = [way[Math.max(0, n - 1)]!, way[Math.max(1, n)]!]
        const size = n ? `${((Math.hypot(x - px, y - py) + (n < MOTE.bits ? LAP : 0)) / BEAD.long).toFixed(4)},${fat.toFixed(3)}` : fat.toFixed(3)
        this.write(e, `opacity:1;transform:translate(${(x - this.box.x).toFixed(1)}px,${(y - this.top).toFixed(1)}px) rotate(${Math.atan2(y - py, x - px).toFixed(3)}rad) scale(${size})`)
      }
    })
  }
  private write(e: HTMLElement, css: string) {
    if (this.wrote.get(e) === css) return
    this.wrote.set(e, css)
    e.style.cssText = css
  }
  /** 책이 차서 온 책이 하얗게 번쩍이는 짙기 */
  private get white() {
    return this.rite ? 0.9 * (1 - this.rite.t / RITE) ** 1.2 : 0
  }
  private get zoom() {
    const g = this.grown
    if (!g) return 1
    return 1 + most() * smooth(g.t / ZOOM.up) * (1 - smooth((g.t - g.until) / ZOOM.down))
  }
  /** 책의 제 크기에서 위쪽 끝의 화면 자리 */
  private get top() {
    return this.box.y - BOOK.h * this.box.s
  }
  private measure() {
    const r = this.root.getBoundingClientRect()
    this.box = { x: r.left, y: r.bottom, s: r.width / BOOK.w || 1 }
    const dots = Math.min(3.2, this.box.s * (1 + most()) * Math.min(3, devicePixelRatio))
    if (Math.abs(dots - this.dots) < 0.01) return
    this.dots = dots
    this.glows.clear()
    this.keys = { still: '', base: '', wink: '', fly: '', hot: '' }
    for (const c of [this.base, this.wink, this.still]) Object.assign(c, { width: Math.round((BOOK.w + ROOM * 2) * dots), height: Math.round((BOOK.h + ROOM * 2) * dots) })
    for (const c of [this.fly, this.hot, this.spark]) c.width = c.height = Math.round(CARD * 2 * Math.min(2, devicePixelRatio))
    this.bakeRays()
  }
  /** 화면의 크기가 바뀌면 부른다 */
  resize() {
    this.dots = 0
  }
  /** 책 안의 자리가 화면의 어디인가. 왼쪽 아래가 붙어 있다 */
  private spot(x: number, y: number) {
    const s = this.box.s * this.zoom
    return { x: this.box.x + x * s, y: this.box.y - (BOOK.h - y) * s }
  }
  private screen(eye: Framing) {
    const [meter, mid] = [innerWidth / 2 / eye.half.x, flat({ x: eye.cx, y: 0, z: eye.cz })]
    return (x: number, y: number, high: number) => {
      const p = flat({ ...eye.at(x, y), y: high })
      return { x: innerWidth / 2 + (p.u - mid.u) * meter, y: innerHeight / 2 - (p.v - mid.v) * meter, meter }
    }
  }
  slot(seat: number) {
    this.measure()
    return this.place(seat)
  }
  private place(seat: number) {
    const { seats, sides } = this.now()
    const of = ofSeat(sides, seat)
    const held = seats.find((s) => s.seat === seat) ?? (this.flight?.seat === seat ? this.flight : undefined)
    const small = !!held && held.id !== of
    return { ...this.spot(...seatAt(of, seat, small)), size: (of && !small ? SLOT.size : SMALL) * this.box.s * this.zoom, small }
  }
  private now(): { seats: readonly Seat[]; sides: Sides } {
    const view = this.view
    return view ? { seats: view.seats, sides: sidesOf(view) } : { seats: [], sides: { left: undefined, right: undefined } }
  }

  /** 바뀐 것이 있을 때만 칠한다 */
  private paint(view: GrowView) {
    const { seats, sides } = this.now()
    const moving = this.rite?.from ? this.rite : null
    const still = `${seats.map((s) => `${s.id}${s.part}${s.seat}`)}|${sides.right}|${view.god}|${!!moving}`
    if (still !== this.keys.still) {
      this.keys.still = still
      this.keys.base = ''
      const g = this.clean(this.still)
      if (view.god) halo(g, this.dots)
      drawBook(g, { ...sides, got: 0, seats: moving ? [] : seats, whole: view.god ? 1 : 0 })
    }
    const lit = [...(this.dry ? SHARD_IDS.map((id) => [id, LIT.t] as const) : this.lit)].map(([id, t]) => [id, Math.ceil(clamp(t / LIT.fade) * 5) / 5] as const)
    const told = this.told ?? view.rim
    // 솟아서 꽂힐 때까지는 가던 빛이 닿기 앞이라도 다 차 있다. 꽂힌 뒤에도 남은 둘이 0.34초 더 가라앉는데, 그때 간 빛은 닿아야 찬다
    const full = view.phase === 'rise' || view.phase === 'up' || (view.phase === 'sink' && this.brim)
    const rimmed = full ? told : Math.max(0, told - this.lights.reduce((n, m) => n + m.gain, 0))
    // 짝이 솟아 그 자국이 깜빡이는 동안에는 깜빡이는 것만 그린다
    const call = calls(view) && !winks(view).some((n) => n >= PARTS)
    const base = `${rimmed.toFixed(3)}|${call}|${lit}|${moving ? moving.t.toFixed(3) : ''}`
    if (base !== this.keys.base) {
      this.keys.base = base
      this.painted++
      const g = this.clean(this.base)
      g.drawImage(this.still, -ROOM, -ROOM, BOOK.w + ROOM * 2, BOOK.h + ROOM * 2)
      if (rimmed > 0) this.gild(g, Math.min(1, rimmed))
      if (call && sides.right) this.glow(g, 'call', sides.right, 0, ...home(4), 0.85)
      if (moving) this.gather(g, moving.t / RITE, moving.from!, { seats, sides })
      else for (const [id, k] of lit) this.bright(g, id, seats, sides, k)
    }
    const holes = this.dry ? [0, 1, 2, 3, 4, 5] : winks(view)
    const wink = holes.map((n) => `${n}${ofSeat(sides, n)}`).join()
    if (wink !== this.keys.wink) {
      this.keys.wink = wink
      this.painted++
      const g = this.clean(this.wink)
      for (const n of holes) this.glow(g, 'wink', ofSeat(sides, n) ?? 'mjolnir', n % PARTS, ...home(n), 1)
    }
  }
  private clean(c: HTMLCanvasElement) {
    const g = c.getContext('2d')!
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, c.width, c.height)
    g.setTransform(this.dots, 0, 0, this.dots, ROOM * this.dots, ROOM * this.dots)
    return g
  }
  /** 테두리를 k 만큼 금빛으로. 번짐은 옅은 줄을 겹쳐 낸다 */
  private gild(g: Pen, k: number) {
    g.save()
    g.lineJoin = g.lineCap = 'round'
    for (const [wide, alpha, color] of [[19, 0.08, '#ffc83c'], [15, 0.12, '#ffc83c'], [11, 0.2, '#ffc83c'], [8, 0.35, '#ffc83c'], [5, 1, '#ffd95e']] as const) {
      Object.assign(g, { lineWidth: wide, globalAlpha: alpha, strokeStyle: color })
      rim(g, k)
      g.stroke()
    }
    g.restore()
  }
  /** 그 유물의 그림이 모두 켜진다. 번진 빛을 다 깔고 그 위에 달아오른 것을 얹는다: 섞으면 옆 토막의 빛이 이 토막을 덮는다 */
  private bright(g: Pen, id: ShardId, seats: readonly Seat[], sides: Sides, k: number) {
    const mine = seats.filter((s) => s.id === id).map((s) => ({ seat: s.seat, of: ofSeat(sides, s.seat) }))
    for (const { seat, of } of mine)
      if (id === of) this.glow(g, 'lit', id, seat % PARTS, ...home(seat), k)
      else this.glow(g, 'small', id, 0, ...seatAt(of, seat, true), k)
    g.save()
    g.globalAlpha = k
    for (const { seat, of } of mine)
      if (id === of) drawShard(g, id, seat % PARTS, ...home(seat), SLOT.size, 2)
      else drawSmall(g, id, ...seatAt(of, seat, true), 2)
    g.restore()
  }
  /** 신이 되는 순간: 조각들이 새 자리로 옮겨 간다. 번쩍임에 묻힌 가운데에서 작은 문양과 큰 토막이 갈린다 */
  private gather(g: Pen, k: number, from: { seats: readonly Seat[]; sides: Sides }, to: { seats: readonly Seat[]; sides: Sides }) {
    const e = smooth(k)
    const at = (s: Seat, { sides }: { sides: Sides }) => {
      const big = ofSeat(sides, s.seat) === s.id
      return { big, at: seatAt(ofSeat(sides, s.seat), s.seat, !big), size: big ? SLOT.size : SMALL }
    }
    for (const s of to.seats) {
      const old = from.seats.find((o) => o.id === s.id && o.part === s.part) ?? s
      const [a, b] = [at(old, from), at(s, to)]
      const [x, y, size] = [lerp(a.at[0], b.at[0], e), lerp(a.at[1], b.at[1], e), lerp(a.size, b.size, e)]
      if (e < 0.5 ? a.big : b.big) {
        const [u, v] = middle(s.id, s.part)
        drawShard(g, s.id, s.part, x - u * size, y - v * size, size, 2)
      } else drawSmall(g, s.id, x, y, 2, size)
    }
  }
  /** 번진 빛을 (x, y) 둘레에 놓는다. 처음 부를 때 한 번만 굽는다 */
  private glow(g: Pen, kind: 'wink' | 'lit' | 'small' | 'call', id: ShardId, i: number, x: number, y: number, k: number) {
    const [size, half] = kind === 'small' ? [SMALL, SMALL * 1.3 + 16] : [SLOT.size, SLOT.size * 1.3 + 16]
    const key = `${kind}${id}${i}`
    let c = this.glows.get(key)
    if (!c) {
      const s = this.dots * 0.75
      c = document.createElement('canvas')
      c.width = c.height = Math.round(half * 2 * s)
      const p = c.getContext('2d')!
      p.scale(s, s)
      if (kind === 'wink') glowing(p, id, i, half, half, size, 1)
      else {
        p.shadowColor = kind === 'call' ? TINT[id].glow : TINT[id].fill
        p.shadowBlur = (kind === 'call' ? 8 : 15) * s
        for (let n = 0; n < (kind === 'call' ? 2 : 3); n++)
          if (kind === 'call') drawArt(p, id, half, half, size, { color: TINT[id].glow, fill: 'transparent', deep: 'transparent', width: 3.4, plain: true })
          else if (kind === 'small') drawSmall(p, id, half, half, 2)
          else lump(p, id, i, half, size)
      }
      this.glows.set(key, c)
    }
    g.save()
    g.globalAlpha = k
    g.drawImage(c, x - half, y - half, half * 2, half * 2)
    g.restore()
  }

  // ===== 판에 담아 옮기는 것 =====
  /**
   * 하얗게 단 것 하나를 판의 한가운데에 담는다: 토막이거나, 제 자국이 없는 유물의 작은 온 문양이다. 같은 것이면 다시 그리지 않는다.
   * 돌려주는 것은 판에 담긴 문양의 반이다 (화면의 점)
   */
  private card(c: HTMLCanvasElement, key: 'fly' | 'hot', { id, part }: Pick<Seat, 'id' | 'part'>, big: boolean) {
    // 번진 빛까지 판에 들어가야 네모나게 안 잘린다. 작은 문양은 번진 빛이 제 몸보다 넓다
    const [size, own] = big ? [SLOT.size, CARD * 0.62] : [SMALL, (CARD * SMALL) / (SMALL * 1.3 + 16)]
    const name = `${id}${part}${big}`
    if (name === this.keys[key]) return own
    this.keys[key] = name
    const [g, s, k] = [c.getContext('2d')!, c.width / (CARD * 2), own / size]
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, c.width, c.height)
    g.setTransform(s, 0, 0, s, 0, 0)
    g.scale(k, k)
    const [u, v] = big ? middle(id, part) : [0, 0]
    const [x, y] = [CARD / k - u * size, CARD / k - v * size]
    this.glow(g, big ? 'lit' : 'small', id, big ? part : 0, x, y, 1)
    if (big) drawShard(g, id, part, x, y, size, 2)
    else drawSmall(g, id, x, y, 2)
    return own
  }
  /**
   * 막 꽂힌 토막이 식는다: 책에는 처음부터 식은 것이 앉아 있고, 그 위에 겹친 단 것만 옅어진다. 책은 다시 칠하지 않는다.
   * 단 것은 번쩍임보다 위에 있다: 온 책이 번쩍이는 만큼 물러서지 않으면 하얀 책 위에 그 토막만 짙게 뜬다 (#408)
   */
  private cool() {
    const s = this.cooling ?? (this.dry ? { id: 'mjolnir' as ShardId, part: 0, seat: 0, t: 0 } : null)
    if (!s) return this.write(this.hot, 'opacity:0')
    const { x, y, size, small } = this.place(s.seat)
    const own = this.card(this.hot, 'hot', s, !small)
    this.write(this.hot, `opacity:${((1 - s.t / COOL) * (1 - this.white)).toFixed(3)};transform:translate(${(x - this.box.x).toFixed(1)}px,${(y - this.top).toFixed(1)}px) scale(${(size / own).toFixed(3)})`)
  }
  /** 땅에서 칸까지 날아오는 조각 */
  private shard(eye: Framing) {
    const f = this.flight ?? (this.dry ? { id: 'mjolnir' as ShardId, part: 0, seat: 0, x: 0, y: 0, t: 0, long: 1 } : null)
    if (!f) return this.write(this.fly, 'opacity:0')
    const own = this.card(this.fly, 'fly', f, true)
    const [u, v] = middle(f.id, f.part)
    const { sides } = this.now()
    // 빈 책에 꽂히는 첫 조각은 제 자국의 첫 토막으로 간다
    const of = ofSeat(sides, f.seat) ?? f.id
    const big = of === f.id
    const goal = this.spot(...seatAt(of, f.seat, !big))
    const from = this.screen(eye)(f.x, f.y, EMBLEM.up)
    const k = smooth(f.t / f.long)
    // 땅에서 머무는 동안 커진 그 크기로 떠난다
    const start = EMBLEM.half * HELD * from.meter
    const size = lerp(start, (big ? SLOT.size : SMALL * 1.25) * this.box.s * this.zoom, k)
    // 땅의 토막은 문양의 가운데에서 비켜 있다
    const [x, y] = [lerp(from.x + u * start, goal.x, k), lerp(from.y + v * start, goal.y, k) - Math.sin(Math.PI * k) * 60]
    this.write(this.fly, `opacity:1;transform:translate(${(x - this.box.x).toFixed(1)}px,${(y - this.top).toFixed(1)}px) scale(${(size / own).toFixed(3)})`)
  }
  /** 꽂힌 자리에서 튀는 빛살 */
  private rays() {
    const b = this.burst ?? (this.dry ? { seat: 0, t: 0 } : null)
    if (!b) return this.write(this.spark, 'opacity:0')
    const { seats, sides } = this.now()
    const of = ofSeat(sides, b.seat)
    const big = !seats.some((s) => s.seat === b.seat && s.id !== of)
    const at = this.spot(...seatAt(of, b.seat, !big))
    const k = b.t / SPARK
    const s = ((big ? 1 : 0.7) * this.box.s * this.zoom * SLOT.size * (1 + 0.7 * k)) / (CARD * 0.5)
    this.write(this.spark, `opacity:${((1 - k) ** 1.5).toFixed(2)};transform:translate(${(at.x - this.box.x).toFixed(1)}px,${(at.y - this.top).toFixed(1)}px) scale(${s.toFixed(3)})`)
  }
  private bakeRays() {
    const g = this.spark.getContext('2d')!
    const s = this.spark.width / (CARD * 2)
    g.setTransform(s, 0, 0, s, this.spark.width / 2, this.spark.width / 2)
    Object.assign(g, { strokeStyle: '#fff6d0', shadowColor: '#ffc83c', shadowBlur: 6 * s, lineCap: 'round', lineWidth: 3 })
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.2
      const [r0, r1] = [CARD * 0.5, CARD * (0.66 + (i % 2) * 0.14)]
      g.beginPath()
      g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0)
      g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1)
      g.stroke()
    }
  }

  // ===== 치우기와 미리 그리기 =====
  clear() {
    this.lit.clear()
    this.lights = []
    Object.assign(this, { told: null, brim: null, flight: null, grown: null, burst: null, cooling: null, rite: null, dry: false })
    this.sounds.length = 0
  }
  rehearse(on: boolean) {
    this.dry = on
    if (!on) return this.clear()
    this.view ??= { phase: 'away', t: 0, spots: [], seats: [], mate: null, rim: 1, level: 1, god: null, big: null }
    this.measure()
    // 싸움 중에 처음 굽는 빛이 없게 다섯 유물의 것을 모두 구워 둔다
    const g = this.clean(this.base)
    for (const id of SHARD_IDS) {
      this.glow(g, 'small', id, 0, 0, 0, 0)
      this.glow(g, 'call', id, 0, 0, 0, 0)
      for (let i = 0; i < PARTS; i++) {
        this.glow(g, 'wink', id, i, 0, 0, 0)
        this.glow(g, 'lit', id, i, 0, 0, 0)
      }
    }
    this.keys.base = ''
  }
}

/** 그 칸이 있는 쪽의 큰 자국의 한가운데 */
const home = (seat: number): [number, number] => [BOOK.w / 2 + (seat < PARTS ? -SLOT.x : SLOT.x), SLOT.y]
/** 토막의 꼴로 번지는 빛. 토막을 자르는 테두리가 번짐까지 자르므로 따로 떠서 번지게 한다 */
function lump(p: Pen, id: ShardId, i: number, half: number, size: number) {
  const own = document.createElement('canvas')
  own.width = own.height = Math.round(half * 4)
  const g = own.getContext('2d')!
  g.scale(2, 2)
  drawShard(g, id, i, half, half, size, 2)
  p.drawImage(own, 0, 0, half * 2, half * 2)
}
/** 테두리를 왼쪽 아래에서부터 k 만큼 따라간 끝: 새 빛이 닿는 자리 */
export function edge(k: number): [number, number] {
  const { w, h } = BOOK
  let left = clamp(k) * 2 * (w + h)
  for (const [x, y, dx, dy, long] of [[0, h, 0, -1, h], [0, 0, 1, 0, w], [w, 0, 0, 1, h], [w, h, -1, 0, w]] as const) {
    if (left <= long) return [x + dx * left, y + dy * left]
    left -= long
  }
  return [0, h]
}
