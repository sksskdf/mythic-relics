import type { Foe, Run, RunEvent } from '../game/run'
import type { Painter } from './draw'
import { Storm, type Sheets } from './gods'
import { METER, type Land } from './land'
import { DEEP, GOLD, Marks, RISE, SHAPE } from './marks'

/**
 * 자라는 주먹질의 빛 (#304 1단계의 그림용). 몸짓은 건드리지 않고, 휘두른 주먹에서 나오는 것만 단계마다 키운다.
 * 데모(night.ts)에는 아직 끼우지 않았다: scripts/grow-shots.mjs 가 데모의 사본에 끼워 찍는다.
 */

export interface Step {
  /** 베기가 닿는 거리 (규칙의 길이. 빈손은 26) */
  reach: number
  /** 번개가 잇는 적의 수와 굵기 */
  leap: number
  wide: number
  /** 맞은 자리에서 튀는 빛의 크기 (미터) */
  burst: number
  /** 땅을 가르는 줄기의 수와 길이 (미터) */
  crack: number
  far: number
}
/** 빈손, 조각 넷, 그리고 신 */
export const STEPS: readonly Step[] = [
  { reach: 26, leap: 0, wide: 0, burst: 0, crack: 0, far: 0 },
  { reach: 28, leap: 1, wide: 0.05, burst: 0.3, crack: 0, far: 0 },
  { reach: 32, leap: 3, wide: 0.06, burst: 0.42, crack: 0, far: 0 },
  { reach: 37, leap: 5, wide: 0.075, burst: 0.55, crack: 3, far: 1.7 },
  { reach: 43, leap: 7, wide: 0.09, burst: 0.7, crack: 6, far: 2.5 },
  { reach: 60, leap: 6, wide: 0.12, burst: 1, crack: 12, far: 6 },
]
/** 번개가 다음 적으로 건너뛰는 거리 (규칙의 길이) */
const HOP = 62

export class Grow {
  stage = 0
  /** 이번 걸음에 번개가 닿은 적 */
  struck: Foe[] = []
  private readonly storm: Storm
  private readonly sheets: Sheets

  constructor(painter: Pick<Painter, 'add'>, private readonly land: Land) {
    const [ground, air] = [new Marks(true, 448, 2.3, 1), new Marks(false, 448, 5.2)]
    for (const m of [ground, air]) painter.add(m.mesh)
    this.sheets = { ground, air, body: air, skin: air, dial: ground, tell: air }
    this.storm = new Storm(land)
  }

  update(run: Run, events: readonly RunEvent[], dt: number) {
    this.struck = []
    this.storm.update(dt, this.land.at(run.hero.x, run.hero.y))
    for (const e of events) if (e.type === 'swing') this.punch(run, e.a)
  }

  /** 가까운 적부터, 앞 적에게서 가장 가까운 적으로 건너뛴다. 첫 적은 휘두른 쪽에 있어야 한다 */
  private chain(run: Run, a: number, n: number) {
    const out: Foe[] = []
    let from: { x: number; y: number } = run.hero
    while (out.length < n) {
      let best: Foe | undefined
      let near = out.length ? HOP : HOP * 1.2
      for (const f of run.foes) {
        if (f.hp <= 0 || out.includes(f)) continue
        const d = Math.hypot(f.x - from.x, f.y - from.y)
        const off = Math.abs(((Math.atan2(f.y - run.hero.y, f.x - run.hero.x) - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI)
        if (d < near && (out.length || off < 1.3)) [best, near] = [f, d]
      }
      if (!best) break
      out.push((from = best))
    }
    return out
  }

  private punch(run: Run, a: number) {
    const { land, storm, stage } = this
    const s = STEPS[stage]!
    const h = land.at(run.hero.x, run.hero.y)
    const fist = storm.on(h.x + Math.cos(a) * 0.62, h.z + Math.sin(a) * 0.62, 1.15)
    const god = stage === STEPS.length - 1
    if (god) {
      // 신의 힘: 하늘에서 벼락이 둘레의 모두에게 내리꽂히고, 땅에 망치가 켜진다
      this.struck = run.foes.filter((f) => f.hp > 0 && Math.hypot(f.x - run.hero.x, f.y - run.hero.y) < 175)
      storm.sign('mjolnir', h.x, h.z, 3.2, 0.9)
      storm.wave(h.x, h.z, 6.6, 0.3, 0.6)
      this.struck.forEach((f, i) => {
        const p = land.at(f.x, f.y)
        // 줄기는 가늘고 많게: 굵으면 번진 빛이 숲과 적을 하얗게 덮는다
        const wide = i % 4 ? 0.045 : 0.085
        const [dx, dz] = [p.x - h.x, p.z - h.z]
        const lean = dz > 0.3 && Math.abs(dx) < 1.3 ? (dx < 0 ? -11 : 11) : ((i * 0.618) % 1 - 0.5) * 3
        const foot = storm.on(p.x, p.z)
        storm.leap({ x: foot.x + lean, y: foot.y + 20 * RISE, z: foot.z - 20 * DEEP }, foot, wide, 0.34, i * 0.003, 0.12, false)
        storm.add(0.3, (to, k) => to.ground.add({ ...storm.on(p.x, p.z, 0.05), w: 0.9, h: 0.9, shape: [SHAPE.glow, 1.6, 0.9, 0], hue: GOLD, alpha: 0.75 * (1 - k), near: 0.3 }))
      })
    } else this.struck = this.chain(run, a, s.leap)
    let from = fist
    if (!god)
      this.struck.forEach((f, i) => {
        const p = land.at(f.x, f.y)
        const to = storm.on(p.x, p.z, 0.75)
        storm.leap(from, to, s.wide, 0.24, i * 0.012, 0.5, true)
        storm.burst(p.x, p.z, s.burst, i * 0.012)
        from = to
      })
    if (s.crack) storm.crack(h.x + Math.cos(a) * 0.5, h.z + Math.sin(a) * 0.5, s.far, s.crack, 0.04 + stage * 0.008)
    if (!stage) return
    // 주먹 끝의 불티: 단계만큼 커진다
    const big = 0.16 + stage * 0.09
    storm.add(0.24, (to, k) => {
      to.air.add({ ...fist, w: big * 2, h: big * 2, shape: [SHAPE.orb, big * 2 * (1 - k * 0.5), 0, 0], hue: GOLD, alpha: 1 - k * k, near: 1.6, mine: true })
      for (let i = 0; i < 5 + stage; i++) {
        const t = (i / (5 + stage)) * Math.PI * 2 + stage
        const long = big * (1.1 + 0.5 * Math.sin(i * 7))
        const out = big * (0.8 + 1.6 * k)
        to.air.add({ x: fist.x + Math.cos(t) * (out + long), y: fist.y + Math.sin(t) * (out + long), z: fist.z, turn: t, w: long, h: 0.1, shape: [SHAPE.streak, long, 0.055, 1], hue: GOLD, alpha: 1 - k, near: 1.6, mine: true })
      }
    })
    const lit = god ? 2.4 : 0.7 + stage * 0.42
    storm.add(0.3, (to, k) => to.ground.add({ ...storm.on(h.x + Math.cos(a) * s.reach * METER * 0.6, h.z + Math.sin(a) * s.reach * METER * 0.6, 0.05), w: lit, h: lit, shape: [SHAPE.glow, 1.5, lit, 0], hue: GOLD, alpha: (god ? 0.25 : 0.5) * (1 - k), near: 0.3 }))
  }

  draw() {
    this.storm.draw(this.sheets)
    this.sheets.ground.send()
    this.sheets.air.send()
  }
}
