import { expect, it } from 'vitest'

import { RISE_RULE } from '../src/data/fist'
import { MAP_H, regionX0, REGION_W } from '../src/game/map'
import { SAFE_R, type Foe, type Rules, type Run, type RunEvent } from '../src/game/run'
import { Titan } from '../src/game/titan'
import { REGION } from '../src/look3d/start'
import { body, DT, ground, RULES, SIZES, type Size } from './fist-run'

/** 조각을 박고 홀로 오는 큰 몬스터 (#360) */

const CORE = { id: 'aegis', part: 1 } as const
const PLAIN: Rules = { ...RULES, plain: true }
type Way = { x: number; y: number }
const gap = (a: Way, b: Way) => Math.hypot(a.x - b.x, a.y - b.y)

/** 여섯째 지역의 그 자리에 선 판. 큰 몬스터가 오는 동안에는 부르는 쪽이 잎 떼를 멈춘다. 걸어와 붙는 것을 볼 때는 주먹이 닿지 않게 한다(reach): 맞으면 2.7m쯤에서 더 못 다가온다 */
const NO_FIST = -1e3
function stand(at: Way, size: Size = '컴퓨터', map?: Run['map'], reach?: number) {
  const run = body(1, size, { crit: 0, ...(reach === undefined ? {} : { reach }) }, PLAIN, map)
  run.hush = true
  Object.assign(run.hero, { x: at.x, y: at.y })
  return { run, titan: new Titan(run) }
}
/** 가운데를 튼 빈 땅에 선 판. 성소가 없다 */
const open = (size?: Size, reach?: number) => stand({ x: regionX0(REGION) + REGION_W / 2, y: MAP_H / 2 }, size, ground(), reach)
/** 되풀이해 걷고 그동안의 일을 돌려준다. 주인공은 다쳐도 쓰러지지 않는다. until 이 참이 되면 멈춘다 */
function go({ run, titan }: { run: Run; titan: Titan }, seconds: number, until?: () => boolean, dt = DT) {
  const events: RunEvent[] = []
  for (let i = Math.round(seconds / dt); i > 0 && !until?.(); i--) {
    run.step(dt)
    titan.step(dt)
    run.hero.hp = run.hero.max
    events.push(...run.events.splice(0))
  }
  return events
}
const big = (events: RunEvent[]) => events.filter((e) => e.type === 'bigCome' || e.type === 'bigGone' || e.type === 'bigDown')
/** 와서 설 때까지 */
const meet = (field: { run: Run; titan: Titan }) => {
  go(field, 20, () => !!field.titan.foe)
  return field.titan.foe!
}

it('부른 지 8초 뒤 화면 밖에서 조각을 박고 홀로 온다. 부르지 않으면 오지 않는다', () => {
  const field = open('컴퓨터', NO_FIST)
  const { run, titan } = field
  expect(big(go(field, 12))).toEqual([])
  expect(titan.left).toBeNull()
  titan.call(CORE)
  expect(titan.left).toBe(RISE_RULE.come)
  expect(big(go(field, 5))).toEqual([])
  expect(titan.left).toBeCloseTo(RISE_RULE.come - 5, 6)
  expect(big(go(field, RISE_RULE.come - 5 - DT))).toEqual([])
  const come = big(go(field, DT))
  const f = titan.foe!
  expect(come).toMatchObject([{ type: 'bigCome', id: f.id }])
  expect(titan.left).toBeNull()
  expect(run.foes).toEqual([f])
  expect(f).toMatchObject({ kind: 'elite', core: CORE, aggro: true })
  expect([f.relic, f.gift]).toEqual([undefined, undefined])
  expect(gap(come[0] as Way, run.hero)).toBeGreaterThanOrEqual(run.spawnRadius)
  // 걸어와서 주인공 곁에 선다
  go(field, 20, () => gap(f, run.hero) < 28.8)
  expect(gap(f, run.hero)).toBeLessThan(28.8)
  expect(run.foes).toEqual([f])
})

it('걷던 쪽에서 온다', () => {
  for (const x of [1, -1]) {
    const field = open('휴대폰')
    field.titan.call(CORE)
    field.run.move = { x, y: 0 }
    go(field, 0.5)
    field.run.move = { x: 0, y: 0 }
    expect(Math.sign(meet(field).x - field.run.hero.x)).toBe(x)
  }
})

it('빈손 120대에 쓰러지고 그 자리를 알린다. 옛 유물도 선물도 장비도 남기지 않고, 다시 오지 않는다', { timeout: 60_000 }, () => {
  const field = open()
  field.titan.call(CORE)
  const f = meet(field)
  const events = go(field, 200, () => !field.titan.foe)
  const hits = events.filter((e) => e.type === 'hit')
  expect(hits.length).toBe(RISE_RULE.big)
  const down = big(events)
  const kill = events.find((e) => e.type === 'kill')!
  expect(down).toEqual([{ type: 'bigDown', id: f.id, x: kill.x, y: kill.y }])
  const later = go(field, 20)
  expect(big(later)).toEqual([])
  expect([field.titan.left, field.run.foes.length, field.run.gems.length, field.run.pickQueue.length]).toEqual([null, 0, 0, 0])
  for (const type of ['gear', 'ore', 'ember', 'relicFound', 'bearer']) expect([...events, ...later].map((e) => e.type)).not.toContain(type)
})

it('놓치면 사라졌다가 1.5초 뒤 남은 체력으로 다시 온다', () => {
  // 멀리 달아났거나, 규칙이 멀다고 이미 거뒀거나, 새 목숨이 땅을 비웠거나
  const ways: ((run: Run, f: Foe) => void)[] = [
    (_, f) => (f.x += 400),
    (run, f) => {
      f.x += 1000
      run.step(DT)
      expect(run.foes).toEqual([])
    },
    (run) => (run.foes = []),
  ]
  for (const lose of ways) {
    const field = open()
    const { run, titan } = field
    titan.call(CORE)
    const f = meet(field)
    go(field, 1)
    run.hurtFoe(f, f.max * 0.4, '#ffffff', false)
    expect(f.hp / f.max).toBeCloseTo(0.6, 9)
    go(field, DT)
    lose(run, f)
    const [x, y] = [f.x, f.y]
    const [gone, ...more] = big(go(field, DT)) as (Way & { type: string; id: number })[]
    expect([gone, more]).toMatchObject([{ type: 'bigGone', id: f.id }, []])
    // 몸이 있던 자리다. 그 걸음에 규칙이 움직인 만큼만 다르다
    expect(gap(gone!, { x, y })).toBeLessThan(5)
    expect([titan.foe, run.foes.filter((o) => o.hp > 0).length]).toEqual([null, 0])
    expect(titan.left).toBeCloseTo(1.5, 1)
    expect(titan.share).toBeCloseTo(0.6, 9)
    expect(big(go(field, 1.5 - DT))).toEqual([])
    const back = big(go(field, 2 * DT))
    expect(back).toMatchObject([{ type: 'bigCome' }])
    expect(run.foes).toEqual([titan.foe])
    expect(titan.foe).toMatchObject({ core: CORE, aggro: true })
    expect(titan.foe!.hp / titan.foe!.max).toBeCloseTo(0.6, 9)
  }
})

it('이어 싸울 때는 준 몫의 체력으로 오고, 거두면 없던 일이 된다', () => {
  const field = open()
  const { run, titan } = field
  titan.call(CORE, 0.25)
  go(field, 3)
  expect(titan.share).toBe(0.25)
  const f = meet(field)
  expect(f.hp / f.max).toBeCloseTo(0.25, 9)
  titan.clear()
  expect([titan.foe, titan.left]).toEqual([null, null])
  expect(big(go(field, 12))).toEqual([])
  expect(run.foes).toEqual([])
  // 새로 부르면 가득 찬 몸이다
  titan.call(CORE)
  expect(meet(field).hp).toBe(titan.foe!.max)
})

it('남은 체력의 몫은 와 있을 때 때린 만큼 줄고, 쓰러뜨린 몸의 0은 적히지 않는다', () => {
  const field = open()
  const { run, titan } = field
  titan.call(CORE)
  expect(titan.share).toBe(1)
  const f = meet(field)
  run.hurtFoe(f, f.max * 0.7, '#ffffff', false)
  go(field, DT)
  expect(titan.share).toBeCloseTo(f.hp / f.max, 9)
  expect(titan.share).toBeLessThan(0.31)
  run.hurtFoe(f, f.max, '#ffffff', false)
  expect(big(go(field, DT))).toMatchObject([{ type: 'bigDown' }])
  expect(titan.share).toBeGreaterThan(0)
})

it('와 있을 때 또 부르면 앞의 몸은 사라지고 새로 온다', () => {
  const field = open()
  const { run, titan } = field
  titan.call(CORE)
  const f = meet(field)
  titan.call({ id: 'nike', part: 2 }, 0.5)
  expect([f.hp, titan.foe, titan.left]).toEqual([0, null, RISE_RULE.come])
  expect(big(go(field, RISE_RULE.come - 0.1))).toEqual([])
  expect(run.foes).toEqual([])
  const next = meet(field)
  expect(run.foes).toEqual([next])
  expect(next.core).toEqual({ id: 'nike', part: 2 })
})

it('주인공이 쓰러져 있는 동안에는 세지도 나서지도 않는다. 함께 쓰러져도 쓰러뜨린 것은 알린다', () => {
  const field = open()
  const { run, titan } = field
  titan.call(CORE)
  go(field, RISE_RULE.come - 1)
  run.down = 3
  expect(big(go(field, 2.9))).toEqual([])
  expect(titan.left).toBeCloseTo(1, 6)
  run.down = 0
  const f = meet(field)
  run.hurtFoe(f, f.max * 2, '#ffffff', false)
  run.down = 3
  expect(big(go(field, DT))).toMatchObject([{ type: 'bigDown', id: f.id }])
})

it('주인공이 성소 안이면 기다렸다가, 나온 뒤에 남은 시간을 마저 센다', () => {
  const run = body(1, '컴퓨터', {}, PLAIN)
  const shrine = run.map.shrines[REGION]!
  const field = stand({ x: shrine.x + SAFE_R - 6, y: shrine.y })
  field.titan.call(CORE)
  expect(big(go(field, 20))).toEqual([])
  expect(field.titan.left).toBe(RISE_RULE.come)
  const [x, y] = run.map.route.find(([x]) => x > shrine.x + SAFE_R + 60)!
  Object.assign(field.run.hero, { x, y })
  expect(big(go(field, RISE_RULE.come - 0.1))).toEqual([])
  // 다 셌어도 성소로 돌아가면 나서지 않는다
  Object.assign(field.run.hero, { x: shrine.x, y: shrine.y })
  expect(big(go(field, 3))).toEqual([])
  Object.assign(field.run.hero, { x, y })
  expect(big(go(field, 0.2))).toMatchObject([{ type: 'bigCome' }])
})

it('화면 밖에 설 자리가 없으면 0.4초마다 다시 찾는다', () => {
  const field = open()
  const { run, titan } = field
  // 자리를 고를 때마다 화면 밖 거리를 묻는다: 물은 걸음을 센다
  let far = 1e4
  const { spawnRadius } = run
  const asked = new Set<number>()
  Object.defineProperty(run, 'spawnRadius', { get: () => (asked.add(run.t), far) })
  titan.call(CORE)
  expect(big(go(field, RISE_RULE.come + 1.9))).toEqual([])
  expect(asked.size).toBe(5)
  expect(titan.left).toBe(0)
  far = spawnRadius
  expect(big(go(field, 0.4 + DT))).toMatchObject([{ type: 'bigCome' }])
})

it('오는 동안 주인공이 벽 너머로 옮겨 가도 새 길로 온다', () => {
  const run = body(1)
  const from = run.map.route.findIndex(([x]) => x > 10400)
  const [a, b] = [run.map.route[from]!, run.map.route[from + 60]!]
  const field = stand({ x: a[0], y: a[1] }, '휴대폰', undefined, NO_FIST)
  field.titan.call(CORE)
  const f = meet(field)
  go(field, 20, () => gap(f, field.run.hero) < 60)
  Object.assign(field.run.hero, { x: b[0], y: b[1] })
  go(field, 20, () => gap(f, field.run.hero) < 28.8)
  expect(field.titan.foe).toBe(f)
  expect(gap(f, field.run.hero)).toBeLessThan(28.8)
})

it('스스로 난수를 부르지 않는다: 몸을 세우는 셋뿐이다', () => {
  const field = open()
  let calls = 0
  Object.assign(field.run, { rand: () => (calls++, 0.5) })
  const [add, step] = [field.run.addFoe.bind(field.run), field.titan.step.bind(field.titan)]
  let [stood, own] = [0, 0]
  field.run.addFoe = (...a) => {
    const was = calls
    const f = add(...a)
    stood += calls - was
    return f
  }
  field.titan.step = (dt) => {
    const was = calls
    step(dt)
    own += calls - was
  }
  field.titan.call(CORE)
  const f = meet(field)
  go(field, 3)
  field.run.hero.x += 400
  f.x -= 400
  go(field, 5)
  expect(field.titan.foe).not.toBe(f)
  expect([stood, own]).toEqual([6, 6])
})

/** 모퉁이에 걸려 영영 못 오던 자리 가운데 다섯 (march.test.ts). 큰 몬스터가 그 쪽에서 나서게 먼저 걷던 쪽을 정한다 */
it('홀로 와도 벽 모서리에 걸리지 않는다', { timeout: 60_000 }, () => {
  const STUCK = [[10039, 635, 1], [10390, 323, 1], [10613, 483, -1], [10355, 285, -1], [11492, 407, 1]] as const
  for (const [x, y, east] of STUCK)
    for (const size of Object.keys(SIZES) as Size[])
      for (const dt of [1 / 60, 1 / 120]) {
        const field = stand({ x, y }, size, undefined, NO_FIST)
        const { run, titan } = field
        titan.call(CORE)
        run.move = { x: east, y: 0 }
        go(field, dt, undefined, dt)
        run.move = { x: 0, y: 0 }
        const still = () => {
          Object.assign(run.hero, { x, y })
          return !!titan.foe && gap(titan.foe, run.hero) < 28.8
        }
        go(field, 40, still, dt)
        expect(titan.foe && gap(titan.foe, run.hero), `${x}, ${y} ${size} ${dt}`).toBeLessThan(28.8)
      }
})
