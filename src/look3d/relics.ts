import { AWAKE_KILLS, CLASSES, THOR_RELICS, type ThorRelicId } from '../data/classes'
import { MAX_RELIC_LEVEL, RELICS, type RelicId } from '../data/relics'
import type { Run, RunEvent } from '../game/run'
import { drawEmblem, EMBLEM_COLOR, emblemUrl, type EmblemId } from './emblem'
import type { Land } from './land'
import { GOLD, RISE, SHAPE, type Lights } from './marks'

/** 지닌 유물: 화면 가장자리에 놓이는 문양과 단계, 주운 순간의 빛기둥. 힘이 나오는 순간의 빛은 powers.ts 가 그린다 */

/** 빛기둥이 서 있는 시간 (초). 규칙은 유물을 주우면 1.1초 멈췄다가 창을 연다 */
const FOUND = 1.25
/** 주인공의 등 뒤, 머리 위에 펼쳐진 책보다도 뒤 (미터) */
const BEHIND = -1.6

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
/** 토르의 유물의 찬 정도를 나누는 눈금 */
const CHARGE = 20

export class Relics {
  private readonly cells = new Map<string, Cell>()
  private t = 0
  private found = { t: 9, x: 0, z: 0 }
  /** 문양이 마지막으로 번쩍인 때: 치명타는 너무 잦아 다 번쩍이면 깜빡이는 등처럼 보인다 */
  private readonly lit = new Map<string, number>()

  /** shelf 는 문양을 늘어놓을 자리 */
  constructor(
    private readonly land: Land,
    private readonly shelf: HTMLElement,
  ) {}

  /** 규칙이 dt 초 나아가며 낸 사건을 받는다 */
  update(run: Run, events: readonly RunEvent[], dt: number) {
    this.t += dt
    this.found.t += dt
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
    for (const [id, cell] of this.cells)
      if (!want.has(id)) {
        cell.box.remove()
        this.cells.delete(id)
      }
    let i = 0
    for (const [id, level] of want) {
      const cell = this.cells.get(id) ?? this.cell(id)
      if (this.shelf.children[i] !== cell.box) this.shelf.insertBefore(cell.box, this.shelf.children[i] ?? null)
      i++
      if (cell.level === level) continue
      cell.level = level
      if (id in THOR_RELICS) {
        ;(cell.pips.firstElementChild as HTMLElement).style.transform = `scaleX(${level / CHARGE})`
        cell.box.classList.toggle('full', level === CHARGE)
        continue
      }
      ;[...cell.pips.children].forEach((p, k) => p.classList.toggle('on', k < level))
      cell.box.title = `${id === 'thor' ? CLASSES.thor.name : RELICS[id as RelicId].name} ${level}단계`
    }
  }
  private cell(id: string): Cell {
    const god = id === 'thor'
    const power = id in THOR_RELICS
    const box = document.createElement('div')
    box.className = god ? 'cell god' : power ? 'cell power' : 'cell'
    if (power) box.title = THOR_RELICS[id as ThorRelicId].name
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

  draw(to: Lights, _run: Run) {
    if (this.found.t < FOUND) this.pillar(to, this.found.t / FOUND)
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
