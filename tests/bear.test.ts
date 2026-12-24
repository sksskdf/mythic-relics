import { describe, expect, it } from 'vitest'

import { BEAR_FUSE, BEAR_TIME, BEAR_ZONE, BearMind, FIST, HERO_BODY, M, type BearCue, type Ground, type Spot } from '../src/game/bear'
import { isWalk, MAP_H, regionX0 } from '../src/game/map'
import { HERO_R, worldMap } from '../src/game/run'
import { METER } from '../src/look3d/land'

/** 곰의 차례와 시간만 본다. 맨손의 피해와 네 흉내의 표는 규칙에 이은 뒤 진짜 판(Run)에서 잰다 */

const DT = 1 / 60
/** 데모의 주인공이 걷는 빠르기 (초속 미터) */
const WALK = 3.536
const map = worldMap()
/** 밤숲 지역의 서쪽 끝에서 x미터, 길 한가운데에서 z미터인 자리 */
const at = (x: number, z: number): Spot => ({ x: regionX0(6) + x * M, y: MAP_H / 2 + z * M })

/** 조작이 넘어온 자리에서 시작하는 판. go 는 주인공이 걷고 싶은 쪽 */
function bout(go: (s: { hero: Spot; mind: BearMind; t: number }) => Spot | null, seconds = 30) {
  const hero = at(15, -0.35)
  const mind = new BearMind({ ...at(19, -0.4), face: Math.PI }, hero)
  const g: Ground = {
    hero,
    blocked: (x, y) => !isWalk(map, x, y),
    slide(who, dx, dy) {
      if (dx && !g.blocked(who.x + dx, who.y)) who.x += dx
      if (dy && !g.blocked(who.x, who.y + dy)) who.y += dy
    },
  }
  const log: { t: number; cue: BearCue; hero: Spot; bear: Spot }[] = []
  const track: { t: number; hero: Spot; bear: Spot; phase: string; gap: number }[] = []
  let aimed: Spot | null = null
  let hits = 0
  let slams = 0
  for (let t = 0; t < seconds; t += DT) {
    const v = go({ hero, mind, t })
    const d = v && Math.hypot(v.x, v.y)
    if (v && d) g.slide(hero, (v.x / d) * WALK * M * DT, (v.y / d) * WALK * M * DT)
    for (const cue of mind.step(DT, g)) {
      log.push({ t, cue, hero: { ...hero }, bear: { x: mind.body.x, y: mind.body.y } })
      if (cue.type === 'aim') aimed = { x: cue.x, y: cue.y }
      if (cue.type === 'stuck') {
        slams++
        if (Math.hypot(hero.x - aimed!.x, hero.y - aimed!.y) < BEAR_ZONE * M) hits++
      }
    }
    track.push({ t, hero: { ...hero }, bear: { x: mind.body.x, y: mind.body.y }, phase: mind.phase, gap: mind.nearest(hero).gap })
  }
  return { log, track, hits, slams, when: (type: string) => log.filter((l) => l.cue.type === type).map((l) => l.t) }
}
const away = ({ hero, mind }: { hero: Spot; mind: BearMind }) => ({ x: hero.x - mind.body.x, y: hero.y - mind.body.y })
const toward = ({ hero, mind }: { hero: Spot; mind: BearMind }) => ({ x: mind.body.x - hero.x, y: mind.body.y - hero.y })
const metres = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y) / M

describe('곰의 차례', () => {
  it('길이와 주인공의 몸이 규칙과 그림의 것과 같다', () => {
    expect(HERO_BODY).toBe(HERO_R)
    expect(M * METER).toBeCloseTo(1)
  })

  it('조작이 넘어온 뒤 2.5초, 또는 1미터를 걸을 때까지는 천천히 다가오고 밀지 않는다', () => {
    const still = bout(() => null, 6)
    expect(still.when('come')[0]).toBeCloseTo(2.5, 1)
    expect(metres(still.track[0]!.bear, still.track[Math.round(2.4 / DT)]!.bear)).toBeLessThan(1.3)
    // 옆으로 걸으면 1미터에서 온다. 그때까지 주인공은 걸은 만큼 움직인다
    const moved = bout(() => ({ x: 0, y: 1 }), 2)
    expect(moved.when('come')[0]).toBeCloseTo(1 / WALK, 1)
    const i = Math.round(moved.when('come')[0]! / DT)
    expect(metres(moved.track[i]!.hero, at(15, -0.35))).toBeGreaterThan(0.95)
  })

  it('가만히 있으면 와서 밀고, 겨누고, 내리친다. 걸리는 시간은 적어 둔 그대로다', () => {
    const { log, when } = bout(() => null, 14)
    expect(log.map((l) => l.cue.type).slice(0, 7)).toEqual(['come', 'shove', 'aim', 'strike', 'stuck', 'rest', 'come'])
    const [shove, aim, strike, stuck, rest] = (['shove', 'aim', 'strike', 'stuck', 'rest'] as const).map((k) => when(k)[0]!) as [number, number, number, number, number]
    expect(aim - shove).toBeCloseTo(BEAR_TIME.shove, 1)
    expect(strike - aim).toBeCloseTo(2, 1)
    expect(stuck - aim).toBeCloseTo(BEAR_FUSE, 1)
    expect(rest - stuck).toBeCloseTo(BEAR_TIME.stuck, 1)
    // 밀린 것이 눈에 보인다
    expect(metres(log[1]!.hero, log[2]!.hero)).toBeGreaterThan(0.8)
  })

  it('몸은 겹치지 않고, 주인공은 막힌 데로 밀려나지 않는다', () => {
    for (const go of [() => null, toward, away, ({ t }: { t: number }) => ({ x: Math.cos(t), y: Math.sin(t * 1.7) }), () => ({ x: 1, y: 0 }), () => ({ x: 0, y: -1 })]) {
      const { track } = bout(go, 30)
      // 털끝은 스칠 수 있다
      expect(Math.min(...track.map((f) => f.gap - HERO_BODY))).toBeGreaterThan(-0.15 * M)
      expect(track.every((f) => isWalk(map, f.hero.x, f.hero.y))).toBe(true)
      // 밀릴 때도 순간이동하지 않는다
      expect(Math.max(...track.slice(1).map((f, i) => metres(f.hero, track[i]!.hero)))).toBeLessThan(0.25)
    }
  })

  it('원의 한가운데에 서 있다가 0.3초 뒤에 평소 걸음으로 비키면, 곰 쪽만 아니면 어느 쪽으로 걸어도 맞지 않는다', () => {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      const face = { a: 0 }
      const r = bout(({ mind, hero }) => {
        if (mind.phase === 'aim' && mind.since < DT * 2) face.a = Math.atan2(mind.body.y - hero.y, mind.body.x - hero.x)
        if ((mind.phase !== 'aim' && mind.phase !== 'strike') || mind.since < (mind.phase === 'aim' ? 0.3 : 0)) return null
        return { x: Math.cos(face.a + a), y: Math.sin(face.a + a) }
      }, 9)
      expect(r.slams, `${i}`).toBeGreaterThan(0)
      // 곰의 몸에 막히는 쪽: 정면에서 좌우 45도
      if (Math.cos(a) < 0.7) expect(r.hits, `${Math.round((a * 180) / Math.PI)}도`).toBe(0)
    }
  })

  it('가만히 서 있으면 내리치기에 맞는다', () => {
    const r = bout(() => null, 20)
    expect(r.slams).toBeGreaterThanOrEqual(2)
    expect(r.hits).toBe(r.slams)
  })

  it('달아나면 앞을 막고 되민다: 길 끝까지 달아나지 못한다', () => {
    const r = bout(away, 60)
    expect(r.when('shove').length).toBeGreaterThan(1)
    // 겨누고 박혀 있는 동안 멀어진 것도 곧 따라잡는다
    const lost = r.track.filter((f) => metres(f.hero, f.bear) > 8).length / r.track.length
    expect(lost).toBeLessThan(0.35)
    // 왼쪽으로만 달려도 숲의 서쪽 끝(1.6미터)에 닿기 전에 곰이 앞에 선다
    const west = bout(() => ({ x: -1, y: 0 }), 6)
    const first = west.track.find((f) => f.bear.x < f.hero.x - 2.5 * M)
    expect((first!.hero.x - regionX0(6)) / M).toBeGreaterThan(4)
  })

  it('달아나는 쪽이 조금씩 달라도 1분에 세 번 넘게 앞을 막아서 겨눈다', () => {
    for (let i = 0; i < 12; i++) {
      const r = bout((s) => {
        const v = away(s)
        const a = Math.atan2(v.y, v.x) + 0.5 * Math.sin(s.t * 1.3 + i)
        return { x: Math.cos(a), y: Math.sin(a) }
      }, 60)
      expect(r.slams, `${i}`).toBeGreaterThan(2)
    }
  })

  it('맨주먹이 닿을 틈이 있다: 내리친 뒤 박힌 동안 곰 쪽으로 걸으면 몸 끝에서 0.6미터 안에 든다', () => {
    const r = bout(({ mind, hero }) => (mind.phase === 'stuck' ? toward({ mind, hero }) : mind.phase === 'aim' && mind.since > 0.3 && mind.since < 1.4 ? { x: 0, y: 1 } : null), 9)
    const stuck = r.track.filter((f) => f.phase === 'stuck')
    expect(stuck.filter((f) => f.gap - HERO_BODY < FIST * M).length * DT).toBeGreaterThan(0.6)
  })

  it('곰은 화면에서 주인공을 가리며 아래에 서지 않는다', () => {
    for (const go of [() => null, toward, ({ mind }: { mind: BearMind }) => (mind.phase === 'aim' ? { x: 0.2, y: -1 } : null)]) {
      const { track } = bout(go, 30)
      const aiming = track.filter((f) => f.phase === 'aim')
      expect(aiming.filter((f) => (f.bear.y - f.hero.y) / M > 1.6).length / aiming.length).toBeLessThan(0.25)
    }
  })
})
