import { describe, expect, it } from 'vitest'

import { FISTS, HORDES, type HordeTable, type Stage, type Wave } from '../src/data/horde'
import type { FoeKind } from '../src/data/world'
import { EDGE, GAP, Horde } from '../src/game/horde'
import type { Foe, Rules, Run } from '../src/game/run'
import { FIRST } from '../src/look3d/start'
import { body, brute, crowd, halfOf, hitsTo, round, sent } from './fist-run'
import { seeded } from './sage-run'

/** 성장의 바탕 넷 (#344): 같은 대수, 떼의 표와 보내기, 자 셋. 여러 판을 돌려 보는 것은 scripts/fist-rulers.mjs 다 */

const DT = 1 / 60
const HALF = { x: 240, y: 235 }
const NOW: Rules = { sure: true, blows: true }
const TABLES = Object.entries(HORDES) as [string, HordeTable][]

describe('같은 생김새는 끝까지 같은 대수', () => {
  const KINDS = Object.entries(FISTS) as [FoeKind, number][]
  it('서쪽 끝 · 가운데 · 동쪽 끝에서 작은 놈 넷, 덩치 열다섯, 큰 덩치 서른 대다. 피해가 두 배면 둘 · 여덟 · 열다섯 대다', () => {
    expect(FISTS).toEqual({ grunt: 4, runner: 4, shooter: 4, brute: 15, elite: 30 })
    for (const [kind, n] of KINDS)
      for (const p of [0, 0.5, 1]) {
        expect(hitsTo(kind, p), `${kind} ${p}`).toBe(n)
        expect(hitsTo(kind, p, { power: 2 }), `${kind} ${p} 두 배`).toBe(Math.ceil(n / 2))
      }
    // 끈 판은 동쪽으로 갈수록 단단해진다
    expect([0, 0.5, 1].map((p) => hitsTo('grunt', p, {}, NOW))).toEqual([4, 6, 8])
  })
  it('어느 레벨의 빈손으로 정해도 소수점 아래가 남아 한 대를 더 치지 않는다', () => {
    for (let level = 1; level <= 80; level++) {
      const run = body(1, '컴퓨터', {}, { ...NOW, fists: { level } })
      run.level = level
      const { dmg } = run.stats()
      for (const [kind, n] of KINDS) {
        let { hp } = run.addFoe(kind, 0, 0, 6, 1, 0)
        let hits = 0
        for (; hp > 0; hits++) hp -= dmg
        expect(hits, `${kind} ${level}레벨`).toBe(n)
      }
    }
  })
  it('레벨이 오르고 유물을 얻어도 체력은 처음의 빈손 그대로다. 잎과 수호자는 지금대로다', () => {
    const [on, off] = [body(1), body(1, '컴퓨터', {}, NOW)]
    const hp = (run: Run, kind: FoeKind) => run.addFoe(kind, 0, 0, 6, 0.4, 0).max
    const before = KINDS.map(([k]) => hp(on, k))
    on.level = 40
    on.addRelic('megingjord', true)
    on.refreshPower()
    expect(on.stats().dmg).toBeGreaterThan(body(1).stats().dmg * 1.5)
    expect(KINDS.map(([k]) => hp(on, k))).toEqual(before)
    // 판 안에서 별을 얻거나 무기가 좋아져도 그렇다
    const { dmg } = on.stats()
    on.meta.upg.str = 40
    on.refreshBase()
    expect(on.stats().dmg).toBeGreaterThan(dmg * 1.1)
    expect(KINDS.map(([k]) => hp(on, k))).toEqual(before)
    for (const kind of ['bat', 'boss'] as const) expect(hp(on, kind)).toBe(hp(off, kind))
  })
})

it('부르는 쪽이 보내는 판에는 깔린 무리도 에워싸는 무리도 걸어오는 것도 없고, 잎 떼만 온다', () => {
  const kinds = (rules: Rules) => {
    const run = body(1, '컴퓨터', {}, rules)
    const [a] = run.map.ambushes.filter((a) => a.region === 6)
    Object.assign(run.hero, { x: a!.x, y: a!.y })
    const got = new Set<FoeKind>()
    for (let t = 0; t < 32; t += DT) {
      run.step(DT)
      for (const f of run.foes) got.add(f.kind)
      run.hero.hp = run.hero.max
    }
    return got
  }
  expect([...kinds({ ...NOW, sent: true })]).toEqual(['bat'])
  expect(kinds(NOW).size).toBeGreaterThan(3)
})

describe('떼의 표', () => {
  const waves = (s: Stage | undefined): readonly Wave[] => (s && 'waves' in s ? s.waves : [])
  it('#344에 적은 수 그대로다', () => {
    const told = (t: HordeTable) => [0, 1, 2, 3, 4].map((k) => {
      const s = t.stages[k]!
      return [...waves(s).map((w) => (w.kinds.length === 1 ? w.kinds[0] : w.dense ? -w.n : w.n)), 'need' in s && s.need]
    })
    expect(told(HORDES.one)).toEqual([[9, 8], [16, 16, 32], [24, 'brute', 25, 50], [20, -40, 60], [28, 'elite', 36, 65]])
    expect(told(HORDES.two)).toEqual([[9, 8], [24, 24, 48], [36, 'brute', 38, 75], [30, -60, 90], [42, 'elite', 55, 98]])
    expect([HORDES.one.most, HORDES.one.sides, HORDES.two.most, HORDES.two.sides]).toEqual([50, 4, 60, 1])
    for (const [, t] of TABLES) {
      expect(t.stages[5]).toBeUndefined()
      expect(t.stages[6]).toMatchObject({ every: 8, last: 30, wave: { n: t === HORDES.one ? 48 : 60 } })
      expect(waves(t.stages[0])[0]!.kinds).toEqual(FIRST.kinds)
      // 테두리는 보내는 수로 채울 수 있다
      for (const s of [1, 2, 3, 4]) expect(waves(t.stages[s]).reduce((a, w) => a + w.n, 0)).toBe((t.stages[s] as { need: number }).need)
    }
  })
  it('떼는 작은 놈이고, 셋째 조각부터 여섯에 하나가 쏘는 놈이다', () => {
    for (const [, t] of TABLES)
      for (const k of [1, 2, 3, 4, 6]) {
        const s = t.stages[k]!
        for (const w of 'wave' in s ? [s.wave] : waves(s)) {
          if (w.kinds.length === 1) continue
          expect(w.kinds.every((kind) => FISTS[kind] === 4)).toBe(true)
          expect(w.kinds.filter((kind) => kind === 'shooter').length * 6).toBe(k > 2 ? w.kinds.length : 0)
        }
      }
  })
})

type Where = (x: number, y: number) => boolean
/** 트인 땅의 판. wall 은 막힌 데, no 는 주인공이 못 가는 데, safe 는 성소. told 는 세울 때마다 넘겨받은 지역과 그 안의 자리다 */
function field(wall: Where = () => false, no: Where = () => false, safe: Where = () => false) {
  let id = 0
  const run = {
    hero: { x: 0, y: 0, moving: false }, move: { x: 0, y: 0 }, foes: [] as Foe[], events: [] as unknown[], region: 6, down: 0, first: false, map: { route: [] },
    told: [] as [region: number, p: number][],
    blocked: wall, safeAt: safe, progress: (x: number) => 0.3 + x / 1000,
    blows: { barred: no, aimed: () => false },
    slide(e: { x: number; y: number }, dx: number, dy: number) {
      if (!wall(e.x + dx, e.y)) e.x += dx
      if (!wall(e.x, e.y + dy)) e.y += dy
    },
    addFoe(kind: FoeKind, x: number, y: number, region: number, p: number) {
      run.told.push([region, p])
      const f = { id: ++id, kind, x, y, hp: 1, r: 5, kx: 0, ky: 0, stone: 0, dashT: 0, speed: 24 } as Foe
      run.foes.push(f)
      return f
    },
  }
  return run as typeof run & Run
}
/** 앞의 n 마리를 쓰러뜨린다 */
function kill(run: Run, horde: Horde, n: number) {
  for (const f of horde.foes.slice(0, n)) {
    f.hp = 0
    run.events.push({ type: 'kill', x: f.x, y: f.y, kind: f.kind, id: f.id, region: 6 })
  }
  horde.step(DT, HALF)
  run.events.length = 0
}
const angle = (f: { x: number; y: number }) => Math.atan2(f.y, f.x)
/** 저마다 가장 가까운 이웃까지의 거리의 가운데 값 */
const apart = (list: readonly { x: number; y: number }[]) => list.map((a) => Math.min(...list.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.y - b.y)))).sort((a, b) => a - b)[list.length >> 1]!
/** 모두 든 가장 좁은 각 */
const spread = (list: readonly { x: number; y: number }[]) => {
  const a = list.map(angle).sort((p, q) => p - q)
  return Math.PI * 2 - Math.max(...a.map((v, i) => (i ? v - a[i - 1]! : v + Math.PI * 2 - a.at(-1)!)))
}

/** 몸 사이가 gap 인 떼로 보이나. 흩어 서면 가장 가까운 이웃은 제자리보다 조금 가깝다 */
const packed = (list: readonly { x: number; y: number }[], gap: number) => {
  expect(apart(list)).toBeGreaterThan(gap * 0.65)
  expect(apart(list)).toBeLessThanOrEqual(gap)
}

describe('떼 보내기', () => {
  it('셋 아래로 줄어야 다음 것이 오고, 테두리가 차면 그친다', () => {
    const run = field()
    const horde = new Horde(run, HORDES.one, seeded(1))
    horde.to(2)
    horde.step(DT, HALF)
    expect(horde.foes.length).toBe(24)
    expect(run.foes.every((f) => f.aggro)).toBe(true)
    kill(run, horde, 21)
    expect(horde.foes.length).toBe(3)
    kill(run, horde, 1)
    expect(horde.foes.map((f) => f.kind).filter((k) => k === 'brute')).toHaveLength(1)
    kill(run, horde, 1)
    expect(horde.foes.length).toBe(2 + 25)
    expect(horde.full).toBe(false)
    kill(run, horde, 27)
    expect([horde.felled, horde.full]).toEqual([50, true])
    horde.step(DT, HALF)
    expect(horde.foes).toEqual([])
    // 조각이 하나 늘면 처음부터 센다
    horde.to(3)
    horde.step(DT, HALF)
    expect([horde.felled, horde.foes.length, horde.full]).toEqual([0, 20, false])
  })
  it('지금 있는 지역과 주인공이 선 자리의 힘으로 세운다. 시작의 숲에서는 첫 지역이다', () => {
    for (const [region, as] of [[6, 6], [0, 1]] as const) {
      const run = Object.assign(field(), { region })
      run.hero.x = 200
      new Horde(run, HORDES.one, seeded(1)).step(DT, HALF)
      expect(run.told).toEqual(Array(9).fill([as, 0.5]))
    }
  })
  it('떼로 보내지 않은 놈이 쓰러진 것은 세지 않는다', () => {
    const run = field()
    const horde = new Horde(run, HORDES.one, seeded(1))
    horde.step(DT, HALF)
    const stray = run.addFoe('grunt', 100, 0, 6, 0, 0)
    stray.hp = 0
    run.events.push({ type: 'kill', x: 100, y: 0, kind: 'grunt', id: stray.id, region: 6 })
    kill(run, horde, 2)
    expect(horde.felled).toBe(2)
  })
  it('조각이 늘면 못 보낸 나머지는 버리고 새 줄부터 보낸다', () => {
    const run = field()
    const horde = new Horde(run, { most: 5, sides: 4, stages: { 1: { waves: [{ kinds: ['brute'], n: 9 }], need: 9 }, 2: { waves: [{ kinds: ['grunt'], n: 3 }], need: 8 } } }, seeded(1))
    horde.to(1)
    horde.step(DT, HALF)
    horde.to(2)
    kill(run, horde, 5)
    for (let t = 0; t < 1; t += DT) horde.step(DT, HALF)
    expect(horde.foes.map((f) => f.kind)).toEqual(['grunt', 'grunt', 'grunt'])
  })
  it('덜 찼는데 남은 놈이 없으면 모자란 만큼 작은 놈이 더 온다', () => {
    const run = field()
    const horde = new Horde(run, { most: 50, sides: 4, stages: { 1: { waves: [{ kinds: ['grunt'], n: 4 }], need: 6 } } }, seeded(1))
    horde.to(1)
    horde.step(DT, HALF)
    kill(run, horde, 3)
    expect(horde.foes.length).toBe(1)
    // 하나는 쓰러뜨리지 못한 채 사라졌다
    run.foes = []
    horde.step(DT, HALF)
    expect(horde.foes.map((f) => f.kind)).toEqual(['grunt', 'grunt', 'grunt'])
  })
  it.each(TABLES)('살아 있는 수는 한도를 넘지 않고, 못 온 나머지는 자리가 나면 온다 (%s)', (_, table) => {
    const run = field()
    const horde = new Horde(run, table, seeded(2))
    const need = table.most + 5
    const tall: HordeTable = { ...table, stages: { 1: { waves: [{ kinds: ['grunt'], n: need }], need } } }
    const over = new Horde(field(), tall, seeded(2))
    over.to(1)
    for (let t = 0; t < 2; t += DT) over.step(DT, HALF)
    expect(over.foes.length).toBe(table.most)
    // 여섯: 8초마다, 그 전에 치우면 바로, 30초 동안
    horde.to(6)
    horde.step(DT, HALF)
    const n = (table.stages[6] as { wave: Wave }).wave.n
    expect(horde.foes.length).toBe(n)
    kill(run, horde, n - 20)
    for (let t = 0; t < 7.5; t += DT) horde.step(DT, HALF)
    expect(horde.foes.length).toBe(20)
    for (let t = 0; t < 1.2; t += DT) horde.step(DT, HALF)
    expect(horde.foes.length).toBe(table.most)
    // 한도에 걸려 못 온 나머지가 마저 오고, 그것까지 치우면 바로 새 떼가 온다
    kill(run, horde, table.most)
    expect(horde.foes.length).toBe(20 + n - table.most)
    kill(run, horde, table.most)
    expect(horde.foes.length).toBe(n)
    for (let t = 0; t < 21.5; t += DT) {
      horde.step(DT, HALF)
      expect(horde.foes.length).toBeLessThanOrEqual(table.most)
    }
    expect(horde.full).toBe(true)
    kill(run, horde, table.most)
    horde.step(DT, HALF)
    expect(horde.foes).toEqual([])
  })
  it('줄이 없는 다섯에는 아무것도 보내지 않고, 다 찼다고 하지도 않는다', () => {
    const horde = new Horde(field(), HORDES.one, seeded(1))
    horde.to(5)
    for (let t = 0; t < 3; t += DT) horde.step(DT, HALF)
    expect([horde.foes.length, horde.full]).toEqual([0, false])
  })
  it('화면 밖에 서고, 한쪽이면 90도 안에 뭉치고 사방이면 네 쪽에 고루 선다. 빽빽한 떼는 몸 사이가 절반이다', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const horde = new Horde(field(), HORDES.one, seeded(seed))
      const [wide, tight] = [horde.spots(40, GAP, 4, HALF).list, horde.spots(40, GAP / 2, 4, HALF).list]
      for (const s of [...wide, ...tight]) expect(Math.abs(s.x) >= HALF.x + EDGE || Math.abs(s.y) >= HALF.y + EDGE).toBe(true)
      expect(spread(wide)).toBeGreaterThan(Math.PI)
      for (const list of [horde.spots(42, GAP, 1, HALF).list, horde.spots(60, GAP / 2, 1, HALF).list]) expect(spread(list)).toBeLessThanOrEqual(Math.PI / 2)
      packed(wide, GAP)
      packed(tight, GAP / 2)
    }
    // 첫 무리는 어느 표에서나 오른쪽에서 온다
    for (const [, table] of TABLES)
      for (let seed = 1; seed <= 6; seed++) {
        const horde = new Horde(field(), table, seeded(seed))
        horde.step(DT, HALF)
        expect(horde.foes.length).toBe(9)
        expect(horde.foes.every((f) => Math.abs(angle(f)) <= Math.PI / 4)).toBe(true)
      }
  })
  it('표에 빽빽하다고 적힌 떼가 정말 빽빽하게 선다', () => {
    for (const [, table] of TABLES) {
      const run = field()
      const horde = new Horde(run, table, seeded(5))
      horde.to(3)
      horde.step(DT, HALF)
      packed(horde.foes, GAP)
      kill(run, horde, horde.foes.length)
      packed(horde.foes, GAP / 2)
    }
  })
  it('바둑판처럼 줄을 맞추지 않고 저마다 제자리에서 몸 사이의 3할 안에서 흩어 선다. 막힌 데와 화면 안에는 서지 않고, 먼저 선 것에도 저희끼리도 겹치지 않는다', () => {
    // 나무가 촘촘해서 흩으면 걸리는 자리가 많다
    const wall: Where = (x, y) => (Math.abs(x) % 40) > 31 && (Math.abs(y) % 40) > 31
    const straight: number[] = []
    for (const gap of [GAP, GAP / 2])
      for (let seed = 1; seed <= 8; seed++) {
        const rolls: number[] = []
        const rand = seeded(seed)
        const run = field(wall)
        const horde = new Horde(run, HORDES.one, () => (rolls.push(rand()), rolls.at(-1)!))
        // 먼저 온 것들이 화면 밖에 서 있다
        for (let i = 0; i < 12; i++) horde.foes.push(run.addFoe('grunt', HALF.x + EDGE + 8, i * 13 - 80, 6, 0, 0))
        for (const sides of [1, 4] as const) {
          rolls.length = 0
          const { list } = horde.spots(60, gap, sides, HALF)
          expect(list.length).toBe(60)
          // 제자리는 rolls 의 처음 넷이 정한다: 밀린 만큼 둘, 도는 쪽, 비스듬히 돌린 각
          const tilt = Math.PI / 12 + (rolls[3]! * Math.PI) / 3
          const back = (s: { x: number; y: number }) => [s.x * Math.cos(tilt) + s.y * Math.sin(tilt), s.y * Math.cos(tilt) - s.x * Math.sin(tilt)]
          const off = list.map((s) => Math.hypot(...back(s).map((v, k) => ((v - rolls[k]! * gap) / gap - Math.round((v - rolls[k]! * gap) / gap)) * gap)))
          expect(Math.max(...off)).toBeLessThanOrEqual(gap * 0.3 + 1e-6)
          expect(off.filter((d) => d > gap * 0.1).length).toBeGreaterThan(48)
          // 셋 넘게 가로나 세로로 한 줄에 이어 선 것이 거의 없다 (예순에 평균 0.2. 비스듬히 돌리지 않고 흩기만 하면 2.4)
          straight.push(list.filter((s) => (['x', 'y'] as const).some((k) => list.filter((o) => Math.abs(o[k] - s[k]) < 1 && Math.hypot(o.x - s.x, o.y - s.y) < gap * 1.3).length > 2)).length)
          expect(list.filter((s) => wall(s.x, s.y) || (Math.abs(s.x) < HALF.x + EDGE && Math.abs(s.y) < HALF.y + EDGE))).toEqual([])
          expect(list.filter((s) => [...list, ...horde.foes].some((o) => o !== s && Math.hypot(o.x - s.x, o.y - s.y) < 5))).toEqual([])
        }
        // 혼자 오는 것은 제자리에 선다
        rolls.length = 0
        const [s] = horde.spots(1, gap, 4, HALF).list
        expect(((s!.x - rolls[0]! * gap) / gap) % 1).toBeCloseTo(0, 6)
      }
    expect(straight.reduce((a, b) => a + b) / straight.length).toBeLessThan(1)
    // 사이를 8로 좁히면 흩다가 서로 3.2까지 다가갈 수 있다. 그래도 5보다 가깝게 서지 않는다
    for (let seed = 1; seed <= 8; seed++) {
      const { list } = new Horde(field(wall), HORDES.one, seeded(seed)).spots(60, 8, 4, HALF)
      expect(list.length).toBe(60)
      expect(list.filter((s) => list.some((o) => o !== s && Math.hypot(o.x - s.x, o.y - s.y) < 5)), `씨앗 ${seed}`).toEqual([])
    }
  })
  it('숲길에서는 막힌 데나 걸어올 수 없는 데에 세우지 않고, 트인 쪽이 나눠 맡는다', () => {
    // 폭 120의 길. 길 밖의 외딴 빈터는 열려 있어도 이어지지 않았다
    const run = field((x, y) => Math.abs(y) > 60 && !(Math.abs(x) < 50 && Math.abs(y - 330) < 50))
    const { list } = new Horde(run, HORDES.one, seeded(4)).spots(40, GAP / 2, 4, HALF)
    expect(list.length).toBe(40)
    expect(list.every((s) => Math.abs(s.y) <= 60)).toBe(true)
    expect(list.filter((s) => s.x > 0).length).toBe(20)
    // 가까운 데부터 채운다: 뒤로 길게 늘어서지 않는다
    expect(Math.max(...list.map((s) => Math.abs(s.x)))).toBeLessThan(HALF.x + EDGE + 100)
  })
  it('한쪽에서 오는 떼는 다 설 수 있는 쪽을 찾아 한꺼번에 서고, 그런 쪽이 없으면 가장 많이 설 수 있는 쪽에 선다', () => {
    // 동쪽만 넓고, 나머지 세 쪽은 몇만 설 수 있는 좁은 길이다
    const run = field((x, y) => Math.abs(y) > (x > 0 ? 130 : 20) && Math.abs(x) > 20)
    for (let seed = 1; seed <= 12; seed++) {
      const horde = new Horde(run, HORDES.two, seeded(seed))
      const { list } = horde.spots(40, GAP, 1, HALF)
      // 위아래 좁은 길의 서쪽 절반에 선 몇은 뺀다
      expect([list.length, list.filter((s) => s.x > 0).length > 30, spread(list) <= Math.PI / 2], `씨앗 ${seed}`).toEqual([40, true, true])
      // 둘레를 5도씩 돌며 센 가장 많은 수에 거의 닿는다 (둘러보는 쪽은 열여섯뿐이다)
      const all = horde.spots(999, GAP, 1, HALF).list
      const most = Math.max(...Array.from({ length: 72 }, (_, i) => horde.spots(999, GAP, 1, HALF, (i / 36) * Math.PI).list.length))
      expect(all.length, `씨앗 ${seed}`).toBeGreaterThan(most * 0.85)
    }
    const horde = new Horde(run, HORDES.two, seeded(3))
    horde.to(1)
    horde.step(DT, HALF)
    expect(horde.foes.length).toBe(24)
  })
  it('정해 둔 쪽이 비었으면, 한 자리라도 있는 쪽이 아니라 다 설 수 있는 쪽을 찾아 선다', () => {
    // 동쪽은 막혔고, 서쪽만 넓고, 위아래는 몇만 설 수 있는 좁은 길이다
    const run = field((x, y) => x > 100 || (Math.abs(y) > (x < 0 ? 130 : 20) && Math.abs(x) > 20))
    for (let seed = 1; seed <= 12; seed++) {
      const { list } = new Horde(run, HORDES.two, seeded(seed)).spots(40, GAP, 1, HALF, -Math.PI / 4)
      expect([list.length, spread(list) <= Math.PI / 2], `씨앗 ${seed}`).toEqual([40, true])
    }
  })
  it('한도에 걸려 나눠 오는 나머지도 처음과 같은 쪽에서 온다', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const run = field()
      const horde = new Horde(run, { most: 10, sides: 1, stages: { 1: { waves: [{ kinds: ['grunt'], n: 30 }], need: 30 } } }, seeded(seed))
      horde.to(1)
      const born = new Map<Foe, { x: number; y: number }>()
      for (let t = 0; t < 3; t += DT) {
        horde.step(DT, HALF)
        for (const f of run.foes) if (!born.has(f)) born.set(f, { x: f.x, y: f.y })
        if (horde.foes.length === 10 && born.size < 30) kill(run, horde, 10)
        for (const f of run.foes) if (!born.has(f)) born.set(f, { x: f.x, y: f.y })
      }
      expect(born.size).toBe(30)
      expect(spread([...born.values()]), `씨앗 ${seed}`).toBeLessThanOrEqual(Math.PI / 2 + 0.01)
    }
  })
  it('여럿이 한꺼번에 처져도 둘레의 길은 한 걸음에 한 번만 재고, 새로 선 자리도 겹치지 않는다', () => {
    const run = field()
    const horde = new Horde(run, { most: 20, sides: 4, stages: { 1: { waves: [{ kinds: ['grunt'], n: 20 }], need: 20 } } }, seeded(1))
    const priv = horde as unknown as { walks: () => unknown }
    const walks = priv.walks.bind(horde)
    let n = 0
    priv.walks = () => (n++, walks())
    horde.to(1)
    horde.step(DT, HALF)
    Object.assign(run.hero, { moving: true })
    Object.assign(run.move, { x: 1, y: 0 })
    const { hero } = run
    let ahead = 0
    for (let t = 0; t < 2 && !ahead; t += DT) {
      hero.x += 68 * DT
      horde.foes.forEach((f, i) => Object.assign(f, { x: hero.x - 300, y: i * 12 - 120 }))
      n = 0
      horde.step(DT, HALF)
      ahead = horde.foes.filter((f) => f.x > hero.x).length
      expect(n).toBe(ahead ? 1 : 0)
    }
    expect(ahead).toBe(20)
    expect(horde.foes.filter((f) => horde.foes.some((o) => o !== f && Math.hypot(o.x - f.x, o.y - f.y) < 4))).toEqual([])
    // 걸음이 바뀌면 다시 잰다
    horde.foes.forEach((f) => Object.assign(f, { x: hero.x - 300 }))
    kill(run, horde, 20)
    n = 0
    horde.to(1)
    horde.step(DT, HALF)
    expect(n).toBe(1)
  })
  it('성소에는 세우지 않고, 성소를 지나야 닿는 데에도 세우지 않는다. 주인공이 성소 안에 있거나 성소가 막지 않는 판이면 세운다', () => {
    // 동쪽을 위아래로 가로막은 성소
    const spots = (safe: Where, first = false) => new Horde(Object.assign(field(undefined, undefined, safe), { first }), HORDES.one, seeded(1)).spots(400, GAP, 4, HALF).list
    const band: Where = (x) => x > 100 && x < 300
    expect(Math.max(...spots(band).map((s) => s.x))).toBeLessThanOrEqual(100)
    expect(spots(band).length).toBeGreaterThan(100)
    for (const list of [spots(band, true), spots((x, y) => Math.hypot(x, y) < 300)]) expect(Math.max(...list.map((s) => s.x))).toBeGreaterThan(300)
  })
  it('안 보이는 데서 처진 놈은 걷는 앞에 다시 서고, 보이는 놈은 옮기지 않는다', () => {
    // 처진 놈은 벽 너머에서 길을 찾아 돌아오던 중이고, 새로 설 자리도 벽 너머다
    const run = field((x, y) => ((x > -110 && x < -100) || (x > 380 && x < 390)) && Math.abs(y) < 90)
    const horde = new Horde(run, { most: 9, sides: 4, stages: { 1: { waves: [{ kinds: ['grunt'], n: 2 }], need: 2 } } }, seeded(1))
    horde.to(1)
    horde.step(DT, HALF)
    const [far, near] = horde.foes as [Foe, Foe]
    Object.assign(run.hero, { moving: true })
    Object.assign(run.move, { x: 1, y: 0 })
    Object.assign(far, { x: -300, y: 0 })
    const { hero } = run
    let t = 0
    for (; t < 6 && far.x < hero.x; t += DT) {
      // 뛰어오는 것만큼 빨리 달아난다
      hero.x += 68 * DT
      Object.assign(near, { x: hero.x + 150, y: 0 })
      horde.step(DT, HALF)
      expect(Math.hypot(near.x - hero.x - 150, near.y)).toBeLessThan(5)
    }
    expect(t).toBeGreaterThan(1.4)
    expect(t).toBeLessThan(1.7)
    // 오던 길로 도로 끌려가지 않고, 새 자리에서 온다
    const { x } = far
    expect(x - hero.x).toBeGreaterThan(HALF.x)
    horde.step(DT, HALF)
    expect(Math.abs(far.x - x)).toBeLessThan(3)
  })
  it('화면 끝 바로 밖에서 같은 거리로 따라오는 놈도 앞에 다시 서고, 옮기면 더 멀어질 뿐인 놈은 그대로 둔다', () => {
    const tail = (run: ReturnType<typeof field>, x: number, up = false) => {
      const horde = new Horde(run, { most: 9, sides: 4, stages: { 1: { waves: [{ kinds: ['shooter'], n: 1 }], need: 1 } } }, seeded(1))
      horde.to(1)
      horde.step(DT, HALF)
      const [f] = horde.foes as [Foe]
      const { hero } = run
      hero.moving = true
      Object.assign(run.move, { x: up ? 0 : 1, y: up ? 1 : 0 })
      f.x = hero.x + x
      let far = 0
      for (let t = 0; t < 2.5 && f.x < hero.x; t += DT) {
        if (!up) hero.x += 68 * DT
        Object.assign(f, { x: hero.x + x, y: 0 })
        horde.step(DT, HALF)
        far = Math.max(far, Math.hypot(f.x - hero.x, f.y))
      }
      return { ahead: f.x > hero.x, far }
    }
    // 화면의 반이 240이고 몸이 5다: 250은 안 보이고 244는 몸이 걸친다
    expect(tail(field(), -250).ahead).toBe(true)
    expect(tail(field(), -244).ahead).toBe(false)
    // 옆으로 뻗은 길의 끝에서 위로 꺾인다. 위로 가는 주인공의 앞에는 꺾인 데의 먼 자리밖에 없으니, 길 옆의 가까운 자리에 선다
    const bend = field((x, y) => !(Math.abs(y) < 60 && Math.abs(x) < 320) && !(x > 250 && x < 320 && y > 0 && y < 460))
    expect(tail(bend, -250, true).far).toBeLessThan(322)
  })
  it('주인공이 갈 수 없는 땅에 물러선 쏘는 놈은 다가든다', () => {
    for (const no of [false, true]) {
      const run = field(undefined, (x) => no && x < -30)
      const horde = new Horde(run, { most: 1, sides: 1, stages: { 1: { waves: [{ kinds: ['shooter'], n: 1 }], need: 1 } } }, seeded(1))
      horde.to(1)
      horde.step(DT, HALF)
      Object.assign(horde.foes[0]!, { x: -80, y: 0 })
      for (let t = 0; t < 2; t += DT) horde.step(DT, HALF)
      if (no) expect(horde.foes[0]!.x).toBeGreaterThan(-40)
      else expect(horde.foes[0]!.x).toBe(-80)
    }
  })
  it('주인공이 쓰러져 있는 동안은 보내지 않는다', () => {
    const run = Object.assign(field(), { down: 1 })
    const horde = new Horde(run, HORDES.one, seeded(1))
    horde.step(DT, HALF)
    expect(horde.foes).toEqual([])
  })
})

describe('자 셋', () => {
  it('같은 씨앗이면 같은 값이다', () => {
    expect(crowd(3)).toEqual(crowd(3))
    expect(brute(3)).toEqual(brute(3))
  })
  it('「덩치」: 빈손 열다섯 대, 피해가 두 배면 여덟 대, 멀리 닿는 주먹은 그대로다', () => {
    for (const walk of ['봇', '화살표'] as const)
      expect([{}, { power: 2 }, { reach: 66 }].map((fist) => brute(1, fist, walk)!.fists), walk).toEqual([15, 8, 15])
  })
  it('「떼」: 멀리 닿는 주먹이 덜 든다', () => {
    const total = (fist: object) => [1, 2, 3, 4].reduce((n, seed) => n + crowd(seed, fist)!.fists, 0)
    expect(total({ reach: 66 })).toBeLessThan(total({}) * 0.9)
  })
  it('「한 판」: 단계 다섯을 저마다 적고, 떼가 큰 단계일수록 주먹이 더 든다', { timeout: 30_000 }, () => {
    const r = round(1, HORDES.one)!
    expect(r).toHaveLength(5)
    expect(r[4]!.fists).toBeGreaterThan(r[1]!.fists)
  })
})

it.each(TABLES)('데모의 숲에서도 넷의 끝까지 가고, 화면 안에서 갑자기 나타나지 않는다 (%s)', { timeout: 30_000 }, (_, table) => {
  const r = sent(1, table, '봇', '휴대폰')
  expect([r.stages, r.pops]).toEqual([5, []])
  expect(r.near).toBeLessThanOrEqual(table.most)
  expect(halfOf('휴대폰').x).toBeCloseTo(97.5, 1)
})

it.each(TABLES)('숲길에서 떼가 한 점에 겹쳐 하나로 보이거나, 한 걸음에 튀지 않는다 (%s)', { timeout: 30_000 }, (_, table) => {
  const r = sent(11, table, '봇', '컴퓨터')
  expect(r.pairs / r.shots).toBeLessThan(0.1)
  expect(r.pile).toBeLessThanOrEqual(3)
  expect(r.leaps).toBe(0)
})
