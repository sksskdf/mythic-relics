import { describe, expect, it } from 'vitest'

import { BEAR_FUSE, FIST, HERO_BODY, M } from '../src/game/bear'
import { Run, type RunEvent } from '../src/game/run'
import { BEAR } from '../src/data/world'
import { openBear } from '../src/look3d/intro/begin'
import { nightMeta, REGION } from '../src/look3d/start'

/** 규칙 위에서 곰과 끝까지 싸운다. 흉내 넷은 이슈 #302의 표와 같다 */

const DT = 1 / 60
const LEVEL = 24
function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}
export function openRun(seed: number) {
  const { carry: _, ...meta } = nightMeta()
  const run = new Run(meta, seeded(seed), undefined, { thor: { kills: 40 }, sure: true, prelude: true })
  openBear(run, REGION, LEVEL)
  return run
}

type Go = (run: Run) => { x: number; y: number }
const none = { x: 0, y: 0 }
const to = (run: Run, x: number, y: number) => ({ x: x - run.hero.x, y: y - run.hero.y })
const toBear: Go = (run) => (run.bear ? to(run, run.bear.foe.x, run.bear.foe.y) : none)
/** 봇: 예고의 원에서 비켜나고, 몸에 붙어 때린다. 사람처럼 0.3초 늦게 알아챈다 */
const bot: Go = (run) => {
  const { bear, hero: h } = run
  if (!bear) return none
  const { mind } = bear
  const t = run.teles[0]
  if (t && t.total - t.t > 0.3) {
    const [dx, dy] = [h.x - t.x, h.y - t.y]
    const d = Math.hypot(dx, dy)
    if (d < t.r + HERO_BODY * 2) {
      // 곰의 옆으로 비켜난다: 막힌 쪽이면 반대로
      const [bx, by] = [mind.body.x - t.x, mind.body.y - t.y]
      const b = Math.hypot(bx, by) || 1
      const side = (s: number) => ({ x: (-by / b) * s + (dx / (d || 1)) * 0.4, y: (bx / b) * s + (dy / (d || 1)) * 0.4 })
      const s = Math.sign(-by * dx + bx * dy) || 1
      const v = side(s)
      return run.blocked(h.x + v.x * 30, h.y + v.y * 30) ? side(-s) : v
    }
    return none
  }
  if (mind.phase === 'shove') return none
  return mind.nearest(h).gap - HERO_BODY > FIST * M * 0.6 ? toBear(run) : none
}
const MIMICS: Record<string, Go> = {
  봇: bot,
  '곧게 걷기': toBear,
  '가만히 서기': () => none,
  달아나기: (run) => {
    const v = toBear(run)
    return { x: -v.x, y: -v.y }
  },
}

export function fight(seed: number, go: Go, seconds = 90) {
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
const all = (name: string) => SEEDS.map((s) => fight(s, MIMICS[name]!))
const row = (name: string, r: ReturnType<typeof fight>[]) =>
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

  it('닿거나 밀리는 것으로는 체력이 깎이지 않는다', () => {
    for (const go of Object.values(MIMICS)) for (const seed of [1, 2, 3]) expect(fight(seed, go).touched).toBe(0)
  })

  it('구슬도 신앙도 레벨도 주지 않고, 둘레에는 아무도 나오지 않는다', () => {
    const { run, events } = fight(1, bot)
    expect(run.bear).toBeNull()
    expect([run.gems.length, run.meta.faith, run.level, run.kills, run.pickQueue.length, run.foes.length]).toEqual([0, 0, LEVEL, 0, 0, 0])
    expect(events.filter((e) => e.type === 'kill').map((e) => e.type === 'kill' && e.kind)).toEqual(['bear'])
    // 책을 끼기 전에는 그대로 있어도 아무도 오지 않고, 성소 곁에서도 낫지 않는다
    const s = run.map.shrines[REGION]!
    Object.assign(run.hero, { x: s.x + 20, y: s.y, hp: run.hero.max / 2 })
    run.move = none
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
    for (let t = 0; t < 40 && run.bear; t += DT) {
      run.move = bot(run)
      const bear = run.bear
      run.step(DT)
      for (const e of run.events.splice(0)) if (e.type === 'swing') expect((bear.mind.nearest(run.hero).gap - HERO_BODY) / M).toBeLessThan(FIST + 0.25)
      if (run.bear) expect([run.bear.foe.kx, run.bear.foe.ky]).toEqual([0, 0])
    }
  })
})
