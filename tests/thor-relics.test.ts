import { describe, expect, it } from 'vitest'

import type { RelicId } from '../src/data/relics'
import { THOR_RELIC_IDS, THOR_RULE, type ThorRelicId } from '../src/data/classes'
import { botMove, botPick, botRevive } from '../src/dev/bot'
import { buildMap } from '../src/game/map'
import { freshMeta, type Meta } from '../src/game/meta'
import { Run, type Foe, type RunEvent, type Rules } from '../src/game/run'

type Way = { x: number; y: number }
const still = (): Way => ({ x: 0, y: 0 })
type Of<T extends RunEvent['type']> = Extract<RunEvent, { type: T }>
const only = <T extends RunEvent['type']>(list: RunEvent[], type: T) => list.filter((e): e is Of<T> => e.type === type)

function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

/** secs초 동안 걷고, 그동안의 일을 돌려준다. 토르의 고르기 창이 뜨면 멈춘다 (다른 창은 첫 칸을 고르고 간다) */
function walk(run: Run, secs: number, way: (t: number) => Way = still) {
  const seen: RunEvent[] = []
  for (let t = 0; t < secs; t += 1 / 60) {
    if (run.thor?.picking && run.picking) break
    if (run.picking) run.choose(run.picking[0]!)
    run.move = way(t)
    run.step(1 / 60)
    seen.push(...run.events.splice(0))
  }
  return seen
}

// ===== 여섯째 지역 =====
const nightMeta = (): Meta => ({ ...freshMeta(), stars: 5, best: 5, shrine: 6, reach: 6, gift: true, upg: { vit: 1e7, str: 10, agi: 10, fth: 9 } })
/** 여섯째 지역의 길 위에 선, 쓰러지지 않을 만큼 튼튼한 주인공. 토르가 되기까지는 아직이다 */
function night(rules: Rules, seed = 5) {
  const run = new Run(nightMeta(), seeded(seed), undefined, rules)
  run.pickQueue.length = 0
  const [x, y] = run.map.route.find(([x]) => x > run.map.shrines[6]!.x + 240)!
  Object.assign(run.hero, { x, y })
  return run
}
const raise = (run: Run, id: RelicId, level: number) => {
  while ((run.relics[id] ?? 0) < level) run.addRelic(id, true)
}
function beThor(run: Run) {
  raise(run, 'mjolnir', 5)
  raise(run, 'megingjord', 5)
  run.pickFrom = 'fuse'
  run.choose({ id: 'fuse', cls: 'thor', level: 0, synergy: null })
  run.events.length = 0
}
const slay = (run: Run, f: Foe) => run.hurtFoe(f, 1e15, '#fff', false)
/** 유물을 삼킨 정예가 올 때까지 서 있는다 (때는 이미 됐다) */
function meet(run: Run) {
  for (let i = 0; i < 6 * 60 && !run.thor!.bearer; i++) walk(run, 1 / 120)
  return run.thor!.bearer!
}
/** 유물을 삼킨 정예를 부르고 쓰러뜨려 고르기 창까지 간다 */
function toPick(run: Run) {
  run.lifeKills += run.thor!.left()
  slay(run, meet(run))
  return walk(run, 3)
}

describe('토르의 남은 유물: 켜고 끄기', () => {
  it('안 켜면 없다: 토르는 120마리째에 저절로 각성한다', () => {
    const run = night({})
    expect(run.thor).toBeNull()
    beThor(run)
    run.lifeKills += 119
    slay(run, run.addFoe('grunt', run.hero.x + 30, run.hero.y, 6, 0, 0))
    expect(run.awakeOf('thor')).toBe(2)
  })

  it('켜도 토르가 아닌 동안에는 똑같이 돈다', () => {
    const play = (rules: Rules) => {
      const run = new Run(freshMeta(), seeded(11), undefined, rules)
      const out: number[] = []
      for (let i = 0; i < 180 * 30; i++) {
        if (run.picking) run.choose(botPick(run.picking, run))
        run.move = botMove(run)
        run.step(1 / 30)
        for (const e of run.events.splice(0)) if (e.type === 'revive') botRevive(run)
        if (i % 30 === 0) out.push(run.hero.x, run.hero.y, run.hero.hp, run.kills, run.foes.length)
      }
      expect(run.hasClass('thor')).toBe(false)
      return out
    }
    expect(play({ thor: { kills: 1 } })).toEqual(play({}))
  })
})

describe('유물을 삼킨 정예와 고르기', () => {
  it('정한 마릿수째에 무리를 데리고 화면 밖에서 온다. 안 넣으면 120마리째다', () => {
    const run = night({ thor: { kills: 40 } })
    beThor(run)
    expect(run.thor!.left()).toBe(40)
    expect(run.awakeLeft('thor')).toBe(40)
    const { k0 } = run.classes[0]!
    const early = walk(run, 6, () => {
      run.lifeKills = k0 + 39
      return still()
    })
    expect(only(early, 'bearer')).toHaveLength(0)
    run.lifeKills = k0 + 40
    run.spawnRadius = 350
    const come: Of<'bearer'>[] = []
    for (let t = 0; t < 3 && !come.length; t += 1 / 60) come.push(...only(walk(run, 1 / 120), 'bearer'))
    expect(come).toMatchObject([{ state: 'come' }])
    expect(Math.hypot(come[0]!.x - run.hero.x, come[0]!.y - run.hero.y)).toBeGreaterThanOrEqual(350)
    const b = run.thor!.bearer!
    expect(b).toMatchObject({ id: come[0]!.id, kind: 'elite', gift: true, aggro: true })
    const party = run.foes.filter((f) => f !== b && f.id > b.id && f.id <= b.id + 9)
    expect(party.map((f) => f.kind).sort()).toEqual([...Array(8).fill('grunt'), 'shooter'])
    for (const f of party) expect(Math.hypot(f.x - b.x, f.y - b.y)).toBeLessThan(40)
    expect(only(walk(run, 6), 'bearer')).toHaveLength(0)
    // 저절로 각성하지는 않는다
    run.lifeKills += 400
    slay(run, run.addFoe('grunt', run.hero.x + 30, run.hero.y, 6, 0, 0))
    expect(run.awakeOf('thor')).toBe(1)
    expect(run.foes.filter((f) => f.gift)).toHaveLength(1)
    const far = night({ thor: {} })
    beThor(far)
    expect(far.thor!.left()).toBe(120)
  })

  it('쓰러뜨리면 셋 가운데 하나를 고르고 각성 2단계가 된다. 유물 자리도 다시 뽑기도 쓰지 않고, 한 목숨에 한 번이다', () => {
    const run = night({ thor: { kills: 40 } })
    beThor(run)
    run.rerolls = 3
    const had = { relics: { ...run.relics }, slots: run.slotted().length }
    const seen = toPick(run)
    expect(only(seen, 'bearer').map((e) => e.state)).toEqual(['down'])
    expect(only(seen, 'relicFound')).toHaveLength(1)
    expect(run.picking!.map((o) => [o.id, o.thor])).toEqual(THOR_RELIC_IDS.map((r) => ['thor', r]))
    expect(run.reroll()).toBe(false)
    run.choose(run.picking![1]!)
    expect(run.thor!.relic).toBe(THOR_RELIC_IDS[1])
    expect(run.awakeOf('thor')).toBe(2)
    expect(run.awakeLeft('thor')).toBe(0)
    expect(run.thor!.charge).toBe(1)
    expect({ relics: run.relics, slots: run.slotted().length }).toEqual(had)
    expect(only(run.events, 'thorRelic')).toHaveLength(1)
    expect(only(run.events, 'awake')).toMatchObject([{ cls: 'thor', level: 2 }])
    run.lifeKills += 500
    const later = walk(run, 20)
    expect(only(later, 'bearer')).toHaveLength(0)
    expect(run.picking?.some((o) => o.id === 'thor') ?? false).toBe(false)
    expect(run.awakeOf('thor')).toBe(2)
  })

  it('수호자와 싸우거나 유적의 시험을 치르는 동안에는 기다린다', () => {
    const run = night({ thor: { kills: 40 } })
    beThor(run)
    run.lifeKills += 40
    const back = { x: run.hero.x, y: run.hero.y }
    const lair = run.map.lairs[5]!
    Object.assign(run.hero, { x: lair.x - 90, y: lair.y })
    walk(run, 1 / 60)
    run.boss!.hp = run.boss!.max = 1e15
    expect(only(walk(run, 8), 'bearer')).toHaveLength(0)
    expect(run.boss).not.toBeNull()
    Object.assign(run.hero, back)
    expect(only(walk(run, 6), 'bearer').map((e) => e.state)).toEqual(['come'])

    const ruin = night({ thor: { kills: 40 } })
    beThor(ruin)
    ruin.lifeKills += 40
    const spot = ruin.map.ruins.find((r) => r.region === 6)!
    Object.assign(ruin.hero, { x: spot.x, y: spot.y })
    walk(ruin, 1 / 60)
    expect(ruin.trial).not.toBeNull()
    for (const f of ruin.foes) f.hp = f.max = 1e15
    expect(only(walk(ruin, 8), 'bearer')).toHaveLength(0)
    // 520 넘게 떠나면 시험이 멈춘다
    const [x, y] = ruin.map.route.find(([x]) => x > spot.x + 700)!
    Object.assign(ruin.hero, { x, y })
    expect(only(walk(ruin, 3), 'bearer').map((e) => e.state)).toEqual(['come'])
  })

  it('놓치면 남은 체력 그대로 다시 온다. 둘이 되지는 않는다', () => {
    const run = night({ thor: { kills: 40 } })
    beThor(run)
    run.lifeKills += 40
    walk(run, 3)
    const b = run.thor!.bearer!
    b.hp = b.max * 0.5
    const [x, y] = run.map.route.find(([x]) => x > run.hero.x + 700)!
    Object.assign(run.hero, { x, y })
    const seen = only(walk(run, 4), 'bearer').map((e) => e.state)
    expect(seen).toEqual(['gone', 'come'])
    expect(run.foes.filter((f) => f.gift && f.hp > 0)).toEqual([run.thor!.bearer])
    expect(run.thor!.bearer!.hp / run.thor!.bearer!.max).toBeCloseTo(0.5, 1)
  })

  it('수호자가 쓰러지며 함께 사라져도 남은 체력 그대로 다시 온다', () => {
    const run = night({ thor: { kills: 40 } })
    beThor(run)
    run.lifeKills += 40
    walk(run, 3)
    const lair = run.map.lairs[5]!
    Object.assign(run.hero, { x: lair.x - 90, y: lair.y })
    const b = run.thor!.bearer!
    Object.assign(b, { x: lair.x - 60, y: lair.y + 20, hp: b.max * 0.2 })
    walk(run, 1 / 60)
    expect(run.boss).not.toBeNull()
    expect(run.thor!.bearer).toBe(b)
    slay(run, run.boss!)
    const seen = only(walk(run, 5), 'bearer').map((e) => e.state)
    expect(seen).toEqual(['gone', 'come'])
    expect(run.thor!.bearer!.hp / run.thor!.bearer!.max).toBeLessThan(0.25)
  })

  it('화면이 아주 넓어도 오자마자 놓친 것이 되지 않는다', () => {
    const run = night({ thor: { kills: 40 } })
    beThor(run)
    run.spawnRadius = 560
    run.lifeKills += 40
    expect(only(walk(run, 12), 'bearer').map((e) => e.state)).toEqual(['come'])
    expect(Math.hypot(run.thor!.bearer!.x - run.hero.x, run.thor!.bearer!.y - run.hero.y)).toBeLessThan(200)
  })

  it('새 목숨은 처음부터다', () => {
    const run = night({ thor: { kills: 40 } })
    beThor(run)
    toPick(run)
    run.choose(run.picking![0]!)
    run.hero.hp = -1
    expect(only(walk(run, 6), 'revive')).toHaveLength(1)
    expect(run.thor).toMatchObject({ relic: null, bearer: null, hooked: null, trail: [] })
    beThor(run)
    expect(run.thor!.left()).toBe(40)
    expect(run.awakeOf('thor')).toBe(1)
  })

  it('고르기 직전부터 다시 할 수 있다: 토르가 아니면 토르로 만들고, 고른 것은 무른다', () => {
    const run = night({ thor: { kills: 40 } })
    for (const n of [0, 1, 2]) {
      run.events.length = 0
      run.thor!.again()
      expect(run.events).toHaveLength(0)
      expect(run.awakeOf('thor')).toBe(1)
      expect(run.thor!.relic).toBeNull()
      slay(run, meet(run))
      walk(run, 3)
      run.choose(run.picking![n]!)
      expect(run.thor!.relic).toBe(THOR_RELIC_IDS[n])
    }
    // 창이 떠 있을 때나 뜨려는 때 무르면 그 창은 닫힌다
    for (const wait of [0.5, 3]) {
      run.thor!.again()
      slay(run, meet(run))
      walk(run, wait)
      expect(run.reveal > 0 || !!run.picking).toBe(true)
      run.thor!.again()
      expect(run.picking).toBeNull()
      expect(meet(run).hp).toBeGreaterThan(0)
      expect(run.picking).toBeNull()
    }
  })
})

// ===== 걸음: 벽도 무리도 없는 들판 (마을 자리라 떠도는 적이 오지 않는다) =====
const map = buildMap()
const field = { ...map, walk: map.walk.map(() => 1), packs: [], ambushes: [], ruins: [], secrets: [], chests: [] }
function meadow(relic: ThorRelicId) {
  const run = new Run(freshMeta(), seeded(3), field, { thor: {} })
  run.pickQueue.length = 0
  run.thor!.again()
  run.thor!.take(relic)
  run.events.length = 0
  Object.assign(run.hero, { x: 360, y: 180, hp: 1e6, max: 1e6 })
  return run
}
/** 쓰러지지 않는 적 */
function foe(run: Run, kind: Foe['kind'], dx: number, dy = 0) {
  const f = run.addFoe(kind, run.hero.x + dx, run.hero.y + dy, 1, 0, 0)
  f.hp = f.max = 1e15
  f.aggro = true
  return f
}
const calls = (seen: RunEvent[]) => only(seen, 'thorCall').length

describe('쇠장갑: 마주 걸어가며 받는다', () => {
  /** 오른쪽 60에서 날아오는 탄 하나 */
  const shoot = (run: Run, by: Foe) => run.bullets.push({ x: run.hero.x + 60, y: run.hero.y - 4, vx: -110, vy: 0, life: 3, dmg: 50, by: by.id })

  it('탄에 마주 걸으면 다치지 않고, 그 자리와 쏜 적에게 벼락이 친다', () => {
    const run = meadow('gloves')
    const f = foe(run, 'shooter', 120)
    f.cd = 99
    shoot(run, f)
    const seen = walk(run, 0.6, () => ({ x: 1, y: 0 }))
    expect(only(seen, 'thorCatch')).toMatchObject([{ what: 'shot', dx: 1, called: true }])
    expect(calls(seen)).toBe(1)
    expect(only(seen, 'thunder')).toHaveLength(2)
    expect(f.hp).toBeLessThan(f.max)
    expect(only(seen, 'hurt')).toHaveLength(0)
  })

  it('천천히 걸어도 받는다 (휴대폰에서 살짝 밀 때)', () => {
    const run = meadow('gloves')
    const f = foe(run, 'shooter', 120)
    f.cd = 99
    shoot(run, f)
    const seen = walk(run, 0.8, () => ({ x: 0.3, y: 0 }))
    expect(only(seen, 'thorCatch')).toMatchObject([{ what: 'shot', called: true }])
    expect(only(seen, 'hurt')).toHaveLength(0)
  })

  it('서 있거나, 등지거나, 옆으로 걷거나, 제자리에서 흔들면 그대로 다친다', () => {
    const ways: Record<string, (t: number) => Way> = {
      서기: still,
      등지기: () => ({ x: -1, y: 0 }),
      옆으로: () => ({ x: 0, y: 0.2 }),
      흔들기: (t) => ({ x: Math.floor(t / 0.15) % 2 ? -1 : 1, y: 0 }),
    }
    for (const [name, way] of Object.entries(ways)) {
      const run = meadow('gloves')
      const f = foe(run, 'shooter', 140)
      f.cd = 99
      shoot(run, f)
      const seen = walk(run, 1.6, way)
      expect(only(seen, 'thorCatch'), name).toHaveLength(0)
      expect(calls(seen), name).toBe(0)
      expect(only(seen, 'hurt'), name).toHaveLength(1)
    }
  })

  it('벼락이 덜 찼어도 막기는 한다', () => {
    const run = meadow('gloves')
    const f = foe(run, 'shooter', 140)
    f.cd = 99
    shoot(run, f)
    walk(run, 0.6, () => ({ x: 1, y: 0 }))
    shoot(run, f)
    const seen = walk(run, 0.6, () => ({ x: 1, y: 0 }))
    expect(only(seen, 'thorCatch')).toMatchObject([{ called: false }])
    expect(calls(seen)).toBe(0)
    expect(only(seen, 'hurt')).toHaveLength(0)
    expect(run.thor!.charge).toBeGreaterThan(0)
    expect(run.thor!.charge).toBeLessThan(1)
  })

  it('돌진과 수호자의 내리찍기도 받는다', () => {
    const rush = meadow('gloves')
    const f = foe(rush, 'runner', 70)
    Object.assign(f, { wind: 0.2, cd: 99 })
    const a = walk(rush, 1, () => ({ x: 1, y: 0 }))
    expect(only(a, 'thorCatch')).toMatchObject([{ what: 'dash', called: true }])
    expect(f.dashT).toBe(0)

    for (const [way, caught] of [
      [() => ({ x: 1, y: 0 }), 1],
      [still, 0],
    ] as const) {
      const run = meadow('gloves')
      const b = foe(run, 'boss', 60)
      Object.assign(b, { slam: 99, skill: 99, speed: 0 })
      run.teles.push({ x: run.hero.x, y: run.hero.y, r: 34, t: 0.4, total: 0.9, dmg: 50, by: b.id })
      const seen = walk(run, 0.45, way)
      expect(only(seen, 'thorCatch').filter((e) => e.what === 'slam')).toHaveLength(caught)
      expect(only(seen, 'hurt').some((e) => e.big)).toBe(!caught)
    }
  })
})

describe('염소 수레: 달린 자국으로 고리를 닫는다', () => {
  const round = (r: number) => (t: number) => ({ x: Math.cos((t * 68) / r), y: Math.sin((t * 68) / r) })

  it('적 곁을 한 바퀴 돌면 벼락이 치고, 자국은 6초 남는다', () => {
    const run = meadow('chariot')
    const f = foe(run, 'elite', 0, 40)
    const seen = walk(run, 12, round(30))
    expect(calls(seen)).toBeGreaterThanOrEqual(3)
    const [first] = only(seen, 'thorCall')
    expect(first!.loop!.length).toBeGreaterThan(8)
    expect(first!.hits).toBe(1)
    expect(f.hp).toBeLessThan(f.max)
    expect(run.thor!.trail.length).toBeGreaterThan(0)
    walk(run, THOR_RULE.chariot.keep + 0.1)
    expect(run.thor!.trail).toHaveLength(0)
  })

  it('서 있거나, 곧게 달아나거나, 오가거나, 제자리에서 잔걸음을 돌면 치지 않는다', () => {
    const ways: Record<string, (t: number) => Way> = {
      서기: still,
      '곧게 달아나기': () => ({ x: -0.5, y: 0 }),
      오가기: (t) => ({ x: Math.floor(t / 0.8) % 2 ? -1 : 1, y: 0 }),
      잔걸음: round(12),
    }
    for (const [name, way] of Object.entries(ways)) {
      const run = meadow('chariot')
      foe(run, 'elite', 40)
      expect(calls(walk(run, 9, way)), name).toBe(0)
    }
  })

  it('맞을 적이 없는 고리는 부르지 않고, 찬 것도 그대로 둔다. 닫힌 고리는 2.5초 동안 적을 기다린다', () => {
    const run = meadow('chariot')
    const seen = walk(run, 8, round(30))
    expect(only(seen, 'thorLoop').length).toBeGreaterThan(1)
    expect(calls(seen)).toBe(0)
    expect(run.thor!.charge).toBe(1)
    for (const [wait, hits] of [
      [THOR_RULE.chariot.live - 0.5, 1],
      [THOR_RULE.chariot.live + 0.2, 0],
    ] as const) {
      const late = meadow('chariot')
      while (!late.thor!.ring) walk(late, 1 / 120, () => round(30)(late.t))
      const { x, y } = late.thor!.ring!
      walk(late, wait)
      const f = foe(late, 'elite', 0)
      Object.assign(f, { x, y })
      expect(calls(walk(late, 0.1))).toBe(hits)
    }
  })
})

describe('낚싯바늘: 다가가 걸고, 멀어져 낚는다', () => {
  /** 걸릴 때까지 다가가고, 걸리면 반대로 달아난다 */
  const fish = (run: Run, f: Foe) => () => (run.thor!.hooked ? { x: run.hero.x - f.x, y: run.hero.y - f.y } : { x: f.x - run.hero.x, y: f.y - run.hero.y })

  it('걸고 달아나면 걸린 적이 있던 쪽 60 앞으로 끌려오며 벼락이 친다. 다시 붙기 전에는 다시 걸리지 않는다', () => {
    const run = meadow('hook')
    const f = foe(run, 'elite', 70)
    const seen = walk(run, 4, (t) => (calls(run.events) || t > 3 ? still() : fish(run, f)()))
    expect(only(seen, 'thorLine')[0]).toMatchObject({ id: f.id })
    const [pull] = only(seen, 'thorPull')
    expect(pull!.x - pull!.x2).toBeGreaterThan(20)
    expect(calls(seen)).toBeGreaterThanOrEqual(1)
    expect(only(seen, 'thorCall')[0]!.hits).toBe(1)

    const once = meadow('hook')
    const g = foe(once, 'elite', 70)
    let done = false
    const all = walk(once, 12, () => {
      done ||= !once.thor!.hooked && once.thor!.charge < 1
      return done ? { x: -0.4, y: 0 } : fish(once, g)()
    })
    expect(calls(all)).toBe(1)
    expect(g.x).toBeGreaterThan(once.hero.x)
  })

  it('가장 튼튼한 적에게 걸리고, 그놈이 쓰러지면 곁의 놈에게 옮겨 걸린다', () => {
    const run = meadow('hook')
    const small = foe(run, 'grunt', 40, 6)
    const big = foe(run, 'brute', 42, -6)
    small.hp = small.max = 1e14
    walk(run, 0.1, () => ({ x: 1, y: 0 }))
    expect(run.thor!.hooked).toBe(big)
    expect(run.thor!.line).toMatchObject({ id: big.id, x2: big.x, y2: big.y })
    big.hp = 0
    walk(run, 1 / 60)
    expect(run.thor!.hooked).toBe(small)
  })

  it('막 걸린 놈은 1.5초 동안 쓰러지지 않는다. 수호자는 그대로 쓰러진다', () => {
    const run = meadow('hook')
    const f = foe(run, 'brute', 40)
    walk(run, 0.1, () => ({ x: 1, y: 0 }))
    slay(run, f)
    expect(f.hp).toBe(1)
    walk(run, THOR_RULE.hook.grip)
    slay(run, f)
    expect(f.hp).toBe(0)
    const boss = foe(run, 'boss', 40)
    Object.assign(boss, { slam: 99, skill: 99, speed: 0 })
    walk(run, 0.1, () => ({ x: 1, y: 0 }))
    expect(run.thor!.hooked).toBe(boss)
    expect(run.thor!.holds(boss)).toBe(false)
  })

  it('서 있거나 곧게 달아나기만 하면 걸리지도 치지도 않는다. 밀쳐 내는 방패가 있어도 그렇다', () => {
    for (const [name, way] of [
      ['서기', still],
      ['곧게 달아나기', () => ({ x: -0.5, y: 0 })],
    ] as const) {
      const run = meadow('hook')
      raise(run, 'aegis', 5)
      run.events.length = 0
      foe(run, 'elite', 40)
      foe(run, 'grunt', 60)
      const seen = walk(run, 9, way)
      expect(only(seen, 'thorLine'), name).toHaveLength(0)
      expect(calls(seen), name).toBe(0)
    }
  })

  it('수호자는 끌려오지 않고 벼락만 맞는다', () => {
    const run = meadow('hook')
    const b = foe(run, 'boss', 70)
    Object.assign(b, { slam: 99, skill: 99, speed: 0, dmg: 0 })
    const x = b.x
    const seen = walk(run, 3, fish(run, b))
    expect(calls(seen)).toBe(1)
    expect(only(seen, 'thorPull')).toHaveLength(0)
    expect(Math.abs(b.x - x)).toBeLessThan(12)
    expect(b.hp).toBeLessThan(b.max)
  })
})

describe('부른 벼락의 틈', () => {
  it('부른 사이는 적어도 2.5초이고, 부르면 저절로 치는 것은 7초 뒤로 밀린다', () => {
    const run = meadow('chariot')
    foe(run, 'elite', 0, 40)
    const at: number[] = []
    let t = 0
    for (; t < 20; t += 1 / 60) if (calls(walk(run, 1 / 120, () => ({ x: Math.cos((t * 68) / 26), y: Math.sin((t * 68) / 26) })))) at.push(t)
    expect(at.length).toBeGreaterThan(3)
    for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeGreaterThanOrEqual(THOR_RULE.gap - 0.05)
    // 서 있으면 저절로 친다
    const idle = meadow('chariot')
    foe(idle, 'elite', 30)
    expect(only(walk(idle, 21.5), 'thunder')).toHaveLength(3)
  })
})

describe('봇', () => {
  it('여섯째 지역에서 유물마다 저마다의 법으로 벼락을 부른다', { timeout: 60_000 }, () => {
    for (const relic of THOR_RELIC_IDS) {
      let n = 0
      for (const seed of [1, 2]) {
        const run = night({ thor: { kills: 40 } }, seed)
        run.thor!.again()
        for (let i = 0; i < 70 * 30; i++) {
          if (run.picking) run.choose(botPick(run.picking, run, relic))
          run.move = botMove(run)
          run.step(1 / 30)
          for (const e of run.events.splice(0)) if (e.type === 'thorCall') n++
        }
        expect(run.thor!.relic).toBe(relic)
      }
      expect(n, relic).toBeGreaterThan(2)
    }
  })
})
