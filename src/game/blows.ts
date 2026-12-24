import type { FoeKind } from '../data/world'
import { HERO_R, type Foe, type Run, type Telegraph } from './run'

/**
 * 닿기만 해서는 다치지 않고, 눈에 보이게 칠 때만 다친다. 스위치를 켠 판에만 있다 (Rules.blows, 안 켜면 run.blows 는 null).
 * 작은 것은 젖혔다가 뛰어들며 들이받고, 큰 것과 유물을 지닌 것은 젖혔다가 내리치고, 내달리는 것은 부딪힐 때, 나는 것은 스칠 때 한 번 친다.
 * 겨눈 자리는 벼르기 시작할 때 주인공의 발밑에 박혀 움직이지 않는다: 걸어 나오면 맞지 않는다.
 * 그림은 Foe.blow (벼르는 동안)와 blow 사건 (친 순간)을 읽는다. 수호자와 곰은 여기 들지 않는다.
 */

/** 벼르기와 쉬기(초), 한 대(Foe.dmg 의 몇 배), 맞는 자리의 반지름, 몸이 이만큼 안에 들면 벼르기 시작한다, 한꺼번에 벼르는 수 */
export const BLOW = {
  small: { wind: 0.4, rest: 1, dmg: 0.8, r: 6.5, near: 18, most: 2 },
  big: { wind: 0.8, rest: 2, dmg: 1.2, r: 24, near: 12, most: 1 },
}
/** 작은 것이 뛰어드는 시간: 벼르기의 끝에 든다 (초) */
export const HOP = 0.12
/** 뛰어들어 멈추는 자리: 몸과 몸 사이에 이만큼 남긴다. 숙인 머리가 겨눈 자리에 닿는다 */
const BEFORE = 4
/** 내달리다 부딪힌 한 대, 날다 스친 한 대 */
export const RAM = 0.25
export const GRAZE = 0.3
/** 겨눈 몸이 밀려났을 때 다시 벼르기까지 (초) */
const SHAKEN = 0.3
/** 걸어 들어온 주인공에게 밀려나는 가장 큰 빠르기. 벼르는 큰 것은 버티고 서서 이만큼만 밀린다: 그쪽으로는 주인공도 그만큼 느려진다 */
const YIELD = 130
const FIRM = 12

const SIZE: Partial<Record<FoeKind, keyof typeof BLOW>> = { grunt: 'small', brute: 'big', elite: 'big' }

export class Blows {
  /** 지금 벼르는 것들 */
  private readonly winding = new Set<Foe>()

  constructor(private readonly run: Run) {}

  /** 버티고 선 몸: 벼르는 큰 것과 웅크린 것은 맞아도 밀려나지 않는다 */
  firm(f: Foe) {
    return (f.kind === 'runner' && f.wind > 0) || (!!f.blow && SIZE[f.kind] === 'big')
  }
  /** 이 예고를 여기서 셈하나 */
  owns(t: Telegraph) {
    for (const f of this.winding) if (f.blow === t) return true
    return false
  }
  /** 벼르던 것을 그만둔다: 땅의 자리도 바로 사라진다 */
  cut(f: Foe) {
    const { run } = this
    if (!this.winding.delete(f)) return
    run.teles = run.teles.filter((t) => t !== f.blow)
    f.blow = undefined
  }
  clear() {
    for (const f of this.winding) this.cut(f)
  }
  /** 맞아서 밀려났다: 작은 것은 처음부터 다시 벼른다 */
  shake(f: Foe) {
    if (SIZE[f.kind] !== 'small') return
    this.cut(f)
    f.cd = Math.max(f.cd, SHAKEN)
  }

  /** 닿았다: 내달리던 것과 나는 것만 한 번 친다 */
  touch(f: Foe) {
    const k = f.kind === 'bat' ? GRAZE : f.dashT > 0 ? RAM : 0
    if (!k || f.spent) return
    f.spent = true
    // 돌진은 닿기 전에 쇠장갑이 받는다 (thor.ts)
    if (f.kind !== 'bat' || !this.run.thor?.parry(f, 'dash')) this.run.hurtHero(f.dmg * k, f, false)
  }

  /** 적들이 움직인 뒤에 한 번 */
  step(dt: number, foes: readonly Foe[]) {
    const { run } = this
    for (const f of this.winding) if (f.hp <= 0 || f.stone > 0 || run.thor?.pulls(f) || !run.foes.includes(f)) this.cut(f)
    if (run.down > 0) return
    this.bodies(dt, foes)
    for (const f of this.winding) {
      if (SIZE[f.kind] === 'small') this.hop(f, dt)
      if ((f.blow!.t -= dt) <= 0) this.land(f)
    }
    this.turns(dt, foes)
  }

  /** 주인공이 걸어 들어가면 몬스터가 밀려난다. 내달리는 것과 나는 것은 지나간다 */
  private bodies(dt: number, foes: readonly Foe[]) {
    const { run } = this
    const { hero: h, move } = run
    for (const f of foes) {
      if (f.hp <= 0 || f.stone > 0 || f.kind === 'bat' || f.kind === 'boss' || f.wind > 0 || f.dashT > 0) continue
      const [dx, dy] = [f.x - h.x, f.y - h.y]
      const d = Math.hypot(dx, dy) || 1
      const deep = f.r + HERO_R - d
      if (deep <= 0) continue
      const [ux, uy] = [dx / d, dy / d]
      const into = h.moving && move.x * ux + move.y * uy > 0
      const firm = this.firm(f)
      const gives = Math.min(deep, (firm ? FIRM : YIELD) * dt)
      run.slide(f, ux * gives, uy * gives)
      if (!into) continue
      // 버티는 몸에는 걸어 들어온 만큼만 막힌다: 서 있는 주인공을 밀지는 않는다
      if (firm) {
        const back = Math.min(deep - gives, run.stats().speed * dt)
        run.slide(h, -ux * back, -uy * back)
      }
      // 벼르는 작은 것에 걸어 들어가면 끊긴다. 쇠장갑이면 닿는 순간 받아 낸다
      else if (f.blow) {
        const caught = run.thor?.parry(f, 'dash')
        this.shake(f)
        if (caught) f.cd = BLOW.small.rest
      }
    }
  }

  /** 작은 것은 겨눈 자리의 바로 앞까지 뛰어든다 */
  private hop(f: Foe, dt: number) {
    const b = f.blow!
    if (b.t > HOP) return
    const [dx, dy] = [b.x - f.x, b.y - f.y]
    const d = Math.hypot(dx, dy)
    const go = Math.max(0, d - f.r - HERO_R - BEFORE) * Math.min(1, dt / b.t)
    if (go > 0) this.run.slide(f, (dx / d) * go, (dy / d) * go)
  }

  /** 다 별렀다: 겨눈 자리를 친다 */
  private land(f: Foe) {
    const { run } = this
    const { hero: h, thor } = run
    const b = f.blow!
    const big = SIZE[f.kind] === 'big'
    this.cut(f)
    f.cd = BLOW[big ? 'big' : 'small'].rest
    run.events.push({ type: 'blow', id: f.id, x: b.x, y: b.y, r: b.r, big })
    const inside = Math.hypot(h.x - b.x, h.y - b.y) < b.r
    if ((inside || thor?.reaches(f)) && thor?.parry(f, big ? 'slam' : 'dash')) return
    if (inside) run.hurtHero(b.dmg, f, big)
  }

  /** 가까운 것부터 벼를 차례를 얻는다 */
  private turns(dt: number, foes: readonly Foe[]) {
    const { run } = this
    const h = run.hero
    const ready: { f: Foe; d: number }[] = []
    for (const f of foes) {
      const size = SIZE[f.kind]
      if (!size || f.hp <= 0 || f.blow || (f.cd -= dt) > 0 || !f.aggro || f.stone > 0 || run.thor?.pulls(f)) continue
      const d = Math.hypot(f.x - h.x, f.y - h.y) - f.r - HERO_R
      if (d < BLOW[size].near) ready.push({ f, d })
    }
    ready.sort((a, b) => a.d - b.d)
    for (const { f } of ready) {
      const size = SIZE[f.kind]!
      const n = BLOW[size]
      let busy = 0
      for (const o of this.winding) if (SIZE[o.kind] === size) busy++
      if (busy >= n.most) continue
      f.blow = { x: h.x, y: h.y, r: n.r, t: n.wind, total: n.wind, dmg: f.dmg * n.dmg, by: f.id }
      this.winding.add(f)
      if (size === 'big') run.teles.push(f.blow)
    }
  }
}
