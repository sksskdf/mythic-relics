import { describe, expect, it } from 'vitest'

import { BEAR_FUSE, FIST, HERO_BODY, M } from '../src/game/bear'
import type { RunEvent } from '../src/game/run'
import { BEAR } from '../src/data/world'
import { DROP_MAX, FALL, Found, TAKE, WEAR } from '../src/look3d/intro/found'
import { MIMICS, type Go, type Mimic } from '../src/look3d/intro/mimics'
import { REGION } from '../src/look3d/start'
import { LEVEL, openRun } from './bear-run'

/** 규칙 위에서 곰과 끝까지 싸운다. 흉내 넷은 이슈 #302의 표와 같다 */

const DT = 1 / 60
function fight(seed: number, go: Go, seconds = 90) {
  const run = openRun(seed)
  const max = run.hero.max
  const events: (RunEvent & { at: number })[] = []
  let low = max
  let touched = 0
  let t = 0
  for (; t < seconds && run.bear; t += DT) {
    run.move = go(run)
    const was = run.hero.hp
    run.step(DT)
    low = Math.min(low, run.hero.hp)
    const now = run.events.splice(0)
    if (run.hero.hp < was - 1e-6 && !now.some((e) => e.type === 'slam')) touched++
    for (const e of now) events.push({ ...e, at: t })
  }
  const count = (f: (e: RunEvent) => boolean) => events.filter(f).length
  return { run, t, max, low, touched, events, hits: count((e) => e.type === 'hurt'), aims: count((e) => e.type === 'bear' && e.phase === 'aim'), fists: count((e) => e.type === 'swing') }
}
const middle = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!
const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1)
const all = (name: Mimic) => SEEDS.map((s) => fight(s, MIMICS[name](s)))
const row = (name: Mimic, r: ReturnType<typeof fight>[]) =>
  console.log(`${name}: ${Math.min(...r.map((x) => x.t)).toFixed(1)}~${middle(r.map((x) => x.t)).toFixed(1)}~${Math.max(...r.map((x) => x.t)).toFixed(1)}초, 맞은 수 ${Math.min(...r.map((x) => x.hits))}~${middle(r.map((x) => x.hits))}~${Math.max(...r.map((x) => x.hits))}, 겨눈 수 ${Math.min(...r.map((x) => x.aims))}~${Math.max(...r.map((x) => x.aims))}, 주먹 ${middle(r.map((x) => x.fists))}, 가장 낮은 체력 ${(Math.min(...r.map((x) => x.low / x.max)) * 100).toFixed(0)}%`)

describe('곰과의 첫 싸움', () => {
  it('봇: 15~30초에 이기고, 싸움마다 두 번 넘게 겨누고, 맞는 것은 한 번 아래다', () => {
    const r = all('봇')
    row('봇', r)
    expect(Math.min(...r.map((x) => x.t))).toBeGreaterThan(15)
    expect(Math.max(...r.map((x) => x.t))).toBeLessThan(30)
    expect(Math.min(...r.map((x) => x.aims))).toBeGreaterThanOrEqual(2)
    expect(middle(r.map((x) => x.hits))).toBeLessThanOrEqual(1)
  })
  it.each([
    ['곧게 걷기', 45],
    ['가만히 서기', 45],
    ['달아나기', 60],
  ] as const)('%s: %d초 안에 곰이 무너지고, 쓰러지지 않는다', (name, limit) => {
    const r = all(name)
    row(name, r)
    expect(Math.max(...r.map((x) => x.t))).toBeLessThan(limit)
    expect(Math.min(...r.map((x) => x.low / x.max))).toBeGreaterThanOrEqual(BEAR.floor - 1e-9)
    if (name !== '달아나기') expect(Math.min(...r.map((x) => x.hits))).toBeGreaterThanOrEqual(1)
  })

  it('어느 쪽으로 달아나도 곰이 나무에 걸려 멈추지 않는다', () => {
    const r = Array.from({ length: 300 }, (_, i) => fight(i + 1, MIMICS.달아나기(i + 1)))
    row('달아나기', r)
    expect(r.filter((x) => x.t >= 60).map((x) => x.t)).toEqual([])
  }, 30000)

  it('닿거나 밀리는 것으로는 체력이 깎이지 않는다', () => {
    for (const mimic of Object.values(MIMICS)) for (const seed of [1, 2, 3]) expect(fight(seed, mimic(seed)).touched).toBe(0)
  })

  // 달아나다 나무에 등이 막힌 씨앗 4 · 25 · 59는 곰의 등뼈 바로 위에 놓여 1.4미터까지 파묻히던 것이다
  it.each(Object.keys(MIMICS) as Mimic[])('%s: 겨누며 일어서는 곰의 몸에 주인공이 파묻히지 않는다', (name) => {
    const deep: string[] = []
    for (let seed = 1; seed <= 60; seed++) {
      const run = openRun(seed)
      const go = MIMICS[name](seed)
      for (let t = 0; t < 60 && run.bear; t += 1 / 60) {
        run.move = go(run)
        run.step(1 / 60)
        if (!run.bear || run.bear.mind.phase !== 'aim') continue
        const over = -(run.bear.mind.nearest(run.hero).gap - HERO_BODY) / M
        // 주인공의 몸은 지름이 0.52미터다
        if (over > 0.4) deep.push(`씨앗 ${seed} ${t.toFixed(1)}초 ${over.toFixed(2)}미터`)
      }
    }
    expect(deep).toEqual([])
  })
  it.each(Object.keys(MIMICS) as Mimic[])('%s: 곰이 한 장 만에 옆으로 튀지 않는다', (name) => {
    const jumps: string[] = []
    for (const seed of SEEDS) {
      const run = openRun(seed)
      const go = MIMICS[name](seed)
      for (let t = 0; t < 60 && run.bear; t += DT) {
        const { body, phase } = run.bear.mind
        const was = { x: body.x, y: body.y }
        run.move = go(run)
        run.step(DT)
        const far = Math.hypot(body.x - was.x, body.y - was.y) / M
        if (far > 0.35) jumps.push(`씨앗 ${seed} ${t.toFixed(1)}초 ${phase} ${far.toFixed(2)}미터`)
      }
    }
    expect(jumps).toEqual([])
  })
  it('곰은 주인공을 화면에서 가린 채로 일어서지 않는다', () => {
    for (const mimic of Object.values(MIMICS))
      for (const seed of SEEDS) {
        const run = openRun(seed)
        const go = mimic(seed)
        for (let t = 0; t < 60 && run.bear; t += DT) {
          run.move = go(run)
          run.step(DT)
          if (!run.events.splice(0).some((e) => e.type === 'bear' && e.phase === 'aim')) continue
          const { body } = run.bear!.mind
          const [dx, dy] = [Math.abs(body.x - run.hero.x) / M, (body.y - run.hero.y) / M]
          expect(dy > 2.4 && dx < 1.7, `씨앗 ${seed} ${t.toFixed(1)}초`).toBe(false)
        }
      }
  })

  it('구슬도 신앙도 레벨도 주지 않고, 둘레에는 아무도 나오지 않는다', () => {
    const { run, events } = fight(1, MIMICS.봇(1))
    expect(run.bear).toBeNull()
    expect([run.gems.length, run.meta.faith, run.level, run.kills, run.pickQueue.length, run.foes.length]).toEqual([0, 0, LEVEL, 0, 0, 0])
    expect(events.filter((e) => e.type === 'kill').map((e) => e.type === 'kill' && e.kind)).toEqual(['bear'])
    // 책을 끼기 전에는 그대로 있어도 아무도 오지 않고, 성소 곁에서도 낫지 않는다
    const s = run.map.shrines[REGION]!
    Object.assign(run.hero, { x: s.x + 20, y: s.y, hp: run.hero.max / 2 })
    run.move = { x: 0, y: 0 }
    for (let i = 0; i < 600; i++) run.step(DT)
    expect(run.foes.length).toBe(0)
    expect(run.hero.hp / run.hero.max).toBeLessThan(0.55)
    // 끼면 무리가 깨어난다
    run.wake()
    for (let i = 0; i < 30; i++) run.step(DT)
    expect(run.foes.length).toBeGreaterThan(0)
  })

  it('겨누던 곰이 쓰러지면 땅의 원이 그 자리에서 사라진다', () => {
    const run = openRun(1)
    while (!run.teles.length) run.step(DT)
    expect(run.teles[0]!.total).toBeCloseTo(BEAR_FUSE)
    run.hurtFoe(run.bear!.foe, 1e9, '#fff', false)
    expect(run.teles.length).toBe(0)
    const hp = run.hero.hp
    for (let i = 0; i < 180; i++) run.step(DT)
    expect(run.hero.hp).toBeGreaterThanOrEqual(hp)
    expect(run.events.some((e) => e.type === 'slam')).toBe(false)
  })

  it('맨주먹은 몸 끝에서 0.6미터 안에서만 나가고, 곰은 주먹에 밀리지 않는다', () => {
    const run = openRun(3)
    const go = MIMICS.봇(3)
    for (let t = 0; t < 40 && run.bear; t += DT) {
      run.move = go(run)
      const bear = run.bear
      run.step(DT)
      for (const e of run.events.splice(0)) if (e.type === 'swing') expect((bear.mind.nearest(run.hero).gap - HERO_BODY) / M).toBeLessThan(FIST + 0.25)
      if (run.bear) expect([run.bear.foe.kx, run.bear.foe.ky]).toEqual([0, 0])
    }
  })
})

describe('곰이 떨어뜨린 책', () => {
  /** 곰을 이긴 뒤로 seconds 초. log 는 차례가 바뀐 때 (무너진 뒤로, 초) */
  function after(name: Mimic, seed: number, seconds = 12) {
    const run = openRun(seed)
    const found = new Found()
    const go = MIMICS[name](seed)
    const log: Record<string, number> = {}
    let [t, far, moved] = [0, 0, 0]
    for (; t < 90 && run.bear; t += DT) {
      run.move = go(run, found)
      run.step(DT)
      found.step(run, DT)
    }
    for (let i = 0; i < seconds / DT; i++) {
      const was = { ...run.hero }
      const { phase, holds, spot } = found
      run.move = holds ? { x: 0, y: 0 } : go(run, found)
      run.step(DT)
      if (holds) moved = Math.max(moved, Math.hypot(run.hero.x - was.x, run.hero.y - was.y) / M)
      found.step(run, DT)
      if (!spot && found.spot) far = Math.hypot(found.spot.x - run.hero.x, found.spot.y - run.hero.y) / M
      if (found.phase !== phase) log[found.phase] = found.t
      if (found.phase === 'worn') break
    }
    return { run, found, log, far, moved }
  }
  it.each(['봇', '곧게 걷기'] as const)('%s: 다가가면 저절로 끼고, 끼는 동안 서 있다가 책 메뉴가 뜨면 판이 열린다', (name) => {
    for (const seed of SEEDS) {
      const { run, found, log, far, moved } = after(name, seed)
      expect(found.phase, `씨앗 ${seed}`).toBe('worn')
      expect(far).toBeLessThanOrEqual(DROP_MAX)
      expect(far).toBeGreaterThan(TAKE + 0.3)
      // 이름표가 다 뜨고 1초 동안은 책 위에 서 있어도 끼지 않는다
      expect(log.wears!).toBeGreaterThanOrEqual(FALL.named + 1)
      expect(log.worn! - log.wears!).toBeCloseTo(WEAR.done, 1)
      expect(moved).toBeLessThan(0.02)
      expect(run.prelude).toBe(false)
    }
  })
  it.each(['가만히 서기', '달아나기'] as const)('%s: 책이 걸어갈 수 있는 데에 놓이고, 다가갈 때까지 기다린다', (name) => {
    for (const seed of SEEDS) {
      const { run, found, far } = after(name, seed)
      expect(found.phase, `씨앗 ${seed}`).toBe('lies')
      expect(run.prelude).toBe(true)
      expect(far).toBeLessThanOrEqual(DROP_MAX)
      const { hero } = run
      for (let k = 0; k <= 1; k += 0.05) expect(run.blocked(hero.x + (found.spot!.x - hero.x) * k, hero.y + (found.spot!.y - hero.y) * k)).toBe(false)
    }
  })
  it('곰과 다시 싸우면 책은 사라진다', () => {
    const { run, found } = after('가만히 서기', 1, 3)
    run.meetBear(run.hero.x + 100, run.hero.y, Math.PI)
    found.step(run, DT)
    expect([found.phase, found.spot]).toEqual(['none', null])
  })
})
