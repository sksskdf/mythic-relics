import { HERO_R, type Bullet, type Foe, type Run, type RunEvent, type Telegraph } from '../game/run'
import { HERO_NEAR } from './draw'
import { METER, type Land } from './land'
import { Marks, SHAPE, TEAL, WELD, type Lights } from './marks'

/** 다가오는 위험: 돌진의 길, 내리찍는 자리, 적의 불. 규칙이 맞았다고 셈하는 자리를 그대로 그린다 */

/** 주인공의 자리(발밑의 한 점)가 이 알약 안에 들면 맞는다. 규칙의 길이로 잰다. 길이가 0이면 원이다 */
export interface Zone {
  x: number
  y: number
  x2: number
  y2: number
  r: number
  /** 때가 얼마나 찼나 (0~1). 1이면 지금 맞는다 */
  fill: number
}

/** 규칙(run.ts moveFoes)의 돌진: 멈칫하는 시간, 내달리는 시간, 빨라지는 배수 */
export const DASH = { wind: 0.45, run: 0.45, speed: 2.4 }
/** 적의 불에 맞는 반지름과, 규칙이 주인공의 몸을 재는 높이만큼 어긋난 거리 */
const FIRE_R = HERO_R + 3
const FIRE_DOWN = 4

/** 알약의 둘레까지 (안에 들면 음수) */
const gap = (z: Zone, x: number, y: number) => {
  const [dx, dy] = [z.x2 - z.x, z.y2 - z.y]
  const l = dx * dx + dy * dy
  const t = l ? Math.max(0, Math.min(1, ((x - z.x) * dx + (y - z.y) * dy) / l)) : 0
  return Math.hypot(x - z.x - dx * t, y - z.y - dy * t) - z.r
}
export const inside = (z: Zone, x: number, y: number) => gap(z, x, y) < 0

/** 돌진하려는, 또는 돌진하는 적이 남은 동안 쓸고 갈 자리. 벼르고 치는 판에서는 웅크릴 때 이미 쪽을 정한다 (game/blows.ts). 끈 판에서는 웅크린 동안 주인공을 따라 겨눈다 */
export function dashZone(f: Foe, run: Pick<Run, 'hero' | 'blows'>): Zone | null {
  if (f.kind !== 'runner' || (f.wind <= 0 && f.dashT <= 0)) return null
  const going = f.dashT > 0
  const { hero } = run
  const d = Math.hypot(hero.x - f.x, hero.y - f.y) || 1
  const [ux, uy] = going || run.blows ? [f.vx, f.vy] : [(hero.x - f.x) / d, (hero.y - f.y) / d]
  const far = f.speed * DASH.speed * (going ? f.dashT : DASH.run)
  return { x: f.x, y: f.y, x2: f.x + ux * far, y2: f.y + uy * far, r: f.r + HERO_R, fill: going ? 1 : 1 - f.wind / DASH.wind }
}

export const fireZone = (b: Bullet): Zone => ({ x: b.x, y: b.y + FIRE_DOWN, x2: b.x, y2: b.y + FIRE_DOWN, r: FIRE_R, fill: 1 })

/** 규칙이 내놓은 예고: 수호자의 것과, 벼르고 내리치는 덩치와 정예의 것 */
export const slamZone = (t: Telegraph): Zone => ({ x: t.x, y: t.y, x2: t.x2 ?? t.x, y2: t.y2 ?? t.y, r: t.shape === 'line' ? t.r / 2 + HERO_R : t.r, fill: 1 - t.t / t.total })

/** 쏘는 적이 불을 모으는 시간 (초) */
export const CHARGE = 0.7
export const charging = (f: Foe, hero: { x: number; y: number }) =>
  f.kind === 'shooter' && f.aggro && f.cd < CHARGE && Math.hypot(hero.x - f.x, hero.y - f.y) < 150 ? 1 - Math.max(0, f.cd) / CHARGE : 0

/** 불이 떠서 나는 높이 (미터) */
const FLY = 0.55

export class Danger {
  constructor(private readonly land: Land) {}

  draw(to: Lights, run: Run, foes: readonly Foe[], bullets: readonly Bullet[], near: (x: number, z: number) => boolean) {
    const alive = run.down <= 0
    const zones = run.teles.map(slamZone)
    for (const f of foes) {
      if (f.hp <= 0) continue
      const at = this.land.at(f.x, f.y)
      if (!near(at.x, at.z)) continue
      const z = alive && dashZone(f, run)
      if (z) zones.push(z)
      const k = alive ? charging(f, run.hero) : 0
      if (k > 0) this.fire(to, at.x, at.z + 0.35, 0.05 + 0.13 * k, run.t + f.id, Math.PI / 2, 0.5 + 0.5 * k, 1.05)
    }
    // 주인공에게 가까운 것부터 둘레를 잇는다: 여럿이 한꺼번에 겨누면 예고가 주인공 위에서 겹친다
    if (zones.length > 1) zones.sort((a, b) => gap(a, run.hero.x, run.hero.y) - gap(b, run.hero.x, run.hero.y))
    Marks.weld.n.value = Math.min(WELD, zones.length)
    zones.forEach((z, i) => this.zone(to, z, i))
    for (const b of bullets) {
      const z = fireZone(b)
      const at = this.land.at(z.x, z.y)
      if (!near(at.x, at.z)) continue
      // 땅을 비추는 자리가 곧 불의 진짜 자리다
      to.ground.add({ x: at.x, y: this.land.height(at.x, at.z) + 0.04, z: at.z, w: 0.75, h: 0.75, shape: [SHAPE.glow, 1.6, 0.75, 0], hue: TEAL, alpha: 0.5, near: 0.2 })
      // 내려다보는 각도만큼 화면에서는 세로가 눌린다
      this.fire(to, at.x, at.z, 0.19, run.t + b.x * 0.1, Math.atan2(-b.vy * 0.57, b.vx), 1, FLY)
    }
  }

  private zone(to: Lights, z: Zone, i: number) {
    const a = this.land.at(z.x, z.y)
    const b = this.land.at(z.x2, z.y2)
    const long = Math.hypot(b.x - a.x, b.z - a.z)
    const r = z.r * METER
    if (i < WELD) {
      Marks.weld.at.value.set([a.x, a.z, b.x - a.x, b.z - a.z], i * 4)
      Marks.weld.r.value[i] = r
    }
    const [x, w] = [(a.x + b.x) / 2, (a.z + b.z) / 2]
    const mark = { x, y: this.land.height(x, w) + 0.05, z: w, turn: Math.atan2(b.z - a.z, b.x - a.x), w: long / 2 + r + 0.12, h: r + 0.12, hue: TEAL }
    // 길은 가는 쪽으로, 원은 가운데서 둘레로 차오른다
    to.ground.add({ ...mark, shape: [SHAPE.capsule, long, r, long ? z.fill : 0], near: 0.35 })
    const full = r * Math.sqrt(z.fill)
    if (!long && full > 0.05) to.ground.add({ ...mark, w: full, h: full, shape: [SHAPE.glow, 0.35, full, 0], alpha: 0.42, near: 0.36 })
    // 떼에 덮여도 어디까지가 위험한지 보이게 테두리만 적의 몸 위로 한 번 더 그린다. 주인공은 가리지 않는다
    to.ground.add({ ...mark, shape: [SHAPE.capsule, long, r, -1], near: HERO_NEAR - 1 })
  }

  private fire(to: Lights, x: number, z: number, r: number, t: number, turn: number, alpha: number, up: number) {
    to.air.add({ x, y: this.land.height(x, z) + up, z, turn, w: r * 5, h: r * 2.2, shape: [SHAPE.fire, t % 64, r, 0], hue: TEAL, alpha, near: 0.7 })
  }
}

/** 점검용(?truth): 규칙이 셈하는 자리를 규칙의 숫자로만 겹쳐 그린다. 분홍은 적에게 맞는 자리, 흰빛은 내가 치는 자리다 */
export class Truth {
  /** 방금 친 천둥과 번개: 잠깐 남겨 그린 빛과 견준다 */
  private struck: { x: number; y: number; r: number; t: number }[] = []

  constructor(private readonly land: Land) {}

  update(events: readonly RunEvent[], dt: number) {
    for (const s of this.struck) s.t += dt
    this.struck = this.struck.filter((s) => s.t < 0.4)
    const add = (x: number, y: number, r: number) => this.struck.push({ x, y, r, t: 0 })
    for (const e of events) {
      if (e.type === 'thunder' || e.type === 'ring') add(e.x, e.y, e.r)
      // 천둥에 맞은 적의 발밑. 사건은 몸의 가운데를 알려 준다
      else if (e.type === 'hit' && e.src === 'storm') add(e.x, e.y + 6, 4)
      else if (e.type === 'bolt') {
        // 하늘에서 치는 것은 규칙이 y를 빼서 높이를 나타낸다: 땅에 닿는 마지막 점만 자리다
        const sky = e.pts.at(-1)![1] - e.pts[0]![1] >= 60 && Math.abs(e.pts.at(-1)![0] - e.pts[0]![0]) < 8
        for (const [x, y] of sky ? e.pts.slice(-1) : e.pts) add(x, y, 4)
      }
    }
  }

  draw(to: Lights, run: Run) {
    const { land } = this
    const circle = (x: number, y: number, r: number, hue: readonly [number, number, number]) => {
      const at = land.at(x, y)
      const m = r * METER
      to.ground.add({ x: at.x, y: land.height(at.x, at.z) + 0.08, z: at.z, w: m + 0.05, h: m + 0.05, shape: [SHAPE.ring, m, 0.035, 0], hue, near: 3 })
    }
    const pink = [2, 0.2, 1.6] as const
    const white = [2, 2, 2] as const
    circle(run.hero.x, run.hero.y, 1, white)
    circle(run.hero.x, run.hero.y, run.stats().reach, white)
    for (const s of this.struck) circle(s.x, s.y, s.r, white)
    // 토르의 유물: 달린 자국의 점, 닫힌 고리의 점, 줄의 두 끝
    if (run.thor) {
      const { trail, ring, line } = run.thor
      for (const p of trail) circle(p.x, p.y, 2, white)
      for (const [x, y] of ring?.loop ?? []) circle(x, y, 2, white)
      if (line) {
        circle(line.x, line.y, 3, white)
        circle(line.x2, line.y2, 3, white)
      }
    }
    for (const f of run.foes) {
      // 벼르고 치는 판에서는 내달리는 것과 아직 스치지 않은 나는 것만 닿아서 다친다. 나머지는 겨눈 자리에 서 있어야 맞는다
      const bites = !run.blows || (!f.spent && (f.dashT > 0 || f.kind === 'bat'))
      if (f.kind !== 'boss' && bites) circle(f.x, f.y, f.r + HERO_R, pink)
      if (f.blow) circle(f.blow.x, f.blow.y, f.blow.r, pink)
    }
    // 수호자의 예고 (밤숲의 현자는 원만 쓴다). 덩치와 정예의 것은 위에서 그린 겨눈 자리와 겹친다
    for (const t of run.teles) circle(t.x, t.y, t.r, pink)
    for (const b of run.bullets) circle(b.x, b.y + FIRE_DOWN, FIRE_R, pink)
  }
}
