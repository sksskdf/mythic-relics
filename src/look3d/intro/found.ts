import { M, type Spot } from '../../game/bear'
import type { Run } from '../../game/run'

/**
 * 곰이 떨어뜨린 책: 어디에 떨어지고, 언제부터 낄 수 있고, 언제 다시 걷는지만 센다. 그림을 모른다: 데모(start.ts)와 시험이 같은 것을 돌린다.
 *
 * 끼우는 법: 규칙이 dt 초 나아간 뒤마다 step(run, dt). holds 인 동안에는 주인공을 세워 둔다. 책 메뉴가 다 떠오르면 스스로 run.wake(true) 를 부른다: 첫 무리와만 싸운다
 */

/** 곰이 무너진 뒤로 (초): 짚 속에서 튀어나옴, 땅에 닿음, 이름표가 뜨기 시작함, 다 뜸, 낄 수 있음 */
export const FALL = { out: 0.6, land: 1.35, name: 1.45, named: 1.75, ready: 2.75 }
/** 책에 닿은 뒤로 (초): 손앞까지 떠오름, 등으로 날기 시작, 등에 붙음, 책 메뉴가 뜨기 시작함, 다 떠서 다시 걸음 */
export const WEAR = { hand: 0.6, fly: 0.95, home: 1.55, menu: 1.65, done: 2.45 }
/** 이 안에 들면 저절로 낀다 (미터) */
export const TAKE = 1.1
/** 주인공에게서 이 안에 떨어진다 (미터) */
export const DROP_MAX = 3

/** none 곰이 서 있다, falls 떨어지는 중, lies 놓였다, wears 끼는 중, worn 꼈다 */
export type FoundPhase = 'none' | 'falls' | 'lies' | 'wears' | 'worn'

/** 곰의 껍질이 흩어져 눕는 넓이 (미터): 그 바깥이면 책이 묻히지 않는다 */
const HEAP = 4.6

type Ground = Pick<Run, 'blocked'>
const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y) / M
/** 두 자리 사이를 곧게 걸을 수 있나 */
function clear(g: Ground, a: Spot, b: Spot) {
  const n = Math.ceil(gap(a, b) / 0.15)
  for (let i = 1; i <= n; i++) if (g.blocked(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n)) return false
  return true
}
/** 책이 떨어질 자리: 주인공이 곧게 걸어갈 수 있고, 곰의 짚 더미에 묻히지 않고, 앞에 선 나무에 가리지 않고, 되도록 주인공보다 이쪽인 데 */
export function dropAt(g: Ground, hero: Spot, bear: Spot): Spot {
  const to = Math.atan2(bear.y - hero.y, bear.x - hero.x)
  let best: { spot: Spot; bad: number } | undefined
  for (const far of [2.2, 1.9, 2.5, 2.8, 1.6])
    for (let i = 0; i < 24; i++) {
      const a = to + (i / 24) * Math.PI * 2
      const spot = { x: hero.x + Math.cos(a) * far * M, y: hero.y + Math.sin(a) * far * M }
      if (g.blocked(spot.x, spot.y) || !clear(g, hero, spot)) continue
      let bad = Math.abs(far - 2.2) * 0.5 + (1 - Math.cos(a - to)) * 0.3 + Math.max(0, HEAP - gap(spot, bear)) * 1.2 + Math.max(0, (hero.y - spot.y) / M) * 0.25
      for (let k = 0; k < 8; k++) if (g.blocked(spot.x + Math.cos((k * Math.PI) / 4) * 0.7 * M, spot.y + Math.sin((k * Math.PI) / 4) * 0.7 * M)) bad += 0.4
      for (const down of [1.2, 1.8, 2.4]) if (g.blocked(spot.x, spot.y + down * M)) bad += 0.6
      if (!best || bad < best.bad) best = { spot, bad }
    }
  return best?.spot ?? { x: hero.x, y: hero.y }
}

export class Found {
  phase: FoundPhase = 'none'
  /** 곰이 무너진 뒤로, 책에 닿은 뒤로 흐른 시간 (초) */
  t = 0
  since = 0
  /** 책이 떨어진(떨어질) 자리와, 곰이 무너진 자리 */
  spot: Spot | null = null
  from: Spot = { x: 0, y: 0 }
  private met = false

  /** outside 는 막히지 않았어도 주인공이 갈 수 없는 자리: 책이 거기에 떨어지면 끼지 못한다 */
  constructor(private readonly outside: (x: number, y: number) => boolean = () => false) {}

  /** 끼는 동안에는 걷지 못한다 */
  get holds() {
    return this.phase === 'wears'
  }
  /** 이름표가 다 뜨고 1초가 지났다 */
  get ready() {
    return this.phase === 'lies' && this.t >= FALL.ready
  }

  /** 책은 다시 곰의 짚 속에 있다 */
  reset() {
    Object.assign(this, { phase: 'none', t: 0, since: 0, spot: null, met: false })
  }

  step(run: Run, dt: number) {
    const { hero, bear } = run
    if (bear) {
      // 곰과 다시 싸우면 처음부터다
      if (this.phase !== 'none') this.reset()
      this.met = true
      this.from = { x: bear.mind.body.x, y: bear.mind.body.y }
      return
    }
    if (!this.met) return
    this.t += dt
    if (this.phase === 'none') this.phase = 'falls'
    if (!this.spot && this.t >= FALL.out) this.spot = dropAt({ blocked: (x, y) => run.blocked(x, y) || this.outside(x, y) }, hero, this.from)
    if (this.phase === 'falls' && this.t >= FALL.land) this.phase = 'lies'
    if (this.ready && gap(hero, this.spot!) < TAKE) this.phase = 'wears'
    else if (this.phase === 'wears' && (this.since += dt) >= WEAR.done) {
      this.phase = 'worn'
      this.met = false
      run.wake(true)
    }
  }
}
