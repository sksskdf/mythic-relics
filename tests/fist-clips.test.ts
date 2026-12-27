import { describe, expect, it } from 'vitest'

import { FIST_GUESS, FIST_RULE } from '../src/data/fist'
import { broken, clipAt, moved, PUNCHES, where, type Clip, type Step } from '../src/dev/fist-clips'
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

describe('주먹의 편', () => {
  it('서른다섯 편이 모두 정해진 규칙에 맞고, 이름이 겹치지 않는다', () => {
    expect(PUNCHES).toHaveLength(35)
    expect(new Set(PUNCHES.map((c) => c.name)).size).toBe(35)
    for (const c of PUNCHES) expect(broken(c.steps), c.name).toEqual([])
  })

  it('닿는 데에 선 놈은 모두 맞고, 맞은 놈은 모두 닿는 데에 있다', () => {
    expect(PUNCHES.flatMap(missed)).toEqual([])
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
    expect(PUNCHES.flatMap(late)).toEqual([])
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

/**
 * 닿는 데에 선 놈인데 맞지 않은 놈과, 닿지 않는데 맞은 놈. broken 은 사건끼리만 견주어 앞의 것을 모른다: 몸의 자리는 편에만 있다.
 * 거리는 몸의 가운데로, 주먹만 몸의 반지름을 더해 잰다. 이미 쓰러졌거나 같은 유물에 맞은 놈은 뺀다. 벼락은 건너간 수만 본다
 */
function missed(clip: Clip): string[] {
  const bad: string[] = []
  const gone = new Set<number>()
  const once = new Set<string>()
  const reach = Math.max(...clip.steps.flatMap((s) => s.events.map((e) => (e.type === 'swing' ? e.r : 0))))
  const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
  for (const { t, events } of clip.steps)
    events.forEach((e, i) => {
      if (e.type === 'kill') return void gone.add(e.id)
      if (('ghost' in e && e.ghost) || !['swing', 'fistSides', 'fistBurst', 'fistGod'].includes(e.type)) return
      const alive = clip.foes.filter((f) => !gone.has(f.id)).map((f) => {
        const [x, y] = where(clip, f.id, t)
        return { id: f.id, r: f.r, x, y, d: Math.hypot(x, y), a: Math.atan2(y, x) }
      })
      type On = (typeof alive)[number]
      const compare = (what: string, hits: readonly number[], inside: (f: On) => boolean, key = `${what} ${i}`) => {
        const due = alive.filter((f) => inside(f) && !once.has(`${key} ${f.id}`)).map((f) => f.id)
        for (const id of hits) once.add(`${key} ${id}`)
        if ([...hits].sort().join() !== due.sort().join()) bad.push(`${clip.name} ${t.toFixed(2)}초 ${what}: 맞은 놈 ${hits.join()}, 닿는 놈 ${due.join()}`)
      }
      const near = (f: On, x: number, y: number, r: number) => Math.hypot(f.x - x, f.y - y) <= r
      if (e.type === 'swing') {
        // swing 에는 누가 맞았는지가 없다: 뒤따르는 slash 의 자리로 찾는다
        const hits: number[] = []
        for (const o of events.slice(i + 1)) {
          if (o.type === 'hit' && o.src === 'slash') hits.push(alive.find((f) => Math.hypot(f.x - o.x, f.y - f.r - o.y) < 1e-6)!.id)
          else if (o.type !== 'kill') break
        }
        compare('주먹', hits, (f) => f.d <= reach + f.r && turn(f.a, e.a) < FIST_RULE.sweep)
      } else if (e.type === 'fistSides') {
        const ids = e.hits.map((h) => h.id)
        const [from, to] = FIST_GUESS.sides
        const beside = (f: On) => f.d <= reach + f.r && turn(f.a, aim(clip)) >= from && turn(f.a, aim(clip)) <= to
        if (e.again) {
          if (alive.some(beside) || ids.length !== 1) bad.push(`${clip.name}: 양옆이 안 비었는데 앞을 한 번 더 쳤다`)
        } else compare('옆 주먹', ids, beside)
      } else if (e.type === 'fistGod') compare('신의 힘', e.hits.map((h) => h.id), (f) => near(f, e.x, e.y, e.r))
      else if (e.type === 'fistBurst') {
        const ids = e.hits.map((h) => h.id)
        if (e.relic === 'aegis') compare('고리', ids, (f) => near(f, e.x, e.y, e.r) && (!e.half || f.id === e.from || (f.x - e.x) * Math.cos(e.a) + (f.y - e.y) * Math.sin(e.a) >= 0), 'aegis')
        else if (e.relic === 'hermes') {
          const on = (f: On) => e.arcs.some((s) => f.d <= FIST_RULE.arc && turn(f.a, s.a) <= FIST_GUESS.arcHalf)
          const first = e.pieces === 1 ? alive.filter(on).sort((a, b) => a.d - b.d)[0]?.id : undefined
          compare('긴 호', ids, (f) => on(f) && (e.pieces > 1 || f.id === first), 'hermes')
        } else {
          const start = alive.some((f) => f.id === e.from) ? [e.from!] : []
          const can = alive.filter((f) => f.id !== e.from && !once.has(`mjolnir ${f.id}`) && f.d <= FIST_RULE.bolt && near(f, e.x, e.y, FIST_RULE.jump)).sort((a, b) => Math.hypot(b.x - e.x, b.y - e.y) - Math.hypot(a.x - e.x, a.y - e.y))
          const due = [...start, ...can.slice(0, FIST_RULE.jumps[e.pieces - 1]).map((f) => f.id)]
          compare('벼락', ids, (f) => due.includes(f.id), 'mjolnir')
        }
      }
    })
  return bad
}
/** 꽂은 차례(held)에서 나올 차례와 때에 어긋난 터짐. broken 은 책을 받지 않아 터짐끼리만 견준다 */
function late({ name, held, steps }: Clip): string[] {
  const chain = [...new Set(held)].filter((id) => id !== 'megingjord' && id !== 'nike')
  const told = (list: readonly { t: number; e: Pick<FistBurst, 'relic' | 'turn' | 'of' | 'pieces'> }[]) => list.map(({ t, e }) => `${name}: ${t.toFixed(3)}초 ${e.relic} ${e.pieces}조각 ${e.turn + 1}/${e.of}`)
  const due = told(chain.map((relic, i) => ({ t: REACHED + i * FIST_RULE.gap, e: { relic, turn: i, of: chain.length, pieces: held.filter((id) => id === relic).length as FistBurst['pieces'] } })))
  const got = told(bursts(steps).filter(({ e }) => !e.echo))
  // 되부른 것은 첫 유물과 같은 때다
  const echo = bursts(steps).filter(({ t, e }) => e.echo && (e.relic !== chain[0] || Math.abs(t - REACHED) > 1e-9)).map(({ t }) => `${name}: 되부른 것이 ${t.toFixed(3)}초`)
  return [...got.filter((g, i) => g !== due[i]), ...due.slice(got.length), ...echo]
}
const aim = (clip: Clip) => clip.steps[0]!.events.flatMap((e) => (e.type === 'swing' ? [e.a] : []))[0]!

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
    expect(missed(clip)).toEqual([expect.stringContaining('고리')])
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
    expect(late(clip)).toHaveLength(2)
  })
  it('때 하나를 0.1초 옮기면 잡는다', () => {
    for (const [n, by] of [[0, 0.1], [1, 0.1], [2, 0.1], [2, -0.1]] as const) expect(spoil('묠아신', (_, burst) => (burst(n).step.t += by)).length, `${n} ${by}`).toBeGreaterThan(0)
    // 유물이 하나뿐이면 견줄 터짐이 없어 broken 은 모른다
    const clip = structuredClone(named('묠 1')) as Clip
    clip.steps[1]!.t += 0.1
    expect(broken(clip.steps)).toEqual([])
    expect(late(clip)).toEqual(['묠 1: 0.180초 mjolnir 1조각 1/1'])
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
  it('솟은 셋도 그때 책에서 나올 수 있는 셋이다', () => {
    for (const c of GROWS)
      for (const { view } of c.views) {
        if (view.spots.length !== 3) continue
        const held = view.seats.map((s) => s.id)
        for (const s of view.spots) expect(gathers([...held, s.id]), `${c.name} ${s.id}`).toBe(true)
      }
  })
})
