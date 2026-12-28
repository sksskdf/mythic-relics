import { describe, expect, it, onTestFinished, vi } from 'vitest'

import { Audio } from '../src/audio/audio'
import { THOR_RELIC_IDS, THOR_RELICS, type ThorRelicId } from '../src/data/classes'
import { isWalk, type Pack } from '../src/game/map'
import type { Foe, RunEvent } from '../src/game/run'
import { MIMICS } from '../src/look3d/intro/mimics'
import { again } from '../src/look3d/again'
import { Feel } from '../src/look3d/feel'
import { BEYOND, ENOUGH, LAIR_EAST, LAIR_STOP, TRY } from '../src/look3d/guide'
import type { Land } from '../src/look3d/land'
import NIGHT from '../src/look3d/night.ts?raw'
import { Pick } from '../src/look3d/pick'
import { FALL } from '../src/look3d/sage'
import { LAID, LORD, LORD_GROW, REGION, type Night, type Start } from '../src/look3d/start'
import { hand } from './grow-run'
import { DT, follow, open, SIZES, WALKS, whole, type Size } from './sage-run'

/** 숲의 끝: 토르의 유물까지 고른 사람에게 터가 열리고, 사슴뿔 현자와 싸워 이기면 끝난다. 스물네 판씩 재는 것은 scripts/sage-fight.mjs 다 */

const STILL = { x: 0, y: 0 }
type Go = (n: Night) => { x: number; y: number }
/** 그렇게 될 때까지 걷는다. 지난 시간(초)을 돌려준다. safe 면 맞아도 쓰러지지 않는다 */
function until(n: Night, go: Go, done: (events: RunEvent[]) => unknown, { seconds = 20, safe = true } = {}) {
  for (let t = 0; t < seconds; t += DT) {
    if (n.asking) n.pick(n.botPick())
    if (safe && n.run.down <= 0) n.run.hero.hp = n.run.hero.max
    if (done(n.step(DT, go(n)))) return t + DT
  }
  throw new Error(`${seconds}초 안에 일어나지 않음`)
}
const type = (t: RunEvent['type']) => (events: RunEvent[]) => events.some((e) => e.type === t)
const gap = (n: Night, p: { x: number; y: number } = n.lair) => Math.hypot(n.run.hero.x - p.x, n.run.hero.y - p.y)
/** 걸을 수 있는 길에서 터에 막히기 바로 앞 */
const front = ({ run, lair }: Night) => {
  const [x, y] = run.map.route.filter(([x, y]) => x < lair.x && Math.hypot(x - lair.x, y - lair.y) > LAIR_STOP + 2).at(-1)!
  return { x, y }
}
/** 토르의 유물을 고른 채 터 앞에 섰다. calls 만큼 벼락을 불러 본 셈 친다 */
function before(relic: ThorRelicId, { calls = TRY, size = '컴퓨터' as Size, seed = 9 } = {}) {
  const n = open(seed, size, { thor: relic })
  n.step(DT, STILL)
  Object.assign(n.run.hero, front(n))
  n.guide.calls = calls
  return n
}
/** 막 깨어난 현자 앞 */
function awake(relic: ThorRelicId = 'hook', more = {}) {
  const n = before(relic, more)
  until(n, follow, type('boss'))
  return n
}
const kill = (n: Night) => {
  n.run.hero.hp = -1e9
}
/** 성장의 판(#304)에서 책을 다 채워 토르가 된 채 터 앞에 섰다. 그 판의 배수는 LORD 와 다르게 바꿔 둔다: 수가 같으면 어느 것을 곱했는지 모른다 */
function full(size: Size) {
  const was = { ...LORD_GROW }
  onTestFinished(() => void Object.assign(LORD_GROW, was))
  Object.assign(LORD_GROW, { life: 3, hurt: 0.4, mercy: 0.7 })
  const n = open(9, size, { grow: true })
  const book = ['mjolnir', 'mjolnir', 'megingjord', 'mjolnir', 'aegis', 'nike'] as const
  n.growth!.load({ book, gods: ['thor'], stage: 'sage', up: null, share: 1, whole: false })
  n.restart('lair')
  return { n, book, go: hand(n, '화살표', 9) }
}
/** 현자를 한 대면 쓰러지게 해 두고 때려서 이긴다. each 는 걸음마다 부른다 */
function win(n: Night, go: Go = WALKS.화살표(), each: (events: RunEvent[]) => void = () => {}) {
  until(n, go, (events) => {
    if (n.run.boss) n.run.boss.hp = Math.min(n.run.boss.hp, 1)
    each(events)
    return type('victory')(events)
  })
}

describe('터가 열리는 때', () => {
  it('벼락을 세 번 부르면 열린다. 고르자마자는 어떤 유물로도, 어디에 서 있어도 열리지 않는다', () => {
    for (const relic of THOR_RELIC_IDS) {
      const n = before(relic, { calls: 0 })
      // 터 앞에 선 채로 고른 바로 그 걸음: 길잡이는 아직 고른 때를 모른다
      expect(n.guide.open).toBe(false)
      n.guide.calls = TRY - 1
      n.step(DT, STILL)
      expect(n.guide.open).toBe(false)
      n.run.events.push({ type: 'thorCall', relic, x: 0, y: 0, r: 64, hits: 1 })
      n.step(DT, STILL)
      expect([n.guide.open, n.calls]).toEqual([true, TRY])
    }
    // 한참 싸운 뒤에 골라도 그렇다
    const late = open(9, '컴퓨터', { thor: true })
    late.run.lifeT = 300
    Object.assign(late.run.hero, front(late))
    late.run.choose({ id: 'thor', thor: 'hook', level: 0, synergy: null })
    for (let i = 0; i < 30; i++) {
      late.step(DT, { x: 1, y: 0 })
      expect(late.guide.open).toBe(false)
      expect(gap(late)).toBeGreaterThanOrEqual(LAIR_STOP)
    }
  })

  it('한 번도 못 불러도 고른 지 45초면 열린다. 그 앞에서는 아무리 밀어도 들어가지 못하고 현자도 자고 있다', () => {
    const n = before('chariot', { calls: 0 })
    const chose = n.guide.chose
    until(n, (n) => ({ x: n.lair.x - n.run.hero.x, y: n.lair.y - n.run.hero.y }), () => {
      if (n.guide.open) return true
      n.guide.calls = 0
      expect(gap(n)).toBeGreaterThanOrEqual(LAIR_STOP)
      expect(n.run.boss).toBeNull()
      return false
    }, { seconds: ENOUGH + 2 })
    expect(n.run.lifeT - chose).toBeGreaterThan(ENOUGH)
    expect(n.run.lifeT - chose).toBeLessThan(ENOUGH + 0.1)
  })

  it('현자가 오지 않은 동안에는 벼락을 불러도, 45초가 지나도 열리지 않는다. 세 번 못 받고 네 번째에 받으면 그때 열린다', async () => {
    const n = before('hook')
    n.ready = false
    let times = 0
    // 못 받고 쉬는 동안에도 판은 돈다 (night.ts 가 부르는 그대로)
    const wait = async (s: number) => {
      for (let t = 0; t < s + 12; t += DT) {
        n.run.hero.hp = n.run.hero.max
        if (n.asking) n.pick(n.botPick())
        n.step(DT, STILL)
        expect([n.guide.open, n.run.boss, n.over]).toEqual([false, null, null])
      }
    }
    await again(async () => {
      if (++times < 4) throw new Error('끊김')
    }, undefined, wait)
    expect([times, n.guide.calls >= TRY, n.run.lifeT > n.guide.chose + 40]).toEqual([4, true, true])
    n.ready = true
    n.step(DT, STILL)
    expect(n.guide.open).toBe(true)
    until(n, follow, type('boss'))
    // 화면에서도 그 차례다: 닫아 두고, 다 받은 뒤에 연다
    expect(NIGHT).toMatch(/night\.ready = false[^]*await again\(lord, missed\)\n {6}night\.ready = true/)
  })

  it('현자를 다시 받는 동안에는 화질을 재지 않고, 쉬는 동안에는 잰다. 두 번째에 받으면 다시 재기 시작하고 터가 열린다', async () => {
    const n = before('hook')
    n.ready = false
    // night.ts 의 그 줄들을 글 그대로 돌린다
    const from = NIGHT.indexOf('const lord = () => {')
    const lines = NIGHT.slice(from, NIGHT.indexOf('if (!heavy) return', from)).replace('e: unknown', 'e')
    const seen: string[] = []
    let times = 0
    const now = { busy: false }
    const load = async () => {
      seen.push(`받는 중 ${now.busy}`)
      if (++times < 2) throw new Error('답이 없다')
    }
    const rest = async () => {
      seen.push(`쉬는 중 ${now.busy}`)
      n.step(DT, STILL)
      expect(n.guide.open).toBe(false)
    }
    const run = new Function('now', 'night', 'sage', 'again', 'heavy', 'console', `with (now) return (async () => { ${lines} })()`)
    await run(now, n, { load }, (work: () => Promise<void>, missed: () => void) => again(work, missed, rest), false, { error() {} })
    expect([...seen, `끝 ${now.busy}`]).toEqual(['받는 중 true', '쉬는 중 false', '받는 중 true', '끝 false'])
    n.step(DT, STILL)
    expect(n.guide.open).toBe(true)
    expect(NIGHT).toMatch(/!busy && [^\n]*governor\.feed\(gap\)/)
  })

  it('현자가 오지 않은 동안 벼락을 네 번 불러도 터 앞의 판은 점 셋이 찬 채 남는다. 오면 판이 사라지고 화살표가 터 안을 가리킨다', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    onTestFinished(() => void vi.unstubAllGlobals())
    const { Hud } = await import('../src/look3d/hud')
    const n = before('hook', { calls: 0 })
    n.ready = false
    // 할 일의 판만 세운다: 점은 적힌 만큼 생긴다
    const dots: { on: boolean }[] = []
    const task = {
      dataset: {} as Record<string, string>,
      className: '',
      set innerHTML(html: string) {
        dots.splice(0, dots.length, ...Array.from({ length: html.split('<i></i>').length - 1 }, () => ({ on: false })))
      },
      querySelectorAll: () => dots.map((d) => ({ classList: { toggle: (_: string, on: boolean) => (d.on = on) } })),
      setAttribute() {},
    }
    const hud = Object.assign(Object.create(Hud.prototype), { task, guide: n.guide, fresh: () => true, thor: '' }) as { lead(run: unknown, goal: unknown): void }
    const look = () => {
      n.run.hero.hp = n.run.hero.max
      n.step(DT, STILL)
      const goal = n.guide.goal(n.run)
      hud.lead(n.run, goal)
      return { goal, on: dots.map((d) => d.on), shown: task.className }
    }
    expect(look()).toMatchObject({ on: [false, false, false], shown: 'task walks' })
    for (let i = 1; i <= 4; i++) {
      n.run.events.push({ type: 'thorCall', relic: 'hook', x: 0, y: 0, r: 64, hits: 1 })
      expect(look(), `${i}번`).toMatchObject({ on: [1, 2, 3].map((k) => k <= i), shown: 'task walks', goal: { arrow: false } })
    }
    // 고른 지 45초가 지나도 그대로다
    n.run.lifeT = n.guide.chose + ENOUGH + 5
    expect(look()).toMatchObject({ on: [true, true, true], shown: 'task walks' })
    n.ready = true
    const { goal, shown } = look()
    expect(shown).toBe('task walks done')
    expect(goal).toMatchObject({ aim: 'end', arrow: true })
    expect(goal.x).toBeGreaterThan(n.lair.x)
  })

  it('붐비는 장면을 되풀이하는 점검용 시작(?heavy)에서는 1분이 지나도, 벼락을 불러도 열리지 않는다', () => {
    const n = open(5, '컴퓨터', { thor: 'hook', endless: true })
    let calls = 0
    for (let t = 0; t < 65; t += DT) {
      n.run.hero.hp = n.run.hero.max
      if (n.asking) n.pick(n.botPick())
      n.step(DT, n.botMove())
      calls = Math.max(calls, n.calls)
      expect([n.guide.open, n.over]).toEqual([false, null])
    }
    expect(calls).toBeGreaterThanOrEqual(TRY)
  })

  it('아직 고를 것이 남은 사람과 토르가 되지 못한 사람에게는 열리지 않는다', () => {
    for (const start of [{}, { thor: true }] as Start[]) {
      const n = open(5, '컴퓨터', start)
      n.step(DT, STILL)
      Object.assign(n.run.hero, front(n))
      n.guide.calls = TRY
      n.run.lifeT = 200
      for (let i = 0; i < 60; i++) n.step(DT, { x: 1, y: 0 })
      expect(n.guide.open).toBe(false)
      expect(gap(n)).toBeGreaterThanOrEqual(LAIR_STOP)
    }
  })

  it('열리면 적을 더 부르지 않는다', () => {
    const n = before('hook', { calls: 0 })
    for (let i = 0; i < 120; i++) n.step(DT, STILL)
    // 터 앞에서 자다 깬 무리 말고, 멀리서 불러온 것만 센다
    expect((n as unknown as { horde: Foe[] }).horde.length).toBeGreaterThan(3)
    n.guide.calls = TRY
    n.step(DT, STILL)
    n.run.foes = []
    for (let i = 0; i < 60; i++) {
      n.step(DT, STILL)
      expect(n.run.foes).toHaveLength(0)
    }
  })

  it('터가 열리면 봇은 곁에 적이 있어도 벼락을 더 부르며 맴돌지 않고 15초 안에 들어가 현자를 깨운다', () => {
    for (const relic of THOR_RELIC_IDS)
      for (const seed of [1, 20]) {
        const n = before(relic, { seed })
        const { x, y } = n.run.hero
        for (let i = 0; i < 3; i++) n.run.addFoe('grunt', x - 40 + 40 * i, y + 12 * i, REGION, 0.5, 0).aggro = true
        expect(until(n, WALKS.봇(), type('boss'), { seconds: 60 }), `${relic} ${seed}`).toBeLessThan(15)
      }
  })

  it('동쪽으로는 그려 둔 땅까지만 간다', () => {
    const n = awake()
    let far = 0
    until(n, () => ({ x: 1, y: 0 }), () => {
      far = Math.max(far, n.run.hero.x - n.lair.x)
      return far > LAIR_EAST - 3
    })
    for (let i = 0; i < 60; i++) {
      n.run.hero.hp = n.run.hero.max
      n.step(DT, { x: 1, y: i % 20 < 10 ? 0.4 : -0.4 })
      expect(n.run.hero.x - n.lair.x).toBeLessThanOrEqual(LAIR_EAST)
    }
    // 막는 선 안은 걸을 수 있는 땅이다
    expect(isWalk(n.run.map, n.lair.x + LAIR_EAST - 20, n.lair.y)).toBe(true)
  })
})

describe('화살표', () => {
  it.each(Object.keys(SIZES) as Size[])('%s: 터가 열리면 현자가 깨어날 때까지 켜진 채 화면 밖을 가리키고, 따라가면 깨어난다', (size) => {
    // 길의 한가운데와 양쪽 끝: 이보다 벌어지면 벽이다
    for (const from of [0, 0.3, -0.3]) {
      const n = before('hook', { size })
      const { lair, run } = n
      const a = Math.atan2(run.hero.y - lair.y, run.hero.x - lair.x) + from
      const at = { x: lair.x + Math.cos(a) * (LAIR_STOP + 8), y: lair.y + Math.sin(a) * (LAIR_STOP + 8) }
      expect(run.blocked(at.x, at.y), `${from} 라디안, 걸을 수 있는 땅`).toBe(false)
      Object.assign(run.hero, at)
      until(n, follow, (events) => {
        if (type('boss')(events)) return true
        const goal = n.guide.goal(run)
        expect(goal).toMatchObject({ arrow: true, aim: 'end' })
        const [dx, dy] = [Math.abs(goal.x - run.hero.x), Math.abs(goal.y - run.hero.y)]
        expect(dx > n.half.x || dy > n.half.y, `${from} 라디안, 터까지 ${gap(n).toFixed(0)}`).toBe(true)
        return false
      }, { seconds: 6 })
      // 어느 쪽에서 와도 화면 안에서, 온몸이 보이게 깨어난다
      const b = run.boss!
      expect(Math.abs(b.x - run.hero.x), `${from} 라디안, 옆으로`).toBeLessThan(n.half.x - 40)
      expect(Math.abs(b.y - run.hero.y), `${from} 라디안, 위아래로`).toBeLessThan(n.half.y - 40)
    }
  })

  it('싸우는 동안에는 현자를 가리키고, 달아났으면 다시 터 안쪽을, 이기면 아무 데도 가리키지 않는다', () => {
    const n = awake()
    const { run, guide, lair } = n
    expect(guide.goal(run)).toMatchObject({ aim: 'foe', arrow: true, x: run.boss!.x, y: run.boss!.y })
    until(n, () => ({ x: -1, y: -0.6 }), type('bossLeave'))
    const goal = guide.goal(run)
    expect(goal).toMatchObject({ aim: 'end', arrow: true })
    expect(Math.hypot(goal.x - lair.x, goal.y - lair.y)).toBeCloseTo(BEYOND, 0)
    expect(gap(n, goal)).toBeGreaterThan(gap(n))
    until(n, follow, type('boss'))
    win(n)
    expect(guide.goal(run)).toMatchObject({ arrow: false })
  })

  it('유물을 삼킨 정예 둘이 거의 같은 거리에 있으면, 그 사이를 오가도 하나만 가리킨다', () => {
    const n = open(5, '컴퓨터')
    const { run, guide } = n
    const [a, b] = run.map.packs.filter((p) => p.region === REGION && p.relic) as [Pack, Pack, ...Pack[]]
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    const d = Math.hypot(b.x - a.x, b.y - a.y)
    const at = (k: number) => {
      Object.assign(run.hero, { x: mid.x + ((b.x - a.x) / d) * k, y: mid.y + ((b.y - a.y) / d) * k })
      const { x } = guide.goal(run)
      return x === a.x ? 'a' : x === b.x ? 'b' : '?'
    }
    Object.assign(guide, { relics: [a, b] })
    // 한가운데를 천천히 지나는 동안 앞뒤로 흔들려도 한 번만 넘어간다
    const seen = Array.from({ length: 81 }, (_, i) => at((i - 40) / 2 + (i % 2 ? 3 : -3)))
    expect([seen[0], seen.at(-1)]).toEqual(['a', 'b'])
    expect(seen.filter((s, i) => i && s !== seen[i - 1])).toHaveLength(1)
  })
})

describe('현자의 세기', () => {
  /** 규칙이 막 깨운 현자의 값을 엿본다: 데모가 곱하기 전 */
  const spy = (n: Night) => {
    const rule = { max: 0, dmg: 0 }
    const { run } = n
    const step = run.step.bind(run)
    run.step = (dt) => {
      const was = run.boss
      step(dt)
      if (run.boss && !was) Object.assign(rule, { max: run.boss.max, dmg: run.boss.dmg })
    }
    return rule
  }

  it('깨어날 때 규칙의 체력과 피해에 LORD 를 한 번만 곱한다', () => {
    const n = before('hook')
    const rule = spy(n)
    until(n, follow, type('boss'))
    const b = n.run.boss!
    expect(rule.max).toBeGreaterThan(0)
    expect(b.max / rule.max).toBeCloseTo(LORD.life, 6)
    expect(b.dmg / rule.dmg).toBeCloseTo(LORD.hurt, 6)
    expect(b.hp).toBe(b.max)
    const { max, dmg } = b
    until(n, () => STILL, () => n.run.boss!.skill < 1, { seconds: 8 })
    expect([n.run.boss!.max, n.run.boss!.dmg]).toEqual([max, dmg])
  })

  it.each(Object.keys(SIZES) as Size[])('성장의 판에서는 LORD_GROW 를 한 번만 곱하고, 다른 판은 그대로 LORD 다 (%s)', (size) => {
    const { n, go } = full(size)
    const ratio = (n: Night, go: Go) => {
      const rule = spy(n)
      until(n, go, type('boss'))
      const { hp, max, dmg } = n.run.boss!
      expect(hp).toBe(max)
      return { life: max / rule.max, hurt: dmg / rule.dmg }
    }
    const near = ({ life, hurt }: typeof LORD) => ({ life: expect.closeTo(life, 6), hurt: expect.closeTo(hurt, 6) })
    expect(ratio(n, go)).toEqual(near(LORD_GROW))
    expect(ratio(before('hook', { size }), follow)).toEqual(near(LORD))
  })

  // 규칙(run.ts)은 터로 돌아간 지 6초가 지나면 1초마다 4%씩 채운다. 데모에서는 채우지 않는다
  it.each([[0.5, 6], [0.1, 6], [0.5, 16], [0.1, 16], [0.5, 44], [0.1, 44]])('%d 남기고 달아나 %d초를 쉬고 돌아와도 깎아 둔 그대로 이어진다', (left, away) => {
    const n = awake()
    const { run, lair } = n
    const { max, dmg } = run.boss!
    run.boss!.hp = max * left
    n.step(DT, STILL)
    // 규칙이 터로 돌려보내는 거리까지 달아난다
    Object.assign(run.hero, { x: lair.x - 460, y: run.map.route.find(([x]) => x > lair.x - 460)![1] })
    until(n, () => STILL, type('bossLeave'), { seconds: 1 })
    const from = run.t
    until(n, () => STILL, () => run.t - from > away - 1, { seconds: away + 1 })
    Object.assign(run.hero, front(n))
    until(n, follow, type('boss'), { seconds: 5 })
    expect(run.t - from).toBeGreaterThan(away - 1)
    expect(run.boss!.hp / run.boss!.max).toBeCloseTo(left, 2)
    expect([run.boss!.max, run.boss!.dmg]).toEqual([max, dmg])
  })
})

describe('쓰러지면 다시 싸운다', () => {
  const STARTS: [string, Start][] = [['인트로', { bear: true }], ['?intro=no', {}], ['?thor=hook', { thor: 'hook' }]]
  it.each(STARTS)('%s: 세 번 쓰러져도 유물과 레벨과 현자의 체력은 그대로이고 피해만 줄며, 누르고 3초 안에 다시 싸운다', { timeout: 30_000 }, (_, start) => {
    const n = open(7, '컴퓨터', start)
    const { run } = n
    until(n, (n) => n.botMove(), type('boss'), { seconds: 400 })
    const { max, dmg } = run.boss!
    const have = () => structuredClone({ relics: run.relics, level: run.level, xp: run.xp, need: run.need, embers: run.embers, thor: run.thor!.relic, classes: run.classes.map((c) => c.id), max: Math.round(run.hero.max) })
    for (let k = 1; k <= 3; k++) {
      until(n, WALKS.화살표(), () => run.boss!.skill < 1, { seconds: 8 })
      if (n.asking) n.pick(n.botPick())
      const had = have()
      kill(n)
      const seen: string[] = []
      until(n, () => STILL, (events) => {
        seen.push(...events.map((e) => e.type))
        return n.over
      }, { safe: false, seconds: 4 })
      expect(n.over).toBe('beaten')
      n.restart('lair')
      const sounds: string[] = []
      const t = until(n, follow, (events) => {
        sounds.push(...events.map((e) => e.type))
        return type('boss')(events)
      }, { seconds: 4 })
      expect(t, `${k}번째`).toBeLessThan(3)
      expect(have()).toEqual(had)
      expect([run.boss!.max, run.boss!.hp]).toEqual([max, max])
      expect(run.boss!.dmg).toBeCloseTo(dmg * LORD.mercy ** k, 6)
      // 유물을 처음 얻는 연출이 되풀이되지 않고, 맞으며 일어서지도 않는다
      expect(sounds.filter((e) => ['hurt', 'blow', 'relicFound', 'thorRelic', 'bearer', 'unlock', 'fuse'].includes(e))).toEqual([])
    }
  })

  it.each(Object.keys(SIZES) as Size[])('성장의 판에서도 책과 신을 든 채 터 앞에서 일어나고, 현자의 피해만 다시 할 때마다 LORD_GROW.mercy 만큼 준다 (%s)', (size) => {
    const { n, book, go } = full(size)
    until(n, go, type('boss'))
    const { max, dmg } = n.run.boss!
    for (let k = 1; k <= 3; k++) {
      kill(n)
      until(n, () => STILL, () => n.over, { safe: false, seconds: 4 })
      expect(n.over).toBe('beaten')
      n.restart('lair')
      until(n, () => STILL, type('revive'), { seconds: 1 })
      expect([n.guide.open, n.run.boss, gap(n) < LAIR_STOP + 40, gap(n) >= LAIR_STOP]).toEqual([true, null, true, true])
      expect([n.run.fist!.book, n.growth!.now.god, n.growth!.stage]).toEqual([book, 'thor', 'sage'])
      until(n, go, type('boss'), { seconds: 5 })
      expect([n.run.boss!.max, n.run.boss!.hp]).toEqual([max, max])
      expect(n.run.boss!.dmg).toBeCloseTo(dmg * LORD_GROW.mercy ** k, 6)
    }
  })

  it('처음부터 하거나 토르의 유물을 다시 고르면, 터가 닫히고 현자는 처음 세기로 돌아온다', () => {
    const n = awake()
    const { run } = n
    const { dmg } = run.boss!
    const fall = () => {
      // 거의 다 깎아 두고 쓰러진다
      run.boss!.hp = run.boss!.max * 0.1
      n.step(DT, STILL)
      kill(n)
      until(n, () => STILL, () => n.over, { safe: false, seconds: 4 })
      return n.over
    }
    const again = () => {
      n.guide.calls = TRY
      n.step(DT, STILL)
      Object.assign(run.hero, front(n))
      until(n, follow, type('boss'))
      expect(run.boss!.hp).toBe(run.boss!.max)
      return run.boss!.dmg / dmg
    }
    expect(fall()).toBe('beaten')
    n.restart('lair')
    until(n, follow, type('boss'))
    expect(run.boss!.dmg / dmg).toBeCloseTo(LORD.mercy, 6)
    fall()
    n.restart('relic')
    until(n, () => STILL, () => n.asking, { seconds: 3 })
    expect([n.guide.open, run.thor!.relic]).toEqual([false, null])
    n.pick(n.botPick('gloves'))
    expect(again()).toBeCloseTo(1, 6)
    fall()
    n.restart('lair')
    until(n, follow, type('boss'))
    expect([run.boss!.dmg / dmg, run.thor!.relic]).toEqual([expect.closeTo(LORD.mercy, 6), 'gloves'])
    fall()
    n.restart()
    until(n, () => STILL, type('revive'), { seconds: 1 })
    expect(n.guide.open).toBe(false)
    expect(again()).toBeCloseTo(1, 6)
  })

  it('터가 열리기만 하고 현자를 만나기 전에 쓰러졌으면 아직 싸운 것이 아니다: 터 앞에서 일어나지만 피해는 줄지 않는다', () => {
    const n = before('chariot')
    n.step(DT, STILL)
    expect(n.guide.open).toBe(true)
    for (let k = 0; k < 2; k++) {
      kill(n)
      until(n, () => STILL, () => n.over, { safe: false, seconds: 4 })
      expect(n.over).toBe('beaten')
      n.restart('lair')
      const up: RunEvent[] = []
      until(n, () => STILL, (events) => {
        up.push(...events.filter((e) => e.type === 'revive'))
        return up.length > 0
      }, { seconds: 1 })
      expect([n.guide.open, n.run.boss, gap(n) < LAIR_STOP + 40, gap(n) >= LAIR_STOP]).toEqual([true, null, true, true])
      // 일어서는 빛은 사건에 적힌 자리에 난다(feel.ts): 규칙이 일으킨 성소가 아니라 옮겨 선 발밑이어야 보인다
      expect(up).toEqual([{ type: 'revive', x: n.run.hero.x, y: n.run.hero.y }])
      // 둘레의 무리는 이미 만난 것으로 친다: 일어서는 자리로 다시 몰려오지 않는다
      for (let i = 0; i < 30; i++) n.step(DT, STILL)
      expect(n.run.foes.filter((f) => f.pack)).toEqual([])
    }
    const { dmg } = awake('chariot').run.boss!
    until(n, follow, type('boss'))
    expect(n.run.boss!.dmg).toBeCloseTo(dmg, 6)
  })

  it('한 대가 떨어지기 바로 앞에 눌러도, 맞은 티를 내며 일어서지 않는다', () => {
    for (const from of [null, 'relic', 'lair'] as const) {
      const n = before('chariot', { calls: 0 })
      const { run } = n
      const { x, y } = run.hero
      // 때리지 않는 주인공 곁에 셋이 서서 벼른다
      Object.assign(run, { atk: 1e9, pw: {} })
      for (const dx of [-14, 14, 20]) Object.assign(run.addFoe('grunt', x + dx, y, REGION, 0.5, 0), { aggro: true, cd: 0, hp: 1e15, max: 1e15 })
      // 다음 걸음에 떨어진다
      const due = () => run.foes.some(({ blow: b }) => b && b.t <= DT && Math.hypot(b.x - run.hero.x, b.y - run.hero.y) < b.r)
      until(n, () => STILL, due, { seconds: 5 })
      n.restart(from)
      const events = [...n.step(DT, STILL), ...n.step(DT, STILL)].map((e) => e.type)
      expect(events, `${from}`).toEqual(from === 'relic' ? ['revive', 'relicFound'] : ['revive'])
      expect(run.hero.hp).toBe(run.hero.max)
    }
  })
})

describe('한 걸음에 겹쳐 오는 것', () => {
  const fallen = (n: Night) => until(n, () => STILL, () => n.over, { safe: false, seconds: 4 })

  it('현자를 거의 다 깎고 달아났다가 쓰러졌어도, 다시 싸우면 현자의 체력은 가득이다', () => {
    const n = awake()
    const { run } = n
    const { max } = run.boss!
    run.boss!.hp = max * 0.1
    n.step(DT, STILL)
    until(n, () => ({ x: -1, y: -0.6 }), type('bossLeave'))
    kill(n)
    fallen(n)
    expect(n.over).toBe('beaten')
    n.restart('lair')
    until(n, follow, type('boss'))
    expect([run.boss!.max, run.boss!.hp]).toEqual([max, max])
  })

  it.each([null, 'relic', 'lair'] as const)('%s: 몸에 닿은 탄이나 막 터지는 예고 위에서 눌러도, 맞은 소리도 땅이 터지는 소리도 내지 않고 일어선다', (from) => {
    for (const what of ['bullets', 'teles'] as const) {
      const n = before('chariot', { calls: 0 })
      const { run } = n
      // 때리지 않는 주인공이 혼자 서 있다: 몸이 맞닿은 적이 있으면 탄은 말없이 사라진다. 둘레의 무리는 한 걸음 뒤에 깨어난다
      n.step(DT, STILL)
      Object.assign(run, { atk: 1e9, pw: {}, foes: [] })
      const { x, y } = run.hero
      const due = () => {
        run.bullets = what === 'bullets' ? [{ x, y: y - 4, vx: 0, vy: 0, life: 1, dmg: 1 }] : []
        run.teles = what === 'teles' ? [{ x, y, r: 34, t: DT / 2, total: 0.9, dmg: 1 }] : []
      }
      // 그대로 두면 다음 걸음에 정말 맞는다
      due()
      expect(n.step(DT, STILL).map((e) => e.type), what).toContain('hurt')
      Object.assign(run.hero, { x, y, hurt: 0 })
      due()
      n.restart(from)
      const events = [...n.step(DT, STILL), ...n.step(DT, STILL)].map((e) => e.type)
      expect(events, what).toEqual(from === 'relic' ? ['revive', 'relicFound'] : ['revive'])
    }
  })

  it.each([['주인공이', 'beaten'], ['현자가', 'thor']] as const)('현자가 깨어난 바로 그 걸음에 %s 쓰러져도 제 끝(%s)이 온다', (who, end) => {
    const n = before('hook')
    const { run } = n
    const rule = run as unknown as { wakeBoss(lair: unknown): void; hurtFoe(f: Foe, dmg: number, hue: string, crit: boolean): void }
    const wake = rule.wakeBoss.bind(run)
    let woke = 0
    rule.wakeBoss = (lair) => {
      wake(lair)
      if (woke++) return
      if (who === '현자가') rule.hurtFoe(run.boss!, 1e12, '#fff', false)
      else kill(n)
    }
    const last: RunEvent[] = []
    until(n, follow, (events) => last.push(...events.filter((e) => ['boss', 'down', 'victory'].includes(e.type))) && woke, { safe: false })
    expect(last.map((e) => e.type)).toEqual(who === '현자가' ? expect.arrayContaining(['boss', 'victory']) : ['boss', 'down'])
    expect(run.boss).toBeNull()
    fallen(n)
    expect(n.over).toBe(end)
    if (end === 'thor') return
    // 만난 것으로 친다: 다시 싸우면 가득 찬 체력에 피해만 준다
    n.restart('lair')
    until(n, follow, type('boss'))
    const { dmg } = awake('hook').run.boss!
    expect([run.boss!.hp, run.boss!.dmg]).toEqual([run.boss!.max, expect.closeTo(dmg * LORD.mercy, 6)])
  })

  it('셋째 벼락을 부른 바로 그 걸음에 쓰러지면 터는 닫힌 채고, 토르의 유물부터 다시 고르는 끝이 온다', () => {
    const n = before('hook', { calls: TRY - 1 })
    const { run } = n
    Object.assign(n, { reached: true })
    n.step(DT, STILL)
    run.events.push({ type: 'thorCall', relic: 'hook', x: 0, y: 0, r: 64, hits: 1 })
    kill(n)
    n.step(DT, STILL)
    expect([run.down > 0, n.calls, n.guide.open]).toEqual([true, TRY, false])
    fallen(n)
    expect([n.over, n.guide.open]).toEqual(['fallen', false])
  })
})

describe('이기면 끝난다', () => {
  const clean = (n: Night) => {
    const { run } = n
    expect([run.gems.length, run.bullets.length, run.pickQueue.length, run.reveal, run.picking, n.asking]).toEqual([0, 0, 0, 0, null, null])
  }
  it('떨어진 유물도 구슬도 고르는 창도 없이, 현자가 다 누운 뒤에 끝난다', () => {
    for (const relic of THOR_RELIC_IDS) {
      const n = awake(relic)
      win(n)
      expect(n.run.boss).toBeNull()
      expect(n.over).toBeNull()
      clean(n)
      const t = until(n, () => ({ x: 1, y: 0 }), () => {
        clean(n)
        return n.over
      }, { seconds: 3 })
      expect(n.over).toBe('thor')
      // 화면은 이긴 순간부터 FALL.fly 동안 세상을 세운다: 그 뒤에 이만큼 더 지나야 몸이 다 눕는다
      expect(t + FALL.fly).toBeGreaterThanOrEqual(FALL.done - 1e-6)
      expect(t).toBeLessThan(LAID + 0.1)
    }
    expect(NIGHT).toMatch(/type === 'victory'\)\) rite = FALL\.fly/)
  })

  it('이긴 바로 뒤에 쓰러져도 이긴 것이다', () => {
    const n = awake()
    win(n)
    kill(n)
    until(n, () => STILL, () => n.over, { safe: false, seconds: 3 })
    expect(n.over).toBe('thor')
  })

  it('이긴 걸음에 유물을 주웠어도, 땅 구르기를 막 시작했어도 뒤에 남는 것이 없다', () => {
    // 이긴 바로 그 걸음에 발밑의 유물을 줍는다: 규칙은 벌써 빛기둥을 세웠다
    const n = awake()
    const rule = n.run as unknown as { collect(dt: number): void }
    const collect = rule.collect.bind(n.run)
    let stood = false
    rule.collect = (dt) => {
      const { x, y } = n.run.hero
      const now = type('victory')(n.run.events)
      if (now) n.run.gems.push({ x, y, v: 0, relic: 'elite' })
      collect(dt)
      if (now) stood = n.run.pickQueue.length > 0
    }
    win(n)
    expect(stood).toBe(true)
    clean(n)
    until(n, () => STILL, () => {
      clean(n)
      return n.over
    }, { seconds: 2 })

    // 땅 구르기는 불 열 개를 1.1초 뒤로 미뤄 둔다: 그 불이 이긴 뒤 끝나기 전에 나올 때를 골라 이긴다
    const m = awake()
    const { run } = m
    until(m, WALKS.화살표(), () => {
      run.boss!.hp = run.boss!.max * 0.4
      return run.teles.some((t) => t.r === 70 && t.t < 0.7)
    }, { seconds: 20 })
    win(m)
    const { later } = run as unknown as { later: { t: number }[] }
    expect(Math.min(...later.map((l) => l.t))).toBeLessThan(LAID)
    until(m, () => STILL, () => {
      clean(m)
      return m.over
    }, { seconds: 2 })
    expect(m.over).toBe('thor')
  })

  it('이긴 걸음의 사건: 별과 새 유물은 알리지 않고, 말없이 거둬진 둘레의 적은 저마다 쓰러졌다고 알린다', () => {
    const n = awake()
    const { run } = n
    const near = Array.from({ length: 4 }, (_, i) => run.addFoe('grunt', run.boss!.x + 150 * Math.cos(i * 1.6), run.boss!.y + 60 * Math.sin(i * 1.6), REGION, 0.5, 0))
    for (const f of near) f.max = f.hp = 1e12
    let last: RunEvent[] = []
    win(n, WALKS.화살표(), (events) => (last = events))
    const types = last.map((e) => e.type)
    expect(types).toContain('victory')
    expect(types).not.toContain('unlock')
    expect(types).not.toContain('relicFound')
    const killed = last.flatMap((e) => (e.type === 'kill' ? [e.id] : []))
    expect(killed).toEqual(expect.arrayContaining(near.map((f) => f.id)))
    expect(new Set(killed).size).toBe(killed.length)
  })

  it('이긴 순간에 날던 잎: 현자의 둘레에서 거둬진 것은 저마다 선 자리에서 쓰러졌다고 알리고, 그 밖의 것은 말없이 사라지지 않고 계속 난다', () => {
    const n = awake('hook', { size: '휴대폰' })
    const { run } = n
    const boss = run.boss!
    // 규칙이 거두는 둘레(240)의 바로 안과 바로 밖, 모두 휴대폰 화면 안이다. 이길 때까지 현자를 따라 옮기고, 한 대에 베이지 않게 해 둔다
    const [near, far] = [[[-60, 90], [70, 60], [0, -235]], [[0, -245], [-20, 310]]].map((spots) =>
      spots.map(([x, y]) => ({ x: x!, y: y!, leaf: Object.assign(run.addFoe('bat', boss.x, boss.y, REGION, 0.5, 0), { hp: 1e12, max: 1e12, aggro: true, vx: 0, vy: 0 }) })))
    const place = () => [...near!, ...far!].forEach(({ x, y, leaf }) => Object.assign(leaf, { x: boss.x + x, y: boss.y + y }))
    place()
    const { kills } = n.tally
    let last: RunEvent[] = []
    win(n, WALKS.화살표(), (events) => {
      last = events
      if (!type('victory')(events)) place()
    })
    const left = far!.map((f) => f.leaf)
    expect(left.every((f) => Math.abs(f.x - run.hero.x) < n.half.x && Math.abs(f.y - run.hero.y) < n.half.y)).toBe(true)
    const killed = last.filter((e) => e.type === 'kill')
    for (const { leaf } of near!) expect(killed.filter((e) => e.id === leaf.id)).toMatchObject([{ kind: 'bat', x: leaf.x, y: leaf.y }])
    const told = killed.map((e) => e.id)
    const was = left.map((f) => Object.assign(f, { vx: 40 }).x)
    until(n, () => STILL, (events) => {
      told.push(...events.flatMap((e) => (e.type === 'kill' ? [e.id] : [])))
      return n.over
    })
    expect(told.filter((id) => left.some((f) => f.id === id))).toEqual([])
    expect(left.every((f) => f.hp > 0 && run.foes.includes(f))).toBe(true)
    left.forEach((f, i) => expect(f.x - was[i]!).toBeGreaterThan(40 * LAID * 0.9))
    // 거둔 잎은 끝 화면의 수에 들지 않는다: 현자 하나만 는다
    expect(n.tally.kills).toBe(kills + 1)
  })

  it('곡은 현자가 깨어 있는 동안만 싸움 곡이고, 물러나거나 쓰러지면 앞의 곡으로, 이기면 그친다', () => {
    const n = before('hook')
    n.step(DT, STILL)
    expect(n.song).toBe('run')
    until(n, follow, type('boss'))
    expect(n.song).toBe('boss')
    until(n, () => ({ x: -1, y: -0.6 }), type('bossLeave'))
    expect(n.song).toBe('run')
    until(n, follow, type('boss'))
    kill(n)
    until(n, () => STILL, type('down'), { safe: false })
    expect(n.song).toBe('run')
    until(n, () => STILL, () => n.over, { safe: false })
    n.restart('lair')
    until(n, follow, type('boss'))
    expect(n.song).toBe('boss')
    win(n)
    expect(n.song).toBeNull()
    until(n, () => STILL, () => n.over)
    expect(n.song).toBeNull()
    n.restart()
    until(n, () => STILL, type('revive'))
    expect(n.song).toBe('run')
  })
})

describe('끝 화면의 숫자', () => {
  /** 끝 화면을 정말로 띄워, 거기 적힌 것을 모두 읽는다 */
  function end(n: Night) {
    let page = ''
    // 무엇을 시켜도 받아 주는 빈 문서에, 적힌 글만 받아 둔다
    const blank: unknown = new Proxy(() => {}, {
      get: (_, k) => (k === Symbol.toPrimitive ? () => '' : blank),
      set: (_, k, v) => ((page += k === 'innerHTML' ? v : ''), true),
      apply: () => blank,
    })
    for (const [name, what] of Object.entries({ document: { createElement: () => blank, body: blank }, addEventListener: () => {}, innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1 })) vi.stubGlobal(name, what)
    onTestFinished(() => void vi.unstubAllGlobals())
    new Pick(n, { play() {} } as unknown as Audio, false).update(DT)
    return page
  }
  /** 거기 적힌 걸린 시간(초) · 쓰러뜨린 적 · 벼락 */
  function facts(n: Night) {
    const page = end(n)
    const [t, kills, calls] = ['걸린 시간', '쓰러뜨린 적', '벼락'].map((what) => new RegExp(`aria-label="${what} ([\\d:]+)"`).exec(page)![1]!)
    const [m, s] = t!.split(':').map(Number)
    return { t: m! * 60 + s!, kills: Number(kills), calls: Number(calls) }
  }
  /** 이번 목숨에 규칙이 센 것 */
  const life = ({ run, guide }: Night) => ({ t: run.lifeT, kills: run.lifeKills, calls: guide.calls })
  type Count = ReturnType<typeof life>
  const add = (a: Count, b: Count): Count => ({ t: a.t + b.t, kills: a.kills + b.kills, calls: a.calls + b.calls })
  const shown = ({ t, ...rest }: Count) => ({ t: Math.floor(t), ...rest })
  /** sec 초쯤 싸우며 적 kills 마리를 쓰러뜨리고 벼락을 calls 번 부른다 */
  const fight = (n: Night, sec: number, kills: number, calls: number) => {
    const { run } = n
    const { x, y } = run.hero
    for (let i = 0; i < kills; i++) run.addFoe('grunt', x + 12 * Math.cos(i), y + 12 * Math.sin(i), REGION, 0.5, 0).hp = 1
    for (let i = 0; i < calls; i++) run.events.push({ type: 'thorCall', relic: 'hook', x, y, r: 64, hits: 1 })
    until(n, () => STILL, () => run.lifeT > sec, { seconds: sec + 1 })
  }
  const fall = (n: Night) => {
    kill(n)
    until(n, () => STILL, () => n.over, { safe: false, seconds: 4 })
  }

  it('「다시 싸우기」는 하던 판을 잇는다: 두 번 쓰러졌다가 이기면 세 목숨의 시간과 적과 벼락을 더해 적고, 쓰러질 때마다도 그때까지를 더해 적는다', () => {
    const n = before('hook')
    let all: Count = { t: 0, kills: 0, calls: 0 }
    for (const [k, [sec, kills, calls]] of [[6, 5, 1], [9, 3, 2]].entries()) {
      fight(n, sec!, kills!, calls!)
      fall(n)
      expect(n.over).toBe('beaten')
      const now = life(n)
      // 세 가지가 저마다 있어야 더한 것이 보인다
      expect(Math.min(now.t, now.kills, now.calls)).toBeGreaterThanOrEqual(1)
      all = add(all, now)
      expect(facts(n), `${k + 1}번째로 쓰러짐`).toEqual(shown(all))
      n.restart('lair')
      // 일어서기 전에 한 번 더 눌러도 두 번 더하지 않는다
      if (k) n.restart('lair')
      until(n, () => STILL, type('revive'), { seconds: 1 })
    }
    until(n, follow, type('boss'))
    fight(n, 7, 2, 1)
    win(n)
    until(n, () => STILL, () => n.over, { seconds: 3 })
    expect(n.over).toBe('thor')
    all = add(all, life(n))
    expect(facts(n)).toEqual(shown(all))
    // 규칙이 목숨을 넘어 세어 온 것과도 같다
    expect(all.kills).toBe(n.run.kills)
  })

  it('벼락 부르는 걸음의 그림은 한 번도 못 불러 본 사람에게만 뜬다: 앞 목숨에 불러 봤으면 「다시 싸우기」로 한 번도 안 부르고 이겨도 안 뜬다', () => {
    for (const calls of [2, 0]) {
      const n = before('hook')
      n.guide.calls = 0
      n.guide.open = true
      fight(n, 3, 0, calls)
      fall(n)
      n.restart('lair')
      until(n, () => STILL, type('revive'), { seconds: 1 })
      until(n, follow, type('boss'))
      win(n, follow, () => (n.guide.calls = 0))
      until(n, () => STILL, () => n.over, { seconds: 3 })
      expect([n.over, n.calls, n.tally.calls]).toEqual(['thor', 0, calls])
      expect(end(n).includes(THOR_RELICS.hook.desc), `앞 목숨에 ${calls}번`).toBe(!calls)
    }
  })

  it('「다시 고르기」와 「처음부터」는 새로 센다. 그 뒤에 쓰러져도 앞 목숨의 것이 돌아오지 않는다', () => {
    for (const from of ['relic', null] as const) {
      const n = before('hook')
      fight(n, 6, 5, 1)
      fall(n)
      n.restart('lair')
      until(n, () => STILL, type('revive'), { seconds: 1 })
      fall(n)
      n.restart(from)
      until(n, () => STILL, type('revive'), { seconds: 1 })
      if (from) {
        until(n, () => STILL, () => n.asking, { seconds: 3 })
        n.pick(n.botPick('hook'))
      }
      n.guide.calls = TRY
      fight(n, 3, 2, 0)
      Object.assign(n, { reached: true })
      fall(n)
      expect(facts(n), `${from}`).toEqual(shown(life(n)))
      expect(n.run.kills).toBeGreaterThan(facts(n).kills)
    }
  })

  it('옛 흐름에서 저절로 일어난 뒤의 셈은 지금 목숨의 것뿐이다', () => {
    const n = open(9, '컴퓨터', {})
    for (let k = 1; k <= 2; k++) {
      fight(n, 3, 2, 0)
      kill(n)
      until(n, () => STILL, type('revive'), { safe: false, seconds: 4 })
      fight(n, 2, 2, 0)
      expect(n.tally, `${k}번째로 일어남`).toEqual(life(n))
      expect(n.run.kills).toBeGreaterThan(n.tally.kills)
    }
  })

  describe('성장의 판은 책이 이어지는 한 판이다', () => {
    const PLACES = { 떼: ['fight', 1], '큰 몬스터': ['titan', 5], '끝의 떼': ['flood', 6], 터: ['sage', 6] } as const
    type Place = keyof typeof PLACES
    const begin = () => open(9, '컴퓨터', { grow: true })
    /** 끝 화면의 셈이 그것과 같은가. 책이 든 판이라 참 · 거짓만 낸다: 떨어질 때 값이 찍히면 재기 앞에 보게 된다 */
    const same = ({ tally }: Night, { t, kills, calls }: Count) => Math.abs(tally.t - t) < 1e-6 && tally.kills === kills && tally.calls === calls
    /** 그 대목에서 적을 쓰러뜨리며 싸운다. 고르는 동안과 마지막 조각을 집는 동안에는 쓰러지지 않아, 대목을 골라 세운다 */
    const live = (n: Night, place: Place) => {
      const [stage, shards] = PLACES[place]
      n.growth!.load({ book: (['mjolnir', 'mjolnir', 'megingjord', 'mjolnir', 'aegis', 'nike'] as const).slice(0, shards), gods: [], stage, up: null, share: 1, whole: false })
      // 숲에서는 성소에서 떨어진 큰길 위의 트인 데다
      Object.assign(n.run.hero, place === '터' ? front(n) : { x: 10270, y: 499 })
      if (place === '큰 몬스터') until(n, () => STILL, type('bigCome'))
      if (place === '터') until(n, hand(n, '화살표', 9), type('boss'))
      fight(n, n.run.lifeT + 2, 2, 0)
    }
    /** 이번 목숨에 규칙이 센 것. 둘 다 있어야 더한 것이 보인다 */
    const lived = (n: Night): Count => {
      const now = life(n)
      expect([now.t > 0, now.kills > 0]).toEqual([true, true])
      return now
    }
    /** 그 대목에서 싸우다 쓰러진다 */
    const lose = (n: Night, place: Place) => {
      live(n, place)
      kill(n)
      until(n, () => STILL, type('down'), { safe: false, seconds: 1 })
      return lived(n)
    }
    const rise = (n: Night) => void until(n, () => STILL, type('revive'), { safe: false, seconds: 4 })
    const ended = (n: Night) => {
      until(n, () => STILL, () => n.over, { safe: false, seconds: 4 })
      return n.over
    }

    it.each<[string, Place[]]>([
      ['숲에서 한 번 쓰러지고', ['떼']],
      ['숲에서 두 번 쓰러지고', ['큰 몬스터', '끝의 떼']],
      ['숲에서 한 번, 터에서 한 번 쓰러지고', ['떼', '터']],
    ])('%s 이기면 그 목숨들의 시간과 적을 모두 더해 적는다. 누워 있는 동안에도, 일어난 바로 뒤에도 그때까지의 것이다', (_, falls) => {
      const n = begin()
      let all: Count = { t: 0, kills: 0, calls: 0 }
      for (const [k, place] of falls.entries()) {
        all = add(all, lose(n, place))
        expect(same(n, all), `${k + 1}번째로 쓰러짐`).toBe(true)
        if (place === '터') {
          expect(ended(n)).toBe('beaten')
          expect(same(n, all), '진 끝 화면').toBe(true)
          // 일어서기 전에 한 번 더 눌러도 두 번 더하지 않는다
          n.restart('lair')
          n.restart('lair')
        }
        rise(n)
        expect(same(n, add(all, life(n))), `${k + 1}번째로 일어남`).toBe(true)
      }
      live(n, '터')
      win(n, hand(n, '화살표', 9))
      expect(ended(n)).toBe('thor')
      all = add(all, lived(n))
      expect(same(n, all), '이긴 끝 화면').toBe(true)
      // 규칙이 목숨을 넘어 세어 온 것과도 같다
      expect(all.kills === n.run.kills).toBe(true)
    })

    it('숲에서 한 번 쓰러진 판을 이긴 바로 뒤에 쓰러져도 두 번 더하지 않는다', () => {
      const n = begin()
      const first = lose(n, '떼')
      rise(n)
      live(n, '터')
      win(n, hand(n, '화살표', 9))
      kill(n)
      expect([ended(n), n.run.down > 0]).toEqual(['thor', true])
      const last = lived(n)
      expect(same(n, add(first, last))).toBe(true)
      expect(first.kills + last.kills === n.run.kills).toBe(true)
    })

    it.each(['beaten', 'thor'] as const)('숲에서 한 번 쓰러진 판의 끝(%s)에서 「처음부터」를 누르면 새로 센다. 그 뒤에 다시 쓰러져도 앞 판의 것이 돌아오지 않는다', (end) => {
      const n = begin()
      lose(n, '떼')
      rise(n)
      if (end === 'beaten') lose(n, '터')
      else {
        live(n, '터')
        win(n, hand(n, '화살표', 9))
        lived(n)
      }
      expect(ended(n)).toBe(end)
      // 누르기 앞까지는 두 목숨의 것이 다 있다
      expect(n.tally.kills === n.run.kills).toBe(true)
      n.restart()
      rise(n)
      expect(same(n, life(n)), '처음부터').toBe(true)
      const anew = lose(n, '끝의 떼')
      expect(same(n, anew), '새 판에서 쓰러짐').toBe(true)
      rise(n)
      expect(same(n, add(anew, life(n))), '새 판에서 일어남').toBe(true)
      expect(n.run.kills > n.tally.kills).toBe(true)
    })
  })
})

describe('현자의 소리와 흔들림', () => {
  /** 지금 게임의 소리(audio.ts)를 그대로 쓰되 스피커로 나가는 대신 이름을 적는다: 잦아서 건너뛰는 것까지 그대로다 */
  function ears() {
    const heard: string[] = []
    /** 이제까지 난 소리와 그 빠르기 (빠르면 높게 들린다) */
    const all: [string, number][] = []
    const audio = new Audio()
    const clock = { t: 0 }
    const node = () => {
      const n = { buffer: '', gain: { value: 0 }, playbackRate: { value: 0 }, connect: (to: unknown) => to, start: () => void (heard.push(n.buffer), all.push([n.buffer, n.playbackRate.value])) }
      return n
    }
    const ctx = { get currentTime() { return clock.t }, createBufferSource: node, createGain: node }
    Object.assign(audio, { ctx, sfx: {}, buffers: { get: (url: string) => url.split('/').pop()!.split('.')[0]! } })
    const feel = new Feel({ at: () => ({ x: 0, z: 0 }), height: () => 0 } as unknown as Land, audio)
    return {
      all,
      /** 한 걸음의 사건을 들려주고, 그 걸음에 난 소리와 화면이 울리는 세기를 돌려준다 */
      hear(n: Night, events: RunEvent[]) {
        heard.length = 0
        feel['quake'] = 0
        clock.t += DT
        feel.update(n.run, events, DT)
        return { heard: [...heard], quake: feel['quake'] }
      },
    }
  }
  const OWN = ['boss', 'bossSkill', 'bossStrike', 'slam', 'enrage', 'victory']
  /** 사건마다 늘 나야 하는 소리. 겹쳐 얹는 것은 잦으면 빠져도 된다 */
  const voice = (e: RunEvent) => (e.type === 'slam' ? (e.r < 20 ? 'kill' : 'slam') : { boss: 'boss', bossSkill: 'wave', bossStrike: 'killBig', enrage: 'boss', victory: 'win' }[e.type as string]!)

  it('싸우는 내내 여섯 사건마다 제 소리가 난다. 손이 땅을 치는 것과 첫 예고가 터지는 것이 한 걸음에 와도, 바위 셋과 뿌리 셋이 잇달아도 빠지지 않는다', () => {
    const seen = new Map<string, number>()
    let lost = 0
    for (const [size, seed] of [['컴퓨터', 9], ['휴대폰', 4]] as [Size, number][]) {
      const n = awake('hook', { size, seed })
      const { hear } = ears()
      let thud = -1
      const listen = (events: RunEvent[]) => {
        const own = events.filter((e) => OWN.includes(e.type))
        const { heard, quake } = hear(n, own)
        const now = n.run.lifeT
        for (const e of own) {
          const kind = e.type === 'slam' ? `slam ${e.r}` : e.type
          seen.set(kind, (seen.get(kind) ?? 0) + 1)
          // 땅을 치는 소리 둘이 0.2초 안에 겹치면 앞의 것 하나로 들린다
          if (e.type === 'slam' && !heard.includes(voice(e)) && now - thud < 0.2) lost++
          else expect(heard, `${size} ${kind}`).toContain(voice(e))
        }
        if (heard.includes('slam')) thud = now
        // 사건마다 땅이 운다. 손이 땅에 닿을 때는 함께 터지는 첫 예고가 울린다
        if (own.some((e) => e.type !== 'bossStrike')) expect(quake).toBeGreaterThan(0.3)
        else expect(quake).toBe(0)
      }
      listen([{ type: 'boss', name: '', region: REGION, x: 0, y: 0 }])
      const boss = n.run.boss!
      const [go, from] = [WALKS.봇(), n.run.lifeT]
      // 반은 성나기 전, 반은 성난 뒤로 싸운다: 기술 셋을 모두 본다
      until(n, go, (events) => {
        const gone = n.run.lifeT - from
        boss.hp = Math.max(boss.hp, boss.max * (gone < 14 ? 0.6 : 0.3))
        if (gone >= 14) boss.hp = Math.min(boss.hp, boss.max * 0.45)
        listen(events)
        return gone > 32
      }, { seconds: 40 })
      win(n, go, listen)
    }
    expect([...seen.keys()].sort()).toEqual(['boss', 'bossSkill', 'bossStrike', 'enrage', 'slam 18', 'slam 22', 'slam 34', 'slam 70', 'victory'])
    expect(lost).toBeLessThan(3)
  })

  it('첫 무리를 이겨 유물 셋이 하나씩 새겨질 때마다 소리가 나고 한 음씩 오른다. 창에서 고른 유물은 누를 때 난 소리(pick.ts)뿐이라 여기서 또 내지 않는다', { timeout: 60_000 }, () => {
    const n = open(3, '휴대폰')
    const { hear, all } = ears()
    const bear = MIMICS['곧게 걷기'](3)
    const walk = WALKS.화살표()
    const relics = (events: RunEvent[]) => events.filter((e) => e.type === 'relic').length
    let [carved, picked] = [0, 0]
    for (let t = 0; t < 400 && picked < 2 && !n.over; t += DT) {
      if (n.asking) {
        // 첫 무리와 싸우는 동안에는 창이 뜨지 않는다: 그 표시(run.first)로 새겨지는 것을 가린다
        expect(n.run.first).toBe(false)
        n.pick(n.asking.find((o) => o.id !== 'megingjord' && o.id !== 'heal' && !o.thor) ?? n.botPick())
      }
      n.run.hero.hp = n.run.hero.max
      const { carves } = n
      const events = n.step(DT, n.run.prelude ? bear(n.run, n.found!) : walk(n))
      const had = all.length
      hear(n, events)
      const heard = all.slice(had).filter(([cue]) => cue === 'relic')
      if (!relics(events)) continue
      if (carves) expect(heard).toEqual([['relic', expect.closeTo(2 ** (carved++ / 12), 6)]])
      else if (!events.some((e) => e.type === 'fuse')) {
        picked++
        expect(heard).toEqual([])
      }
    }
    expect([carved, picked]).toEqual([3, 2])
  })

  it('인트로의 곰이 내리치는 것은 제 소리(intro/sound.ts)가 있다: 여기서 한 번 더 내지 않는다', () => {
    const n = before('hook')
    const { hear } = ears()
    n.run.prelude = {} as typeof n.run.prelude
    expect(hear(n, [{ type: 'slam', x: 0, y: 0, r: 34 }])).toEqual({ heard: [], quake: 0 })
  })
})

describe('모여드는 무리', () => {
  it('잎 떼가 곁을 지나는 동안에도 땅의 적이 곁에 아홉이 될 때까지 부르고, 아홉이 되면 멈춘다', () => {
    const n = before('hook', { calls: 0 })
    const { run } = n
    const { hero } = run
    n.step(DT, STILL)
    Object.assign(run, { atk: 1e9, pw: {}, foes: [] })
    const leaves = Array.from({ length: 12 }, () => run.addFoe('bat', hero.x, hero.y, REGION, 0.5, 0))
    const horde = () => (n as unknown as { horde: Foe[] }).horde
    const ground = () => run.foes.filter((f) => f.kind !== 'bat' && f.aggro && (gap(n, f) < 150 || horde().includes(f))).length
    const pass = () => {
      // 아무도 쓰러지지 않고, 잎은 내내 곁에 머문다
      for (const f of run.foes) f.hp = f.max = 1e15
      leaves.forEach((f, i) => Object.assign(f, { aggro: true, x: hero.x + 60 * Math.cos(i), y: hero.y + 60 * Math.sin(i) }))
    }
    until(n, () => STILL, () => (pass(), ground() >= 9), { seconds: 12 })
    expect(leaves.every((f) => run.foes.includes(f))).toBe(true)
    const sent = horde().length
    expect(sent).toBeGreaterThan(2)
    for (let i = 0; i < 60; i++) until(n, () => STILL, () => (pass(), true))
    expect(horde().length).toBe(sent)
  })

  it('멀리서 뛰어오되, 칠 자리를 정하고 웅크린 것과 내달리는 것은 끌지 않는다', () => {
    const n = before('hook', { calls: 0 })
    const { run } = n
    until(n, () => STILL, () => (n as unknown as { horde: Foe[] }).horde.length > 2)
    const { horde } = n as unknown as { horde: Foe[] }
    const f = horde[0]!
    const blows = run.blows!
    const aimed = blows.aimed.bind(blows)
    /** 한 걸음에 다가온 거리. 규칙의 걸음은 빼고 끄는 것만 남기려고 느리게 해 둔다 */
    const pulled = (set: () => void, wound = false) => {
      Object.assign(f, { x: run.hero.x - 170, y: run.hero.y - 40, dashT: 0, stone: 0, spd: 0, hp: f.max, kx: 0, ky: 0 })
      set()
      blows.aimed = (o) => (o === f ? wound : aimed(o))
      const { x, y } = f
      ;(n as unknown as { gather(dt: number): void }).gather(DT)
      blows.aimed = aimed
      return Math.hypot(f.x - x, f.y - y)
    }
    expect(pulled(() => {})).toBeGreaterThan(0.5)
    expect(pulled(() => {}, true)).toBe(0)
    expect(pulled(() => (f.dashT = 0.3))).toBe(0)
  })
})

describe('처음부터 끝까지', { timeout: 60_000 }, () => {
  it.each(Object.keys(SIZES) as Size[])('%s: 봇은 한 번에 이기고, 화살표만 따라가도 여섯 번 안에 이긴다', (size) => {
    for (const seed of [2, 7]) {
      const bot = whole(seed, size, '봇', '봇처럼')
      expect([bot.over, bot.fights.map((f) => f.end)], `씨앗 ${seed}`).toEqual(['thor', ['won']])
      const arrow = whole(seed, size, '화살표', '아무거나')
      expect([arrow.over, arrow.fights.at(-1)?.end], `씨앗 ${seed}`).toEqual(['thor', 'won'])
      expect(arrow.tries).toBeLessThanOrEqual(6)
      for (const r of [bot, arrow]) {
        expect(r.east).toBeLessThanOrEqual(LAIR_EAST)
        expect(r.fights.at(-1)!.sec).toBeGreaterThan(20)
      }
    }
  })
})
