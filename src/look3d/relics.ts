import { AWAKE_KILLS, CLASSES, THOR_RELICS, type ThorRelicId } from '../data/classes'
import { MAX_RELIC_LEVEL, RELICS, type RelicId } from '../data/relics'
import type { Run, RunEvent } from '../game/run'
import { drawEmblem, EMBLEM_COLOR, emblemUrl, type EmblemId } from './emblem'
import type { BookMenu } from './book-menu'
import type { Land } from './land'
import { column, DEEP, GOLD, RISE, SHAPE, SKY, type Lights } from './marks'

/** 지닌 유물: 화면 가장자리에 놓이는 문양과 단계, 주운 순간의 빛기둥. 힘이 나오는 순간의 빛은 powers.ts 가 그린다 */

/** 빛기둥이 서 있는 시간 (초). 규칙은 유물을 주우면 1.1초 멈췄다가 창을 연다 */
const FOUND = 1.25
/** 주인공의 등 뒤, 머리 위에 펼쳐진 책보다도 뒤 (미터) */
const BEHIND = -1.6
/** 펼친 책이 시작되는 높이: 여기까지는 빛기둥이 땅 앞에 선다 (화면에서 잰 미터) */
const SPINE = 1.25

/** 구운 문양: 구운 그림을 되읽을 때마다 앞서 그리던 것을 그래픽 카드가 다 마치기를 기다린다. 느린 기기에서는 한 번에 40~75ms 라, 같은 것은 두 번 굽지 않는다 */
const baked = new Map<string, string>()
/** 촘촘한 화면에서도 또렷하게: 보이는 크기에 화면의 배율을 곱해 굽는다 */
export function crisp(id: EmblemId, side: number) {
  const s = Math.round(side * Math.min(3, devicePixelRatio || 1))
  return once(`${id} ${s}`, () => emblemUrl(id, s))
}
const once = (key: string, bake: () => string) => {
  const url = baked.get(key) ?? bake()
  baked.set(key, url)
  return url
}

/** 토르의 문양: 번개 둘 앞에 묠니르가 섰다 */
export function thorUrl(side: number) {
  const s = Math.round(side * Math.min(3, devicePixelRatio || 1))
  return once(`thor ${s}`, () => bakeThor(s))
}
function bakeThor(s: number) {
  const c = document.createElement('canvas')
  c.width = c.height = s
  const g = c.getContext('2d')!
  const bolt = [[0.1, -1], [-0.3, 0.12], [-0.03, 0.12], [-0.16, 1], [0.34, -0.2], [0.07, -0.2], [0.3, -1]] as const
  for (const side of [-1, 1]) {
    g.beginPath()
    for (const [x, y] of bolt) g.lineTo(s * (0.5 + side * 0.33 + x * 0.24), s * (0.5 + y * 0.45))
    g.closePath()
    g.fillStyle = '#fff3b8'
    g.fill()
  }
  drawEmblem(g, 'mjolnir', s / 2, s / 2, s * 0.33, { color: CLASSES.thor.col, fill: '#1b2236', width: s * 0.04 })
  return c.toDataURL()
}

interface Cell {
  box: HTMLElement
  glow: HTMLElement
  pips: HTMLElement
  /** 마지막으로 보인 단계. 토르의 유물은 찬 정도다 */
  level: number
}
/** 책 메뉴에서 앉을 자리, 앞의 것이 찼으면 다음 것. 왼쪽 쪽은 처음 집은 유물과 그것으로 된 신의 자리이고, 짝이나 다른 유물은 오른쪽 쪽부터 앉는다 */
const SEAT = { first: [0], power: [1], other: [3, 4, 5, 2, 1] } as const
/** 토르의 유물의 찬 정도를 나누는 눈금 */
const CHARGE = 20

export class Relics {
  private readonly cells = new Map<string, Cell>()
  private t = 0
  private found = { t: 9, x: 0, z: 0 }
  /** 문양이 마지막으로 번쩍인 때: 치명타는 너무 잦아 다 번쩍이면 깜빡이는 등처럼 보인다 */
  private readonly lit = new Map<string, number>()

  /** 책 메뉴의 어느 자리에 무엇이 앉았나 */
  private readonly seated = new Map<number, string>()

  /** shelf 는 문양을 늘어놓을 자리. book 이 있으면 그 자리들에 먼저 앉히고, 넘치는 것만 늘어놓는다 */
  constructor(
    private readonly land: Land,
    private readonly shelf: HTMLElement,
    private readonly book?: BookMenu,
  ) {}

  /** 규칙이 dt 초 나아가며 낸 사건을 받는다 */
  update(run: Run, events: readonly RunEvent[], dt: number) {
    this.t += dt
    this.found.t += dt
    // 새로 새겨지는 칸도 번쩍이려면 먼저 놓여 있어야 한다
    if (this.book) this.lay(run)
    for (const e of events) {
      if (e.type === 'relicFound') Object.assign(this.found, this.land.at(e.x, e.y), { t: 0 })
      else if (e.type === 'ring') this.flash('aegis')
      else if (e.type === 'moon') this.flash('artemis')
      else if (e.type === 'hit' && e.crit) this.flash('idun')
      else if (e.type === 'bolt') this.flash('mjolnir')
      else if (e.type === 'thunder') this.flash('thor')
      else if (e.type === 'thorCall' || e.type === 'thorRelic') this.flash(e.relic, true)
      else if (e.type === 'relic') this.flash(e.id, true)
      else if (e.type === 'revive') this.found.t = 9
    }
    this.lay(run)
  }

  /** 가진 유물대로 칸을 놓는다. 합쳐진 유물은 칸이 사라지고 신의 칸 하나가 선다 */
  private lay(run: Run) {
    const want = new Map<string, number>()
    for (const c of run.classes) want.set(c.id, c.awake)
    if (run.thor?.relic) want.set(run.thor.relic, Math.floor(run.thor.charge * CHARGE))
    for (const id of run.slotted()) want.set(id, run.relics[id] ?? 0)
    this.place(want)
  }
  /** 이름과 단계대로 칸을 세우고, 여기에 없는 칸은 치운다 */
  private place(want: ReadonlyMap<string, number>) {
    for (const [id, cell] of this.cells)
      if (!want.has(id)) {
        cell.box.remove()
        this.cells.delete(id)
        for (const [seat, who] of this.seated) if (who === id) this.seated.delete(seat)
      }
    let i = 0
    for (const [id, level] of want) {
      const cell = this.cells.get(id) ?? this.cell(id)
      if (!this.sit(id, cell.box)) {
        if (this.shelf.children[i] !== cell.box) this.shelf.insertBefore(cell.box, this.shelf.children[i] ?? null)
        i++
      }
      if (cell.level === level) continue
      cell.level = level
      if (id in THOR_RELICS) {
        ;(cell.pips.firstElementChild as HTMLElement).style.transform = `scaleX(${level / CHARGE})`
        cell.box.classList.toggle('full', level === CHARGE)
        continue
      }
      ;[...cell.pips.children].forEach((p, k) => p.classList.toggle('on', k < level))
      cell.box.setAttribute('aria-label', `${id === 'thor' ? CLASSES.thor.name : RELICS[id as RelicId].name} ${level}단계`)
    }
  }
  /** 책 메뉴의 빈자리에 앉힌다. 책이 없거나 자리가 없으면 false. 한 번 앉으면 옮기지 않는다 */
  private sit(id: string, box: HTMLElement) {
    if (!this.book) return false
    for (const who of this.seated.values()) if (who === id) return true
    const seats: readonly number[] = id === 'thor' || id === 'mjolnir' ? SEAT.first : id in THOR_RELICS ? SEAT.power : SEAT.other
    const seat = seats.find((s) => !this.seated.has(s))
    if (seat === undefined) return false
    this.seated.set(seat, id)
    this.book.put(seat, box)
    return true
  }
  private cell(id: string): Cell {
    const god = id === 'thor'
    const power = id in THOR_RELICS
    const box = document.createElement('div')
    box.className = god ? 'cell god' : power ? 'cell power' : 'cell'
    box.setAttribute('role', 'img')
    if (power) box.setAttribute('aria-label', THOR_RELICS[id as ThorRelicId].name)
    box.style.setProperty('--c', god ? CLASSES.thor.col : EMBLEM_COLOR[id as EmblemId])
    const steps = power ? 1 : god ? AWAKE_KILLS.length + 1 : MAX_RELIC_LEVEL
    box.innerHTML = `<img src="${god ? thorUrl(50) : crisp(id as EmblemId, 38)}" alt=""><i class="glow"></i><span>${'<i></i>'.repeat(steps)}</span>`
    const cell = { box, glow: box.querySelector<HTMLElement>('.glow')!, pips: box.querySelector('span')!, level: -1 }
    this.cells.set(id, cell)
    return cell
  }
  /** 힘이 쓰이면 그 문양이 번쩍인다 */
  private flash(id: string, always = false) {
    const cell = this.cells.get(id)
    if (!cell || (!always && this.t - (this.lit.get(id) ?? -9) < 0.7)) return
    this.lit.set(id, this.t)
    this.shine(cell)
  }
  private shine({ glow }: Cell, timing?: KeyframeAnimationOptions) {
    glow.animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: 420, easing: 'ease-out', ...timing })
  }
  /**
   * 검은 화면 동안 책에 유물을 새겨 본다 (board.ts rehearse). 빈 목록을 주면 치운다.
   * 칸이 처음 새겨질 때 브라우저가 문양을 굽고 칸을 칠할 셈을 하나씩 옮기느라 화면이 0.1~0.5초 멎는데, 첫 유물을 얻는 순간이라 그대로 보인다.
   * 셈은 비치는 동안 · 또렷한 동안 · 다 앉은 때가 저마다 다르고, 번쩍임이 있고 없고도 다르다. 그래서 새겨질 바로 그 자리에서 셋을 엇갈려 두 번씩 새기고 (book-menu.css), 하나는 번쩍임 없이 둔다.
   * 걷힐 때까지 되풀이하지는 않는다: 시작을 곧바로 누르면 숲을 짓는 일과 겹쳐, 그만큼 숲이 늦게 선다 (느린 컴퓨터에서 0.7초)
   */
  rehearse(held: readonly (readonly [RelicId, number])[]) {
    this.place(new Map(held))
    ;[...this.cells.values()].forEach((cell, i) => {
      cell.box.style.animationDelay = `${i * -0.17}s`
      if (i) this.shine(cell, { delay: i * -140, iterations: 2 })
    })
  }

  draw(to: Lights) {
    if (this.found.t < FOUND) this.pillar(to, this.found.t / FOUND)
  }

  /** 주운 순간: 하늘까지 빛기둥이 서고, 땅에 빛이 퍼지고, 유물이 떠올라 빛살을 편다. 몸과 펼친 책의 뒤를 지나 그 위에서 빛난다: 앞을 지나면 얼굴과 책이 빛살에 갈라진다 */
  private pillar(to: Lights, k: number) {
    const { x, z } = this.found
    const y = this.land.height(x, z) + 0.05
    const foot = { x, y, z: z - 0.1 }
    const grow = 1 - (1 - Math.min(1, k * 3)) ** 3
    const gone = 1 - Math.max(0, (k - 0.82) / 0.18)
    const beat = 1 + 0.08 * Math.sin(this.t * 14)
    const r = 1.2
    // 고르는 창이 뜰 때까지 서 있어야 하므로 좁아지기 전에서 시간을 멈춘다. 펼친 책보다 뒤로 물리면 아래가 땅에 묻히므로, 책이 없는 발치는 따로 세운다
    const c = Math.min(0.42, k * 0.6)
    to.air.add({ ...column(foot, r, -r * DEEP - 0.05, SPINE, c), hue: GOLD, alpha: gone, near: 0.2 })
    to.air.add({ ...column(foot, r, SPINE, SKY, c), hue: GOLD, alpha: gone, near: BEHIND })
    to.ground.add({ x, y, z, w: 4.6, h: 4.6, shape: [SHAPE.glow, 1.5, 4.6 * grow, 0], hue: GOLD, alpha: 0.75 * gone * beat, near: 0.3 })
    const out = 0.4 + 5 * (1 - (1 - Math.min(1, k * 1.7)) ** 3)
    to.ground.add({ x, y, z, w: out + 0.7, h: out + 0.7, shape: [SHAPE.shock, out, 0.6 * (1 - k * 0.6), Math.min(1, k * 1.25)], hue: GOLD, near: 0.45 })
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + this.t * 0.35
      const long = (i % 2 ? 0.8 : 1.35) * grow * beat
      const mid = 1.35 + long
      to.ground.add({ x: x + Math.cos(a) * mid, y, z: z + Math.sin(a) * mid, turn: a, w: long, h: 0.24, shape: [SHAPE.streak, long, 0.13, 1], hue: GOLD, alpha: 0.85 * gone, near: 0.4 })
    }
    // 피어오르는 빛가루
    for (let i = 0; i < 16; i++) {
      const u = (k * 1.5 + i * 0.382) % 1
      const a = i * 2.4 + this.t
      const d = 0.5 + ((i * 7) % 5) * 0.28
      to.air.add({ x: x + Math.cos(a) * d, y: y + 0.3 + u * 4.4, z: z + Math.sin(a) * d * 0.5, turn: Math.PI / 2, w: 0.2, h: 0.12, shape: [SHAPE.streak, 0.2, 0.06, 0], hue: GOLD, alpha: grow * gone * (1 - u * u), near: BEHIND + 0.05 })
    }
    const up = y + 0.6 + 2.9 * (1 - (1 - Math.min(1, k * 1.9)) ** 3)
    to.air.add({ x, y: up, z, w: 1.9, h: 1.9, shape: [SHAPE.glow, 1.8, 1.9 * grow, 0], hue: GOLD, alpha: 0.6 * gone, near: BEHIND })
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + this.t * 0.7
      const long = (i % 2 ? 0.55 : 0.95) * grow * beat
      to.air.add({ x: x + Math.cos(a) * (0.25 + long), y: up + (Math.sin(a) * (0.25 + long)) / RISE, z, turn: a, w: long, h: 0.18, shape: [SHAPE.streak, long, 0.11, 1], hue: GOLD, alpha: gone, near: BEHIND + 0.05 })
    }
    to.air.add({ x, y: up, z, w: 0.66, h: 0.66, shape: [SHAPE.orb, 0.66 * beat, 0, 0], hue: GOLD, alpha: gone, near: BEHIND + 0.1 })
  }
}
