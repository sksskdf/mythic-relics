import type { Foe } from '../game/run'
import type { Painter } from './draw'
import { Storm, type Sheets } from './gods'
import { METER, type Land } from './land'
import { DEEP, GOLD, Marks, RISE, SHAPE } from './marks'

/**
 * 자라는 주먹질의 빛 (#304). 몸짓은 건드리지 않고, 휘두른 주먹에서 나오는 것만 책의 칸마다 키운다.
 * 망치(1~3칸)는 벼락의 수를, 허리띠(4~5칸)는 호의 넓이와 날아가는 몸을 보탠다. 허리띠를 넣어도 벼락의 수는 그대로다.
 */
export interface Fist {
  /** 맞은 자리에서 벼락이 튄다 */
  spark: boolean
  /** 옆 몬스터로 건너가는 벼락의 수와 굵기 */
  hops: number
  thick: number
  /** 호의 반지름에 곱하는 값 */
  wide: number
  /** 맞은 몬스터가 발이 떠서 날아간다 */
  toss: boolean
}
/** 책에 찬 칸의 수마다 (여섯은 토르) */
export const FISTS: readonly Fist[] = [
  { spark: false, hops: 0, thick: 0, wide: 1, toss: false },
  { spark: true, hops: 0, thick: 0.05, wide: 1, toss: false },
  { spark: true, hops: 1, thick: 0.17, wide: 1, toss: false },
  { spark: true, hops: 3, thick: 0.1, wide: 1, toss: false },
  { spark: true, hops: 3, thick: 0.1, wide: 2, toss: false },
  { spark: true, hops: 3, thick: 0.1, wide: 2, toss: true },
  { spark: true, hops: 0, thick: 0.1, wide: 2, toss: true },
]
/** 빈 주먹의 호가 닿는 거리 (미터) */
export const ARC = 1.76
/** 번개가 다음 몬스터로 건너뛰는 거리 (미터) */
const HOP = 3.4

type At = Pick<Foe, 'x' | 'y' | 'hp'>

export class Grow {
  readonly storm: Storm
  private readonly sheets: Sheets

  constructor(painter: Pick<Painter, 'add'>, private readonly land: Land) {
    const [ground, air] = [new Marks(true, 448, 2.3, 1), new Marks(false, 448, 5.2)]
    for (const m of [ground, air]) painter.add(m.mesh)
    this.sheets = { ground, air, body: air, skin: air, dial: ground, tell: air }
    this.storm = new Storm(land)
  }

  /** first 에서 시작해 가장 가까운 것으로 n 번 건너뛴다 */
  chain<F extends At>(first: F, foes: readonly F[], n: number, fits: (f: F) => boolean = () => true): F[] {
    const out = [first]
    while (out.length <= n) {
      const from = out[out.length - 1]!
      let [best, near]: [F | undefined, number] = [undefined, HOP / METER]
      for (const f of foes) {
        const d = Math.hypot(f.x - from.x, f.y - from.y)
        if (f.hp > 0 && d < near && !out.includes(f) && fits(f)) [best, near] = [f, d]
      }
      if (!best) break
      out.push(best)
    }
    return out
  }

  /** 맞은 첫 몬스터에게서 벼락이 튀고, 칸 수만큼 옆으로 건너간다 */
  bolts(list: readonly At[], { thick, hops }: Fist) {
    const { land, storm } = this
    list.forEach((f, i) => {
      const p = land.at(f.x, f.y)
      const here = storm.on(p.x, p.z, 0.8)
      const wait = i * 0.02
      storm.burst(p.x, p.z, i || hops ? 0.5 : 0.34, wait)
      if (i) {
        const q = land.at(list[i - 1]!.x, list[i - 1]!.y)
        storm.leap(storm.on(q.x, q.z, 0.8), here, thick, 0.34, wait, 1.2)
      } else
        // 맞은 몸에서 짧은 벼락이 사방으로 튄다
        for (const [dx, dy] of [[-0.75, 0.6], [0.7, 0.75], [0.95, -0.1], [-0.6, -0.4]] as const) storm.leap(here, { x: here.x + dx * (hops ? 1 : 0.7), y: here.y + dy * (hops ? 1 : 0.7), z: here.z }, hops ? 0.055 : 0.045, 0.3, 0, 1.4)
    })
  }

  /** 하늘에서 벼락이 내리꽂힌다 */
  sky(x: number, z: number, wide: number, wait: number) {
    const { storm } = this
    const foot = storm.on(x, z)
    const lean = (((x * 7.3 + z * 3.1) % 1) - 0.5) * 3
    storm.leap({ x: x + lean, y: foot.y + 20 * RISE, z: z - 20 * DEEP }, foot, wide, 0.36, wait, 0.12, false)
    storm.add(0.36, (to, k) => to.ground.add({ ...storm.on(x, z, 0.05), w: 1, h: 1, shape: [SHAPE.glow, 1.6, 1, 0], hue: GOLD, alpha: 0.8 * (1 - k), near: 0.3 }), wait)
    storm.burst(x, z, 0.55, wait)
  }

  update(dt: number, hero: { x: number; z: number }) {
    this.storm.update(dt, hero)
  }
  draw() {
    this.storm.draw(this.sheets)
    this.sheets.ground.send()
    this.sheets.air.send()
  }
}
