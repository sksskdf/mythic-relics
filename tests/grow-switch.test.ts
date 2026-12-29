import { describe, expect, it } from 'vitest'

import { HORDES } from '../src/data/horde'
import { botMove } from '../src/dev/bot'
import { Horde } from '../src/game/horde'
import { MAP_H, regionX0, REGION_W } from '../src/game/map'
import type { Foe, Rules, Run, RunEvent } from '../src/game/run'
import { opening } from '../src/look3d/address'
import { LAIR_STOP } from '../src/look3d/guide'
import { METER, viewOf } from '../src/look3d/land'
import { HELD, Night, REGION } from '../src/look3d/start'
import { body, ground, halfOf, RULES } from './fist-run'
import { seeded } from './sage-run'

/** 성장(#304)의 칸과 손잡이 (#354): 아무도 안 켜면 데모가 전과 같고, 켜면 적힌 것만 달라진다 */

const DT = 1 / 60

/**
 * 데모의 봇 판 여섯을 3분씩 논 자취. 줄이는 법은 rules-same.test.ts 의 trace 와 같다.
 * 값은 칸과 손잡이를 넣기 앞의 커밋(50c9c80)에서 적었다. 데모를 일부러 바꾼 것이면 새 값으로 고친다. 성장의 칸을 더하다가 떨어지면 끈 판까지 바뀐 것이다
 */
const KEPT = {
  '곰 앞에서 1': '1r1uysx 1gv89wg 1xkso6j 13i7tpu z8pkj6 1xu0zi3',
  '곰 앞에서 2': 'ejs090 927gpx 4ha585 l9n7lk fmblow 1iqos3',
  '곰 앞에서 3': '909sbz 1s2jys3 1rsptqs dzfo8m 1xmmwkc uia8nl',
  '곰 없이 1': '6ehavy 143jup0 bbzko6 urzbqa 1t1x6yj 1wkuikm',
  '곰 없이 2': '1hd8a5t 1o6ir5 1giqdio 1qtgx3v 1mi12r2 qpzxvr',
  '곰 없이 3': '1qv9or0 c4vahb s9ttt y7nhli iiqlsn i3qx9j',
}

function trace(seed: number, bear: boolean) {
  let s = seed >>> 0
  let calls = 0
  const night = new Night(
    () => {
      calls++
      s = (s * 1664525 + 1013904223) >>> 0
      return s / 2 ** 32
    },
    bear ? { bear } : {},
  )
  const view = viewOf(1280, 720)
  night.run.spawnRadius = view.spawn
  night.half = { x: view.half.x / METER, y: view.half.z / METER }
  const out: string[] = []
  let sum = 0x811c9dc5
  for (let i = 1; i <= 180 * 60; i++) {
    if (night.asking) night.pick(night.botPick())
    if (night.over) night.restart()
    night.step(DT, night.botMove())
    if (i % 60) continue
    const { run } = night
    const h = run.hero
    const line = [h.x.toFixed(3), h.y.toFixed(3), h.hp.toFixed(3), run.meta.faith.toFixed(3), run.level, run.foes.length, calls].join()
    for (let k = 0; k < line.length; k++) sum = Math.imul(sum ^ line.charCodeAt(k), 0x01000193) >>> 0
    if (i % 1800 === 0) out.push(sum.toString(36))
  }
  return out.join(' ')
}

for (const [name, kept] of Object.entries(KEPT))
  it(`데모의 봇 판은 전과 똑같이 돈다 (${name})`, { timeout: 120_000 }, () => {
    expect(trace(Number(name.at(-1)), name.startsWith('곰 앞에서'))).toBe(kept)
  })

type Way = { x: number; y: number }
const gap = (a: Way, b: Way) => Math.hypot(a.x - b.x, a.y - b.y)
/** 여섯째 지역의 가운데를 튼 빈 땅에 선 판. 규칙이 스스로 보내는 것도 성소도 없다 */
function empty(rules: Rules = RULES) {
  const run = body(1, '컴퓨터', {}, rules, ground())
  run.first = true
  Object.assign(run.hero, { x: regionX0(REGION) + REGION_W / 2, y: MAP_H / 2 })
  return run
}
const go = (run: Run, seconds: number, each?: () => void) => {
  const events: RunEvent[] = []
  for (let i = Math.round(seconds / DT); i > 0; i--) {
    run.step(DT)
    each?.()
    events.push(...run.events.splice(0))
  }
  return events
}

it('책의 칸(Rules.shards)을 켜야 run.fist 가 생기고, 처음에는 책이 비어 있다', () => {
  expect(empty().fist).toBe(null)
  expect(empty({ ...RULES, shards: {} }).fist!.book).toEqual([])
})

describe('늦추기 (Run.slow)', () => {
  it('몬스터가 걸은 길과 탄이 난 길은 1/4이고, 주인공이 걸은 길과 주먹의 수는 그대로다', () => {
    const paths = (slow: number) => {
      const run = empty()
      run.slow = slow
      const h = run.hero
      // 굳은 허수아비 하나는 늘 주먹이 닿는 데 있고, 둘은 멀리서 걸어온다. 탄은 주인공에게서 멀어진다
      const post = run.addFoe('brute', h.x + 24, h.y, REGION, 0, 0)
      const walkers = [run.addFoe('grunt', h.x - 440, h.y - 60, REGION, 0, 0), run.addFoe('grunt', h.x - 440, h.y + 60, REGION, 0, 0)]
      for (const f of walkers) f.aggro = true
      const shot = { x: h.x + 60, y: h.y, vx: 30, vy: 0, life: 1e9, dmg: 1 }
      run.bullets.push(shot)
      const all: Way[] = [h, shot, ...walkers]
      const was = all.map(({ x, y }) => ({ x, y }))
      const far = all.map(() => 0)
      run.move = { x: 0, y: 1 }
      const events = go(run, 10, () => {
        all.forEach((o, i) => {
          far[i]! += gap(o, was[i]!)
          was[i] = { x: o.x, y: o.y }
        })
        run.move = { x: 0, y: Math.sin(run.t * 3) }
        Object.assign(post, { x: h.x + 24, y: h.y, hp: 1e9, stone: 1e9, kx: 0, ky: 0 })
      })
      return { far, fists: events.filter((e) => e.type === 'swing').length, close: Math.min(...walkers.map((f) => gap(f, h))) }
    }
    const [now, late] = [paths(1), paths(0.25)]
    // 견줄 것이 있다: 모두 움직였고, 걸어온 놈은 주인공에게 닿지 않았다
    for (const d of now.far) expect(d).toBeGreaterThan(100)
    expect(now.close).toBeGreaterThan(40)
    expect(now.fists).toBeGreaterThan(10)
    expect(late.far[0]).toBe(now.far[0])
    expect(late.fists).toBe(now.fists)
    for (const i of [1, 2, 3]) expect(late.far[i]! / now.far[i]!).toBeCloseTo(0.25, 6)
  })

  it('늦춘 동안에는 체력이 1 밑으로 안 내려간다. 늦추지 않으면 같은 자리에서 쓰러진다', () => {
    const least = (slow: number) => {
      const run = empty()
      run.slow = slow
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        // 한 발에 쓰러지는 탄이 둘레에서 잇달아 날아든다
        const d = 40 + i * 8
        run.bullets.push({ x: run.hero.x + Math.cos(a) * d, y: run.hero.y + Math.sin(a) * d, vx: -Math.cos(a) * 62, vy: -Math.sin(a) * 62, life: 1e9, dmg: 1e6 })
      }
      let hp = Infinity
      const events = go(run, 10, () => (hp = Math.min(hp, run.hero.hp)))
      return { hp, hurt: events.some((e) => e.type === 'hurt'), fell: events.some((e) => e.type === 'down') }
    }
    expect(least(1)).toEqual({ hp: 0, hurt: true, fell: true })
    expect(least(0.25)).toEqual({ hp: 1, hurt: true, fell: false })
  })
})

describe('잎 떼를 멈추기 (Run.hush)', () => {
  /** 성소에서 먼 길 위에 가만히 서서 seconds 초 동안 온 잎의 수 */
  const leaves = (run: Run, seconds: number) => {
    const seen = new Set<number>()
    go(run, seconds, () => {
      run.hero.hp = run.hero.max
      for (const f of run.foes) if (f.kind === 'bat') seen.add(f.id)
    })
    return seen.size
  }
  const stand = () => {
    const run = body(1)
    const [x, y] = run.map.route.find(([x]) => x > run.map.shrines[REGION]!.x + 240)!
    Object.assign(run.hero, { x, y })
    return run
  }
  it('켠 2분 동안 한 마리도 안 오고, 끄면 그 뒤로 다시 온다', { timeout: 60_000 }, () => {
    expect(leaves(stand(), 120)).toBeGreaterThan(20)
    const run = stand()
    run.hush = true
    expect(leaves(run, 120)).toBe(0)
    run.hush = false
    // 시계는 0이 아니라 멈춘 데(처음의 30초)서 이어진다
    expect(leaves(run, 29)).toBe(0)
    expect(leaves(run, 2)).toBeGreaterThan(0)
  })
  it('늦춘 동안에는 떼가 오는 시계도 1/4로 간다: 첫 떼가 30초가 아니라 120초에 온다', { timeout: 60_000 }, () => {
    const run = stand()
    run.slow = 0.25
    expect(leaves(run, 119)).toBe(0)
    expect(leaves(run, 2)).toBeGreaterThan(0)
  })
})

describe('조금 뒤에 부르기 (Run.after)', () => {
  /** 넣은 뒤 몇 걸음째마다 불렸나 */
  const heard = (run: Run, dt: number, steps: number) => {
    const at: number[] = []
    let n = 0
    run.after(0.08, () => at.push(n))
    for (n = 1; n <= steps; n++) run.step(dt)
    return at
  }
  it('0.08초는 1/60초 걸음에서 다섯 걸음 뒤, 1/30초 걸음에서 세 걸음 뒤에 한 번이다. 늦춰도 같다', () => {
    expect(heard(empty(), 1 / 60, 60)).toEqual([5])
    expect(heard(empty(), 1 / 30, 30)).toEqual([3])
    const run = empty()
    run.slow = 0.25
    expect(heard(run, 1 / 60, 60)).toEqual([5])
  })
  it('유물이 터지는 0.20초와 0.32초도 소수점 끝자리 탓에 늦지 않는다: 열두 걸음, 스무 걸음', () => {
    const run = empty()
    const at: number[] = []
    let n = 0
    for (const t of [0.2, 0.32]) run.after(t, () => at.push(n))
    for (n = 1; n <= 60; n++) run.step(1 / 60)
    expect(at).toEqual([12, 20])
  })
  it('부르는 동안 새로 넣은 것은 그 걸음을 세지 않고, 같은 걸음의 것은 넣은 차례대로 주먹보다 먼저 불린다', () => {
    const run = empty()
    run.addFoe('brute', run.hero.x + 24, run.hero.y, REGION, 0, 0)
    const told: string[] = []
    let n = 0
    const note = (name: string) => () => told.push(`${name} ${n} ${run.events.some((e) => e.type === 'swing')}`)
    run.after(1 / 60, () => run.after(0.08, note('속')))
    run.after(1 / 60, note('가'))
    run.after(0.001, note('나'))
    for (n = 1; n <= 30; n++) {
      run.step(1 / 60)
      if (n === 1) expect(run.events.some((e) => e.type === 'swing')).toBe(true)
      run.events.length = 0
    }
    expect(told).toEqual(['가 1 false', '나 1 false', '속 6 false'])
  })
  it('고르는 창과 빛기둥이 떠 있는 동안 멈췄다가, 걷히면 이어 센다', () => {
    for (const hold of ['picking', 'reveal'] as const) {
      const run = empty()
      const at: number[] = []
      let n = 0
      run.after(0.08, () => at.push(n))
      for (n = 1; n <= 40; n++) {
        // 두 걸음을 센 뒤 서른 걸음을 멈춘다
        const held = n > 2 && n <= 32
        if (hold === 'picking') run.picking = held ? [] : null
        else run.reveal = held ? 1 : 0
        run.step(1 / 60)
      }
      expect(at, hold).toEqual([35])
    }
  })
  it('그 전에 쓰러지면 다시 일어선 뒤에도 안 불리고, 손잡이도 처음 값으로 돌아온다', () => {
    const run = empty()
    const h = run.hero
    let called = 0
    run.hush = true
    run.after(0.08, () => called++)
    // 한 걸음에 차는 체력보다 깊이 깎는다
    h.hp = -1e6
    run.step(DT)
    expect(run.down).toBeGreaterThan(0)
    // 쓰러진 걸음에서 비운다: 일어서기까지 기다리지 않는다
    expect(run['waits']).toEqual([])
    // 쓰러진 동안 넣은 것과 돌린 것도 새 목숨까지 가지 않는다
    run.after(0.08, () => called++)
    run.slow = 0.25
    // 새 목숨은 첫 유물을 고르는 창으로 멈춘다: 창을 걷어 시간이 흐르게 한다
    go(run, 6, () => {
      run.pickQueue.length = run.reveal = 0
      run.picking = null
    })
    expect(run.lifeT).toBeGreaterThan(1)
    expect(run.life).toBe(2)
    expect([called, run.slow, run.hush]).toEqual([0, 1, false])
  })
})

describe('조각 말고는 세지지 않는 판 (Rules.plain)', () => {
  const PLAIN: Rules = { ...RULES, plain: true }
  /** 봇이 떼와 3분 싸우며 번 것 */
  function earned(seed: number, rules: Rules) {
    const run = body(seed, '컴퓨터', {}, rules)
    const lair = run.map.lairs[REGION - 1]!
    const horde = new Horde(run, HORDES.one, () => 0.5)
    const got = { kills: 0, gems: 0, gear: 0, trials: 0, chests: 0, crits: 0 }
    for (let i = 0; i < 180 * 60; i++) {
      const { x, y } = run.hero
      run.move = botMove(run)
      run.step(DT)
      // 현자의 터에는 들어서지 않는다 (데모와 같다)
      if (gap(run.hero, lair) < LAIR_STOP) Object.assign(run.hero, { x, y })
      horde.step(DT, halfOf('컴퓨터'))
      if (horde.full) horde.to((horde.stage + 1) % 5)
      run.pickQueue.length = run.reveal = 0
      run.picking = null
      run.hero.hp = run.hero.max
      got.gems = Math.max(got.gems, run.gems.length)
      for (const e of run.events.splice(0)) {
        if (e.type === 'kill') got.kills++
        if (e.type === 'gear' || e.type === 'ore') got.gear++
        if (e.type === 'trial') got.trials++
        if (e.type === 'chest') got.chests++
        if (e.type === 'hit' && e.crit) got.crits++
      }
    }
    return got
  }
  for (const seed of [1, 2, 3])
    it(`봇 판에서 구슬 · 장비 · 싸운 유적과 신단 · 열린 상자 · 치명타가 0이다 (씨앗 ${seed})`, { timeout: 120_000 }, () => {
      const { kills, ...rest } = earned(seed, PLAIN)
      expect(kills).toBeGreaterThan(50)
      expect(rest).toEqual({ gems: 0, gear: 0, trials: 0, chests: 0, crits: 0 })
      // 끄면 나오는 것은 구슬과 치명타다. 나머지 셋은 이 판에서는 꺼도 거의 안 나와 아래에서 하나씩 세워 본다
      const off = earned(seed, RULES)
      expect(off.gems).toBeGreaterThan(0)
      expect(off.crits).toBeGreaterThan(0)
    })

  /** 그 자리에 서서 한 걸음 */
  const at = (rules: Rules, spot: (run: Run) => Way) => {
    const run = body(1, '컴퓨터', {}, rules)
    const { x, y } = spot(run)
    Object.assign(run.hero, { x, y })
    run.step(DT)
    return run.events.map((e) => e.type)
  }
  it('유적 · 신단 · 상자 앞에 서도 열리지 않는다. 끄면 열린다', () => {
    const here = <T extends { region: number }>(list: readonly T[]) => list.find((o) => o.region === REGION)!
    const spots = [(run: Run) => here(run.map.ruins), (run: Run) => here(run.map.secrets), (run: Run) => here(run.map.chests)]
    expect(spots.map((s) => at(RULES, s).filter((t) => t === 'trial' || t === 'chest'))).toEqual([['trial'], ['trial'], ['chest']])
    for (const s of spots) expect(at(PLAIN, s)).not.toContain('trial')
    expect(at(PLAIN, spots[2]!)).not.toContain('chest')
  })
  it('체력이 저절로 차지 않고, 치명타는 몫만 0이고 난수는 그대로 부른다', () => {
    const run = (rules: Rules) => {
      const r = empty(rules)
      r.hero.hp = 100
      go(r, 1)
      return r
    }
    expect(run(RULES).hero.hp).toBeGreaterThan(100)
    expect(run(PLAIN).hero.hp).toBe(100)
    const struck = (rules: Rules) => {
      const r = empty(rules)
      const f = r.addFoe('brute', r.hero.x + 24, r.hero.y, REGION, 0, 0)
      let calls = 0
      Object.assign(r, { rand: () => (calls++, 0) })
      r.hurtFoe(f, 1, '#ffffff', true)
      return { calls, crit: r.events.some((e) => e.type === 'hit' && e.crit) }
    }
    expect(struck(RULES)).toEqual({ calls: 1, crit: true })
    expect(struck(PLAIN)).toEqual({ calls: 1, crit: false })
  })
  it('쓰러진 놈은 구슬을 안 남기고, 정예는 장비를 안 남기며 그 난수도 부르지 않는다', () => {
    const fell = (rules: Rules, kind: Foe['kind'], luck: number) => {
      const run = body(1, '컴퓨터', {}, rules)
      const f = run.addFoe(kind, run.hero.x + 24, run.hero.y, REGION, 0, 0)
      let calls = 0
      Object.assign(run, { rand: () => (calls++, luck) })
      run.hurtFoe(f, 1e9, '#ffffff', false)
      return { calls, gems: run.gems.length, gear: run.events.some((e) => e.type === 'gear' || e.type === 'ore') }
    }
    const [low, high] = [0.01, 0.5]
    expect(fell(RULES, 'elite', low)).toMatchObject({ gems: 1, gear: true })
    expect(fell(PLAIN, 'elite', low)).toMatchObject({ gems: 0, gear: false })
    // 장비를 가르는 난수 하나만 더 부른다. 켜면 여느 놈과 같다
    expect(fell(RULES, 'elite', high).calls).toBe(fell(RULES, 'brute', high).calls + 1)
    expect(fell(PLAIN, 'elite', high).calls).toBe(fell(PLAIN, 'brute', high).calls)
  })
})

describe('주인공이 받는 피해 (Rules.taken)', () => {
  /** 주소에 그렇게 적고 연 판이 받는 몫 */
  const open = (query: string) => new Night(seeded(1), opening(new URLSearchParams(query)).start)
  const share = (n: Night) => n.run.stats().armor

  it('성장의 판은 옛 흐름에서 유물 셋이 새겨진 뒤만큼 받고, 옛 흐름과 책을 들고 연 판은 그대로다', { timeout: 60_000 }, () => {
    // 수는 이 칸을 넣기 앞의 커밋(2eae232)에서 적었다
    const old = open('grow=no')
    expect(share(old)).toBeCloseTo(0.96, 9)
    for (let i = 0; i < 120 / DT && !old.run.relics.idun; i++) old.step(DT, old.botMove())
    expect(old.run.relics).toEqual(Object.fromEntries(HELD))
    expect(share(old)).toBeCloseTo(0.384, 9)
    for (const query of ['', 'intro=no']) expect(share(open(query)), query).toBeCloseTo(share(old), 9)
    for (const query of ['grow=no&intro=no', 'thor', 'heavy']) expect(share(open(query)), query).toBeCloseTo(0.384, 9)
    for (const query of ['book=', 'book=mjolnir,aegis,nike']) expect(share(open(query)), query).toBeCloseTo(0.96, 9)
  })

  it('덩치의 한 대도, 탄도, 수호자가 내리치는 자리도 그만큼만 깎는다', () => {
    const hits: Record<string, (run: Run) => void> = {
      '한 대': (run) => run.hurtHero(100, run.hero, true),
      탄: ({ hero: { x, y }, bullets }) => bullets.push({ x: x + 20, y: y - 4, vx: -62, vy: 0, life: 9, dmg: 100 }),
      자리: ({ hero: { x, y }, teles }) => teles.push({ x, y, r: 30, t: 0.1, total: 0.1, dmg: 100 }),
    }
    for (const [name, hit] of Object.entries(hits)) {
      const lost = (rules: Rules) => {
        const run = empty({ ...RULES, plain: true, ...rules })
        hit(run)
        go(run, 1)
        return run.hero.max - run.hero.hp
      }
      expect(lost({}), name).toBeCloseTo(96, 6)
      expect(lost({ taken: 0.4 }), name).toBeCloseTo(38.4, 6)
    }
  })
})
