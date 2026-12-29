import { describe, expect, it, vi } from 'vitest'

import { FIST_GUESS, RISE_RULE } from '../src/data/fist'
import { HORDES } from '../src/data/horde'
import type { FoeKind } from '../src/data/world'
import { BOOKS } from '../src/dev/grow-clips'
import { botMove } from '../src/dev/bot'
import { clear } from '../src/game/bear'
import type { Stage } from '../src/game/fist-cue'
import type { GrowSave } from '../src/game/growth'
import { Horde } from '../src/game/horde'
import type { Rise } from '../src/game/rise'
import type { Foe, Run, RunEvent } from '../src/game/run'
import { godOf, type Shards, type ShardGod, type ShardId } from '../src/game/shards'
import type { Titan } from '../src/game/titan'
import { LAIR_STOP } from '../src/look3d/guide'
import type { Night } from '../src/look3d/start'
import { body, halfOf, RULES } from './fist-run'
import { arrow, begin, DT, gap, GROWN, grown, hand, HANDS, play, seeded, SIZES, STAND, stride, type Aim, type Hand, type HandName, type Size } from './grow-run'

/** 성장(#304)의 한 판이 이어지나 (#377). 유물이 든 판의 주먹 수 · 초 · 잃은 체력은 여기서 세지 않는다 */

// 온 판을 도는 시험이라 바쁜 컴퓨터에서는 몇 배로 걸린다. 하나만 골라 돌리면 그 시험이 판을 다 만든다
vi.setConfig({ testTimeout: 600_000 })

const [MJ, ME, AE, HE] = ['mjolnir', 'megingjord', 'aegis', 'hermes'] as const
const M = 19.2
const NAMES = Object.keys(HANDS) as HandName[]
const TWO = Object.keys(SIZES) as Size[]
const both = NAMES.flatMap((name) => TWO.map((size) => [name, size] as const))
const steps = (sec: number) => Math.ceil(sec / DT - 1e-9)
/** 집은 걸음부터 꽂히는 걸음까지 */
const FLY = steps(FIST_GUESS.fly)

/** 흐름의 안: 드문 순간을 만들 때만 연다 */
const inside = (n: Night) => n.growth as unknown as { horde: Horde; rise: Rise; titan: Titan; shards: Shards }
const save = (n: Night) => n.growth!.save()
const load = (n: Night, from: Partial<GrowSave>) => {
  n.growth!.load({ book: [], gods: [], stage: 'fight', up: null, share: 1, whole: false, ...from } satisfies GrowSave)
  n.run.events.length = 0
}
/** 성소에서 떨어진, 큰길 위의 트인 데 */
const FIELD = { x: 10270, y: 499 }
const put = (n: Night, { x, y }: { x: number; y: number }) => void Object.assign(n.run.hero, { x, y })
/** 그 대목에서 시작하는 판 */
function at(seed: number, size: Size, from: Partial<GrowSave> = {}, where = FIELD) {
  const n = begin(seed, size)
  put(n, where)
  load(n, from)
  return n
}
const live = (run: Run) => run.foes.filter((f) => f.hp > 0 && f.kind !== 'bat')
const shown = (n: Night) => live(n.run).filter((f) => Math.abs(f.x - n.run.hero.x) <= n.half.x && Math.abs(f.y - n.run.hero.y) <= n.half.y)
/** 온 떼를 다음 걸음에 쓰러뜨린다 */
const sweep = (n: Night) => live(n.run).forEach((f) => n.run.hurtFoe(f, 1e9, '#ffffff', false))
const still: Hand = () => STAND
/** 떼를 쓰러뜨리며 그 대목까지 간다 */
function sweepTo(n: Night, stage: Stage, walk: Hand = still) {
  const all: RunEvent[] = []
  for (let i = 0; i < 6000; i++) {
    if (n.growth!.stage === 'fight') sweep(n)
    all.push(...stride(n, walk))
    if (n.growth!.stage === stage) return all
  }
  throw new Error(`${stage} 에 못 갔다: ${n.growth!.stage}`)
}
const types = (events: readonly RunEvent[]) => events.map((e) => e.type)
const only = <T extends RunEvent['type']>(events: readonly RunEvent[], type: T) => events.filter((e): e is Extract<RunEvent, { type: T }> => e.type === type)

// ===== 걸음마다 적기 =====
interface Beat {
  events: RunEvent[]
  stage: Stage
  held: number
  slow: number
  hush: boolean
  rim: number
  level: number
  pace: number
  /** 보이는 몬스터의 수 (잎은 뺀다) */
  seen: number
  /** 규칙이 기다릴 까닭이 있나: 성소 안 */
  safe: boolean
  phase: string
  /** 떼의 이름들. 조각 넷을 꽂은 뒤부터 적는다. 큰 몬스터는 뺀다 */
  ids: number[]
  hero: { x: number; y: number }
}
const beat = (n: Night, events: readonly RunEvent[]): Beat => {
  const { run, growth } = n
  const { stage, rim, level, pace, seats, phase } = growth!.now
  const { x, y } = run.hero
  return { events: [...events], stage, held: seats.length, slow: run.slow, hush: run.hush, rim, level, pace, phase, seen: shown(n).length, safe: run.safeAt(x, y), ids: seats.length >= 4 ? live(run).filter((f) => f !== inside(n).titan.foe).map((f) => f.id) : [], hero: { x, y } }
}
interface Tape {
  name: string
  beats: Beat[]
  n: Night
  done: boolean
}
function tape(n: Night, walk: Hand, name: string, until = (m: Night) => m.growth!.stage === 'sage'): Tape {
  const beats: Beat[] = []
  const done = play(n, walk, until, (events) => beats.push(beat(n, events)))
  return { name, beats, n, done }
}
/** 처음 솟은 셋은 가라앉을 때까지 서서 보기만 하는 손 */
const shy = (walk: Hand): Hand => {
  const seen = new Set<number>()
  return (n) => {
    const { stage, seats } = n.growth!.now
    if (stage === 'hidden' && inside(n).rise.left !== null) seen.add(seats.length)
    return stage === 'pick' && !seen.has(seats.length) ? STAND : walk(n)
  }
}
const AIMS: readonly Aim[] = ['thor', 'athena', 'hermes']
const once = <T>(f: () => T) => {
  let v: T | undefined
  return () => (v ??= f())
}
/** 두 손 × 두 크기 × 씨앗 셋. 씨앗마다 다른 신이 되게 집는다 */
const TAPES = both.flatMap(([name, size]) => AIMS.map((aim, i) => once(() => {
  const n = begin(i + 1, size)
  return tape(n, hand(n, name, i + 1, aim), `${name} ${size} ${i + 1}`)
})))
/** 셋마다 한 번 가라앉게 두고, 되도록 신이 안 되게 집는 판. 셋이 무엇인지는 씨앗이 정하므로 그래도 신이 될 수 있다 */
const SHY = TWO.map((size, i) => once(() => {
  const name = NAMES[i]!
  const n = begin(6, size)
  return tape(n, shy(hand(n, name, 6, 'none')), `가라앉게 ${name} ${size}`)
}))
const ALL = [...TAPES, ...SHY]
const where = (t: Tape, i: number) => `${t.name} ${i}걸음 ${t.beats[i]!.stage}`

describe('처음부터 터까지', () => {
  it.each(ALL.map((t, i) => [i, t] as const))('판 %i이 끝까지 가고, 여섯 번 집고 꽂는다', (_, get) => {
    const t = get()
    expect(t.done, t.name).toBe(true)
    expect(t.n.run.first).toBe(false)
    const n = (type: RunEvent['type']) => t.beats.reduce((a, b) => a + b.events.filter((e) => e.type === type).length, 0)
    expect({ take: n('shardTake'), set: n('shardSet'), full: n('rimFull'), down: n('bigDown'), book: n('bookGod') }, t.name).toEqual({ take: 6, set: 6, full: 5, down: 1, book: 1 })
  })
  it('rimFull 마다 그 줄만큼 쓰러뜨렸다', () => {
    for (const get of ALL) {
      const t = get()
      const sums = [0]
      for (const b of t.beats)
        for (const e of b.events) {
          if (e.type === 'kill' && e.kind !== 'bat') sums[sums.length - 1]!++
          if (e.type === 'rimFull') sums.push(0)
        }
      const { stages } = HORDES.one
      for (const line of [0, 1, 2, 3, 4] as const) expect(sums[line], `${t.name} 줄 ${line}`).toBeGreaterThanOrEqual(stages[line].need)
    }
  })
  it('같은 씨앗을 두 번 돌면 사건이 같다', () => {
    const t = TAPES[0]!()
    const n = begin(1, '컴퓨터')
    const again = tape(n, hand(n, '봇', 1, 'thor'), '')
    expect(again.beats.length).toBe(t.beats.length)
    again.beats.forEach((b, i) => expect(b.events, where(t, i)).toEqual(t.beats[i]!.events))
  })
  it('한 걸음에 겹친 사건의 차례가 편과 같다', () => {
    const words = new Set<string>([...GROWN, 'kill'])
    const ok = [
      /^(kill )*$/,
      /^(kill )+(rimGain )+(rimFull (shardRise )?)?$/,
      /^(kill )*(rimGain )*rimFull (shardRise )?$/,
      /^(kill )*shardRise $/,
      /^(kill )*shardSink $/,
      /^(kill )*shardTake (shardSink )?$/,
      /^(kill )*shardSet (bookGod )?$/,
      /^(kill )*(bigCome|bigGone) $/,
      /^(kill )+bigDown shardRise $/,
    ]
    for (const get of ALL) {
      const t = get()
      t.beats.forEach((b, i) => {
        const line = types(b.events).filter((type) => words.has(type)).map((type) => `${type} `).join('')
        expect(ok.some((r) => r.test(line)), `${where(t, i)}: ${line}`).toBe(true)
        const [full, rise, took] = [only(b.events, 'rimFull')[0], only(b.events, 'shardRise')[0], only(b.events, 'shardTake')[0]]
        if (full && !rise) expect(b.safe, `${where(t, i)} 솟지 않았다`).toBe(true)
        if (took) expect(only(b.events, 'shardSink').length, where(t, i)).toBe(b.held < 5 ? 1 : 0)
      })
    }
  })
  it('빠르기와 고요가 걸음마다 표와 같고, 테두리는 숨고 고르는 동안 1이고 꽂힌 걸음에 0이다', () => {
    for (const get of ALL) {
      const t = get()
      // 걸음이 많아 틀린 것만 모은다
      const wrong = t.beats.flatMap((b, i) => {
        const picking = b.stage === 'pick' || b.stage === 'last'
        const rim = b.stage === 'hidden' || b.stage === 'pick' ? 1 : b.stage !== 'fight' || only(b.events, 'shardSet').length ? 0 : b.rim
        const bad = [
          b.slow !== (picking ? 0.25 : 1) && `slow ${b.slow}`,
          b.hush !== (picking || b.stage === 'titan' || (b.stage === 'hidden' && b.held === 4)) && `hush ${b.hush}`,
          // 두 느림이 겹치지 않는다
          !(b.pace * b.slow >= 0.25) && `pace ${b.pace}`,
          b.rim !== rim && `rim ${b.rim}`,
          // 대목은 땅을 따른다: 솟아 있으면 고르는 중이고, 집은 것이 날아가는 동안도 그렇다
          b.stage === 'hidden' && b.phase !== 'away' && b.phase !== 'sink' && b.phase,
        ].filter(Boolean)
        return bad.length ? [`${where(t, i)}: ${bad.join(' · ')}`] : []
      })
      expect(wrong.slice(0, 5)).toEqual([])
      const gains = t.beats.flatMap((b) => only(b.events, 'rimGain'))
      for (const e of gains) expect(e.rim > 0 && e.rim <= 1).toBe(true)
      for (const [i, b] of t.beats.entries()) if (only(b.events, 'rimFull').length) expect(t.beats[i - 1]!.stage).toBe('fight')
    }
  })
  it('다섯째 셋이 솟을 때부터 마지막 조각이 꽂힐 때까지 고요가 안 끊긴다', () => {
    for (const get of ALL) {
      const t = get()
      const from = t.beats.findIndex((b) => b.held === 4 && only(b.events, 'rimFull').length)
      const to = t.beats.findIndex((b) => only(b.events, 'bookGod').length)
      expect(from).toBeGreaterThan(0)
      expect(t.beats.slice(from, to).every((b) => b.hush), t.name).toBe(true)
      expect(t.beats[from - 1]!.hush || t.beats[to]!.hush, t.name).toBe(false)
    }
  })
  it('집은 지 서른일곱 걸음에 꽂힌다', () => {
    expect(FLY).toBe(37)
    for (const get of ALL) {
      const t = get()
      const [took, sets] = [t.beats.flatMap((b, i) => (only(b.events, 'shardTake').length ? i : [])), t.beats.flatMap((b, i) => (only(b.events, 'shardSet').length ? i : []))]
      expect(sets.map((i, k) => i - took[k]!), t.name).toEqual(Array(6).fill(FLY))
      // 꽂히는 것은 집은 그것이고, 자리는 비어 있던 데다
      sets.forEach((i, k) => {
        const { id, part, seat } = only(t.beats[took[k]!]!.events, 'shardTake')[0]!
        expect(only(t.beats[i]!.events, 'shardSet')[0]).toEqual({ type: 'shardSet', id, part, seat })
      })
    }
  })
  it('끝의 떼는 꽂힌 걸음부터 30초고, 꽂히는 순간에 새로 서는 떼가 없다', () => {
    for (const get of ALL) {
      const t = get()
      const i = t.beats.findIndex((b) => only(b.events, 'bookGod').length)
      const end = t.beats.findIndex((b) => b.stage === 'sage')
      expect(Math.abs(end - i - steps(RISE_RULE.last)), t.name).toBeLessThanOrEqual(1)
      const old = new Set(t.beats[i - 1]!.ids)
      for (const b of [t.beats[i]!, t.beats[i + 1]!]) expect(b.ids.filter((id) => !old.has(id)), t.name).toEqual([])
    }
  })
  it('다섯째 셋이 솟을 때부터 큰 몬스터가 쓰러질 때까지 새로 서는 떼가 없다', () => {
    for (const get of ALL) {
      const t = get()
      const from = t.beats.findIndex((b) => b.held === 4 && only(b.events, 'rimFull').length)
      const to = t.beats.findIndex((b) => only(b.events, 'bigDown').length)
      const old = new Set(t.beats[from]!.ids)
      for (const b of t.beats.slice(from, to)) expect(b.ids.filter((id) => !old.has(id)), t.name).toEqual([])
    }
  })
  it('레벨은 1에서 시작해 테두리가 찰 때마다 하나씩 오른다', () => {
    for (const get of ALL) {
      const t = get()
      let level = 1
      t.beats.forEach((b, i) => {
        for (const e of only(b.events, 'rimFull')) expect(e.level, where(t, i)).toBe(++level)
        expect(b.level, where(t, i)).toBe(level)
      })
      expect(level).toBe(6)
    }
  })
  it('꽂은 뒤 첫 주먹의 0.39초만 화면이 느리다. 꽂힌 걸음의 주먹은 세지 않고, 다음 셋이 솟으면 거기서 끝나고, 여섯째 뒤에는 없다', () => {
    let slowed = 0
    for (const get of ALL) {
      const t = get()
      const want = t.beats.map(() => 1)
      t.beats.forEach((b, i) => {
        if (!only(b.events, 'shardSet').length || only(b.events, 'bookGod').length) return
        const punch = t.beats.findIndex((o, k) => k > i && only(o.events, 'swing').length)
        const next = t.beats.findIndex((o, k) => k > i && (o.stage === 'pick' || o.stage === 'last'))
        // 그 사이에 주먹이 없었으면 느려질 것도 없다
        if (punch < next) want.fill(0.25, punch, Math.min(next, punch + steps(t.n.run.stats().interval)))
      })
      expect(t.beats.map((b) => b.pace), t.name).toEqual(want)
      // 다음 셋이 먼저 솟은 판은 다섯보다 적다
      const starts = want.filter((p, i) => p < 1 && want[i - 1] === 1).length
      expect(starts, t.name).toBeLessThanOrEqual(5)
      slowed += starts
    }
    expect(slowed).toBeGreaterThan(ALL.length * 3)
  })
  it('싸우는 동안과 처음 네 셋을 기다리는 동안 보이는 몬스터가 없는 시간이 내리 3초를 안 넘는다', () => {
    for (const get of ALL) {
      const t = get()
      let blank = 0
      t.beats.forEach((b, i) => {
        const counts = b.stage === 'fight' || b.stage === 'flood' || (b.stage === 'hidden' && b.held < 4)
        blank = counts && !b.seen ? blank + 1 : 0
        expect(blank * DT, where(t, i)).toBeLessThanOrEqual(3)
      })
    }
  })
  it('마지막 조각은 주인공의 1.5m 안에 놓이지 않고, 걸어가서 집는다', () => {
    for (const get of ALL) {
      const t = get()
      const i = t.beats.findIndex((b) => only(b.events, 'bigDown').length)
      const [spot, ...rest] = only(t.beats[i]!.events, 'shardRise')[0]!.spots
      expect(rest).toEqual([])
      expect(gap(spot!, t.beats[i]!.hero), t.name).toBeGreaterThan(1.5 * M)
      const took = t.beats.find((b, k) => k > i && only(b.events, 'shardTake').length)!
      expect(gap(took.hero, t.beats[i]!.hero), t.name).toBeGreaterThan(M)
    }
  })
  it('세 신과 신이 안 된 책으로 끝까지 간다. 온 화면의 주먹은 신이 됐을 때만 첫 주먹에 한 번 나온다', () => {
    // 처음부터 온 판이 무엇이 되는지는 씨앗이 정한다. 넷이 다 있게, 다섯을 꽂은 책에서 시작한 판도 함께 본다
    const FIVES: readonly (readonly [ShardGod | null, readonly ShardId[]])[] = [
      ['thor', [MJ, MJ, MJ, ME, ME]],
      ['athena', [AE, AE, AE, 'nike', 'nike']],
      ['hermes', [HE, HE, HE, 'nike', 'nike']],
      [null, [MJ, HE, HE, MJ, AE]],
    ]
    const late = FIVES.map(([god, book], i) => {
      const n = at(i + 1, TWO[i % 2]!, { book, stage: 'last' })
      const t = tape(n, hand(n, NAMES[i >> 1]!, i + 1), `${god} 다섯부터`)
      expect(only(t.beats.flatMap((b) => b.events), 'bookGod').map((e) => e.god)).toEqual([god])
      return t
    })
    for (const t of [...ALL.map((get) => get()), ...late]) {
      expect(t.done, t.name).toBe(true)
      const i = t.beats.findIndex((b) => only(b.events, 'bookGod').length)
      const { god, seats } = only(t.beats[i]!.events, 'bookGod')[0]!
      expect(god, t.name).toBe(godOf(t.n.run.fist!.book))
      expect(t.n.growth!.now.gods).toEqual(god ? [god] : [])
      expect(t.n.run.fist!.god).toBe(god)
      expect(seats).toEqual(t.n.growth!.now.seats)
      const whole = t.beats.flatMap((b, k) => (only(b.events, 'fistGod').some((e) => e.whole) ? k : []))
      const punch = t.beats.findIndex((b, k) => k > i && only(b.events, 'swing').length)
      expect(whole, t.name).toEqual(god ? [punch + steps(FIST_GUESS.first)] : [])
    }
  })
  it('안 집은 셋은 가라앉았다가 같은 셋으로 다시 솟는다', () => {
    for (const get of SHY) {
      const t = get()
      const rises = t.beats.flatMap((b) => only(b.events, 'shardRise')).slice(0, -1)
      expect(rises.map((e) => e.again), t.name).toEqual(Array.from({ length: rises.length }, (_, i) => i % 2 === 1))
      expect(rises.length).toBe(10)
      for (let i = 0; i < 10; i += 2) expect(rises[i + 1]!.spots.map((s) => s.id).sort()).toEqual(rises[i]!.spots.map((s) => s.id).sort())
    }
  })
})

it('곰부터 시작한 판이 현자를 이기고 끝난다. 현자가 떨구는 것은 알리지 않는다', () => {
  for (const [i, size] of TWO.entries()) {
    const n = begin(i + 1, size, { bear: true })
    const told = new Set<string>()
    const packs: number[] = []
    const walk: Hand = (m) => m.botMove()
    expect(play(n, walk, (m) => !!m.over, (events) => {
      types(events).forEach((type) => told.add(type))
      if (!n.run.prelude && n.growth!.stage === 'fight' && !packs.length && live(n.run).length) packs.push(live(n.run).length)
    }), size).toBe(true)
    expect(n.over).toBe('thor')
    expect(packs).toEqual([9])
    expect(told).toContain('victory')
    for (const type of ['ember', 'gear', 'ore', 'gate', 'unlock', 'relicFound']) expect(told, size).not.toContain(type)
  }
})

describe('책을 비추는 칸', () => {
  it('편의 책 열하나를 넣으면 자리 · 짝 · 신이 같다', () => {
    const n = begin(1, '컴퓨터')
    for (const { held, seats, mate, god, why } of BOOKS) {
      load(n, { book: held, stage: held.length > 5 ? 'sage' : held.length > 4 ? 'titan' : 'fight' })
      const { now } = n.growth!
      expect({ seats: now.seats.map((s) => s.seat), ids: now.seats.map((s) => s.id), mate: now.mate, god: now.god, level: now.level }, why).toEqual({ seats, ids: held, mate, god, level: Math.min(6, held.length + 1) })
      expect(n.run.fist!.book).toEqual(held)
    }
  })
  it('큰 몬스터가 와 있는 동안에만 가슴의 조각과 남은 체력의 몫이 있다', () => {
    const n = at(1, '컴퓨터', { book: [MJ, MJ, MJ, ME, ME], stage: 'titan', share: 0.4 })
    expect(n.growth!.now).toMatchObject({ big: null, left: 8 })
    play(n, still, () => !!inside(n).titan.foe)
    expect(n.growth!.now).toMatchObject({ big: { shard: ME, part: 2, hp: 0.4 }, left: null })
    expect(n.growth!.goal).toEqual({ x: inside(n).titan.foe!.x, y: inside(n).titan.foe!.y })
  })
})

/** 셋을 놓을 땅이 있는 데로 나왔나. 성소의 서쪽은 못 넘는 선과의 사이가 좁아, 성소를 나와도 놓을 땅이 없다 */
const CORNER = { x: 9760, y: 424 }
const roomy = ({ run }: Night) => !run.safeAt(run.hero.x, run.hero.y) && run.hero.x > CORNER.x + 20

describe('솟기를 기다리는 때', () => {
  const SHRINE = { x: 9830, y: 480 }
  const FOUR = [MJ, AE, MJ, AE] as const
  for (const [place, spot] of [['성소', SHRINE], ['모퉁이', CORNER]] as const)
    for (const [name, size] of both)
      it(`${place}에 선 채 테두리가 차면 숨은 채 온 빠르기로 기다리다, 나온 걸음에 솟는다 (${name} · ${size})`, () => {
        for (const book of [[], FOUR]) {
          const n = at(3, size, { book }, spot)
          const stay: Hand = (m) => (put(m, spot), STAND)
          const before = sweepTo(n, 'hidden', stay)
          expect(types(before)).toContain('rimFull')
          for (let i = 0; i < 90; i++) {
            const events = stride(n, stay)
            expect([types(events).includes('shardRise'), n.growth!.stage, n.run.slow, n.run.hush]).toEqual([false, 'hidden', 1, book.length === 4])
          }
          if (name === '봇') continue
          const walk = hand(n, name, 3)
          let rose = false
          for (let i = 0; i < 1500 && !rose; i++) {
            rose = types(stride(n, walk)).includes('shardRise')
            expect(rose, `${book.length} ${i}걸음`).toBe(roomy(n))
          }
          expect(rose, `${book.length}`).toBe(true)
          expect([n.growth!.stage, n.run.slow]).toEqual(['pick', 0.25])
        }
      })
  it('집은 뒤에 다음 줄을 다 채워 두면, 앞의 둘이 다 가라앉은 뒤에 다음 셋이 솟는다', () => {
    for (const size of TWO) {
      const n = at(2, size)
      sweepTo(n, 'pick')
      const walk = hand(n, '봇', 2)
      play(n, walk, (_, events) => types(events).includes('shardTake'))
      const seen: string[] = []
      let i = 0
      for (; i < 200; i++) {
        sweep(n)
        const events = stride(n, walk)
        seen.push(n.growth!.now.phase)
        if (!types(events).includes('rimFull')) continue
        expect(types(events)).toContain('shardRise')
        break
      }
      const sunk = steps(FIST_GUESS.linger + FIST_GUESS.sink)
      expect(i + 1).toBe(sunk + 1)
      expect(seen.at(-2)).toBe('away')
      expect(n.growth!.now).toMatchObject({ stage: 'pick', rim: 1, level: 3 })
    }
  })
  it('다음 셋이 솟기 직전에 첫 주먹이 나가도 두 느림이 겹치지 않는다', () => {
    let slowed = 0
    // 꽂은 뒤 다음 셋이 솟기까지의 걸음마다 한 번씩: 그 걸음까지 주먹을 붙들어 둔다
    const wait = steps(FIST_GUESS.linger + FIST_GUESS.sink) - FLY
    for (let hold = 1; hold <= wait + 3; hold += 2) {
      const n = at(2, '컴퓨터')
      sweepTo(n, 'pick')
      const { run } = n
      const f = run.addFoe('brute', run.hero.x + 30, run.hero.y, 6, 0.5, 0)
      const tough: Hand = (m) => (Object.assign(f, { x: run.hero.x + 30, y: run.hero.y, hp: 1e12, max: 1e12, stone: 1 }), m.growth!.stage === 'pick' ? m.botMove() : STAND)
      play(n, tough, (_, events) => types(events).includes('shardTake'))
      play(n, tough, (_, events) => (sweep(n), types(events).includes('shardSet')))
      let rose = false
      for (let i = 1; i < wait + 60; i++) {
        ;(run as unknown as { atk: number }).atk = i === hold ? 0 : 9
        sweep(n)
        rose ||= types(stride(n, tough)).includes('shardRise')
        const { pace } = n.growth!.now
        if (pace < 1) slowed++
        expect(pace * run.slow, `${hold} ${i}`).toBeGreaterThanOrEqual(0.25)
        if (run.slow < 1) expect(pace, `${hold} ${i}`).toBe(1)
      }
      expect(rose, `${hold}`).toBe(true)
    }
    expect(slowed).toBeGreaterThan(20)
  })
})

describe('쓰러짐', () => {
  const THOR = [MJ, MJ, MJ, ME, ME, ME] as const
  const FIVE = THOR.slice(0, 5)
  /** 솟은 셋이 가라앉아 숨을 때까지 서 있는다 */
  const sunk = (n: Night) => {
    sweepTo(n, 'pick')
    play(n, still, () => inside(n).rise.left !== null)
  }
  const titanHere = (n: Night) => play(n, still, () => !!inside(n).titan.foe)
  /** 그 순간까지 데려간다. 돌아오면 다음 걸음에 쓰러진다 */
  const CASES: Record<string, { from: Partial<GrowSave>; to?: (n: Night) => void; stage: Stage }> = {
    '첫 떼와 싸우다': { from: {}, to: (n) => void play(n, still, () => live(n.run).length > 0), stage: 'fight' },
    '둘을 꽂고 싸우다': { from: { book: [MJ, AE] }, to: (n) => void play(n, still, () => live(n.run).length > 0), stage: 'fight' },
    '앞의 둘이 가라앉는 사이': {
      from: { book: [MJ] },
      to: (n) => {
        sweepTo(n, 'pick')
        const walk = hand(n, '봇', 5)
        play(n, walk, (_, events) => types(events).includes('shardTake'))
        while (n.growth!.stage !== 'fight' || !inside(n).horde.full) (sweep(n), stride(n, walk))
        expect(n.growth!.now.phase).toBe('sink')
      },
      stage: 'fight',
    },
    '첫 셋이 숨은 동안': { from: {}, to: sunk, stage: 'hidden' },
    '숨은 셋': { from: { book: [MJ, AE] }, to: sunk, stage: 'hidden' },
    '다섯째의 숨은 셋': { from: { book: [MJ, AE, MJ, AE] }, to: sunk, stage: 'hidden' },
    '큰 몬스터를 기다리다': { from: { book: FIVE, stage: 'titan' }, to: (n) => void play(n, still, () => n.growth!.now.left! < 4), stage: 'titan' },
    '큰 몬스터와 싸우다': { from: { book: FIVE, stage: 'titan' }, to: (n) => (titanHere(n), (inside(n).titan.foe!.hp *= 0.6), void stride(n, still)), stage: 'titan' },
    '놓친 1.5초': { from: { book: FIVE, stage: 'titan' }, to: (n) => (titanHere(n), (inside(n).titan.foe!.hp *= 0.6), stride(n, still), (inside(n).titan.foe!.x += 2000), void play(n, still, (_, events) => types(events).includes('bigGone'))), stage: 'titan' },
    '끝의 떼': { from: { book: THOR, stage: 'flood' }, to: (n) => void play(n, still, () => live(n.run).length > 0), stage: 'flood' },
    '테두리가 찬 걸음': {
      from: { book: [MJ, AE] },
      to: (n) => {
        const { horde } = inside(n)
        while (horde.felled + horde.foes.length < 50) (sweep(n), stride(n, still))
        sweep(n)
      },
      stage: 'hidden',
    },
    '큰 몬스터가 쓰러진 걸음': { from: { book: FIVE, stage: 'titan' }, to: (n) => (titanHere(n), n.run.hurtFoe(inside(n).titan.foe!, 1e9, '#ffffff', false)), stage: 'last' },
    '온 화면의 주먹이 나간 걸음': { from: { book: THOR, stage: 'flood', whole: true }, to: (n) => void (n.run.addFoe('brute', n.run.hero.x + 30, n.run.hero.y, 6, 0.5, 0).aggro = true), stage: 'flood' },
  }
  for (const [title, { from, to, stage }] of Object.entries(CASES))
    it.each(both)(`${title} 쓰러졌다 일어나 이어 간다 (%s · %s)`, (name, size) => {
      const n = at(5, size, from)
      const { run } = n
      to?.(n)
      run.hero.hp = -1e9
      const fell = n.step(DT, STAND)
      expect(types(fell)).toContain('down')
      if (title.startsWith('테두리')) expect(types(fell)).toContain('rimFull')
      if (title.startsWith('큰 몬스터가 쓰러진')) expect(types(fell)).toContain('bigDown')
      if (title.startsWith('온 화면')) expect(types(fell)).toContain('swing')
      const state = () => {
        const { level, seats, gods, god, stage } = n.growth!.now
        const { up, whole } = save(n)
        return { level, seats, gods, god, stage, up, whole, slow: run.slow, hush: run.hush, book: run.fist!.book }
      }
      const was = state()
      expect(was.stage).toBe(stage)
      const share = save(n).share
      const old = new Set(run.foes.map((f) => f.id))
      const rises = only(fell, 'shardRise').length
      let events: RunEvent[] = fell
      let k = 0
      for (; k < 600 && !types(events).includes('revive'); k++) {
        events = n.step(DT, STAND)
        expect(types(events)).not.toContain('shardRise')
        expect(types(events)).not.toContain('rimFull')
      }
      expect(rises).toBe(0)
      expect(state()).toEqual(was)
      expect(run.foes.filter((f) => old.has(f.id))).toEqual([])
      expect(run.foes).toEqual([])
      expect(grown(events)).toEqual([])
      expect(save(n).share).toBe(share)

      // 일어난 뒤
      const walk = hand(n, name, 5)
      const after: Beat[] = []
      let out = -1
      const until = (b: Beat) => {
        if (stage === 'hidden' || stage === 'last') return types(b.events).includes('shardRise')
        if (stage === 'titan') return types(b.events).includes('bigCome')
        return b.seen > 0
      }
      for (let i = 0; i < 1500; i++) {
        after.push(beat(n, stride(n, walk)))
        if (out < 0 && (stage === 'hidden' ? roomy(n) : !run.safeAt(run.hero.x, run.hero.y))) out = i
        if (until(after.at(-1)!)) break
      }
      const last = after.at(-1)!
      expect(until(last)).toBe(true)
      if (stage === 'hidden') {
        const { again, spots } = only(last.events, 'shardRise')[0]!
        expect([again, out]).toEqual([true, after.length - 1])
        expect(spots.map((s) => s.id).sort()).toEqual([...was.up!].sort())
        // 숨은 셋을 기다리던 떼도 다시 온다. 다섯째 셋의 뒤는 큰 몬스터라 아무도 안 온다
        for (let i = 0; i < steps(10); i++) after.push(beat(n, stride(n, still)))
        if (from.book?.length !== 4) expect(after.some((b) => b.seen > 0)).toBe(true)
      } else if (stage === 'titan') {
        expect((after.length - out) * DT).toBeLessThanOrEqual(10)
        expect(inside(n).titan.foe!.hp / inside(n).titan.foe!.max).toBeCloseTo(share, 9)
        if (title.includes('싸우다') || title.startsWith('놓친')) expect(share).toBeCloseTo(0.6, 2)
      } else if (stage === 'last') {
        expect(gap(only(last.events, 'shardRise')[0]!.spots[0]!, run.hero)).toBeGreaterThan(1.5 * M)
        const took = tape(n, walk, '', (m) => m.growth!.stage === 'flood')
        expect(took.done).toBe(true)
        expect(run.fist!.god).toBe('thor')
      } else expect(after.length * DT).toBeLessThanOrEqual(10)
      // 큰 몬스터 앞에는 떼가 또 오지 않는다
      if (stage === 'titan' || from.book?.length === 4) {
        for (let i = 0; i < steps(5); i++) stride(n, still)
        expect(inside(n).horde.foes).toEqual([])
      }
      // 다섯째를 마저 꽂으면 10초 안에 큰 몬스터가 온다
      if (from.book?.length === 4) {
        const walk = hand(n, name, 5)
        play(n, walk, (_, events) => types(events).includes('shardSet'))
        const came = Array.from({ length: steps(10) }, () => stride(n, walk)).some((events) => types(events).includes('bigCome'))
        expect(came).toBe(true)
        expect(inside(n).horde.foes).toEqual([])
      }
      if (title.startsWith('온 화면')) {
        for (let i = 0; i < 900; i++) after.push(beat(n, stride(n, walk)))
        expect(after.flatMap((b) => only(b.events, 'fistGod')).filter((e) => e.whole).length).toBe(1)
      }
    })
  it('셋이 숨은 채 못 솟는 동안 큰 화살표는 가까운 놈보다 성소 밖을 먼저 가리켜, 빈손으로 일어나 따라가면 2초 안에 솟고 둘레에 떼가 선다', () => {
    for (const size of TWO)
      for (let seed = 1; seed <= 12; seed++) {
        const n = at(seed, size, { stage: 'hidden', up: [MJ, AE, HE] })
        n.run.hero.hp = -1e9
        play(n, still, (_, events) => types(events).includes('revive'))
        const walk = hand(n, '화살표', seed)
        let i = 0
        for (; i < steps(2) && !types(stride(n, walk)).includes('shardRise'); i++) {
          const { x, y } = n.run.hero
          if (n.run.safeAt(x, y)) expect(n.growth!.goal, `${size} ${seed} ${i}`).toEqual({ x: n.lair.x, y: n.lair.y })
        }
        expect(i, `${size} ${seed}`).toBeLessThan(steps(2))
        for (let k = 0; k < steps(5); k++) stride(n, still)
        expect(live(n.run).filter((f) => gap(f, n.run.hero) < 7 * M).length, `${size} ${seed}`).toBeGreaterThanOrEqual(5)
      }
    // 땅이 없는 모퉁이에서도 그렇다
    const corner = at(1, '컴퓨터', { stage: 'hidden', up: [MJ, AE, HE] }, { x: 9760, y: 424 })
    corner.run.addFoe('brute', 9780, 424, 6, 0.5, 0)
    stride(corner, still)
    expect([corner.growth!.stage, corner.run.safeAt(9760, 424)]).toEqual(['hidden', false])
    expect(corner.growth!.goal).toEqual({ x: corner.lair.x, y: corner.lair.y })
    // 솟을 수 있는 데서 때만 기다리는 중이면 곁의 놈이다
    const open = at(1, '컴퓨터', { book: [MJ, AE] })
    sunk(open)
    const near = live(open.run).sort((a, b) => gap(a, open.run.hero) - gap(b, open.run.hero))[0]!
    expect([open.growth!.stage, open.growth!.goal]).toEqual(['hidden', { x: near.x, y: near.y }])
    // 그러다 성소로 들어오면 다시 밖이다
    put(open, { x: 9830, y: 480 })
    expect([inside(open).rise.left! > 0, open.growth!.goal]).toEqual([true, { x: open.lair.x, y: open.lair.y }])
  })
  it('온 화면의 주먹이 벌써 터졌으면 일어나서 또 나오지 않는다', () => {
    const n = at(5, '컴퓨터', { book: THOR, stage: 'flood', whole: true })
    const walk = hand(n, '봇', 5)
    const bursts = (events: readonly RunEvent[]) => only(events, 'fistGod').filter((e) => e.whole).length
    expect(play(n, walk, (_, events) => bursts(events) === 1)).toBe(true)
    n.run.hero.hp = -1e9
    play(n, still, (_, events) => types(events).includes('revive'))
    expect(save(n).whole).toBe(false)
    for (let i = 0; i < 900; i++) expect(bursts(stride(n, walk))).toBe(0)
  })
  it('쓰러졌다 일어나도 무엇이 오래 안 솟았는지를 잊지 않는다: 바로 앞 셋의 빈 자리를 채운 것이 다음 셋에 없다', () => {
    const take: Hand = (n) => n.botMove((spots) => spots.find((s) => s.id === MJ))
    for (let seed = 1; seed <= 12; seed++) {
      const n = at(seed, '컴퓨터')
      const filler = () => n.growth!.now.spots.map((s) => s.id).filter((id) => id !== MJ && id !== ME)
      sweepTo(n, 'pick')
      play(n, take, (_, events) => types(events).includes('shardSet'))
      sweepTo(n, 'pick')
      const old = filler()
      play(n, take, (_, events) => types(events).includes('shardSet'))
      expect(n.run.fist!.book, `${seed}`).toEqual([MJ, MJ])
      n.run.hero.hp = -1e9
      play(n, still, (_, events) => types(events).includes('revive'))
      put(n, FIELD)
      sweepTo(n, 'pick')
      expect([old.length, filler().length], `${seed}`).toEqual([1, 1])
      expect(filler(), `${seed}`).not.toEqual(old)
    }
  })
  it('현자와 싸우다 쓰러지면 다시 물어보고, 다시 싸우면 책과 신을 든 채 터 앞이다', () => {
    for (const size of TWO) {
      const n = at(6, size, { book: THOR, gods: ['thor'], stage: 'sage' })
      stride(n, still)
      expect(n.guide.open).toBe(true)
      n.run.hero.hp = -1e9
      for (let i = 0; i < 400 && !n.over; i++) n.step(DT, STAND)
      expect(n.over).toBe('beaten')
      n.restart('lair')
      n.step(DT, STAND)
      expect(n.growth!.now).toMatchObject({ stage: 'sage', god: 'thor', gods: ['thor'] })
      expect(n.run.fist!.book).toEqual(THOR)
      expect(n.guide.open).toBe(true)
      expect(gap(n.run.hero, n.lair)).toBeLessThan(LAIR_STOP + 60)
    }
  })
})

describe('둘레에 선 떼', () => {
  const HELD: readonly (readonly ShardId[])[] = [[], [MJ], [MJ, AE], [MJ, AE, MJ]]
  it.each(TWO)('셋이 솟고 5초를 서 있으면 7m 안에 다섯 이상 서 있다 (%s)', (size) => {
    for (const [i, book] of HELD.entries()) {
      const n = at(i + 1, size, { book })
      sweepTo(n, 'pick')
      for (let k = 0; k < steps(5); k++) stride(n, still)
      expect(n.growth!.stage).toBe('pick')
      expect(live(n.run).filter((f) => gap(f, n.run.hero) < 7 * M).length, `조각 ${book.length}`).toBeGreaterThanOrEqual(5)
    }
  })

  /** 놈 하나만 세운 판. 떼의 줄은 비어 있어 아무도 더 안 온다. 주인공은 못 박혀 있다 */
  function lone(kind: FoeKind, hero: { x: number; y: number }, foe: { x: number; y: number }, slow: number, hold: boolean, barred: (x: number, y: number) => boolean = () => false) {
    const run = body(1)
    run.first = true
    run.slow = slow
    run.blows!.barred = barred
    Object.assign(run.hero, hero)
    const horde = new Horde(run, HORDES.one, seeded(1))
    horde.to(5)
    const f: Foe = run.addFoe(kind, foe.x, foe.y, 6, 0.5, 0)
    f.aggro = true
    f.hp = f.max = 1e9
    horde.foes.push(f)
    return {
      run, f,
      step() {
        const from = { x: f.x, y: f.y }
        run.step(DT)
        horde.step(DT, halfOf('컴퓨터'), hold)
        run.events.length = 0
        Object.assign(run.hero, hero, { hp: run.hero.max })
        return gap(from, hero) - gap(f, hero)
      },
    }
  }
  /** 곧게는 못 오고 나무를 돌아야 하는 자리들: 주인공 ← 놈 */
  const TREES = [[[10080, 479], [10219, 559]], [[10173, 488], [10213, 557]], [[10453, 460], [10453, 300]], [[10497, 437], [10613, 468]], [[10540, 412], [10436, 352]], [[10583, 389], [10470, 276]], [[10757, 329], [10842, 414]], [[10903, 335], [10963, 439]]] as const
  const spot = ([x, y]: readonly [number, number]) => ({ x, y })
  it('나무 뒤로 돌아오는 놈의 자취는 늦춘 때에도 같다', () => {
    for (const kind of ['grunt', 'shooter', 'brute'] as const)
      for (const [a, b] of TREES) {
        const [hero, foe] = [spot(a), spot(b)]
        const [now, late] = [lone(kind, hero, foe, 1, false), lone(kind, hero, foe, 0.25, false)]
        expect(clear(now.run, foe, hero), `${a} ${b}`).toBe(false)
        let far = 0
        for (let i = 0; i < 600 && !clear(now.run, now.f, hero) && !clear(late.run, late.f, hero); i++) {
          now.step()
          late.step()
          far = Math.max(far, gap(now.f, late.f))
        }
        expect(far, `${kind} ${b}`).toBeLessThan(3)
      }
  })
  it('고르는 동안 5.2m 안의 놈은 제 빠르기의 1/4보다 빨리 오지 않는다', () => {
    const open = [[FIELD, { x: FIELD.x + 150, y: FIELD.y }], [FIELD, { x: FIELD.x - 140, y: FIELD.y - 8 }]] as const
    const trees = TREES.map(([a, b]) => [spot(a), spot(b)] as const)
    const inner = { count: 0 }
    const run = (kind: FoeKind, hero: { x: number; y: number }, foe: { x: number; y: number }, barred?: (x: number, y: number) => boolean) => {
      const one = lone(kind, hero, foe, 0.25, true, barred)
      for (let i = 0; i < 900; i++) {
        const was = gap(one.f, hero)
        // 주먹이 닿으면 밀려난다: 그 앞까지만 본다
        if (was < 55) break
        const near = one.step()
        if (was >= RISE_RULE.clear.hero) continue
        inner.count++
        expect(near, `${kind} ${foe.x},${foe.y} ${i}걸음 ${was.toFixed(1)}`).toBeLessThanOrEqual(one.f.speed * (one.f.dashT > 0 ? 2.4 : 1) * 0.25 * DT + 1e-6)
      }
    }
    for (const kind of ['grunt', 'shooter'] as const) {
      for (const [hero, foe] of [...open, ...trees]) run(kind, hero, foe)
      // 못 넘는 선 너머
      for (const [hero, foe] of open) run(kind, hero, foe, (x) => (foe.x > hero.x ? x > hero.x + 45 : x < hero.x - 45))
    }
    expect(inner.count).toBeGreaterThan(1000)
  })
})

describe('마지막 조각', () => {
  const FIVE = [MJ, MJ, MJ, ME, ME] as const
  // 선 너머 코앞과, 3.2m보다 먼 데. 먼 데여도 선 너머면 거기 두지 않는다
  it.each([40, 90].flatMap((far) => both.map(([name, size]) => [far, name, size] as const)))('닫힌 터의 선 곁에서 쓰러뜨려도 걸어가 꽂는다 (%i · %s · %s)', (far, name, size) => {
    const n = begin(7, size)
    const [x, y] = n.run.map.route.filter(([x, y]) => x < n.lair.x && gap({ x, y }, n.lair) > LAIR_STOP).at(-1)!
    const edge = { x, y }
    put(n, edge)
    load(n, { book: FIVE, stage: 'titan' })
    const { titan } = inside(n)
    const stay: Hand = (m) => (put(m, edge), STAND)
    play(n, stay, () => !!titan.foe)
    const k = far / gap(edge, n.lair)
    const over = { x: x + (n.lair.x - x) * k, y: y + (n.lair.y - y) * k }
    Object.assign(titan.foe!, over)
    expect(n.run.blows!.barred(over.x, over.y)).toBe(true)
    n.run.hurtFoe(titan.foe!, 1e9, '#ffffff', false)
    const [spot] = only(stride(n, stay), 'shardRise')[0]!.spots
    expect(n.run.blows!.barred(spot!.x, spot!.y)).toBe(false)
    expect(gap(spot!, n.run.hero)).toBeGreaterThan(1.5 * M)
    expect(play(n, hand(n, name, 7), () => n.growth!.stage === 'flood')).toBe(true)
  })
  it('멀리서 쓰러졌으면 쓰러진 그 자리다', () => {
    const n = at(8, '컴퓨터', { book: FIVE, stage: 'titan' })
    const { titan } = inside(n)
    play(n, still, () => !!titan.foe)
    const down = { x: FIELD.x + 90, y: FIELD.y }
    Object.assign(titan.foe!, down)
    n.run.hurtFoe(titan.foe!, 1e9, '#ffffff', false)
    const [spot] = only(stride(n, still), 'shardRise')[0]!.spots
    expect(gap(spot!, down)).toBeLessThan(6)
  })
})

it('꽂히기 바로 앞에 나간 주먹은 0.08초 뒤 앞 책의 것만 터진다', () => {
  for (const size of TWO)
    // 다른 유물을 꽂아도, 같은 유물의 둘째를 꽂아도
    for (const id of [AE, MJ]) {
      const n = at(9, size, { stage: 'hidden', book: [MJ], up: [MJ, ME, AE] })
      const { run } = n
      const f = run.addFoe('brute', run.hero.x + 30, run.hero.y, 6, 0.5, 0)
      const punch = (now: boolean, walk: Hand) => {
        Object.assign(f, { x: run.hero.x + 30, y: run.hero.y, hp: 1e9, max: 1e9, stone: 1 })
        ;(run as unknown as { atk: number }).atk = now ? 0 : 9
        return stride(n, walk)
      }
      const go: Hand = (m) => (m.growth!.stage === 'pick' ? m.botMove((spots) => spots.find((s) => s.id === id)) : STAND)
      let took: ShardId | undefined
      for (let i = 0; i < 1200 && !took; i++) took = only(punch(false, go), 'shardTake')[0]?.id
      expect(took).toBe(id)
      for (let i = 1; i < FLY - 1; i++) punch(false, still)
      expect(types(punch(true, still))).toContain('swing')
      expect(types(punch(false, still))).toContain('shardSet')
      expect(run.fist!.book).toEqual([MJ, id])
      const bursts = Array.from({ length: 60 }, () => punch(false, still)).flatMap((events) => only(events, 'fistBurst')).filter((e) => !e.ghost)
      expect(bursts.map((e) => [e.relic, e.pieces, e.of]), `${size} ${id}`).toEqual([[MJ, 1, 1]])
    }
})
it('꽂힌 걸음에 벼르던 놈은 그만두고, 날던 탄은 그대로다. 책은 새 목록으로 바뀐다', () => {
  for (const size of TWO) {
    const n = at(9, size, { book: [MJ] })
    sweepTo(n, 'pick')
    const { run } = n
    play(n, hand(n, '봇', 9), (_, events) => types(events).includes('shardTake'))
    const f = run.addFoe('runner', run.hero.x + 80, run.hero.y, 6, 0.5, 0)
    Object.assign(f, { aggro: true, hp: 1e9, max: 1e9, cd: 9 })
    const old = run.fist!.book
    const shot = { x: run.hero.x + 400, y: run.hero.y, vx: 10, vy: 0, life: 1e9, dmg: 1 }
    run.bullets.push(shot)
    for (let i = 1; i < FLY; i++) stride(n, still)
    f.wind = 0.45
    expect([run.blows!.aimed(f), n.growth!.now.seats.length]).toEqual([true, 1])
    const events = stride(n, still)
    expect(types(events)).toContain('shardSet')
    expect(run.blows!.aimed(f)).toBe(false)
    expect(run.bullets).toContain(shot)
    expect(old).toEqual([MJ])
    expect(run.fist!.book.length).toBe(2)
    expect(run.fist!.book).not.toBe(old)
  }
})

it('다가선 조각마다 솟을 때 한 번만 미리 보여 준다. 진짜 주먹이 나간 걸음은 피하고, 마지막 조각은 안 보여 준다', () => {
  let count = 0
  for (const get of ALL) {
    const t = get()
    let told = new Set<string>()
    t.beats.forEach((b, i) => {
      if (only(b.events, 'shardRise').length) told = new Set()
      const peeks = only(b.events, 'fistPeek')
      expect(peeks.length).toBeLessThanOrEqual(1)
      for (const { id } of peeks) {
        count++
        expect([told.has(id), types(b.events).includes('swing'), b.stage, b.held < 5], where(t, i)).toEqual([false, false, 'pick', true])
        told.add(id)
      }
    })
  }
  expect(count).toBeGreaterThan(30)
})

it('다가선 걸음에 진짜 주먹이 나가면 다음 걸음으로 미룬다', () => {
  for (const size of TWO) {
    /** cut 걸음에 주먹이 나가게 하고, 미리 보여 준 걸음을 돌려준다 */
    const scene = (cut: number) => {
      const n = at(3, size)
      sweepTo(n, 'pick')
      const { run } = n
      const f = run.addFoe('brute', run.hero.x + 30, run.hero.y, 6, 0.5, 0)
      const walk = hand(n, '화살표', 3)
      for (let i = 0; i < 1200; i++) {
        Object.assign(f, { x: run.hero.x + 30, y: run.hero.y, hp: 1e9, max: 1e9, stone: 1 })
        ;(run as unknown as { atk: number }).atk = i === cut ? 0 : 9
        const seen = types(stride(n, walk))
        expect(seen.includes('swing'), `${i}`).toBe(i === cut)
        if (seen.includes('fistPeek')) return i
      }
      throw new Error('안 보여 줬다')
    }
    const first = scene(-1)
    expect(scene(first), size).toBe(first + 1)
  }
})

it('고르는 동안에만 떼에게 둘레를 비우라고 이른다', () => {
  const n = begin(1, '컴퓨터')
  const { horde } = inside(n)
  const step = horde.step.bind(horde)
  const wrong: string[] = []
  let held = 0
  horde.step = (dt, half, hold) => {
    const { stage } = n.growth!
    if (!!hold !== (stage === 'pick' || stage === 'last')) wrong.push(`${stage} ${hold}`)
    if (hold) held++
    step(dt, half, hold)
  }
  expect(play(n, hand(n, '봇', 1), () => n.growth!.stage === 'flood')).toBe(true)
  expect(wrong).toEqual([])
  expect(held).toBeGreaterThan(0)
})
it('앞 판에서 된 신은 다른 신이 되어도 남고, 같은 신이 또 되어도 두 번 적지 않는다', () => {
  const n = begin(1, '컴퓨터')
  for (const gods of [['athena'], ['athena', 'thor']] as const) {
    load(n, { book: [MJ, MJ, MJ, ME, ME], gods, stage: 'last' })
    expect(play(n, hand(n, '봇', 1), () => n.growth!.stage === 'flood')).toBe(true)
    expect(n.growth!.now.gods).toEqual(['athena', 'thor'])
  }
})
it('첫 테두리가 차기 앞에는 성소가 자고 있다. 책에 조각이 있으면 싸우는 중에도 깨운다', () => {
  const n = begin(1, '컴퓨터')
  const early: boolean[] = []
  play(n, hand(n, '봇', 1), () => n.growth!.stage !== 'fight' || !early.push(n.run.first))
  expect(early.length).toBeGreaterThan(60)
  expect(early.every(Boolean)).toBe(true)
  const m = at(1, '컴퓨터', { book: [MJ] })
  stride(m, still)
  expect(m.run.first).toBe(false)
})
it('셋이 솟아 있는 동안 큰 화살표는 없고, 마지막 조각은 가리킨다', () => {
  const n = begin(1, '컴퓨터')
  let up = 0
  play(n, hand(n, '봇', 1), () => n.growth!.now.seats.length > 0, () => {
    const { phase } = n.growth!.now
    if (phase !== 'rise' && phase !== 'up') return
    up++
    expect(n.growth!.goal).toBeNull()
  })
  expect(up).toBeGreaterThan(0)
  load(n, { book: [MJ, MJ, MJ, ME, ME], stage: 'last' })
  const { x, y } = n.growth!.now.spots[0]!
  expect(n.growth!.goal).toEqual({ x, y })
})
it('다시 솟을 때 앞에 서는 것은 방금 집은 유물이고, 셋에 없으면 그 짝, 빈 책이면 묠니르다', () => {
  // [책, 솟을 셋, 앞에 설 것]
  const rows: readonly (readonly [readonly ShardId[], readonly ShardId[], ShardId])[] = [
    [[], [AE, HE, MJ], MJ],
    [[MJ, AE], [MJ, AE, 'nike'], AE],
    [[AE, MJ, MJ, MJ], [AE, 'nike', ME], ME],
    [[MJ, 'nike', 'nike', 'nike'], [MJ, ME, HE], HE],
  ]
  for (const [book, up, front] of rows) {
    const n = at(1, '컴퓨터', { book, up, stage: 'hidden' })
    let first: string | undefined
    // 앞에 서는 것이 자리의 차례에서도 맨 앞이다 (rise.ts 의 places)
    for (let i = 0; i < 1200 && !first; i++) first = only(stride(n, still), 'shardRise')[0]?.spots[0]!.id
    expect(first, book.join()).toBe(front)
  }
})
it('곰과 싸우는 동안에는 떼가 오지 않는다', () => {
  const n = begin(1, '컴퓨터', { bear: true })
  let most = 0
  for (let i = 0; i < 6000 && n.run.prelude; i++) {
    stride(n, (m) => m.botMove())
    if (n.run.prelude) most = Math.max(most, n.run.foes.filter((f) => f.kind !== 'bear').length)
  }
  expect([n.run.prelude, most]).toEqual([false, 0])
})

it('터는 끝의 떼가 다 지나간 뒤에 열린다', () => {
  const n = at(4, '컴퓨터', { book: [MJ, MJ, MJ, ME, ME, AE], stage: 'flood' })
  let last = 0
  for (let i = 0; i < steps(40) && n.growth!.stage === 'flood'; i++) {
    expect(n.guide.open, `${i}`).toBe(false)
    stride(n, still)
    last = i
  }
  expect(last).toBeGreaterThan(steps(29))
  stride(n, still)
  expect(n.guide.open).toBe(true)
})

describe('아무 때나 되돌리기', () => {
  const DONE: Partial<GrowSave> = { book: [HE, MJ, MJ, MJ, AE, ME], stage: 'sage' }
  const FIVE = [MJ, MJ, MJ, ME, ME] as const
  const MOMENTS: Record<string, (n: Night) => void> = {
    싸우다: (n) => void stride(n, still),
    고르다: (n) => void sweepTo(n, 'pick'),
    숨은동안: (n) => (sweepTo(n, 'pick'), void play(n, still, () => n.growth!.stage === 'hidden')),
    날아가는동안: (n) => (sweepTo(n, 'pick'), void play(n, hand(n, '봇', 1), (_, events) => types(events).includes('shardTake'))),
    큰몬스터: (n) => (load(n, { book: FIVE, stage: 'titan' }), void play(n, still, () => !!inside(n).titan.foe)),
    마지막조각: (n) => (load(n, { book: FIVE, stage: 'last' }), void stride(n, still)),
    끝의떼: (n) => (load(n, { book: [...FIVE, ME], stage: 'flood' }), void stride(n, still)),
    터: (n) => (load(n, { book: [...FIVE, ME], stage: 'sage' }), void stride(n, still)),
  }
  it.each(Object.keys(MOMENTS))('%s 에서 손으로 적은 꼴을 넣으면 그 걸음에 다 맞고, 다시 싸우면 터 앞이다', (name) => {
    const n = at(1, '컴퓨터')
    MOMENTS[name]!(n)
    const big = inside(n).titan.foe
    load(n, DONE)
    const right = () => {
      const { stage, spots, big: core, god } = n.growth!.now
      expect({ stage, spots, core, god, fist: n.run.fist!.god, slow: n.run.slow, hush: n.run.hush }).toEqual({ stage: 'sage', spots: [], core: null, god: 'thor', fist: 'thor', slow: 1, hush: false })
    }
    right()
    if (big) expect(big.hp).toBe(0)
    const events = stride(n, still)
    right()
    expect(grown(events)).toEqual([])
    // 날아가던 것이 뒤늦게 꽂히지 않는다
    for (let i = 0; i < FLY + 5; i++) expect(grown(stride(n, still)), `${i}`).toEqual([])
    n.restart('lair')
    n.step(DT, STAND)
    right()
    expect(n.run.fist!.book).toEqual(DONE.book)
    expect(gap(n.run.hero, n.lair)).toBeLessThan(LAIR_STOP + 60)
    // 처음부터 다시: 빈 책이고 된 신은 남는다. 첫 무리는 아홉이다
    n.restart()
    n.step(DT, STAND)
    expect(n.growth!.now).toMatchObject({ stage: 'fight', level: 1, seats: [], god: null, gods: ['thor'], rim: 0 })
    expect([n.run.fist!.book, n.run.first, n.guide.open]).toEqual([[], true, false])
    n.step(DT, STAND)
    expect(live(n.run).length).toBe(9)
  })
})

it('벽과 닫힌 터의 선 사이에 선 마지막 원거리 놈을 화살표만 따라가도 빈손으로 10초 안에 잡는다', () => {
  const foe = { x: 11072, y: 544 }
  for (const size of TWO) {
    let tried = 0
    for (let k = 0; k < 96; k++) {
      const n = begin(1, size)
      const [a, d] = [(k * Math.PI) / 12, [50, 90, 140, 200][Math.floor(k / 24)]!]
      const { half, run } = n
      const from = { x: foe.x + Math.cos(a) * d, y: foe.y + Math.sin(a) * d }
      if (run.blocked(from.x, from.y) || run.blows!.barred(from.x, from.y) || Math.abs(from.x - foe.x) >= half.x || Math.abs(from.y - foe.y) >= half.y) continue
      tried++
      put(n, from)
      load(n, { book: [MJ, MJ, MJ, ME, ME], stage: 'titan' })
      run.fist!.book = []
      const { horde, titan } = inside(n)
      // 큰 몬스터는 오지 않게 두고 그놈만 본다
      titan.step = () => undefined
      const f = run.addFoe('shooter', foe.x, foe.y, 6, 0.9, 0)
      f.aggro = true
      horde.foes.push(f)
      const walk = arrow(k)
      let i = 0
      for (; i < steps(10) && f.hp > 0; i++) stride(n, walk)
      expect(f.hp, `${size} ${k}`).toBeLessThanOrEqual(0)
    }
    expect(tried, size).toBeGreaterThan(8)
  }
})

it('첫 테두리가 찬 뒤에도 성소 안에 보이는 적이 있으면 성소가 깨어나지 않는다: 눈앞의 적이 한꺼번에 밀려나지 않는다', () => {
  const n = at(1, '컴퓨터', {}, { x: 9930, y: 480 })
  const { run } = n
  const f = run.addFoe('brute', 9880, 480, 6, 0.5, 0)
  Object.assign(f, { hp: 1e9, max: 1e9 })
  const hold: Hand = () => (Object.assign(f, { x: 9880, y: 480, stone: 1 }), STAND)
  for (let i = 0; i < 6000 && n.growth!.stage === 'fight'; i++) {
    for (const o of live(run)) if (o !== f) run.hurtFoe(o, 1e9, '#ffffff', false)
    stride(n, hold)
  }
  for (let i = 0; i < 60; i++) stride(n, hold)
  expect([n.growth!.stage, run.first]).toEqual(['pick', true])
  sweep(n)
  stride(n, still)
  expect(run.first).toBe(false)
})

it('옛 흐름의 벼락거리도 나는 몸은 끌지 않는다', () => {
  const n = begin(1, '컴퓨터', { grow: false, thor: 'hook' })
  put(n, FIELD)
  const { run } = n
  const horde = () => (n as unknown as { horde: Foe[] }).horde
  play(n, still, () => horde().some((f) => f.hp > 0 && gap(f, run.hero) > 160))
  const f = horde().find((f) => f.hp > 0 && gap(f, run.hero) > 160)!
  const from = { x: f.x, y: f.y }
  f.air = { dx: 1, dy: 0, t: 0, over: 1, lie: null } as unknown as Foe['air']
  stride(n, still)
  expect({ x: f.x, y: f.y }).toEqual(from)
})

/**
 * 재는 판의 떼는 전과 똑같이 온다: hold 없이 부르고 늦추지 않으면 떼의 코드는 달라진 것이 없다. 걸음마다의 자리를 엮은 지문이다 (줄 1에서 4).
 * 값은 고르는 동안의 것(hold)을 넣기 앞의 커밋(df3c254)에서 적었다. 떼를 일부러 바꾼 것이면 새 값으로 고친다.
 * 덩치와 정예가 나오는 줄 2와 4의 책이 든 칸(6 · 7 · 8째, 14 · 15 · 16째)만 큰 놈을 덜 밀리게 한 데(#388)서 새로 적었다: 작은 놈뿐인 줄과 빈 책은 그대로다
 */
const PRINTS = {
  컴퓨터: '1cjiibn 1c2oh60 xwvz0k 1wnqox8 1fojdrv 23ft5t 148ccvl 9urguq 1xmu7bl b4eiz5 1rr8ozn 1ilx681 jxqgne 15c279g cr4pax noiqd6',
  휴대폰: '1gq5toc oi1p1 5w1h84 108m35e p9x4t7 1iv67hh 1ww0djn 1px04ef 1n4ubsr ezczso pfeqt6 1ti7moi 1v4ggxt 5qsn3d 14s4pkd o2dlwn',
}
/** 둘째 씨앗의 것 */
const PRINTS2 = {
  컴퓨터: '1bth9cl 1odj0gh 1d0eyq4 iblvv5 7v7jol 1o8soih avp722 bxp9ff 1d9a7hn 1q1ldc8 zd2wdt 1010m5m qex9hp 6ru83b 1slqfp8 ouzx15',
  휴대폰: 'sv4uf 1ffox94 1vxdm3u 4d9lfv 1r07sxm zem5ef 17bcfj7 mcfalz y0v41u 1xp6vaz 3xorv0 1lxd9u 17nxu41 1tc02wa 1rlcit 1hc7aoq',
}
it.each([1, 2].flatMap((seed) => TWO.map((size) => [seed, size] as const)))('재는 판의 떼는 전과 같다 (씨앗 %i · %s)', (seed, size) => {
  const out: string[] = []
  for (const line of [1, 2, 3, 4])
    for (const book of [[], [MJ, AE], [AE, HE, AE, MJ], [MJ, MJ, MJ, ME, ME]] as const) {
      const run = body(seed, size, {}, { ...RULES, shards: {}, plain: true })
      run.first = true
      run.fist!.book = book
      const horde = new Horde(run, HORDES.one, seeded(seed * 7919 + 1))
      horde.to(line)
      let sum = 0x811c9dc5
      for (let i = 0; i < 14_400 && !horde.full; i++) {
        run.move = botMove(run)
        run.step(DT)
        horde.step(DT, halfOf(size))
        run.events.length = 0
        run.hero.hp = run.hero.max
        for (const f of [run.hero, ...run.foes]) for (const v of [f.x, f.y]) sum = Math.imul(sum ^ Math.round(v * 1000), 0x01000193) >>> 0
      }
      out.push(sum.toString(36))
    }
  expect(out.join(' ')).toBe((seed > 1 ? PRINTS2 : PRINTS)[size])
})
