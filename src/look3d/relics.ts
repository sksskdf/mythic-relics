import { AWAKE_KILLS, CLASSES, THOR_RELICS, type ThorRelicId } from '../data/classes'
import { MAX_RELIC_LEVEL, RELICS, type RelicId } from '../data/relics'
import type { Run, RunEvent } from '../game/run'
import { drawEmblem, EMBLEM_COLOR, emblemUrl, type EmblemId } from './emblem'
import type { BookMenu } from './book-menu'
import type { Land } from './land'
import { GOLD, RISE, SHAPE, SIGNS, type Hue, type Lights } from './marks'

/**
 * 지닌 유물: 화면 가장자리에 놓이는 문양과 단계, 주운 순간의 빛기둥, 처음부터 지닌 아이기스와 이둔의 힘이 쓰일 때의 빛.
 * 토르의 빛은 gods.ts 가 그린다. 여기 것은 그보다 늘 약하다: 토르가 되기 전과 뒤가 한눈에 갈려야 한다.
 */

/** 아이기스의 문양이 발밑에 켜져 있는 시간, 이둔의 반짝임이 맺히는 시간 (초) */
const GUARD = 0.6
const GLINT = 0.24
/** 한꺼번에 맺히는 반짝임의 수: 떼를 베면 치명타가 한 번에 여럿 난다 */
const GLINTS = 10
/** 빛기둥이 서 있는 시간 (초). 규칙은 유물을 주우면 1.1초 멈췄다가 창을 연다 */
const FOUND = 1.25
/** 주인공의 등 뒤, 머리 위에 펼쳐진 책보다도 뒤 (미터) */
const BEHIND = -1.6
const SOFT = GOLD.map((c) => c * 0.62) as unknown as Hue

/** 촘촘한 화면에서도 또렷하게: 보이는 크기에 화면의 배율을 곱해 굽는다 */
export const crisp = (id: EmblemId, side: number, ink?: Parameters<typeof emblemUrl>[2]) => emblemUrl(id, Math.round(side * Math.min(3, devicePixelRatio || 1)), ink)

/** 토르의 문양: 번개 둘 앞에 묠니르가 섰다 */
export function thorUrl(side: number) {
  const s = Math.round(side * Math.min(3, devicePixelRatio || 1))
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
  private guard = { t: 9, x: 0, z: 0 }
  private glints: { x: number; y: number; z: number; t: number; big: number }[] = []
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
    this.guard.t += dt
    for (const g of this.glints) g.t += dt
    this.glints = this.glints.filter((g) => g.t < GLINT)
    // 새로 새겨지는 칸도 번쩍이려면 먼저 놓여 있어야 한다
    if (this.book) this.lay(run)
    for (const e of events) {
      if (e.type === 'relicFound') Object.assign(this.found, this.land.at(e.x, e.y), { t: 0 })
      else if (e.type === 'ring') {
        Object.assign(this.guard, this.land.at(e.x, e.y), { t: 0 })
        this.flash('aegis')
      } else if (e.type === 'hit' && e.crit) {
        this.flash('idun')
        if (this.glints.length >= GLINTS) continue
        // 사건은 규칙이 몸의 가운데로 치는 자리(발에서 6 위)를 알려 준다
        const at = this.land.at(e.x, e.y + 6)
        this.glints.push({ ...at, y: this.land.height(at.x, at.z) + 0.75, t: 0, big: e.big ? 1.3 : 1 })
      } else if (e.type === 'bolt') this.flash('mjolnir')
      else if (e.type === 'thunder') this.flash('thor')
      else if (e.type === 'thorCall' || e.type === 'thorRelic') this.flash(e.relic, true)
      else if (e.type === 'relic') this.flash(e.id, true)
      else if (e.type === 'revive') {
        this.found.t = this.guard.t = 9
        this.glints = []
      }
    }
    this.lay(run)
  }

  /** 가진 유물대로 칸을 놓는다. 합쳐진 유물은 칸이 사라지고 신의 칸 하나가 선다 */
  private lay(run: Run) {
    const want = new Map<string, number>()
    for (const c of run.classes) want.set(c.id, c.awake)
    if (run.thor?.relic) want.set(run.thor.relic, Math.floor(run.thor.charge * CHARGE))
    for (const id of run.slotted()) want.set(id, run.relics[id] ?? 0)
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
    cell.glow.animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' })
  }

  draw(to: Lights, run: Run) {
    const { land, guard, found } = this
    // 아이기스: 충격파가 나갈 때 발밑에 올빼미가 켜졌다 식는다. 토르가 되면 발밑은 토르의 것이다
    if (guard.t < GUARD && !run.hasClass('thor')) {
      const k = guard.t / GUARD
      const heat = 0.62 * (k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88)
      to.ground.add({ x: guard.x, y: land.height(guard.x, guard.z) + 0.05, z: guard.z + 0.12, w: 0.95, h: 1.24, shape: [SHAPE.emblem, SIGNS.indexOf('aegis'), 0.95, heat], hue: SOFT, alpha: Math.min(1, heat * 2.4), near: 0.3 })
    }
    // 이둔: 치명타가 난 자리에 네 갈래로 뾰족한 반짝임이 맺힌다
    for (const g of this.glints) {
      const k = g.t / GLINT
      const long = 0.3 * g.big * (0.55 + 0.45 * Math.sin(Math.min(1, k * 2.4) * Math.PI * 0.5)) * (1 - k * k * 0.7)
      for (const [turn, l] of [[0, long * 0.7], [Math.PI / 2, long]] as const)
        for (const way of [0, Math.PI]) {
          const a = turn + way
          to.air.add({ x: g.x + Math.cos(a) * l, y: g.y + (Math.sin(a) * l) / RISE, z: g.z, turn: a, w: l, h: 0.09, shape: [SHAPE.streak, l, 0.05, 1], hue: SOFT, alpha: 1 - k * k, near: 0.7 })
        }
    }
    if (found.t < FOUND) this.pillar(to, found.t / FOUND)
  }

  /** 주운 순간: 기둥이 서고 유물이 떠올라 빛살을 편다. 몸과 펼친 책의 뒤를 지나 그 위에서 빛난다: 앞을 지나면 얼굴과 책이 빛살에 갈라진다 */
  private pillar(to: Lights, k: number) {
    const { x, z } = this.found
    const y = this.land.height(x, z)
    const grow = 1 - (1 - Math.min(1, k * 3)) ** 3
    const gone = 1 - Math.max(0, (k - 0.82) / 0.18)
    const beat = 1 + 0.08 * Math.sin(this.t * 14)
    const tall = 5.5 * grow
    to.ground.add({ x, y: y + 0.05, z, w: 2.6, h: 2.6, shape: [SHAPE.glow, 1.6, 2.6 * grow, 0], hue: GOLD, alpha: 0.7 * gone * beat, near: 0.3 })
    // 줄기 셋을 겹쳐 가운데가 밝다
    for (const [wide, alpha] of [[0.62, 0.2], [0.34, 0.32], [0.12, 0.7]] as const)
      to.air.add({ x, y: y + tall / RISE, z: z - 0.1, turn: Math.PI / 2, w: tall, h: wide * 1.6, shape: [SHAPE.streak, tall, wide * grow, 0], hue: GOLD, alpha: alpha * gone * beat, near: BEHIND })
    const up = y + 0.6 + 2.7 * (1 - (1 - Math.min(1, k * 1.9)) ** 3)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + this.t * 0.7
      const long = (i % 2 ? 0.36 : 0.56) * grow
      to.air.add({ x: x + Math.cos(a) * (0.2 + long), y: up + (Math.sin(a) * (0.2 + long)) / RISE, z, turn: a, w: long, h: 0.12, shape: [SHAPE.streak, long, 0.07, 1], hue: GOLD, alpha: gone, near: BEHIND })
    }
    to.air.add({ x, y: up, z, w: 0.46, h: 0.46, shape: [SHAPE.orb, 0.46 * beat, 0, 0], hue: GOLD, alpha: gone, near: BEHIND + 0.1 })
  }
}
