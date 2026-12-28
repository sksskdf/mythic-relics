import { describe, expect, it } from 'vitest'

import { FIST_GUESS, HEAVY, RISE_RULE } from '../src/data/fist'
import { broken, clipAt, late, missed, moved, picked, played, PUNCHES, Script, small, where, type Body, type Clip, type Played, type Step } from '../src/dev/fist-clips'
import { BOOKS, GROWS } from '../src/dev/grow-clips'
import type { FistBurst } from '../src/game/fist-cue'
import type { Foe, RunEvent } from '../src/game/run'
import { godOf, LAST, lastShard, mateOf, SEATS, seatsOf, Shards, type ShardId } from '../src/game/shards'
import { REACHED, whose } from '../src/look3d/feel'

/** 정해진 장면 한 벌 (#354): 규칙이 없어도 그림을 그리고 시험할 수 있게, 장면이 정해진 규칙 · 책의 셈 · 맞은 티와 어긋나지 않는지 본다 */

const named = (name: string) => PUNCHES.find((c) => c.name === name)!
const bursts = (steps: readonly Step[]) => steps.flatMap(({ t, events }) => events.flatMap((e) => (e.type === 'fistBurst' ? [{ t, e }] : [])))
/** 책과 조각의 편에서 온 화면의 주먹만, 주인공을 (0, 0)으로 옮겨 꺼낸다 */
const wholes = (clip: Clip) =>
  clip.steps.filter((s) => s.events.some((e) => e.type === 'swing' || (e.type === 'fistGod' && e.whole))).map((s) => {
    const [x, y] = clipAt(clip, s.t).hero
    return moved(s, -x, -y)
  })

/** 네 자가 찾은 것을 자마다 */
const RULERS = { broken: (p: Played) => broken(p.steps), missed, late, picked }
type Ruler = keyof typeof RULERS
const wrongs = (p: Played) => Object.entries(RULERS).flatMap(([name, ruler]) => ruler(p).map((what) => `${name}: ${what}`))
/** 하나라도 찾은 자의 이름 */
const caught = (p: Played) => (Object.keys(RULERS) as Ruler[]).filter((name) => RULERS[name](p).length)

describe('주먹의 편', () => {
  it('서른다섯 편이 모두 정해진 규칙에 맞고, 이름이 겹치지 않는다', () => {
    expect(PUNCHES).toHaveLength(35)
    expect(new Set(PUNCHES.map((c) => c.name)).size).toBe(35)
    for (const c of PUNCHES) expect(broken(c.steps), c.name).toEqual([])
  })
  it('닿는 데에 선 놈은 모두 맞고, 맞은 놈은 모두 닿는 데에 있다', () => {
    for (const c of PUNCHES) expect(missed(played(c)), c.name).toEqual([])
  })
  it('글대로 고른 놈에게서 터졌고, 터질 것이 빠지지 않았다', () => {
    for (const c of PUNCHES) expect(picked(played(c)), c.name).toEqual([])
  })

  it('책의 편에서 온 화면의 주먹도 맞다. 신이 된 두 편에만 있다', () => {
    const full = GROWS.filter((c) => wholes(c).length)
    expect(full.map((c) => c.name)).toEqual(['마지막 조각, 토르', '섞은 책이 토르로'])
    for (const c of full) {
      expect(wholes(c).flatMap((s) => s.events.filter((e) => e.type === 'fistGod')), c.name).toHaveLength(1)
      expect(broken(wholes(c)), c.name).toEqual([])
    }
  })

  it('유물은 꽂은 차례대로, 첫 것은 팔이 닿는 때에 터진다', () => {
    expect(FIST_GUESS.first).toBe(REACHED)
    for (const c of PUNCHES) expect(late(played(c)), c.name).toEqual([])
  })

  it('맞은 티를 고르는 셈(feel.ts 의 whose)이 모든 hit 에서 맞은 그놈을 찾는다', () => {
    let relics = 0
    for (const c of [...PUNCHES, ...GROWS])
      for (const { t, events } of c.steps) {
        const foes = clipAt(c, t).foes as unknown as Foe[]
        let due: number[] = []
        events.forEach((e, i) => {
          if ('hits' in e && !('ghost' in e && e.ghost)) due = e.hits.map((h) => h.id)
          if (e.type !== 'hit' || e.src === 'slash') return
          relics++
          expect(whose(events as RunEvent[], i, foes), `${c.name} ${t.toFixed(2)}초 ${e.src}`).toBe(due.shift())
        })
      }
    expect(relics).toBeGreaterThan(200)
  })
})

/** 편을 진짜 판이 적는 꼴로 바꾼 것 */
describe('진짜 판의 꼴', () => {
  type Shape = { tick?: number; shoved?: boolean; twice?: boolean }
  const AGAIN = 0.39
  const real = (clip: Clip, { tick, shoved, twice }: Shape): Played => {
    const base = played(clip)
    /** 걸음에 맞춘 때 → 편의 때 */
    const was = new Map<number, number>()
    const step = (t: number) => (tick ? Math.ceil(t / tick - 1e-9) * tick : t)
    const out = (twice ? [0, 1] : [0]).flatMap((n) =>
      clip.steps.map(({ t, events }) => {
        const on = step(t + n * AGAIN)
        was.set(on, t)
        return {
          t: on,
          events: structuredClone(events).map((e) => {
            if ('punch' in e) return { ...e, punch: e.punch + n }
            if (e.type !== 'hit' || !shoved) return e
            // 맞은 놈은 나에게서 바깥으로 3 밀린 자리에서 알린다. hit 의 y 는 몸의 반지름만큼 위다
            const f = clip.foes.find((o) => Math.hypot(where(clip, o.id, t)[0] - e.x, where(clip, o.id, t)[1] - o.r - e.y) < 1e-6)!
            const [x, y] = where(clip, f.id, t)
            const k = 1 + 3 / Math.hypot(x, y)
            return { ...e, x: x * k, y: y * k - f.r }
          }),
        }
      }),
    )
    // 두 주먹이 한 걸음에 걸리면 합친다: 앞 주먹의 유물이 먼저다
    const steps: Step[] = []
    for (const s of out.sort((p, q) => p.t - q.t)) {
      const last = steps.at(-1)
      if (last && Math.abs(last.t - s.t) < 1e-9) last.events.push(...s.events)
      else steps.push(s)
    }
    return { ...base, steps, long: clip.long + AGAIN, at: (id, t) => where(clip, id, was.get(t) ?? (t >= AGAIN && twice ? t - AGAIN : t)) }
  }
  /** 둘째 주먹이 나갈 때 모두 살아 있고 처음 자리에 있는 편 */
  const alive = PUNCHES.filter((c) => !c.name.startsWith('미리') && !c.steps.some((s) => s.events.some((e) => e.type === 'kill')))
  const SHAPES: [string, Shape][] = [
    ['때가 1/60초 걸음', { tick: 1 / 60 }],
    ['때가 1/30초 걸음', { tick: 1 / 30 }],
    ['맞고 3 밀린 hit', { shoved: true }],
    ['0.39초 뒤에 한 번 더', { twice: true }],
    ['셋을 한꺼번에, 1/60초', { tick: 1 / 60, shoved: true, twice: true }],
    ['셋을 한꺼번에, 1/30초', { tick: 1 / 30, shoved: true, twice: true }],
  ]
  it.each(SHAPES)('%s: 네 자가 모두 빈 줄이다. 느슨하게 보아도 그렇다', (_, shape) => {
    for (const c of shape.twice ? alive : PUNCHES)
      for (const loose of [false, true]) expect(wrongs({ ...real(c, shape), loose }), c.name).toEqual([])
  })
  it('두 번 친 편은 스물넷이고, 사건이 정말로 두 배다', () => {
    expect(alive).toHaveLength(24)
    for (const c of alive) {
      const n = (steps: readonly Step[]) => steps.flatMap((s) => s.events).length
      expect(n(real(c, { twice: true }).steps)).toBe(2 * n(c.steps))
    }
  })
  it('둘째 주먹의 유물이 빠져도, 다른 놈에게서 터져도 잡는다', () => {
    const lost = real(named('묠아신'), { tick: 1 / 60, shoved: true, twice: true })
    lost.steps.filter((s) => s.events.some((e) => e.type === 'fistBurst' && e.relic === 'aegis')).at(-1)!.events.length = 0
    expect(caught({ ...lost, loose: true })).toContain('picked')
    const wrong = real(named('아묠'), { tick: 1 / 60, shoved: true, twice: true })
    bursts(wrong.steps).filter(({ e }) => e.relic === 'mjolnir').at(-1)!.e.from = 13
    expect(caught({ ...wrong, loose: true })).toContain('picked')
  })
  it('벽 곁에서 한 축으로만 밀린 hit 도 그놈의 것으로 찾는다. 다른 놈을 쳤으면 그대로 걸린다', () => {
    // 1은 닿는 데 안, 2는 밖이다. 벽이 아래로 밀리는 것을 막으면 1의 hit 이 바로 2의 자리에 온다
    const by = 3 * Math.SQRT1_2
    const foes = [small(1, 31, 31), small(2, 31 + by, 31)]
    const hit = (x: number, y: number): Played => ({
      held: [],
      foes,
      at: (id) => [foes[id - 1]!.x, foes[id - 1]!.y],
      long: 0.05,
      steps: [{ t: 0, events: [
        { type: 'swing', x: 0, y: 0, a: Math.PI / 4, r: 40 },
        { type: 'hit', x, y: y - foes[0]!.r, amt: 10, crit: false, color: '#ffffff', big: false, src: 'slash', boss: false },
      ] as Step['events'] }],
    })
    expect(wrongs(hit(31 + by, 31))).toEqual([])
    expect(wrongs(hit(31 + 2 * by, 31))).toEqual([expect.stringContaining('닿는데 안 맞은 놈 1, 안 닿는데 맞은 놈 2')])
  })
})

/** 편을 하나씩 틀리게 고치고, 어느 자가 잡는지 적어 둔다 */
describe('편 하나를 틀리게 고치면 네 자 가운데 하나가 잡는다', () => {
  type Tool = { steps: Step[]; burst: (relic: string, echo?: boolean) => { step: Step; e: FistBurst }; drop: (type: string, more?: (e: Step['events'][number]) => boolean) => void }
  const spoil = (name: string, change: (tool: Tool) => void) => {
    const clip = structuredClone(named(name)) as Clip
    const steps = clip.steps as Step[]
    change({
      steps,
      burst: (relic, echo = false) => {
        const { t, e } = bursts(steps).find((b) => b.e.relic === relic && b.e.echo === echo)!
        return { step: steps.find((s) => s.t === t)!, e }
      },
      // 그 사건과, 거기 딸려 온 hit 과 kill 까지
      drop: (type, more = () => true) => {
        for (const s of steps) {
          const i = s.events.findIndex((e) => e.type === type && more(e))
          if (i < 0) continue
          let n = 1
          while (['hit', 'kill'].includes(s.events[i + n]?.type ?? '')) n++
          s.events.splice(i, n)
          return
        }
        throw new Error(`${type} 이 없다`)
      },
    })
    // 빈 걸음은 진짜 판에 없다
    return { ...played(clip), steps: steps.filter((s) => s.events.length) }
  }
  /** 딸린 것까지 옳게 다른 놈에게서 터진 것으로 바꾼다: 고른 놈 말고는 어긋난 데가 없다 */
  const from = (name: string, relic: string, id: number, more: (e: FistBurst, at: readonly [number, number]) => void) =>
    spoil(name, ({ burst }) => {
      const { step, e } = burst(relic)
      const clip = named(name)
      e.from = id
      more(e, where(clip, id, step.t))
    })
  const CASES: [string, () => Played, Ruler[]][] = [
    ['아묠: 벼락을 3에게서', () => {
      const p = from('아묠', 'mjolnir', 3, (e, [x, y]) => Object.assign(e, { x, y, hits: [{ id: 3, x, y, dead: false }] }))
      const s = p.steps.at(-1)!
      const [x, y] = where(named('아묠'), 3, s.t)
      Object.assign(s.events.at(-1)!, { x, y: y - 5 })
      return p
    }, ['picked']],
    ['아신: 호를 1에게로', () => from('아신', 'hermes', 1, (e, [x, y]) => {
      e.a = Math.atan2(y, x)
      e.arcs[0]!.a = e.a
    }), ['picked']],
    ['쓰러진 놈에게서: 벼락을 산 2에게서', () => {
      const p = from('쓰러진 놈에게서', 'mjolnir', 2, (e, [x, y]) => Object.assign(e, { x, y, hits: [{ id: 2, x, y, dead: false }] }))
      const s = p.steps.find((o) => o.events.some((e) => e.type === 'fistBurst'))!
      const [x, y] = where(named('쓰러진 놈에게서'), 2, s.t)
      s.events.push({ type: 'hit', x, y: y - 5, amt: 10, crit: false, color: '#ffffff', big: false, src: 'fistBolt', boss: false })
      return p
    }, ['picked']],
    ['묠 1: 첫 유물이 빠짐', () => spoil('묠 1', ({ drop }) => drop('fistBurst')), ['picked']],
    ['묠아신: 첫 유물이 빠짐', () => spoil('묠아신', ({ drop }) => drop('fistBurst')), ['picked']],
    ['묠아신: 가운데 유물이 빠짐', () => spoil('묠아신', ({ drop }) => drop('fistBurst', (e) => e.type === 'fistBurst' && e.relic === 'aegis')), ['picked']],
    ['니 3: 되부른 고리가 빠짐', () => spoil('니 3', ({ drop }) => drop('fistBurst', (e) => e.type === 'fistBurst' && e.echo)), ['picked']],
    ['메 2: 날아가기 하나가 빠짐', () => spoil('메 2', ({ drop }) => {
      drop('fistToss', (e) => e.type === 'fistToss' && e.id === 5)
      drop('fistFall', (e) => e.type === 'fistFall' && e.id === 5)
    }), ['picked']],
    ['니 2: 체력이 빠짐', () => spoil('니 2', ({ drop }) => drop('fistHeal')), ['picked']],
    ['니 1: 옆 주먹이 통째로 빠짐', () => spoil('니 1', ({ drop }) => drop('fistSides')), ['picked']],
    ['묠 3: 뒤따르는 hit 의 y 를 10 옮김', () => spoil('묠 3', ({ burst }) => {
      const hit = burst('mjolnir').step.events.at(-1)!
      if (hit.type === 'hit') hit.y += 10
    }), ['missed']],
    ['니 1: 옆 주먹의 각을 0.3 돌림', () => spoil('니 1', ({ steps }) => {
      for (const e of steps[0]!.events) if (e.type === 'fistSides') e.sides = e.sides.map((a) => a + 0.3)
    }), ['missed']],
    ['묠 3: 줄의 차례를 거꾸로', () => spoil('묠 3', ({ burst }) => burst('mjolnir').e.hops.reverse()), ['missed']],
    ['신 1: 멈춘 놈의 이름을 4로', () => spoil('신 1', ({ burst }) => (burst('hermes').e.arcs[0]!.stop = 4)), ['picked']],
    ['토르: 신의 이름을 아테나로', () => spoil('토르', ({ steps }) => {
      for (const s of steps) for (const e of s.events) if (e.type === 'fistGod') e.god = 'athena'
    }), ['late']],
    // 벌써 잡던 다섯
    ['묠아: 고리에 맞은 놈과 그 hit 을 하나 뺌', () => spoil('묠아', ({ burst }) => {
      const { step, e } = burst('aegis')
      e.hits.pop()
      step.events.pop()
    }), ['missed']],
    ['묠아: 두 유물의 차례를 때와 turn 까지 바꿈', () => spoil('묠아', ({ steps, burst }) => {
      const [a, b] = [burst('mjolnir'), burst('aegis')]
      ;[a.step.t, b.step.t, a.e.turn, b.e.turn] = [b.step.t, a.step.t, 1, 0]
      steps.sort((p, q) => p.t - q.t)
    }), ['late']],
    ['묠 1: 때를 0.1초 뒤로', () => spoil('묠 1', ({ burst }) => (burst('mjolnir').step.t += 0.1)), ['late']],
    ['5m 한도: 고리의 가운데를 안 당김', () => spoil('5m 한도', ({ burst }) => (burst('aegis').e.x = 64)), ['broken', 'missed', 'picked']],
    ['니 3: 되부른 고리가 1을 또 침', () => spoil('니 3', ({ burst }) => {
      const { step, e } = burst('aegis', true)
      const one = { ...e.hits[0]!, id: 1 }
      e.hits.push(one)
      step.events.push({ ...(step.events.at(-1) as Extract<RunEvent, { type: 'hit' }>), x: one.x, y: one.y - 5 })
    }), ['broken', 'missed']],
  ]
  it.each(CASES)('%s', (_, make, by) => {
    expect(caught(make())).toEqual(by)
  })
})

/** 서른다섯 편이 못 가르는 것을 작은 떼로 세워, picked 가 옳은 것은 받고 틀린 것은 짚는지 본다 */
describe('편이 못 가르는 고르기', () => {
  const scene = (held: readonly ShardId[], foes: readonly Body[], write: (s: Script) => unknown): Played => {
    const s = new Script(foes, held)
    write(s)
    return { held, foes, steps: s.steps.sort((p, q) => p.t - q.t), at: (id, t) => where(s, id, t), long: 1.4 }
  }
  const CASES: [string, readonly ShardId[], readonly Body[], right: (s: Script) => unknown, wrong: (s: Script) => unknown][] = [
    ['되부른 벼락에 맞은 놈이 가장 붐비면 거기서 다음 고리가 터진다', ['mjolnir', 'aegis', 'nike', 'nike', 'nike'], [small(1, 30, 0), small(2, -2, -36), small(6, 10, -56), small(7, -14, -58)],
      (s) => s.punch([1]).sides([2]).bolt(1).bolt(2, [], [], true).ring(2, [2, 6]), (s) => s.punch([1]).sides([2]).bolt(1).bolt(2, [], [], true).ring(1, [1])],
    ['벼락이 건너간 놈도 그렇다', ['mjolnir', 'mjolnir', 'aegis'], [small(1, 30, 0), small(2, -20, 40), small(3, -24, 56), small(4, -36, 44)],
      (s) => s.punch([1]).bolt(1, [2]).ring(2, [2]), (s) => s.punch([1]).bolt(1, [2]).ring(1, [1])],
    ['등 뒤의 호에 맞은 놈도 그렇다', ['hermes', 'hermes', 'hermes', 'mjolnir'], [small(1, 30, 0), small(2, -50, 0), small(3, -50, 30), small(4, -50, -30)],
      (s) => s.punch([1]).arc(1, [1], [2]).bolt(2), (s) => s.punch([1]).arc(1, [1], [2]).bolt(1)],
    ['쓰러진 놈은 붐비는 수에 안 든다', ['aegis', 'mjolnir'], [small(1, 30, 0), small(2, 4, -50), small(3, 38, 4), small(4, 4, -70)],
      (s) => s.punch([1, 3], [3]).ring(null, [1, 2]).bolt(2), (s) => s.punch([1, 3], [3]).ring(null, [1, 2]).bolt(1)],
    ['잎은 가까워도 고르지 않는다', ['mjolnir'], [small(1, 25, 0, 'bat'), small(2, 38, 8)], (s) => s.punch([1, 2]).bolt(2), (s) => s.punch([1, 2]).bolt(1)],
    ['잎만 맞았으면 잎에게서 터진다', ['mjolnir'], [small(1, 25, 0, 'bat'), small(2, 60, 8)], (s) => s.punch([1]).bolt(1), (s) => s.punch([1]).bolt(2)],
    ['옆 주먹에 맞은 놈이 첫 유물에 다 맞았으면 가장 가까운 놈에게서 되부른다', ['aegis', 'aegis', 'nike', 'nike', 'nike'], [small(1, 30, 0), small(2, -2, -36), small(3, 4, 41), small(8, -4, -70)],
      (s) => s.punch([1]).sides([2, 3]).ring(null, [1, 2, 3]).ring(2, [8], { echo: true }), (s) => s.punch([1]).sides([2, 3]).ring(null, [1, 2, 3]).ring(3, [], { echo: true })],
    ['하나라도 안 맞았으면 더 멀어도 그놈에게서 되부른다', ['aegis', 'nike', 'nike', 'nike'], [small(1, 30, 0), small(2, 6, -36), small(4, -12, 40)],
      (s) => s.punch([1]).sides([2, 4]).ring(null, [1, 2]).ring(4, [4], { echo: true }), (s) => s.punch([1]).sides([2, 4]).ring(null, [1, 2]).ring(2, [], { echo: true })],
    ['되부를 때도 잎부터 뺀다: 안 맞은 잎보다 이미 맞은 놈이다', ['aegis', 'nike', 'nike', 'nike'], [small(1, 30, 0), small(2, 6, -36), small(4, -12, 40, 'bat')],
      (s) => s.punch([1]).sides([2, 4]).ring(null, [1, 2]).ring(2, [], { echo: true }), (s) => s.punch([1]).sides([2, 4]).ring(null, [1, 2]).ring(4, [4], { echo: true })],
  ]
  it.each(CASES)('%s', (_, held, foes, right, wrong) => {
    expect(wrongs(scene(held, foes, right))).toEqual([])
    expect(wrongs(scene(held, foes, wrong))).toEqual([expect.stringContaining('에게서 터졌다')])
  })
  it('97 밖에만 있으면 안 터지는 것이 맞고, 그다음 유물은 그 앞에 터진 유물을 본다', () => {
    const run = (write: (s: Script) => unknown) =>
      scene(['mjolnir', 'aegis', 'hermes'], [small(1, 38, 0)], (s) => {
        // 벼락에 맞은 놈이 고리의 때에는 120에, 호의 때에는 50에 있다
        s.moves.push({ id: 1, t: 0.09, over: 0.05, x: 120, y: 0 }, { id: 1, t: 0.22, over: 0.05, x: 50, y: 0 })
        write(s.punch([1]).bolt(1))
      })
    expect(wrongs(run((s) => s.arc(1, [1])))).toEqual([])
    expect(caught(run((s) => s.ring(1, []).arc(1, [1])))).toContain('picked')
    expect(wrongs(run(() => {}))).toEqual([expect.stringContaining('hermes 이 안 터졌다')])
  })
})

describe('날 놈과 밀린 놈', () => {
  it('덩치와 정예는 고리에 안 밀린다: 어느 편에서도 처음 선 자리 그대로다. 작은 놈은 밀린다', () => {
    const heavy = PUNCHES.flatMap((clip) => clip.foes.filter((f) => HEAVY.includes(f.kind)).map((f) => ({ clip, f })))
    // 볼 것이 있었다: 고리에 맞은 덩치다
    expect(heavy.filter(({ clip, f }) => bursts(clip.steps).some(({ e }) => e.relic === 'aegis' && e.hits.some((h) => h.id === f.id))).map(({ clip }) => clip.name)).toEqual(['혼자 온 덩치'])
    for (const { clip, f } of heavy) expect(where(clip, f.id, clip.long)).toEqual([f.x, f.y])
    const same = (kind: Body['kind']) => {
      const s = new Script([small(1, 38, 0, kind)], ['aegis'])
      s.punch([1]).ring(null, [1])
      return where(s, 1, 1)
    }
    expect((['elite', 'brute', 'grunt'] as const).map(same)).toEqual([[38, 0], [38, 0], [38 + FIST_GUESS.shove, 0]])
  })
  const scene = (foes: readonly Body[], held: readonly ShardId[], steps: readonly Step[]): Played => ({ held, foes, steps, at: (id) => foes.filter((f) => f.id === id).map((f): [number, number] => [f.x, f.y])[0] ?? null, long: 0.3 })
  it('잎은 메긴교르드에 안 난다: 난 것을 짚고, 안 난 것은 짚지 않는다', () => {
    const foes = [small(1, 30, 0, 'bat')]
    const s = new Script(foes, ['megingjord', 'megingjord'])
    s.punch([1])
    expect(wrongs(scene(foes, s.held, s.steps))).toEqual([])
    s.toss([1])
    expect(wrongs(scene(foes, s.held, s.steps))).toEqual(['picked: 주먹 1 1 는 날 놈이 아니다'])
  })
  it('1만 밀린 큰 덩치를 곁에 겹쳐 선 작은 놈으로 읽지 않는다', () => {
    // 작은 놈은 주먹에 닿지 않는 데에 있고, 그 hit 의 자리는 1 밀린 큰 덩치의 것과 0.4 다르다
    const foes: Body[] = [{ id: 1, kind: 'elite', x: 47, y: 0, r: 12 }, small(2, 48.4, -7)]
    const steps: Step[] = [{ t: 0, events: [{ type: 'swing', x: 0, y: 0, a: 0, r: 40 }, { type: 'hit', x: 48, y: -12, amt: 1, crit: false, color: '', big: true, src: 'slash', boss: false }] }]
    expect(wrongs(scene(foes, [], steps))).toEqual([])
  })
})

describe('미리 나가는 고리', () => {
  it('58로 당기지 않고 그놈의 자리에서 터진다. 가운데가 105여도 자는 틀렸다고 하지 않는다', () => {
    const c = GROWS.find((g) => g.name === '둘째 셋, 아이기스')!
    const { t, e } = bursts(c.steps).find((b) => b.e.relic === 'aegis')!
    expect([e.x, e.y]).toEqual([...where(c, 1, t)])
    const far = (ghost: boolean): Step[] => [{ t: 0.2, events: [{ ...e, x: 105, y: 0, hits: [{ id: 1, x: 105, y: 0, dead: false }], ghost }, ...(ghost ? [] : [{ type: 'hit', x: 105, y: -5, amt: 1, crit: false, color: '', big: false, src: 'fistRing', boss: false } as const])] }]
    expect(broken(far(true))).toEqual([])
    expect(broken(far(false))).toContainEqual(expect.stringContaining('가운데 105'))
  })
})

describe('일부러 틀리게 고친 장면', () => {
  /** 그 편을 베껴 고친 뒤 자로 본다 */
  const spoil = (name: string, change: (steps: Step[], burst: (n: number) => { step: Step; e: FistBurst }) => void) => {
    const steps = structuredClone(named(name).steps) as Step[]
    change(steps, (n) => {
      const { t, e } = bursts(steps)[n]!
      return { step: steps.find((s) => s.t === t)!, e }
    })
    return broken(steps)
  }
  it('맞은 놈 하나를 빼면 잡는다', () => {
    expect(spoil('묠아', (_, burst) => burst(1).e.hits.pop())).toEqual([expect.stringContaining('적지 않은 hit')])
    // 맞은 놈과 그 hit 을 짝지어 빼면 사건끼리는 맞아떨어진다: 그때는 몸의 자리가 잡는다
    const clip = structuredClone(named('묠아')) as Clip
    const { t, e } = bursts(clip.steps)[1]!
    const step = clip.steps.find((s) => s.t === t)!
    e.hits.pop()
    step.events.pop()
    expect(broken(clip.steps)).toEqual([])
    expect(missed(played(clip))).toEqual([expect.stringContaining('고리')])
    // 거꾸로 hit 을 뺀 것도 잡는다
    expect(spoil('묠아', (_, burst) => burst(1).step.events.pop())).toEqual([expect.stringContaining('뒤따르지 않는다')])
  })
  it('두 유물의 차례를 바꾸면 잡는다', () => {
    const swapped = spoil('묠아', (steps, burst) => {
      const [a, b] = [burst(0).step, burst(1).step]
      ;[a.t, b.t] = [b.t, a.t]
      steps.sort((p, q) => p.t - q.t)
    })
    expect(swapped).toEqual([expect.stringContaining('째가')])
    // 때와 turn 을 함께 바꾸면 다른 책의 옳은 차례가 되어 broken 은 모른다: 편의 책과 견준 것이 잡는다
    const clip = structuredClone(named('묠아')) as Clip
    const [a, b] = bursts(clip.steps)
    const [first, second] = [a!.t, b!.t]
    for (const s of clip.steps as Step[]) s.t = s.t === first ? second : s.t === second ? first : s.t
    ;(clip.steps as Step[]).sort((p, q) => p.t - q.t)
    ;[a!.e.turn, b!.e.turn] = [1, 0]
    expect(broken(clip.steps)).toEqual([])
    expect(late(played(clip))).toHaveLength(2)
  })
  it('때 하나를 0.1초 옮기면 잡는다', () => {
    for (const [n, by] of [[0, 0.1], [1, 0.1], [2, 0.1], [2, -0.1]] as const) expect(spoil('묠아신', (_, burst) => (burst(n).step.t += by)).length, `${n} ${by}`).toBeGreaterThan(0)
    // 유물이 하나뿐이면 견줄 터짐이 없어 broken 은 모른다
    const clip = structuredClone(named('묠 1')) as Clip
    clip.steps[1]!.t += 0.1
    expect(broken(clip.steps)).toEqual([])
    expect(late(played(clip))).toEqual(['주먹 1 0.180초 mjolnir 1조각 1/1'])
  })
  it('고리의 가운데를 안 당기면 잡는다', () => {
    const far = spoil('5m 한도', (_, burst) => Object.assign(burst(1).e, { x: 64 }))
    expect(far).toContainEqual(expect.stringContaining('가운데 64'))
  })
  it('같은 놈을 같은 유물로 두 번 치면 잡는다', () => {
    const twice = spoil('니 3', (_, burst) => {
      const { step, e } = burst(1)
      // 내 둘레의 고리에 이미 맞은 1을, 되부른 고리가 또 친다. 자리는 고리 안이라 두 번 친 것만 어긋난다
      const one = { ...e.hits[0]!, id: 1 }
      e.hits.push(one)
      step.events.push({ ...(step.events.at(-1) as Extract<RunEvent, { type: 'hit' }>), x: one.x, y: one.y - 5 })
    })
    expect(twice).toEqual([expect.stringContaining('1 를 두 번 쳤다')])
  })
})

/** 솟는 규칙(Shards)으로 그 차례가 나올 수 있나. 운은 열둘로 나눈 값으로 모두 해 본다 */
function gathers(held: readonly ShardId[]): boolean {
  if (held.length > LAST && lastShard(held.slice(0, LAST)) !== held[LAST]) return false
  const picks = held.slice(0, LAST)
  let ways: number[][] = [[]]
  picks.forEach((id, n) => {
    const next = new Map<string, number[]>()
    for (const luck of ways) {
      const rise = (more: readonly number[]) => {
        let asked = 0
        const s = new Shards(() => (([...luck, ...more][asked++] ?? 0) + 0.5) / 12)
        const past: string[] = []
        for (const p of picks.slice(0, n)) {
          past.push(s.rise()!.join())
          s.take(p)
        }
        const before = asked
        return { set: s.rise()!, asks: asked - before, past }
      }
      const { asks } = rise([])
      for (let k = 0; k < 12 ** asks; k++) {
        const more = [k % 12, Math.floor(k / 12)].slice(0, asks)
        const { set, past } = rise(more)
        if (set.includes(id)) next.set([...past, set.join()].join('/'), [...luck, ...more])
      }
    }
    ways = [...next.values()]
  })
  return ways.length > 0
}

describe('책과 조각의 편', () => {
  it('책 열한 벌의 자리 · 짝 · 신이 조각의 셈과 같다', () => {
    expect(BOOKS).toHaveLength(11)
    for (const { held, seats, mate, god, why } of BOOKS) {
      const now = seatsOf(held)
      expect(seats, why).toEqual(now.map((s) => s.seat))
      expect(god, why).toBe(held.length === SEATS ? godOf(held) : null)
      expect(mate, why).toBe(mateFor(held))
    }
  })
  /** 오른쪽에 비치는 유물: 신이 되면 자리 3에 앉은 것, 아니면 처음 집은 유물의 짝 */
  const mateFor = (held: readonly ShardId[]) => {
    const [first] = held
    if (!first) return null
    if (held.length === SEATS && godOf(held)) return seatsOf(held).find((s) => s.seat === 3)!.id
    return mateOf(first as Exclude<ShardId, 'nike'>)
  }

  it('여덟 편의 책도 매 순간 그렇고, 꽂히는 조각의 토막과 칸도 맞다', () => {
    expect(GROWS).toHaveLength(8)
    let set = 0
    for (const c of GROWS) {
      for (const { t, view } of c.views) {
        const held = view.seats.map((s) => s.id)
        expect(view.seats, `${c.name} ${t}`).toEqual(seatsOf(held))
        expect(view.mate, `${c.name} ${t}`).toBe(mateFor(held))
        expect(view.god, `${c.name} ${t}`).toBe(held.length === SEATS ? godOf(held) : null)
        for (const s of view.spots) expect(s.part, `${c.name} ${t} ${s.id}`).toBe(held.filter((id) => id === s.id).length)
        if (view.big) expect([view.big.shard, view.big.part], c.name).toEqual([lastShard(held), held.filter((id) => id === lastShard(held)).length])
      }
      for (const { t, events } of c.steps)
        for (const e of events) {
          if (e.type === 'shardTake' || e.type === 'shardSet') {
            set++
            const held = c.views.filter((v) => v.t < t).at(-1)!.view.seats.map((s) => s.id)
            const free = Array.from({ length: SEATS }, (_, i) => i).filter((i) => !seatsOf(held).some((s) => s.seat === i))
            expect(e.part, c.name).toBe(held.filter((id) => id === e.id).length)
            // 여섯째는 하나 남은 칸에 꽂히고, 신이 되면 그다음에 다시 앉는다
            expect(e.seat, c.name).toBe(held.length === LAST ? free[0] : seatsOf([...held, e.id]).at(-1)!.seat)
          }
          if (e.type === 'bookGod') {
            const held = e.seats.map((s) => s.id)
            expect(held.at(-1), c.name).toBe(lastShard(held.slice(0, LAST)))
            expect(e.seats, c.name).toEqual(seatsOf(held))
            expect(e.god, c.name).toBe(godOf(held))
          }
          if (e.type === 'bookPage') expect(e.lit, c.name).toBe(e.god === godOf(c.held))
        }
    }
    expect(set).toBe(10)
  })

  it('적힌 책은 「한도 열넷」 하나만 빼고 모두 정말 모을 수 있는 차례다', () => {
    const books = [
      ...PUNCHES.map((c) => [c.name, c.held] as const),
      ...BOOKS.map((b) => [b.why, b.held] as const),
      ...GROWS.flatMap((c) => c.views.map((v) => [`${c.name} ${v.t}`, v.view.seats.map((s) => s.id)] as const)),
    ]
    expect(books.filter(([, held]) => !gathers(held)).map(([name]) => name)).toEqual(['한도 열넷'])
  })
  it('때와 거리가 정해진 값과 한 걸음 안에서 맞다: 솟는 데, 밝아지기, 집기, 머물기, 끝의 쪽', () => {
    const TICK = 1 / 30 + 1e-6
    const seen = { rise: 0, near: 0, take: 0, sink: 0 }
    for (const c of GROWS) {
      const told = c.steps.flatMap(({ t, events }) => events.map((e) => ({ t, e })))
      for (const { t, e } of told) {
        // 셋이 솟을 때만 본다: 마지막 조각은 큰 몬스터가 쓰러진 데에 떨어진다
        if (e.type !== 'shardRise' || e.spots.length !== 3) continue
        seen.rise++
        const [hx, hy] = clipAt(c, t).hero
        for (const s of e.spots) {
          expect(Math.abs(Math.hypot(s.x - hx, s.y - hy) - RISE_RULE.far), `${c.name} ${s.id}`).toBeLessThan(0.5)
          // 걷던 쪽(+x)의 좌우 45도는 비운다. 다시 솟을 때는 방금 집은 유물이 그 앞에 선다
          if (!e.again) expect(Math.abs(Math.atan2(s.y - hy, s.x - hx)), `${c.name} ${s.id}`).toBeGreaterThan(RISE_RULE.free)
        }
      }
      for (const { t: set, e } of told) {
        if (e.type !== 'shardTake') continue
        /** 걸어가는 자리로 셈한, 그 안에 드는 첫 때 */
        const within = (r: number) => {
          for (let t = 0; t <= set; t += 0.001) if (Math.hypot(clipAt(c, t).hero[0] - e.x, clipAt(c, t).hero[1] - e.y) <= r) return t
          return Infinity
        }
        const bright = c.views.find((v) => v.view.spots.some((s) => s.id === e.id && s.near))!.t
        expect(Math.abs(bright - within(RISE_RULE.near)), `${c.name} 밝아지기`).toBeLessThanOrEqual(TICK)
        expect(Math.abs(set - within(RISE_RULE.take) - RISE_RULE.hold), `${c.name} 집기`).toBeLessThanOrEqual(TICK)
        const set2 = told.find((o) => o.e.type === 'shardSet')!.t
        expect(set2 - set, c.name).toBeCloseTo(FIST_GUESS.fly, 9)
        seen.near++
        seen.take++
      }
      const sink = told.find(({ e }) => e.type === 'shardSink' && e.left.length === 3)
      if (sink) {
        const up = c.views.filter((v) => v.view.phase === 'up' && v.t < sink.t).at(-1)!
        expect(up.view.t + sink.t - up.t, c.name).toBeCloseTo(RISE_RULE.wait, 9)
        seen.sink++
      }
      const pages = told.filter(({ e }) => e.type === 'bookPage')
      pages.slice(1).forEach((p, i) => expect(p.t - pages[i]!.t, c.name).toBeCloseTo(RISE_RULE.page, 9))
    }
    expect(seen).toEqual({ rise: 3, near: 5, take: 5, sink: 1 })
  })
  it('솟은 셋도 그때 책에서 나올 수 있는 셋이다', () => {
    for (const c of GROWS)
      for (const { view } of c.views) {
        if (view.spots.length !== 3) continue
        const held = view.seats.map((s) => s.id)
        for (const s of view.spots) expect(gathers([...held, s.id]), `${c.name} ${s.id}`).toBe(true)
      }
  })
})
