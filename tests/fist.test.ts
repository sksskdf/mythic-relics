import { describe, expect, it } from 'vitest'

import { FIST_GUESS, FIST_RULE, power, strong } from '../src/data/fist'
import { HORDES } from '../src/data/horde'
import { AE, broken, HE, late, ME, missed, MJ, moved, NI, picked, PUNCHES, small, where, type Body, type Clip, type Cue, type Played, type Step } from '../src/dev/fist-clips'
import type { FistBurst, GrowRules, Spot } from '../src/game/fist-cue'
import { Horde } from '../src/game/horde'
import { MAP_H, regionX0, REGION_W } from '../src/game/map'
import { Rush } from '../src/game/rush'
import type { Foe, Rules, Run, RunEvent } from '../src/game/run'
import { godOf, Shards, type ShardId } from '../src/game/shards'
import { LAIR_STOP } from '../src/look3d/guide'
import { METER, viewOf } from '../src/look3d/land'
import { Night, REGION } from '../src/look3d/start'
import { body, ground, halfOf, RULES, WALKS, type WalkName } from './fist-run'
import { seeded } from './sage-run'

/**
 * 책의 유물이 주먹에서 터진다 (src/game/fist.ts, #363 · #371). 정해진 장면(dev/fist-clips.ts)과 견주고, 거기 있는 자 넷으로 본다.
 * 여기서는 유물의 세기를 재지 않는다: 주먹 수도 걸린 때도 잃은 체력도 적지 않는다
 */

const DT = 1 / 60
type Way = { x: number; y: number }
const gap = (a: Way, b: Way) => Math.hypot(a.x - b.x, a.y - b.y)
const isBurst = (e: Cue | RunEvent): e is FistBurst => e.type === 'fistBurst'

// ===== 판 =====

/** 빈 땅의 가운데에 선 판. 규칙이 스스로 보내는 것도 성소도 치명타도 없다. off 면 조각의 규칙을 안 켠다 */
function empty(book: readonly ShardId[], shards: GrowRules['shards'] = {}, off = false) {
  const run = body(1, '컴퓨터', {}, { ...RULES, plain: true, ...(off ? {} : { shards }) }, ground())
  run.first = true
  Object.assign(run.hero, { x: regionX0(REGION) + REGION_W / 2, y: MAP_H / 2 })
  if (run.fist) run.fist.book = book
  return run
}

/** 걸음마다 자가 읽을 것을 적는다. 자리는 그 걸음의 사건이 나기 앞의 것이고, 모두 그때의 주인공에게서 잰다 */
class Tape {
  readonly steps: Step[] = []
  readonly foes = new Map<number, Pick<Body, 'id' | 'kind' | 'r'>>()
  /** 걸음마다 놈들이 있던 자리 */
  private readonly spots: Map<number, Spot>[] = []
  /** 맞아 쓰러진 몸 */
  private readonly bodies = new Map<number, Foe>()
  /** 이 걸음의 사건이 다 난 때의 주인공: 몬스터가 움직이면 또 밀려난다 */
  private hero: Way = { x: 0, y: 0 }
  /** 그때 부를 것 (몬스터가 움직이기 앞) */
  settled = () => {}

  constructor(
    readonly run: Run,
    readonly dt = DT,
  ) {
    const blows = run.blows!
    const steer = blows.steer.bind(blows)
    blows.steer = (dt) => {
      this.hero = { x: run.hero.x, y: run.hero.y }
      this.settled()
      steer(dt)
    }
  }
  /** between 은 규칙이 한 걸음을 간 바로 뒤, 사건을 거두기 앞에 부른다 */
  step(between = () => {}) {
    const { run } = this
    const was = new Map<number, Way>([...this.bodies].map(([id, f]) => [id, { x: f.x, y: f.y }]))
    const had = run.foes
    for (const f of had) {
      was.set(f.id, { x: f.x, y: f.y })
      this.foes.set(f.id, { id: f.id, kind: f.kind, r: f.r })
    }
    run.step(this.dt)
    between()
    const events = run.events.splice(0)
    for (const e of events) if (e.type === 'kill') for (const f of had) if (f.id === e.id) this.bodies.set(e.id, f)
    const { x, y } = this.hero
    this.spots.push(new Map([...was].map(([id, p]) => [id, [p.x - x, p.y - y] as const])))
    const cues = events.filter((e): e is Cue & RunEvent => e.type === 'swing' || e.type === 'hit' || e.type === 'kill' || e.type.startsWith('fist'))
    if (cues.length) this.steps.push({ t: this.spots.length * this.dt, events: moved(cues, -x, -y) })
    return events
  }
  get played(): Played {
    const { steps, foes, spots, dt } = this
    return { held: this.run.fist!.book, steps, foes: [...foes.values()], at: (id, t) => spots[Math.ceil(t / dt - 1e-6) - 1]?.get(id) ?? null, long: spots.length * dt }
  }
  get bursts() {
    return this.steps.flatMap(({ t, events }) => events.filter(isBurst).map((e) => ({ t, e })))
  }
}
const wrongs = (play: Played) => [...broken(play.steps), ...missed(play), ...late(play), ...picked(play)]

interface Stage {
  foes: readonly Body[]
  /** 쓰러질 놈: 처음 맞으면 쓰러진다. 숫자를 주면 그 체력으로 세운다 */
  weak?: readonly number[] | ReadonlyMap<number, number>
  /** 첫 걸음의 끝에 부른다: 온 화면의 한 번이나 미리 나가는 주먹 */
  begin?: (run: Run) => void
  shots?: readonly Spot[]
  /** 걸음마다 이 자리에 도로 놓는다. 안 넣으면 처음 자리다 */
  at?: (id: number, t: number) => Spot
  seconds?: number
  dt?: number
  shards?: GrowRules['shards']
}
/** 놈들을 못 박아 세우고 친다. 밀려난 것은 쓰러진 몸까지 걸음마다 도로 놓고, 걷지도 벼르지도 않는다. 나는 몸과 누운 몸만 규칙이 옮긴 데에 둔다. 이름은 세운 쪽의 번호로 바꿔 적는다 */
function stand(book: readonly ShardId[], { foes, weak = [], shots = [], at, seconds = 0.36, dt = DT, shards, begin }: Stage) {
  const run = empty(book, shards)
  const h = run.hero
  const set = foes.map((b) => {
    const f = run.addFoe(b.kind, h.x + b.x, h.y + b.y, REGION, 0, 0)
    return Object.assign(f, { id: b.id, r: b.r, hp: Array.isArray(weak) ? (weak.includes(b.id) ? 1e-3 : 1e9) : ((weak as ReadonlyMap<number, number>).get(b.id) ?? 1e9) })
  })
  run.bullets = shots.map(([x, y]) => ({ x: h.x + x, y: h.y + y, vx: 0, vy: 0, life: 1e9, dmg: 1 }))
  const tape = new Tape(run, dt)
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    set.forEach((f, k) => {
      if (run.fist!.air.includes(f)) return
      const [x, y] = at?.(f.id, i * dt) ?? [foes[k]!.x, foes[k]!.y]
      Object.assign(f, { x: h.x + x, y: h.y + y, kx: 0, ky: 0, stone: 1e9 })
    })
    tape.step(i ? undefined : () => begin?.(run))
  }
  return tape
}
/** 유물마다 누구에게서 터졌나 */
const from = (tape: Tape) => tape.bursts.map(({ e }) => `${e.echo ? '되부른 ' : ''}${e.relic} ${e.from}`)
/** 주먹에는 안 맞는 등 뒤의 놈이 그 사건의 걸음에 바깥으로 밀린 힘 */
function pushed(book: readonly ShardId[], kind: Foe['kind'], of: (e: RunEvent) => boolean) {
  const run = empty(book)
  const h = run.hero
  const front = Object.assign(run.addFoe('brute', h.x + 30, h.y, REGION, 0, 0), { hp: 1e9 })
  const back = Object.assign(run.addFoe('brute', h.x - 28, h.y, REGION, 0, 0), { kind, hp: 1e9 })
  let most = 0
  const steer = run.blows!.steer.bind(run.blows)
  run.blows!.steer = (dt) => {
    if (run.events.some(of)) most = Math.max(most, -back.kx)
    steer(dt)
  }
  for (let i = 0; i < 6; i++) {
    for (const f of [front, back]) Object.assign(f, { stone: 1e9, kx: 0, ky: 0 })
    run.step(DT)
    run.events.length = 0
  }
  return most
}
/** 그 이름의 사건들 */
const every = <T extends Cue['type']>(tape: Tape, type: T) => tape.steps.flatMap(({ t, events }) => events.filter((e): e is Extract<Cue, { type: T }> => e.type === type).map((e) => ({ t, e })))

// ===== 정해진 장면 =====

/** 메긴교르드도 니케도 신의 힘도 안 드는 편 */
const PLAIN = PUNCHES.filter((c) => !c.held.includes(ME) && !c.held.includes(NI) && !c.name.startsWith('미리'))

describe('정해진 장면과 같다', () => {
  it('견줄 편은 열일곱이다', () => {
    expect(PLAIN.map((c) => c.name)).toEqual(['묠아', '아묠', '묠신', '신묠', '아신', '신아', '묠아신', '묠 1', '묠 2', '묠 3', '아 1', '아 2', '아 3', '신 1', '신 2', '신 3', '쓰러진 놈에게서'])
  })
  /** 그 편을 판에서 돌린다. 편의 때를 지나는 걸음에는 편의 그때 자리에 세운다 */
  const play = (clip: Clip) => {
    // 놈은 걸음의 끝에 때가 된다: 첫 주먹이 첫 걸음의 끝이다
    const when = (t: number) => clip.steps.find((s) => s.t > t - DT + 1e-9 && s.t <= t + 1e-9)?.t ?? t
    const weak = clip.steps.flatMap((s) => s.events.flatMap((e) => (e.type === 'kill' ? [e.id] : [])))
    return stand(clip.held, { foes: clip.foes, shots: clip.shots, weak, at: (id, t) => where(clip, id, when(t)) })
  }
  const told = (steps: readonly Step[]) =>
    steps.flatMap((s) => s.events.filter(isBurst)).map(({ hits, hops, arcs, wiped, ...e }) => ({
      ...e,
      hits: [...hits].sort((a, b) => a.id - b.id),
      hops: hops.map(({ id, from: [ax, ay], to: [bx, by] }) => ({ id, ax, ay, bx, by })),
      arcs,
      wiped: wiped.map(([x, y]) => ({ x, y })).sort((a, b) => a.x - b.x),
    }))
  /** 소수점 여섯째 자리까지 */
  const round = <T>(what: T): T => JSON.parse(JSON.stringify(what, (_, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 + 0 : v)))
  it.each(PLAIN)('$name: 터진 놈 · 맞은 놈 · 줄 · 고리 · 호 · 지워진 탄이 같고, 때는 한 걸음 안이고, 네 자가 빈 줄이다', (clip) => {
    const tape = play(clip)
    expect(round(told(tape.steps))).toEqual(round(told(clip.steps)))
    const start = tape.steps[0]!.t
    const times = clip.steps.filter((s) => s.events.some(isBurst)).map((s) => s.t)
    tape.steps.filter((s) => s.events.some(isBurst)).forEach((s, i) => {
      expect(s.t - start - times[i]!).toBeGreaterThan(-1e-9)
      expect(s.t - start - times[i]!).toBeLessThan(DT)
    })
    expect(wrongs(tape.played)).toEqual([])
    expect(tape.run.bullets).toHaveLength(clip.shots.length - clip.steps.flatMap((s) => s.events.filter(isBurst)).reduce((n, e) => n + e.wiped.length, 0))
  })
  it('뒤따르는 hit 의 세기는 그 주먹의 strong 배고, 치명타도 난수도 없다', () => {
    for (const clip of PLAIN) {
      const { steps } = play(clip)
      const hits = steps.flatMap((s) => s.events.filter((e) => e.type === 'hit'))
      const fist = hits.find((e) => e.src === 'slash')!.amt
      for (const { events } of steps)
        for (const [i, e] of events.entries())
          if (isBurst(e)) {
            const own = events.slice(i + 1).filter((o) => o.type === 'hit').slice(0, e.hits.length)
            expect(own).toHaveLength(e.hits.length)
            for (const hit of own) expect(hit.amt / fist, clip.name).toBeCloseTo(FIST_RULE.strong[e.relic][e.pieces - 1]!, 9)
          }
      expect(hits.some((e) => e.crit)).toBe(false)
    }
  })
})

describe('신의 힘을 보는 자', () => {
  /** 2는 신의 힘의 금에서 deep 만큼 안쪽에 있고, 등 뒤로 뻗은 호가 같은 걸음에 먼저 3 밀어낸다 */
  const god = (deep: number) => {
    const tape = stand([AE, HE, HE, HE, ME, NI], { foes: [small(1, 20, 0), small(2, 20 - FIST_RULE.god.r + deep, 0)] })
    const [only] = every(tape, 'fistGod')
    expect(tape.bursts.at(-1)!.e.hits.map((h) => h.id).sort()).toEqual([1, 2])
    return { tape, hits: only!.e.hits }
  }
  it('마지막 유물에 밀려 금 밖으로 나간 놈은 세지 않는다', () => {
    const { tape, hits } = god(2.5)
    expect(hits.map((h) => h.id)).toEqual([1])
    expect(wrongs(tape.played)).toEqual([])
  })
  it('밀려도 금 안인 놈이 빠졌거나 금 밖의 놈이 맞았으면 그대로 잡는다', () => {
    const { tape, hits } = god(3.5)
    expect(hits.map((h) => h.id)).toEqual([1, 2])
    expect(wrongs(tape.played)).toEqual([])
    const lost = hits.pop()!
    expect(missed(tape.played)).toEqual([expect.stringContaining('신의 힘: 닿는데 안 맞은 놈 2,')])
    hits.push(lost)
    const { played } = tape
    const out = (id: number, t: number) => { const p = played.at(id, t); return p && id === 2 ? ([-45, 0] as const) : p }
    expect(missed({ ...played, at: out })).toContainEqual(expect.stringMatching(/신의 힘: .*안 닿는데 맞은 놈 2$/))
  })
})

describe('나머지 장면 열여덟과 같다', () => {
  const REST = PUNCHES.filter((c) => !PLAIN.includes(c))
  const ghosts = REST.filter((c) => c.name.startsWith('미리'))
  const fists = REST.filter((c) => !ghosts.includes(c))
  /** 나는 놈의 자리를 이만큼 봐준다: 맞을 때마다 3 밀리고, 한 걸음에 2.56을 난다 */
  const FLOWN = 2.6
  /** 편에 적힌 맞음마다의 배수를 더해, 쓰러진다고 적힌 그 맞음에 쓰러질 체력을 낸다 */
  const lives = (clip: Clip) => {
    const [taken, lives] = [new Map<number, number>(), new Map<number, number>()]
    const run = empty(clip.held)
    const { dmg } = run.stats()
    const pieces = (id: ShardId) => clip.held.filter((h) => h === id).length as 1 | 2 | 3
    for (const { t, events } of clip.steps) {
      let by: Cue | undefined
      for (const e of events) {
        if (e.type === 'kill') lives.set(e.id, taken.get(e.id)! * dmg * (1 - 1e-9))
        else if (e.type !== 'hit') by = e
        else {
          const f = clip.foes.find((f) => gap({ x: e.x, y: e.y + f.r }, { x: where(clip, f.id, t)[0], y: where(clip, f.id, t)[1] }) < 1e-6)!
          const far = e.src === 'slash' && Math.hypot(e.x, e.y + f.r) > FIST_RULE.reach + f.r ? FIST_RULE.outer : 1
          const times = by!.type === 'fistBurst' ? strong(by.relic, by.pieces) : by!.type === 'fistGod' ? FIST_RULE.god.power : by!.type === 'fistSides' ? strong('nike', pieces('nike')) : 1
          taken.set(f.id, (taken.get(f.id) ?? 0) + times * far)
        }
      }
    }
    return lives
  }
  /** 사건을 차례대로 견준다. 나는 놈의 것과, 그 걸음에 먼저 맞아 밀린 놈의 것만 자리를 봐준다 */
  const compare = (tape: Tape, clip: Clip) => {
    const start = tape.steps[0]!.t
    const list = (steps: readonly Step[], from: number) => steps.flatMap(({ t, events }) => events.filter((e) => e.type.startsWith('fist')).map((e) => ({ t: t - from, e })))
    const [real, told] = [list(tape.steps, start), list(clip.steps, 0).filter(({ t }) => t < 0.36)]
    // 같은 걸음에 모이는 떨어짐과 부딪힘은 차례를 안 본다
    const order = (a: { e: Cue }, b: { e: Cue }) => (a.e.type === 'fistFall' && b.e.type === 'fistFall' ? a.e.id - b.e.id : 0)
    real.sort((a, b) => a.t - b.t || order(a, b))
    expect(real.map(({ e }) => e.type)).toEqual(told.map(({ e }) => e.type))
    const [flying, pushes, recent] = [new Set<number>(), new Map<number, number>(), new Map<number, number>()]
    let now = -1
    const give = (id: number | null) => (id === null ? 0 : (flying.has(id) ? FLOWN + 3 * (pushes.get(id) ?? 0) : 3 * (recent.get(id) ?? 0)) + 1e-6)
    const close = (what: string, a: Spot, b: Spot, id: number | null) => expect(Math.hypot(a[0] - b[0], a[1] - b[1]), `${what} ${id}`).toBeLessThanOrEqual(give(id) + 1e-6)
    real.forEach(({ t, e }, i) => {
      const { t: due, e: want } = told[i]!
      // 부딪히는 때는 날아온 놈의 자리를 봐주는 만큼 이른 것만 봐준다: 맞아서 3 앞으로 밀렸으면 그만큼 일찍 닿고, 늦을 까닭은 없다
      const early = e.type === 'fistFall' && e.by !== null ? (give(e.by) * FIST_RULE.toss.t) / FIST_RULE.toss.far : DT
      expect(due - t, `${e.type} 이 이르다`).toBeLessThan(early)
      expect(t - due, `${e.type} 이 늦다`).toBeLessThan(DT)
      if (due !== now) recent.clear()
      now = due
      // 앞을 한 번 더 친 것은 바로 앞의 주먹에 이미 밀렸다
      if (e.type === 'fistSides' && e.again) for (const h of e.hits) recent.set(h.id, 1)
      if ('hits' in e && 'hits' in want) {
        expect(e.hits.map((h) => h.id).sort()).toEqual(want.hits.map((h) => h.id).sort())
        for (const h of e.hits) {
          const o = want.hits.find((w) => w.id === h.id)!
          expect(h.dead, `${e.type} ${h.id}`).toBe(o.dead)
          close(`${e.type} 에 맞은`, [h.x, h.y], [o.x, o.y], h.id)
        }
      }
      if (e.type === 'fistBurst' && want.type === 'fistBurst') {
        const part = ({ relic, pieces, turn, of, from, echo, ghost, half, r }: FistBurst) => ({ relic, pieces, turn, of, from, echo, ghost, half, r })
        expect(part(e)).toEqual(part(want))
        close('터진 자리', [e.x, e.y], [want.x, want.y], e.from)
        expect(e.hops.map((h) => h.id)).toEqual(want.hops.map((h) => h.id))
        e.hops.forEach((h, k) => close('줄', h.to, want.hops[k]!.to, h.id))
        expect(e.arcs.map((a) => a.stop)).toEqual(want.arcs.map((a) => a.stop))
        if (!flying.has(e.from!)) {
          expect(Math.cos(e.a - want.a)).toBeCloseTo(1, 9)
          e.arcs.forEach((a, k) => expect([Math.cos(a.a - want.arcs[k]!.a), a.r]).toEqual([expect.closeTo(1, 9), expect.closeTo(want.arcs[k]!.r, 6)]))
        }
        expect(e.wiped).toEqual(want.wiped)
      }
      if (e.type === 'fistSides' && want.type === 'fistSides') {
        expect([e.pieces, e.again, e.r, e.ghost]).toEqual([want.pieces, want.again, want.r, want.ghost])
        expect([...e.sides].sort()).toEqual([...want.sides].sort().map((a) => expect.closeTo(a, 9)))
      }
      if (e.type === 'fistToss' && want.type === 'fistToss') {
        expect([e.id, e.dead, e.dx, e.dy]).toEqual([want.id, want.dead, expect.closeTo(want.dx, 9), expect.closeTo(want.dy, 9)])
        flying.add(e.id)
      }
      if (e.type === 'fistFall' && want.type === 'fistFall') {
        expect([e.id, e.by]).toEqual([want.id, want.by])
        close('떨어진 자리', [e.x, e.y], [want.x, want.y], e.id)
      }
      if (e.type === 'fistHeal' && want.type === 'fistHeal') expect([e.amt, e.x, e.y]).toEqual([want.amt, expect.closeTo(want.x, 6), expect.closeTo(want.y, 6)])
      if (e.type === 'fistGod' && want.type === 'fistGod') {
        expect([e.god, e.r, e.whole]).toEqual([want.god, want.r, want.whole])
        // 어느 편의 마지막 유물도 나는 놈에게서 터지지 않는다: 가운데는 봐주지 않는다
        expect([e.x, e.y]).toEqual([expect.closeTo(want.x, 6), expect.closeTo(want.y, 6)])
      }
      if (e.type === 'fistPeek') expect({ ...e, a: 0 }).toEqual({ ...want, a: 0 })
      if ('hits' in e) for (const h of e.hits) for (const m of [recent, pushes]) if (m === recent || flying.has(h.id)) m.set(h.id, (m.get(h.id) ?? 0) + 1)
    })
  }
  const when = (clip: Clip) => (t: number) => clip.steps.find((s) => s.t > t - DT + 1e-9 && s.t <= t + 1e-9)?.t ?? t
  it('견줄 편은 열셋에 미리 다섯이다', () => {
    expect([fists.length, ghosts.length]).toEqual([13, 5])
  })
  it.each(fists)('$name: 사건이 차례대로 같고, 네 자가 빈 줄이다', (clip) => {
    const tape = stand(clip.held, { foes: clip.foes, weak: lives(clip), at: (id, t) => where({ ...clip, moves: clip.moves.filter((m) => m.over !== FIST_RULE.toss.t) }, id, when(clip)(t)) })
    compare(tape, clip)
    expect(wrongs(tape.played)).toEqual([])
  })
  it.each(ghosts)('$name: 유물의 차례와 터진 놈과 양옆의 날이 같고, 네 자가 빈 줄이고, 아무도 안 다친다', (clip) => {
    const tape = stand(clip.held.slice(0, -1), { foes: clip.foes, begin: (run) => run.fist!.peek(clip.held.at(-1)!, run.foes.find((f) => f.id === 1)!) })
    compare(tape, clip)
    expect(wrongs({ ...tape.played, held: clip.held })).toEqual([])
    expect(tape.steps.flatMap((s) => s.events).filter((e) => e.type === 'hit' || e.type === 'swing')).toEqual([])
  })
  it('니 2: 옆 주먹에 쓰러뜨리면 체력의 2%가 찬다. 몇이 쓰러져도 한 번이고, 첫 조각은 안 찬다', () => {
    const gain = (book: readonly ShardId[]) => {
      const run = empty(book)
      const h = run.hero
      h.hp = h.max / 2
      for (const [x, y] of [[30, 0], [4, 40], [2, -38], [-4, -42]] as const) Object.assign(run.addFoe('grunt', h.x + x, h.y + y, REGION, 0, 0), { hp: x === 30 ? 1e9 : 1e-3, stone: 1e9 })
      run.step(DT)
      return [run.events.filter((e) => e.type === 'kill').length, h.hp / h.max]
    }
    expect(gain([NI])).toEqual([3, 0.5])
    expect(gain([NI, NI])).toEqual([3, expect.closeTo(0.52, 9)])
  })
})

// ===== 편이 못 가르는 것 =====

describe('편에 없거나 편이 못 가르는 것', () => {
  it('벼락이 옮겨 갈 가장 먼 놈은 나에게서가 아니라 벼락이 떨어진 놈에게서 잰다', () => {
    // 2는 나에게서 80으로 가장 멀고 1에게서는 50이다. 3은 나에게서 30이고 1에게서는 60이다
    const tape = stand([MJ, MJ], { foes: [small(1, 30, 0), small(2, 80, 0), small(3, -30, 0)] })
    expect(tape.bursts[0]!.e.hits.map((h) => h.id)).toEqual([1, 3])
    expect(wrongs(tape.played)).toEqual([])
  })
  it('붐비는 것은 산 놈만 세고, 자기도 산 놈이면 센다', () => {
    // 주먹에 1과 3이 맞고 3은 쓰러진다. 산 놈은 1의 둘레에 저 하나, 2의 둘레에 저와 4. 쓰러진 3까지 세면 둘 둘로 같아 가까운 1이 된다
    const dead = stand([AE, MJ], { foes: [small(1, 30, 0), small(2, 4, -50), small(3, 38, 4), small(4, 4, -70)], weak: [3] })
    expect(from(dead)).toEqual(['aegis null', 'mjolnir 2'])
    expect(wrongs(dead.played)).toEqual([])
    // 고리에 1과 2가 맞고 1은 쓰러진다. 1의 둘레에는 산 5 하나, 산 2의 둘레에는 저 하나다. 저를 안 세면 1이 이기고, 세면 같아서 더 가까운 2다
    const self = stand([AE, AE, MJ], { foes: [small(3, 30, 0), small(1, -52, 0), small(5, -80, 0), small(2, 0, 50)], weak: [3, 1] })
    expect(self.bursts[0]!.e.hits.map((h) => [h.id, h.dead])).toEqual([[1, true], [2, false]])
    expect(from(self)).toEqual(['aegis null', 'mjolnir 2'])
    expect(wrongs(self.played)).toEqual([])
    // 같은 걸음에 막 쓰러진 놈도 안 센다: 사이를 0으로 하면 고리에 1의 곁의 둘이 쓰러진 바로 그 걸음에 벼락이 고른다
    const now = stand([AE, AE, MJ], { foes: [small(5, 30, 0), small(1, -50, 0), small(3, -52, 10), small(6, -48, -10), small(2, 0, 45), small(4, 0, 75)], weak: [3, 6], shards: { gap: 0 } })
    expect(now.bursts[0]!.e.hits.filter((h) => h.dead).map((h) => h.id)).toEqual([3, 6])
    expect(from(now)).toEqual(['aegis null', 'mjolnir 2'])
  })
  it('벼락이 건너간 놈이 가장 붐비면 거기서 다음 유물이 터진다', () => {
    const tape = stand([MJ, MJ, AE], { foes: [small(1, 30, 0), small(2, -20, 40), small(3, -24, 50), small(4, -30, 44)] })
    const [bolt, ring] = tape.bursts
    expect(bolt!.e.hits).toHaveLength(2)
    expect(ring!.e.from).toBe(bolt!.e.hits[1]!.id)
    expect(wrongs(tape.played)).toEqual([])
  })
  it('등 뒤의 호에 맞은 놈이 가장 붐비면 거기서 다음 유물이 터진다', () => {
    const tape = stand([HE, HE, HE, MJ], { foes: [small(1, 30, 0), small(2, -50, 0), small(3, -50, 30), small(4, -50, -30)] })
    expect(tape.bursts[0]!.e.hits.map((h) => h.id)).toEqual([1, 2])
    expect(from(tape)).toEqual(['hermes 1', 'mjolnir 2'])
    expect(wrongs(tape.played)).toEqual([])
  })
  it('97 밖에만 놈이 있으면 그 유물은 안 터지고, 그다음 유물은 제때에 그 앞에 터진 유물을 본다', () => {
    // 벼락에 맞은 놈이 고리의 때에는 120에, 호의 때에는 50에 있다
    const tape = stand([MJ, AE, HE], { foes: [small(1, 38, 0)], at: (_, t) => (t < 0.1 ? [38, 0] : t < 0.25 ? [120, 0] : [50, 0]) })
    expect(from(tape)).toEqual(['mjolnir 1', 'hermes 1'])
    expect(tape.bursts[1]!.t - tape.steps[0]!.t).toBeCloseTo(20 * DT, 9)
    expect(wrongs(tape.played)).toEqual([])
  })
  it('건너뛴 유물 뒤에도 주먹이 맞힌 놈으로 돌아가지 않는다. 첫 유물도 97 밖의 놈에게서는 안 터진다', () => {
    // 벼락은 1만 맞혔다. 호의 때에는 주먹에만 맞은 2가 1보다 가깝다
    const skip = stand([MJ, AE, HE], { foes: [small(1, 30, 0), small(2, 20, 32)], at: (id, t) => (id === 2 ? [20, 32] : t < 0.1 ? [30, 0] : t < 0.25 ? [120, 0] : [50, 0]) })
    expect(from(skip)).toEqual(['mjolnir 1', 'hermes 1'])
    const first = stand([MJ], { foes: [small(1, 38, 0)], at: (_, t) => (t < 0.05 ? [38, 0] : [120, 0]) })
    expect(every(first, 'swing')).toHaveLength(1)
    expect(from(first)).toEqual([])
  })
  it('붐빔도 거리도 같으면 먼저 난 놈이다', () => {
    const tape = stand([AE, AE, MJ], { foes: [small(2, 30, -10), small(1, 30, 10)] })
    expect(from(tape)).toEqual(['aegis null', 'mjolnir 1'])
  })
  it('놈 둘레의 셋째 고리는 그 고리 안의 탄만 지운다. 나에게 가까운 탄은 남는다', () => {
    const tape = stand([MJ, AE, AE, AE], { foes: [small(1, 38, 0)], at: (_, t) => (t < 0.1 ? [38, 0] : [55, 0]), shots: [[85, 0], [-20, 0]] })
    expect(tape.bursts[1]!.e.wiped.map(([x, y]) => [Math.round(x), Math.round(y)])).toEqual([[85, 0]])
    expect(tape.run.bullets).toHaveLength(1)
  })
  it('58 안에 맞은 놈이 없으면 가장 가까운 놈이고, 고리의 가운데는 58로 당긴다', () => {
    // 주먹에 맞은 놈이 고리의 때에는 70에 있다. 붐비기로는 80의 2가 낫다
    const tape = stand([MJ, MJ, AE], { foes: [small(1, 38, 0), small(2, 80, 20), small(3, 90, 24)], at: (id, t) => (id === 1 ? (t < 0.1 ? [38, 0] : [70, 0]) : id === 2 ? [80, 20] : [90, 24]) })
    const ring = tape.bursts[1]!.e
    expect([ring.from, Math.round(ring.x), Math.round(ring.y)]).toEqual([1, 58, 0])
    expect(wrongs(tape.played)).toEqual([])
  })
  it('잎은 맞지만 자리로는 고르지 않는다. 잎만 맞았으면 잎에게서 터진다', () => {
    const both = stand([MJ, MJ], { foes: [small(1, 25, 0, 'bat'), small(2, 38, 8)] })
    expect(from(both)).toEqual(['mjolnir 2'])
    expect(both.bursts[0]!.e.hits.map((h) => h.id)).toEqual([2, 1])
    const only = stand([MJ, AE], { foes: [small(1, 25, 0, 'bat'), small(2, 70, 40)] })
    expect(from(only)).toEqual(['mjolnir 1', 'aegis 1'])
    for (const tape of [both, only]) expect(wrongs(tape.played)).toEqual([])
  })
  it('다음 주먹이 먼저 나가도 앞 주먹의 유물이 제 번호로 제때, 그 주먹의 책과 피해로 터진다', () => {
    // 유물의 사이를 0.3초로 늘리면 셋째가 0.68초라, 둘째 주먹보다 늦다
    const run = empty([MJ, AE, HE], { gap: 0.3 })
    const f = run.addFoe('brute', run.hero.x + 30, run.hero.y, REGION, 0, 0)
    const [fists, bursts, hits]: [number[], [string, number, number][], number[]] = [[], [], []]
    for (let i = 1; i <= 90; i++) {
      Object.assign(f, { x: run.hero.x + 30, y: run.hero.y, kx: 0, ky: 0, hp: 1e9, stone: 1e9 })
      run.step(DT)
      for (const e of run.events.splice(0)) {
        if (e.type === 'swing') fists.push(i)
        if (e.type === 'fistBurst') bursts.push([`${e.relic} ${e.pieces}조각 ${e.turn + 1}/${e.of}`, e.punch, i - fists[e.punch - 1]!])
        if (e.type === 'hit' && (e.src === 'fistArc' || !hits.length)) hits.push(e.amt)
      }
      // 첫 주먹이 나간 바로 뒤에 책이 바뀌었다
      if (i === 1) run.fist!.book = [AE]
    }
    expect(fists[1]! - fists[0]!).toBeLessThan(41)
    expect(bursts.filter(([, n]) => n === 1)).toEqual([['mjolnir 1조각 1/3', 1, 5], ['aegis 1조각 2/3', 1, 23], ['hermes 1조각 3/3', 1, 41]])
    expect(bursts.findIndex(([, n]) => n === 2)).toBeLessThan(bursts.findIndex(([name]) => name.startsWith('hermes')))
    expect(bursts.filter(([, n]) => n === 2)).toEqual([['aegis 1조각 1/1', 2, 5]])
    // 첫 주먹과 그 주먹의 호. 책이 바뀌어 지금 주먹은 약해졌다
    expect(hits).toHaveLength(2)
    expect(hits[1]! / hits[0]!).toBeCloseTo(FIST_RULE.strong.hermes[0], 9)
  })
  it('빗나간 주먹도 번호를 센다: punch 는 swing 이 나온 차례다', () => {
    // 닿는 거리보다 먼 데서 휘두르기 시작하는 판이라 첫 주먹이 빗나간다
    const run = body(1, '컴퓨터', {}, { ...RULES, sure: false, plain: true, shards: {} }, ground())
    run.first = true
    Object.assign(run.hero, { x: regionX0(REGION) + REGION_W / 2, y: MAP_H / 2 })
    run.fist!.book = [MJ]
    const f = run.addFoe('brute', run.hero.x, run.hero.y, REGION, 0, 0)
    let swings = 0
    const at: number[][] = []
    for (let i = 0; i < 60; i++) {
      Object.assign(f, { x: run.hero.x + (swings ? 24 : 26 + f.r + 7), y: run.hero.y, kx: 0, ky: 0, hp: 1e9, stone: 1e9 })
      run.step(DT)
      for (const e of run.events.splice(0)) {
        if (e.type === 'swing') swings++
        if (e.type === 'fistBurst') at.push([e.punch, swings])
      }
    }
    expect(at[0]).toEqual([2, 2])
  })
  it('주먹이 치명타여도 유물은 치명타가 아니다', () => {
    const run = body(1, '컴퓨터', {}, { ...RULES, shards: {} }, ground())
    run.first = true
    Object.assign(run.hero, { x: regionX0(REGION) + REGION_W / 2, y: MAP_H / 2 })
    run.fist!.book = [MJ, AE, HE]
    run.stats = ((stats) => () => ({ ...stats(), crit: 1 }))(run.stats.bind(run))
    run.addFoe('brute', run.hero.x + 24, run.hero.y, REGION, 0, 0).hp = 1e9
    const crits = new Map<string, boolean>()
    for (let i = 0; i < 24; i++) run.step(DT)
    for (const e of run.events) if (e.type === 'hit') crits.set(e.src, e.crit)
    expect([...crits]).toEqual([['slash', true], ['fistBolt', false], ['fistRing', false], ['fistArc', false]])
  })
  it('셋째 조각의 고리 안에 든 탄은 그 걸음부터 아무도 다치게 하지 않는다. 둘째까지는 그대로 맞는다', () => {
    const hurt = (book: readonly ShardId[]) => {
      const run = empty(book)
      const f = run.addFoe('brute', run.hero.x + 30, run.hero.y, REGION, 0, 0)
      let hurts = 0
      for (let i = 1; i <= 20; i++) {
        Object.assign(f, { x: run.hero.x + 30, y: run.hero.y, kx: 0, ky: 0, hp: 1e9, stone: 1e9 })
        // 고리가 터지는 여섯째 걸음에 닿는 탄이다
        if (i === 6) run.bullets.push({ x: run.hero.x - 9, y: run.hero.y - 4, vx: 120, vy: 0, life: 9, dmg: 10 })
        run.step(DT)
        hurts += run.events.splice(0).filter((e) => e.type === 'hurt').length
      }
      return hurts
    }
    expect([hurt([AE, AE]), hurt([AE, AE, AE])]).toEqual([1, 0])
  })
  it('고리는 맞은 놈을 나에게서 바깥으로 민다', () => {
    const far = (book: readonly ShardId[]) => {
      const run = empty(book)
      // 등 뒤에 있어 주먹에는 안 맞는다
      const back = run.addFoe('grunt', run.hero.x - 40, run.hero.y, REGION, 0, 0)
      const front = run.addFoe('grunt', run.hero.x + 30, run.hero.y, REGION, 0, 0)
      for (let i = 0; i < 20; i++) {
        for (const f of [back, front]) Object.assign(f, { hp: 1e9, speed: 0 })
        run.step(DT)
      }
      return gap(back, run.hero)
    }
    expect(far([])).toBeCloseTo(40, 6)
    expect(far([AE, AE])).toBeGreaterThan(50)
    // 덩치와 정예는 안 밀린다
    expect((['grunt', 'boss', 'brute', 'elite'] as const).map((kind) => pushed([AE, AE], kind, isBurst))).toEqual([expect.closeTo(FIST_GUESS.push.foe, 6), expect.closeTo(FIST_GUESS.push.boss, 6), 0, 0])
    expect(FIST_GUESS.push).toEqual({ foe: 8.4, boss: 1.8 })
  })
})

// ===== 니케 · 메긴교르드 · 신의 힘에서 편에 없는 것 =====

describe('니케의 셋째가 되부르는 자리', () => {
  const loose = (tape: Tape) => wrongs({ ...tape.played, loose: true })
  it('옆 주먹에 맞은 놈이 온 고리에 다 맞았으면 가장 가까운 놈에게서 터져 바깥의 놈을 맞힌다', () => {
    const tape = stand([AE, AE, NI, NI, NI], { foes: [small(1, 30, 0), small(2, -2, -36), small(3, 4, 41), small(8, -4, -70)] })
    expect(from(tape)).toEqual(['aegis null', '되부른 aegis 2'])
    expect(tape.bursts.map(({ e }) => e.hits.map((h) => h.id))).toEqual([[1, 2, 3], [8]])
    expect(loose(tape)).toEqual([])
  })
  it('하나라도 안 맞았으면 더 멀어도 그놈에게서 터진다', () => {
    const tape = stand([AE, NI, NI, NI], { foes: [small(1, 30, 0), small(2, 6, -36), small(4, -12, 40)] })
    expect(from(tape)).toEqual(['aegis null', '되부른 aegis 4'])
    expect(loose(tape)).toEqual([])
  })
  it('잎부터 뺀다: 안 맞은 잎이 있어도 이미 맞은 놈에게서 터진다. 잎뿐이면 잎이다', () => {
    const foes = (kind: 'grunt' | 'bat') => [small(1, 30, 0), small(2, 6, -36, kind), small(4, -12, 40, 'bat')]
    const [both, only] = [stand([AE, NI, NI, NI], { foes: foes('grunt') }), stand([AE, NI, NI, NI], { foes: foes('bat') })]
    expect([from(both)[1], from(only)[1]]).toEqual(['되부른 aegis 2', '되부른 aegis 4'])
    for (const tape of [both, only]) expect(loose(tape)).toEqual([])
  })
  it('되부른 유물에만 닿은 놈이 가장 붐비면 다음 유물이 거기서 터진다', () => {
    const tape = stand([MJ, AE, NI, NI, NI], { foes: [small(1, 30, 0), small(2, -2, -36), small(6, 10, -56), small(7, -14, -58)] })
    expect(from(tape)).toEqual(['mjolnir 1', '되부른 mjolnir 2', 'aegis 2'])
    expect(loose(tape)).toEqual([])
  })
  it('양옆이 비어 앞을 한 번 더 친 주먹은 되부르지 않는다', () => {
    const tape = stand([AE, NI, NI, NI], { foes: [small(1, 30, 0)] })
    expect(every(tape, 'fistSides').map(({ e }) => [e.again, e.sides, e.hits.map((h) => h.id)])).toEqual([[true, [], [1]]])
    expect(from(tape)).toEqual(['aegis null'])
    expect(loose(tape)).toEqual([])
  })
  it('앞에 둘이면 가까운 놈을 한 번 더 친다', () => {
    const tape = stand([NI], { foes: [small(1, 36, 9), small(2, 30, 0)] })
    expect(every(tape, 'fistSides').map(({ e }) => [e.again, e.hits.map((h) => h.id)])).toEqual([[true, [2]]])
  })
  it('양옆이 비고 앞의 놈이 다 쓰러졌으면 양옆의 날만 낸다', () => {
    const tape = stand([AE, NI], { foes: [small(1, 30, 0)], weak: [1] })
    expect(every(tape, 'fistSides').map(({ e }) => [e.again, e.sides.length, e.hits])).toEqual([[false, 2, []]])
    expect(wrongs(tape.played)).toEqual([])
  })
  it('옆 주먹은 등 뒤를 안 치고, 맞은 놈을 주먹처럼 민다. 치명타는 없다', () => {
    const run = empty([NI])
    const h = run.hero
    run.stats = ((stats) => () => ({ ...stats(), crit: 1 }))(run.stats.bind(run))
    const [front, side, behind] = ([[30, 0], [0, 30], [-30, 8]] as const).map(([x, y]) => Object.assign(run.addFoe('grunt', h.x + x, h.y + y, REGION, 0, 0), { hp: 1e9, stone: 1e9 }))
    const push: number[] = []
    const steer = run.blows!.steer.bind(run.blows)
    run.blows!.steer = (dt) => {
      push.push(...[front!, side!, behind!].map((f) => Math.hypot(f.kx, f.ky)))
      steer(dt)
    }
    run.step(DT)
    expect(push).toEqual([expect.closeTo(5, 9), expect.closeTo(5, 9), 0])
    expect(run.events.filter((e) => e.type === 'hit').map((e) => e.crit)).toEqual([true, false])
  })
})

describe('나는 몸과 누운 몸 (메긴교르드)', () => {
  /** 놈 하나를 세우고 끝까지 둔다. 못 박지 않는다 */
  const free = (book: readonly ShardId[], kind: 'grunt' | 'runner' | 'shooter' | 'brute' | 'elite' | 'bat', { x = 36, wall = Infinity, slow = 1, seconds = 2 } = {}) => {
    const run = empty(book)
    const h = run.hero
    run.slow = slow
    run.blocked = (at) => at > h.x + wall
    const f = run.addFoe(kind, h.x + x, h.y, REGION, 0, 0)
    Object.assign(f, { hp: 1e9, max: 1e9, aggro: true })
    const tape = new Tape(run)
    const path: { x: number; air: Foe['air']; blow: boolean; dash: boolean }[] = []
    for (let i = 0; i < seconds / DT; i++) {
      h.hp = h.max
      tape.step()
      path.push({ x: f.x - h.x, air: f.air && { ...f.air }, blow: !!f.blow, dash: f.dashT > 0 || f.wind > 0 })
    }
    return { tape, path, run, f }
  }
  it('0.25초에 38.4를 고르게 날고, 0.4초 누웠다가 제 걸음을 걷는다. 그동안 걷지도 벼르지도 않고, 되돌아 끌려가지 않는다', () => {
    const { tape, path } = free([ME, ME], 'grunt', { seconds: 1 })
    const from = path.findIndex((p) => p.air)
    expect(from).toBe(5)
    const [flying, lying] = [path.filter((p) => p.air?.lie === null), path.filter((p) => p.air && p.air.lie !== null)]
    // 나는 걸음은 열다섯이고 마지막 것에 떨어진다
    expect([flying.length, lying.length]).toEqual([14, 24])
    for (let i = from + 1; i < from + 15; i++) expect(path[i]!.x - path[i - 1]!.x).toBeCloseTo(38.4 / 15, 6)
    expect(new Set(lying.map((p) => p.x.toFixed(6))).size).toBe(1)
    expect([...flying, ...lying].some((p) => p.blow || p.dash)).toBe(false)
    const up = path.slice(from + 14 + 24 + 1)
    expect(up.length).toBeGreaterThan(5)
    for (let i = 1; i < 5; i++) {
      const step = up[i - 1]!.x - up[i]!.x
      expect(step).toBeGreaterThan(0)
      expect(step).toBeLessThan(2)
    }
    expect(every(tape, 'fistFall').map(({ e }) => [e.id, e.by])).toEqual([[every(tape, 'fistToss')[0]!.e.id, null]])
  })
  it('작은 놈만 난다: 덩치 · 큰 덩치 · 잎은 안 난다', () => {
    const flown = (['grunt', 'runner', 'shooter', 'brute', 'elite', 'bat'] as const).map((kind) => every(free([ME, ME, ME], kind, { seconds: 0.2 }).tape, 'fistToss').length)
    expect(flown).toEqual([1, 1, 1, 0, 0, 0])
    const boss = empty([ME, ME])
    boss.foes.push(Object.assign(boss.addFoe('brute', boss.hero.x + 36, boss.hero.y, REGION, 0, 0), { kind: 'boss' as const, hp: 1e9, stone: 1e9 }))
    boss.foes.length = 1
    for (let i = 0; i < 10; i++) boss.step(DT)
    expect(boss.events.filter((e) => e.type === 'hit').length).toBeGreaterThan(0)
    expect(boss.fist!.air).toEqual([])
  })
  it('벽 앞에서 난 놈은 벽 앞에 멈춘다', () => {
    const { path } = free([ME, ME], 'grunt', { wall: 52, seconds: 0.36 })
    expect(path.at(-1)!.x).toBeGreaterThan(52 - 38.4 / 15)
    expect(Math.max(...path.map((p) => p.x))).toBeLessThanOrEqual(52)
  })
  it('누운 놈이 또 맞으면 다시 난다', () => {
    // 벽에 막혀 닿는 데에 눕는다. 다음 주먹에 다시 뜬다
    const { tape } = free([ME, ME], 'grunt', { wall: 52, seconds: 0.6 })
    expect(every(tape, 'fistToss')).toHaveLength(2)
    expect(every(tape, 'fistToss')[1]!.t).toBeGreaterThan(every(tape, 'fistFall')[0]!.t)
  })
  it('나는 중인 놈이 다음 주먹에 맞아도 겹쳐 날지 않는다. 늦춘 동안에는 1/4로 난다', () => {
    const { tape, path } = free([ME, ME], 'grunt', { wall: 52, slow: 0.25, seconds: 1 })
    expect(every(tape, 'swing').length).toBeGreaterThan(1)
    expect(every(tape, 'fistToss')).toHaveLength(1)
    const [a, b] = [path[5]!, path[6]!]
    expect(b.x - a.x).toBeCloseTo(38.4 / 15 / 4, 6)
  })
  it('일어날 때 쌓인 밀림이 비어 한꺼번에 미끄러지지 않는다', () => {
    const run = empty([ME, ME])
    const f = Object.assign(run.addFoe('grunt', run.hero.x + 36, run.hero.y, REGION, 0, 0), { hp: 1e9, speed: 0 })
    for (let i = 0; i < 30; i++) run.step(DT)
    expect(f.air?.lie).toBeGreaterThan(0)
    f.kx = 22
    const { x } = f
    while (f.air) run.step(DT)
    for (let i = 0; i < 3; i++) run.step(DT)
    expect(Math.abs(f.x - x)).toBeLessThan(4)
  })
  it('쓰러진 몸도 마저 날고 눕고, 주인공이 쓰러져도 공중에 멎지 않는다. 새 목숨에는 지워진다', () => {
    const run = empty([ME, ME])
    const f = Object.assign(run.addFoe('grunt', run.hero.x + 36, run.hero.y, REGION, 0, 0), { hp: 1e-3 })
    for (let i = 0; i < 7; i++) run.step(DT)
    expect(run.foes).toEqual([])
    expect(run.fist!.air.map((a) => [a.id, a.hp, a.air!.lie])).toEqual([[f.id, 0, null]])
    run.hero.hp = -1e6
    run.step(DT)
    expect(run.down).toBeGreaterThan(0)
    for (let i = 0; i < 20; i++) run.step(DT)
    expect(run.fist!.air[0]!.air!.lie).toBeGreaterThan(0)
    expect(run.events.filter((e) => e.type === 'fistFall')).toHaveLength(1)
    for (let i = 0; i < 60; i++) run.step(DT)
    expect(run.fist!.air).toEqual([])
    // 나는 도중에 새 목숨이 되면
    run.fist!['flights'].push({ f, knocks: false })
    run.fist!.reset()
    expect(run.fist!.air).toEqual([])
  })
  it('나는 몸과 누운 몸은 서로 밀어내는 셈에서 빠지고, 맞은 번쩍임은 준다', () => {
    const run = empty([])
    const [a, b] = [0, 2].map((x) => Object.assign(run.addFoe('grunt', run.hero.x + 200 + x, run.hero.y, REGION, 0, 0), { speed: 0, aggro: true }))
    a!.air = { dx: 1, dy: 0, t: 0.25, lie: 0 }
    a!.flash = 0.1
    const was = [a!.x, b!.x]
    run.step(DT)
    expect([a!.x, b!.x]).toEqual(was)
    expect(a!.flash).toBeCloseTo(0.1 - DT, 9)
    // 뒤에 선 것이 누웠어도 같다
    ;[a!.air, b!.air] = [undefined, a!.air]
    run.step(DT)
    expect([a!.x, b!.x]).toEqual(was)
  })
  it('벼르던 것과 내달리던 것이 끊기고, 바로 앞에 누워서도 벼르지 않는다. 걸어 들어온 주인공에게 밀리지도 않는다', () => {
    const run = empty([ME, ME])
    const h = run.hero
    run.blocked = (x) => x > h.x + 21
    const [f, o] = [20, 19].map((x, k) => Object.assign(run.addFoe(k ? 'runner' : 'grunt', h.x + x, h.y + k * 14, REGION, 0, 0), { hp: 1e9, max: 1e9, aggro: true, speed: 0 }))
    let [wound, lain] = [false, 0]
    for (let i = 0; i < 40; i++) {
      f!.cd = 0
      // 주먹은 처음 하나만: 또 맞으면 밀린다
      if (i) run['atk'] = 9
      if (i === 4) Object.assign(o!, { dashT: 0.5, vx: 0, vy: 0 })
      // 누운 놈을 밟고 선다
      if (f!.air && f!.air.lie !== null) Object.assign(h, { x: f!.x - 3, y: f!.y })
      run.move = { x: f!.air ? 0.01 : 0, y: 0 }
      const { x, y, air } = { ...f! }
      const lying = air && air.lie !== null
      run.step(DT)
      if (!air && f!.blow) wound = true
      if (!f!.air) continue
      expect([f!.blow, run.blows!.aimed(f!), o!.dashT, o!.wind]).toEqual([undefined, false, 0, 0])
      if (!lying) continue
      lain++
      expect([f!.x, f!.y]).toEqual([x, y])
    }
    // 볼 것이 있었다
    expect([wound, lain > 5]).toEqual([true, true])
    expect(run.events.filter((e) => e.type === 'blow')).toEqual([])
  })
  it('떼를 옮기는 손(뛰어오는 길 · 처진 것 · 막힌 땅)이 나는 몸을 옮기지 않고, 일어난 뒤 떠난 자리로 끌어오지 않는다', () => {
    const run = empty([])
    const h = run.hero
    const f = Object.assign(run.addFoe('grunt', h.x + 110, h.y, REGION, 0, 0), { aggro: true, kx: 0, ky: 0 })
    const moved = (act: () => void) => {
      const { x, y } = f
      act()
      return Math.hypot(f.x - x, f.y - y)
    }
    const air = { dx: 1, dy: 0, t: 0.1, lie: null }
    const rush = new Rush()
    const step = () => rush.step(run, [f], DT, () => ({ x: h.x, y: h.y }), () => true)
    expect(moved(step)).toBeGreaterThan(0.5)
    f.air = air
    expect(moved(step)).toBe(0)
    // 가는 길이 막혀 돌아오던 놈도
    f.air = undefined
    run.blocked = (x, y) => Math.abs(x - h.x - 60) < 6 && Math.abs(y - h.y) < 40
    step()
    f.air = air
    f.x += 30
    expect(moved(step)).toBe(0)
    f.air = undefined
    f.phase += 1
    expect(moved(step)).toBeLessThan(3)
    const horde = new Horde(run, HORDES.one, seeded(1))
    run.blows!.barred = () => true
    expect(moved(() => horde['fetch'](f, DT))).toBeGreaterThan(0.1)
    f.air = air
    expect(moved(() => horde['fetch'](f, DT))).toBe(0)
    f.x = h.x + 500
    horde['lags'].set(f, { far: 0, t: 99 })
    expect(moved(() => horde['chase'](f, DT, halfOf('컴퓨터')))).toBe(0)
    expect(horde['lags'].size).toBe(0)
  })
  it('진짜 새 목숨에서 나는 몸과 신의 힘의 때가 지워지고 책은 그대로다', () => {
    const book: ShardId[] = [MJ, MJ, MJ, ME, ME, ME]
    const run = empty(book)
    const gods = () => {
      const h = run.hero
      Object.assign(run.addFoe('grunt', h.x + 30, h.y, REGION, 0, 0), { hp: 1e9 })
      for (let i = 0; i < 8; i++) run.step(DT)
      return run.events.splice(0).filter((e) => e.type === 'fistGod').length
    }
    expect([gods(), run.fist!.air.length]).toEqual([1, 1])
    const { x, y } = run.hero
    run['newLife'](true)
    Object.assign(run.hero, { x, y })
    // 새 목숨이 묻는 첫 유물은 받지 않는다: 고르는 동안에는 판이 멈춘다
    run.pickQueue.length = 0
    run.picking = null
    run['atk'] = 0
    expect([run.fist!.air, run.fist!.book]).toEqual([[], book])
    expect(gods()).toBe(1)
  })
  it('넓어진 주먹의 바깥에 선 놈은 절반만 맞는다. 니케가 한 번 더 친 것도 그렇다', () => {
    const amts = (x: number) => {
      const run = empty([ME, NI])
      Object.assign(run.addFoe('brute', run.hero.x + x, run.hero.y, REGION, 0, 0), { hp: 1e9, stone: 1e9 })
      run.step(DT)
      return run.events.filter((e) => e.type === 'hit').map((e) => e.amt / run.stats().dmg)
    }
    expect(amts(30)).toEqual([1, 0.5])
    expect(amts(60)).toEqual([0.5, 0.25])
  })
})

describe('덩치 하나의 대수가 셈과 같다', () => {
  /** 다섯 조각까지 솟는 규칙으로 나올 수 있는 서로 다른 주먹: 이어 터지는 차례와 조각의 수 */
  const books = () => {
    const all = new Map<string, ShardId[]>()
    const rand = seeded(1)
    for (let i = 0; i < 100_000; i++) {
      const shards = new Shards(rand)
      for (let k = 0; k < 5; k++) {
        shards.take(shards.rise()![Math.floor(rand() * 3)]!)
        const { held } = shards
        const key = `${[...new Set(held)].filter((id) => id !== ME && id !== NI)} ${[...held].sort()}`
        if (!all.has(key)) all.set(key, [...held])
      }
    }
    return [...all.values()]
  }
  it('서로 다른 주먹 293가지에서 같다', { timeout: 120_000 }, () => {
    const list = books()
    expect(list).toHaveLength(293)
    const off = list.flatMap((book) => {
      const run = empty([])
      const f = run.addFoe('brute', run.hero.x + 24, run.hero.y, REGION, 0, 0)
      f.hp = run.stats().dmg * (15 - 1e-6)
      run.fist!.book = book
      let fists = 0
      for (let i = 0; i < 1000 && f.hp > 0; i++) {
        Object.assign(f, { x: run.hero.x + 24, y: run.hero.y, kx: 0, ky: 0, stone: 1e9 })
        run.step(DT)
        fists += run.events.splice(0).filter((e) => e.type === 'swing').length
      }
      const more = ([MJ, AE, HE, NI] as const).reduce((n, id) => n + (book.includes(id) ? strong(id, book.filter((b) => b === id).length as 1 | 2 | 3) : 0), 0)
      const due = Math.ceil(15 / (power(book) * (1 + more)) - 1e-9)
      return fists === due ? [] : [`${book.join('+')}: ${fists} 대, 셈은 ${due}`]
    })
    expect(off).toEqual([])
  })
})

describe('신의 힘', () => {
  const GODS = { thor: [MJ, MJ, MJ, AE, AE, ME], athena: [AE, AE, AE, MJ, MJ, NI], hermes: [HE, HE, HE, AE, AE, NI] } as const
  it.each(Object.entries(GODS))('%s: 2분 동안 5초에 많아야 한 번이고, 가운데가 33 안이고, 97 밖은 안 맞고, 세기와 반지름이 같다', { timeout: 60_000 }, (god, book) => {
    const { run, each } = roam(1, { ...RULES, plain: true, shards: {} })
    run.fist!.book = book
    const h = run.hero
    const times: number[] = []
    let [hero, fist] = [{ x: 0, y: 0 }, 0]
    const steer = run.blows!.steer.bind(run.blows)
    run.blows!.steer = (dt) => {
      hero = { x: h.x, y: h.y }
      steer(dt)
    }
    for (let i = 0; i < 120 * 60; i++) {
      h.hp = h.max
      each(() => run.step(DT))
      fist = run.stats().dmg
      run.events.splice(0).forEach((e, k, all) => {
        if (e.type !== 'fistGod') return
        times.push(run.t)
        expect([e.god, e.r, e.whole]).toEqual([god, 64, false])
        expect(gap(e, hero)).toBeLessThanOrEqual(33 + 1e-6)
        for (const hit of e.hits) expect(gap(hit, hero)).toBeLessThanOrEqual(97 + 1e-6)
        const next = all[k + 1]
        if (e.hits.length) expect(next?.type === 'hit' && next.src === 'fistGod' && next.amt / fist).toBeCloseTo(4, 9)
      })
    }
    expect(times.length).toBeGreaterThan(5)
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(5 - 1e-6)
  })
  it('마지막 차례의 유물이 안 터졌으면 5초를 쓰지 않고 다음 주먹으로 미룬다', () => {
    // 첫 주먹의 호의 때에만 97 밖에 있다
    const tape = stand([MJ, MJ, MJ, ME, HE, HE], { foes: [small(1, 38, 0, 'brute')], at: (_, t) => (t > 0.1 && t < 0.35 ? [130, 0] : [38, 0]), seconds: 0.8 })
    expect(from(tape)).toEqual(['mjolnir 1', 'mjolnir 1', 'hermes 1'])
    expect(every(tape, 'fistGod').map(({ e }) => e.punch)).toEqual([2])
    expect(wrongs({ ...tape.played, long: 0.79 })).toEqual([])
  })
  it('나에게서 바깥으로 22의 힘으로 민다. 수호자는 4고, 덩치와 정예는 안 밀린다', () => {
    expect(FIST_GUESS.godPush).toEqual({ foe: 22, boss: 4 })
    const god = (e: RunEvent) => e.type === 'fistGod'
    expect((['grunt', 'boss', 'brute', 'elite'] as const).map((kind) => pushed([MJ, MJ, MJ, ME, ME, ME], kind, god))).toEqual([expect.closeTo(22, 6), expect.closeTo(4, 6), 0, 0])
  })
})

// ===== 큰 놈이 밀리는 것 (#388) =====

describe('덩치와 정예가 밀리는 것', () => {
  /** 끝의 책은 여섯 칸이 차 신의 힘까지 나온다 */
  const HELD: readonly (readonly ShardId[])[] = [[ME], [AE], [NI], [ME, AE], [MJ, MJ, MJ, AE, NI, ME]]
  const cases = HELD.flatMap((book) => (['brute', 'elite'] as const).map((kind) => ({ name: `${book.join(' ')}, ${kind}`, book, kind })))
  /** 넓어지지 않은 주먹이 닿는 금 */
  const edge = (f: Foe) => FIST_RULE.reach + f.r + 1e-9
  interface Seen extends Way {
    kx: number
    ky: number
    /** 주먹과 유물이 다 지나가고 몬스터가 움직이기 바로 앞에 나에게서 얼마나 멀었나. 맞는 걸음에 옮겨지는 1과 3이 여기 있다 */
    struck: number
    /** 걸음이 끝났을 때. 서서 치는 판은 서 있던 자리에서 잰다: 맞아서 밀려난 것은 주인공이다 */
    far: number
    /** 주먹이 몇 배로 들어갔나, 니케가 한 번 더 친 것은 몇 배로 들어갔나 */
    fist: number[]
    again: number[]
  }
  /** 가만히 서서 (x, y)에서 제 걸음으로 오는 하나를 친다. 그놈은 벼르고 친다: 맞아서 밀려난 주인공은 걸음마다 제자리에 도로 세운다. off 면 조각의 규칙을 안 켠 판이다 */
  function duel(book: readonly ShardId[], kind: 'brute' | 'elite', [x, y]: Spot, seconds: number, { off = false, walk = false, dt = DT, slow = 1 } = {}) {
    const run = off ? empty([], undefined, true) : empty(book)
    run.slow = slow
    const h = run.hero
    const home = { x: h.x, y: h.y }
    const go = WALKS.봇()
    const f = Object.assign(run.addFoe(kind, h.x + x, h.y + y, REGION, 0, 0), { hp: 1e9, max: 1e9, aggro: true })
    const { dmg } = run.stats()
    let struck = 0
    const steer = run.blows!.steer.bind(run.blows)
    run.blows!.steer = (dt) => {
      struck = gap(f, h)
      steer(dt)
    }
    const path: Seen[] = []
    for (let i = 0; i < Math.round(seconds / dt); i++) {
      if (walk) run.move = go(run)
      else Object.assign(h, home)
      h.hp = h.max
      run.step(dt)
      const hits = run.events.splice(0).filter((e): e is Extract<RunEvent, { type: 'hit' }> => e.type === 'hit' && e.src === 'slash')
      path.push({ x: f.x - home.x, y: f.y - home.y, kx: f.kx, ky: f.ky, struck, far: gap(f, walk ? h : home), fist: hits.slice(0, 1).map((e) => e.amt / dmg), again: hits.slice(1).map((e) => e.amt / dmg) })
    }
    return { f, path, hero: { x: h.x - home.x, y: h.y - home.y } }
  }

  /** 1/60초 걸음의 보통 세상, 1/30초 걸음, 고르는 동안처럼 네 배 느린 세상 */
  const worlds = [{ how: '', world: {} }, { how: '1/30초 걸음, ', world: { dt: 1 / 30 } }, { how: '느린 세상, ', world: { slow: 0.25 } }]
  it.each(worlds.flatMap(({ how, world }) => cases.map((c) => ({ ...c, name: how + c.name, world }))))('$name: 가만히 서서 치면 한 번 금 안에 든 뒤로는 밖으로 안 나가고, 주먹이 모두 온몫이다. 밖에서 맞는 동안에는 한 걸음도 안 밀린다', ({ book, kind, world }) => {
    for (const from of [[30, 0], [70, 60], [-90, 20]] as const) {
      const { f, path } = duel(book, kind, from, 25, world)
      /** 그 걸음을 시작할 때의 거리 */
      const start = (i: number) => path[i - 1]?.far ?? Math.hypot(...from)
      const inside = path.findIndex((_, i) => start(i) <= edge(f))
      expect(inside).toBeGreaterThanOrEqual(0)
      const [before, after] = [path.slice(0, inside), path.slice(inside)]
      expect(Math.max(...after.flatMap((s) => [s.struck, s.far]))).toBeLessThanOrEqual(edge(f))
      const nike = strong('nike', 1)
      expect([new Set(after.flatMap((s) => s.fist)), new Set(after.flatMap((s) => s.again.map((n) => Math.round(n * 1e9) / 1e9)))]).toEqual([new Set([1]), new Set(book.includes(NI) ? [nike] : [])])
      expect(after.flatMap((s) => s.fist).length).toBeGreaterThan(20)
      // 볼 것이 있었다: 메긴교르드가 들었으면 금 밖에서부터 절반씩 맞는다
      expect(before.some((s) => s.fist.includes(FIST_RULE.outer))).toBe(book.includes(ME) && inside > 0)
      expect(before.filter((s, i) => s.kx || s.ky || s.struck > start(i) + 1e-9 || s.far > start(i) + 1e-9)).toEqual([])
    }
  })
  it.each(cases)('$name: 금 안에서는 빈 책과 똑같이 밀린다. 유물과 옆 주먹과 신의 힘에 맞아도 자리가 하나도 안 다르다', ({ book, kind }) => {
    const [bare, held] = [[], book].map((b) => duel(b, kind, [16, 9], 1.2).path.map(({ x, y, kx, ky }) => ({ x, y, kx, ky })))
    // 볼 것이 있었다: 두 번 넘게 맞았고, 주먹에는 지금처럼 밀렸다
    expect(duel(book, kind, [16, 9], 1.2).path.flatMap((s) => s.fist).length).toBeGreaterThan(1)
    expect(Math.hypot(bare![0]!.kx, bare![0]!.ky)).toBeGreaterThan(4)
    expect(held).toEqual(bare)
  })
  it.each(['brute', 'elite'] as const)('%s: 금은 맞는 그 걸음에 옮겨지는 것까지 합쳐서 건다. 이미 밖이면 그 자리 그대로다', (kind) => {
    const r = kind === 'brute' ? 7 : 10
    const [ux, uy] = [Math.cos(0.7), Math.sin(0.7)]
    /** 첫 주먹에 맞은 바로 뒤의 자리 */
    const hit = (book: readonly ShardId[], d: number) => duel(book, kind, [ux * d, uy * d], DT).path[0]!
    for (const book of [[MJ], [NI], [ME], [ME, NI]] as readonly (readonly ShardId[])[]) {
      const near = hit(book, 40 + r - 0.5)
      expect([near.struck, near.kx, near.ky]).toEqual([expect.closeTo(40 + r, 6), 0, 0])
      expect(near.struck).toBeLessThan(40 + r)
      if (!book.includes(ME)) continue
      const past = hit(book, 40 + r + 5)
      expect([past.struck, past.fist, past.kx, past.ky]).toEqual([40 + r + 5, [FIST_RULE.outer], 0, 0].map((v) => (typeof v === 'number' && v ? expect.closeTo(v, 9) : v)))
    }
    // 빈 책이면 지금 그대로 금 밖으로 나간다
    expect(hit([], 40 + r - 0.5).struck).toBeCloseTo(40 + r - 0.5 + (kind === 'brute' ? 3 : 1), 6)
  })
  it('모서리를 돌아 밀려 금까지의 길이 벽을 스치면, 맞기 앞의 자리다', () => {
    const run = empty([MJ])
    const h = run.hero
    const d = 47 - 1.5
    const at = { x: h.x + d * Math.SQRT1_2, y: h.y + d * Math.SQRT1_2 }
    const f = Object.assign(run.addFoe('brute', at.x, at.y, REGION, 0, 0), { hp: 1e9 })
    // 가로로는 다 가고, 세로로는 거기서만 트인 모서리다
    run.blocked = (x, y) => x < at.x + 2 && y > at.y + 0.1
    let struck: Way | null = null
    const steer = run.blows!.steer.bind(run.blows)
    run.blows!.steer = (dt) => {
      struck = { x: f.x, y: f.y }
      steer(dt)
    }
    run.step(DT)
    expect(struck).toEqual(at)
  })
  it('주인공이 걸어 멀어져 금 밖이 되면 밀리던 것이 멎을 뿐이다: 제 걸음보다 많이 끌려오지 않는다', () => {
    let hits = 0
    for (const kind of ['brute', 'elite'] as const) for (let d = 36; d < 50; d += 0.25) {
      const run = empty([MJ])
      const f = Object.assign(run.addFoe(kind, run.hero.x + d, run.hero.y, REGION, 0, 0), { hp: 1e9, aggro: true })
      run.step(DT)
      hits += run.events.filter((e) => e.type === 'hit').length
      run.move = { x: -1, y: 0 }
      let most = 0
      for (let i = 0; i < 40; i++) {
        const { x } = f
        run.step(DT)
        most = Math.max(most, x - f.x)
      }
      expect(most, `${kind} ${d}`).toBeLessThanOrEqual(f.speed * DT + 1e-9)
    }
    expect(hits).toBeGreaterThan(80)
  })
  it('주먹이 민 것만 붙든다: 쓰러진 주인공에게서 물러나는 큰 놈은 금을 넘어 제 갈 데로 간다', () => {
    const back = (off: boolean) => {
      const run = off ? empty([], undefined, true) : empty([MJ])
      const h = run.hero
      const set = (['brute', 'elite'] as const).map((kind, i) => Object.assign(run.addFoe(kind, h.x + (i ? 45 : -44), h.y, REGION, 0, 0), { hp: 1e9, aggro: true }))
      run.down = 1.5
      for (let i = 0; i < 80; i++) run.step(DT)
      return set.map((f) => gap(f, h))
    }
    expect(back(false)).toEqual(back(true))
    expect(Math.min(...back(false))).toBeGreaterThan(51)
  })
  it('빈 책이면 큰 놈이 있어도 조각을 안 켠 판과 하나도 안 다르다: 서서 쳐도, 걸으며 쳐도', () => {
    for (const kind of ['brute', 'elite'] as const) for (const walk of [false, true]) {
      const [on, off] = [false, true].map((off) => duel([], kind, [60, -20], 30, { off, walk }))
      expect([on!.path, on!.hero]).toEqual([off!.path, off!.hero])
      // 볼 것이 있었다: 주먹에 맞아 금 밖으로 나간 걸음이 있다
      expect(on!.path.some((s) => s.fist.length && s.struck > edge(on!.f)), `${kind} ${walk}`).toBe(true)
    }
  })
  /**
   * 작은 놈 아홉과 수호자 하나가 있는 판 12초의 자리를 엮은 지문. 책마다 하나다.
   * 값은 큰 놈의 규칙을 넣기 앞의 커밋(3462978)에서 적었다. 작은 놈이 밀리는 힘을 일부러 바꾼 것이면 새 값으로 고친다
   */
  const PRINTS = ['1508n7l', '1i4u7as', 's86776', 'nxpfnn', '1o367oe']
  it('작은 놈과 수호자의 자리는 큰 놈의 규칙을 넣기 앞과 하나도 안 다르다', () => {
    const prints = HELD.map((book) => {
      const run = empty(book)
      const h = run.hero
      for (let i = 0; i < 9; i++) Object.assign(run.addFoe((['grunt', 'runner', 'shooter'] as const)[i % 3]!, h.x + 70 * Math.cos(i * 0.7), h.y + 70 * Math.sin(i * 0.7), REGION, 0, 0), { hp: 1e9, aggro: true })
      Object.assign(run.addFoe('boss', h.x - 60, h.y + 30, REGION, 0, 0), { hp: 1e9, aggro: true })
      let [sum, hits] = [0x811c9dc5, 0]
      for (let i = 0; i < 720; i++) {
        // 여섯 초를 서 있다가 둥글게 걷는다
        run.move = i < 360 ? { x: 0, y: 0 } : { x: Math.cos(i / 40), y: Math.sin(i / 40) }
        h.hp = h.max
        run.step(DT)
        hits += run.events.splice(0).filter((e) => e.type === 'hit').length
        for (const f of [h, ...run.foes]) for (const v of [f.x, f.y]) sum = Math.imul(sum ^ Math.round(v * 1e6), 0x01000193) >>> 0
      }
      expect(hits).toBeGreaterThan(60)
      return sum.toString(36)
    })
    expect(prints).toEqual(PRINTS)
  })
})

describe('온 화면의 한 번 (whole)', () => {
  const HALF = { x: 200, y: 150 }
  const FAR = [small(1, 120, 30), small(2, -180, -140), small(3, 60, 100, 'brute'), small(4, 230, 0), small(5, 0, 170), small(6, -100, 0, 'bat')]
  it('닿는 놈이 없어도 바로 나가고, 0.08초에 화면 안의 놈 모두가 네 배를 한 번씩 맞는다. 화면 밖은 안 맞고, 아무도 안 밀린다', () => {
    const tape = stand([MJ, MJ, MJ, AE, AE, ME], { foes: FAR, begin: (run) => run.fist!.whole(HALF), seconds: 0.3 })
    const [swing] = every(tape, 'swing')
    const gods = every(tape, 'fistGod')
    // 가장 가까운 것은 잎 6이다
    expect(Math.cos(swing!.e.a)).toBeCloseTo(-1, 9)
    expect(gods).toHaveLength(1)
    expect(gods[0]!.t - swing!.t).toBeCloseTo(5 * DT, 9)
    expect({ ...gods[0]!.e, hits: gods[0]!.e.hits.map((h) => h.id).sort(), x: Math.abs(gods[0]!.e.x), y: Math.abs(gods[0]!.e.y) }).toEqual({ type: 'fistGod', punch: 1, god: 'thor', x: 0, y: 0, r: 0, whole: true, hits: [1, 2, 3, 6] })
    expect(every(tape, 'hit').map(({ e }) => [e.src, e.amt / tape.run.stats().dmg])).toEqual(Array(4).fill(['fistGod', expect.closeTo(4, 9)]))
    expect(tape.bursts).toEqual([])
    expect(wrongs(tape.played)).toEqual([])
    for (const f of tape.run.foes) expect(Math.hypot(f.kx, f.ky)).toBe(0)
  })
  it('유물이 하나뿐인 책에서 신의 힘이 한 번도 안 나왔어도 그 주먹에서는 온 화면의 것만 나오고, 치기만 하고 밀지 않는다', () => {
    const run = empty([AE, AE, AE, NI, NI, NI])
    const h = run.hero
    for (const [x, y] of [[30, 0], [4, 40], [90, 90]] as const) Object.assign(run.addFoe('brute', h.x + x, h.y + y, REGION, 0, 0), { hp: 1e9, stone: 1e9 })
    const far = run.foes[2]!
    let push = -1
    const steer = run.blows!.steer.bind(run.blows)
    run.blows!.steer = (dt) => {
      if (run.events.some((e) => e.type === 'fistGod')) push = Math.hypot(far.kx, far.ky)
      steer(dt)
    }
    run.fist!.whole(HALF)
    for (let i = 0; i < 6; i++) run.step(DT)
    expect(run.events.flatMap((e) => (e.type === 'fistGod' ? [[e.whole, e.hits.length]] : []))).toEqual([[true, 3]])
    expect(push).toBe(0)
  })
  it('덩치와 정예는 온 화면의 한 번에 맞아도 자리가 그대로다. 작은 놈은 맞은 만큼 옮겨진다', () => {
    const run = empty([AE, AE, AE, NI, NI, NI])
    const h = run.hero
    // 주먹은 안 닿고, 맞은 놈이 옮겨지는 80 안이다. 돌이라 제 걸음으로는 안 움직인다
    const set = (['brute', 'elite', 'grunt'] as const).map((kind, i) => Object.assign(run.addFoe(kind, h.x + [60, -62, 4][i]!, h.y + [8, 5, 64][i]!, REGION, 0, 0), { hp: 1e9, stone: 1e9 }))
    const was = set.map(({ x, y }) => ({ x, y }))
    run.fist!.whole(HALF)
    for (let i = 0; i < 6; i++) run.step(DT)
    expect(run.events.flatMap((e) => (e.type === 'hit' ? [e.src] : []))).toEqual(['fistGod', 'fistGod', 'fistGod'])
    expect(set.map((f, i) => gap(f, was[i]!))).toEqual([0, 0, expect.closeTo(3, 6)])
  })
  it('책이 찬 뒤의 첫 주먹 하나만이다. 주먹 사이를 안 기다리고, 그 뒤는 여느 주먹이다', () => {
    const run = empty([MJ, MJ, MJ, AE, AE, ME])
    const f = Object.assign(run.addFoe('brute', run.hero.x + 30, run.hero.y, REGION, 0, 0), { hp: 1e9 })
    const swings: number[] = []
    let wholes = 0
    for (let i = 1; i < 60; i++) {
      Object.assign(f, { x: run.hero.x + 30, y: run.hero.y, kx: 0, ky: 0, stone: 1e9 })
      if (i === 4) run.fist!.whole(HALF)
      run.step(DT)
      for (const e of run.events.splice(0)) {
        if (e.type === 'swing') swings.push(i)
        if (e.type === 'fistGod' && e.whole) wholes++
      }
    }
    expect(swings.slice(0, 2)).toEqual([1, 4])
    expect(swings[2]! - swings[1]!).toBeGreaterThan(20)
    expect(wholes).toBe(1)
  })
  it.each(([[MJ, MJ, MJ, ME, AE, AE], [AE, AE, AE, NI, NI, NI], [HE, HE, HE, NI, MJ, MJ]] as ShardId[][]).map((book) => ({ name: book.join(' '), book })))('$name: 첫 유물과 되부른 것이 먼저고 온 화면이 뒤다. 그 주먹에서도, 거기서 5초 동안도 보통 신의 힘은 안 나온다', ({ book }) => {
    const tape = stand(book, { foes: [small(1, 30, 0, 'brute'), small(2, 4, 40, 'brute'), small(3, 90, 90)], begin: (run) => run.fist!.whole(HALF), seconds: 6 })
    const gods = every(tape, 'fistGod')
    // 첫 걸음에 이미 하나가 나갔고, 온 화면의 것은 둘째 주먹이다
    const at = gods.findIndex(({ e }) => e.whole)
    const step = tape.steps.find((s) => s.t === gods[at]!.t)!
    const kinds = step.events.filter((e) => e.type === 'fistBurst' || e.type === 'fistGod').map((e) => (e.type === 'fistGod' ? '신' : e.echo ? '되부름' : '첫 유물'))
    expect(kinds).toEqual(book.filter((id) => id === NI).length === 3 ? ['첫 유물', '되부름', '신'] : ['첫 유물', '신'])
    expect(gods[at]!.e.hits.map((h) => h.id).sort()).toEqual([1, 2, 3])
    const rest = gods.slice(at + 1)
    expect(rest.length).toBeGreaterThan(0)
    expect(rest[0]!.t - gods[at]!.t).toBeGreaterThanOrEqual(5 - 1e-6)
    expect(gods.filter(({ e }) => e.punch === gods[at]!.e.punch)).toHaveLength(1)
    // 닿은 놈이 있으니 유물도 옆 주먹도 여느 주먹처럼 나간다
    expect(tape.bursts.filter(({ e }) => e.punch === gods[at]!.e.punch && !e.echo)).toHaveLength(new Set(book.filter((id) => id !== ME && id !== NI)).size)
    expect(every(tape, 'fistSides').filter(({ e }) => e.punch === gods[at]!.e.punch)).toHaveLength(book.includes(NI) ? 1 : 0)
  })
})

describe('미리 나가는 주먹 (peek)', () => {
  it('벼락은 90 밖의 셋에게 이어 달리고, 그다음 고리는 가장 붐비는 놈의 자리에서 당기지 않고 난다', () => {
    const tape = stand([MJ, MJ, AE], { foes: [small(1, 100, 0), small(2, 120, 40), small(3, 125, 50), small(4, 135, 30), small(5, 105, -55)], begin: (run) => run.fist!.peek(MJ, run.foes[0]!) })
    const [bolt, ring] = tape.bursts.map(({ e }) => e)
    expect(bolt!.hits.map((h) => h.id).sort()).toEqual([1, 3, 4, 5])
    expect([ring!.from, ring!.x, ring!.y]).toEqual([3, expect.closeTo(125, 6), expect.closeTo(50, 6)])
    expect([bolt!.ghost, ring!.ghost]).toEqual([true, true])
    expect(wrongs({ ...tape.played, held: [MJ, MJ, AE, MJ] })).toEqual([])
  })
  it.each([{ book: [MJ, AE, AE], id: AE }, { book: [NI, NI, HE, MJ], id: NI }, { book: [ME, MJ], id: ME }, { book: [MJ, MJ, MJ, AE, AE], id: ME }] as { book: ShardId[]; id: ShardId }[])('부른 판과 안 부른 판의 자취가 같다 ($book + $id)', { timeout: 60_000 }, ({ book, id }) => {
    const play = (peeks: boolean) => {
      const { run, each } = roam(1, { ...RULES, plain: true, shards: {} })
      run.fist!.book = book
      const rand = run['rand']
      let [calls, ghosts] = [0, 0]
      Object.assign(run, { rand: () => (calls++, rand()) })
      const out: string[] = []
      for (let i = 0; i < 60 * 60; i++) {
        run.hero.hp = run.hero.max
        each(() => run.step(DT))
        const near = run.foes.filter((f) => f.hp > 0).sort((a, b) => gap(a, run.hero) - gap(b, run.hero))[0]
        if (peeks && i % 40 === 0 && near) run.fist!.peek(id, near)
        const events = run.events.splice(0).filter((e) => {
          const ghost = e.type === 'fistPeek' || ('ghost' in e && e.ghost)
          if (ghost) ghosts++
          return !ghost
        })
        out.push(JSON.stringify([calls, run.hero, run.foes.map((f) => [f.id, f.x, f.y, f.hp, f.kx, f.air]), run.bullets, run.fist!.book, events.map((e) => ('punch' in e ? { ...e, punch: 0 } : e))]))
      }
      return { out, ghosts }
    }
    const [off, on] = [play(false), play(true)]
    expect(on.ghosts).toBeGreaterThan(50)
    expect(off.ghosts).toBe(0)
    expect(on.out.findIndex((line, i) => line !== off.out[i])).toBe(-1)
  })
  it('미리 보이는 셋째 아이기스는 탄을 지우지 않는다', () => {
    const tape = stand([AE, AE], { foes: [small(1, 110, 0)], shots: [[20, -34]], begin: (run) => run.fist!.peek(AE, run.foes[0]!) })
    expect(tape.bursts.map(({ e }) => [e.pieces, e.wiped])).toEqual([[3, []]])
    expect(tape.run.bullets).toHaveLength(1)
  })
})

// ===== 때 =====

describe('때', () => {
  const steps = (dt: number, shards: GrowRules['shards'] = {}) => {
    const tape = stand([MJ, AE, HE], { foes: [small(1, 30, 0)], dt, shards })
    return tape.bursts.map(({ t }) => Math.round((t - tape.steps[0]!.t) / dt))
  }
  it('1/60초 걸음에서 다섯째 · 열두째 · 스무째, 1/30초 걸음에서 셋째 · 여섯째 · 열째 걸음에 터진다', () => {
    expect(steps(1 / 60)).toEqual([5, 12, 20])
    expect(steps(1 / 30)).toEqual([3, 6, 10])
  })
  it('재는 판의 두 칸: gap 은 유물의 사이를 바꾸고, together 는 모두 첫 유물의 때에 주먹이 맞힌 놈에게서 터뜨린다', () => {
    expect(steps(1 / 60, { gap: 0.06 })).toEqual([5, 9, 12])
    expect(steps(1 / 60, { together: true })).toEqual([5, 5, 5])
    // 차례대로면 벼락은 고리가 닿은 가장 붐비는 4에게 떨어진다
    const clip = PUNCHES.find((c) => c.name === '아묠')!
    expect(from(stand(clip.held, { foes: clip.foes }))).toEqual(['aegis null', 'mjolnir 4'])
    expect(from(stand(clip.held, { foes: clip.foes, shards: { together: true } }))).toEqual(['aegis null', 'mjolnir 1'])
  })
  it('together 는 놈을 주먹마다 한 번만 고른다: 앞의 유물이 3 밀어도 모두 같은 놈에게서 터진다', () => {
    const tape = stand([HE, MJ], { foes: [small(1, 30, 0), small(2, 15, 27.2)], shards: { together: true } })
    expect(from(tape)).toEqual(['hermes 1', 'mjolnir 1'])
  })
})

// ===== 걷고 밀리는 판 =====

/** 데모에서 주인공이 걷는 데까지만 걷는다 */
const lair = (run: Run) => run.map.lairs[REGION - 1]!
/** 떼와 싸우는 판. 데모의 숲이고, 쓰러지지 않게 걸음마다 체력을 채운다 */
function roam(seed: number, rules: Rules, walk: WalkName = '봇') {
  const run = body(seed, '컴퓨터', {}, rules)
  const horde = new Horde(run, HORDES.one, seeded(seed * 7919 + 1))
  const go = WALKS[walk]()
  const each = (step: () => void) => {
    const { x, y } = run.hero
    run.move = go(run)
    step()
    if (gap(run.hero, lair(run)) < LAIR_STOP) Object.assign(run.hero, { x, y })
    horde.step(DT, halfOf('컴퓨터'))
    if (horde.full) horde.to((horde.stage + 1) % 5)
    run.pickQueue.length = run.reveal = 0
    run.picking = null
  }
  return { run, each }
}

describe('걷고 밀리는 판', () => {
  const BOOKS: readonly (readonly ShardId[])[] = [
    [MJ], [AE], [HE],
    [MJ, AE], [AE, HE, HE], [HE, MJ, MJ],
    [MJ, MJ, MJ, AE, AE, AE], [AE, AE, AE, MJ, MJ, MJ], [HE, HE, HE, AE, AE, AE],
    [MJ, AE, HE], [AE, HE, MJ, MJ, AE], [HE, HE, HE, MJ, MJ, AE],
  ]
  /** 다섯 유물을 섞은 책. 끝의 여섯은 신이 된다 */
  const MIXED: readonly (readonly ShardId[])[] = [
    [ME], [NI], [ME, ME], [NI, NI, NI],
    [MJ, ME, ME], [AE, NI, NI, NI], [HE, NI, NI, NI], [MJ, NI, NI, NI],
    [AE, AE, NI, NI, NI], [HE, HE, NI, NI, NI], [MJ, MJ, NI, NI, NI], [MJ, ME, ME, ME],
    [AE, ME, ME, ME, NI], [HE, ME, ME, NI, NI], [MJ, AE, HE, ME, NI], [AE, HE, MJ, ME, ME],
    [ME, ME, NI, NI, NI], [HE, MJ, AE, ME, ME, NI],
    [MJ, MJ, MJ, ME, ME, ME], [MJ, ME, ME, ME, NI, AE], [AE, AE, AE, NI, NI, NI], [AE, NI, NI, NI, ME, ME], [HE, HE, HE, NI, ME, ME], [HE, NI, NI, NI, MJ, AE],
  ]
  /** 안 밀려나는 큰 놈 (#388). 규칙의 목록을 읽지 않고 여기 적는다: 거기서 하나가 빠져도 떨어지게 */
  const BIG: readonly Foe['kind'][] = ['brute', 'elite']
  /** 한 판에서 어긋난 것을 센다. 모두 0이어야 한다. 뒤의 셋은 볼 것이 있었는지다. big 이면 덩치와 정예가 하나씩 늘 곁에 있다: 떼만으로는 1분 안에 덩치가 든 줄까지 안 간다 */
  function watch(book: readonly ShardId[], seed: number, big = false, walk: WalkName = '봇') {
    const { run, each } = roam(seed, { ...RULES, plain: true, shards: {} }, walk)
    run.fist!.book = book
    const h = run.hero
    const tape = new Tape(run)
    const bad = { far: 0, twice: 0, pulled: 0, stuck: 0, shot: 0, first: 0, fall: 0, god: 0, leapt: 0, heavy: 0 }
    const seen = { bursts: 0, hits: 0, wiped: 0, tosses: 0, echoes: 0, gods: 0, heals: 0, heavy: 0 }
    /** 큰 놈이 금 밖으로 밀려났나. 이미 밖이었으면 더 멀어졌나다 */
    const out = (f: Foe, old: Way) => gap(f, h) > Math.max(FIST_RULE.reach + f.r, gap(old, h)) + 1e-9
    /** 이 걸음에 밀리는 중인 큰 놈 */
    let shoved: Foe[] = []
    const flown = new Map<number, number>()
    let blessed = -Infinity
    const once = new Set<string>()
    const due = new Map<number, number>()
    const firsts = new Map<number, number>()
    let was = new Map<Foe, Way & { kx: number; ky: number; hp: number; blocked: boolean }>()
    let shots: { b: (typeof run.bullets)[number]; x: number; y: number }[] = []
    let gone: (typeof run.bullets)[number][] = []
    let risen: Foe[] = []
    let aloft = new Map<Foe, Way>()
    tape.settled = () => {
      gone = []
      const bursts = run.events.filter(isBurst)
      for (const e of run.events) {
        if (e.type === 'fistToss') {
          seen.tosses++
          flown.set(e.id, (flown.get(e.id) ?? 0) + 1)
        }
        if (e.type === 'fistHeal') seen.heals++
        if (e.type === 'fistGod') for (const hit of e.hits) if (gap(hit, h) > FIST_RULE.edge + 1e-9) bad.far++
      }
      // 지난 신의 힘에서 5초가 지난 뒤 마지막 차례의 유물이 터진 첫 주먹에 하나
      const gods = run.events.filter((e) => e.type === 'fistGod').length
      const ready = book.length === 6 && godOf(book) !== null && run.t - blessed >= FIST_RULE.god.every - 1e-9 && bursts.some((e) => !e.echo && e.turn === e.of - 1)
      if (gods !== (ready ? 1 : 0)) bad.god++
      if (gods) blessed = run.t
      seen.gods += gods
      const slashed = run.events.some((e) => e.type === 'swing')
      for (const e of bursts) {
        seen.bursts++
        if (e.echo) seen.echoes++
        seen.hits += e.hits.length
        seen.wiped += e.wiped.length
        for (const [x, y] of e.wiped) {
          const shot = shots.find((s) => s.x === x && s.y === y)
          if (!shot || run.bullets.includes(shot.b)) bad.shot++
          else gone.push(shot.b)
        }
        for (const hit of e.hits) {
          if (gap(hit, h) > FIST_RULE.edge) bad.far++
          const key = `${e.punch} ${e.relic} ${hit.id}`
          if (once.has(key)) bad.twice++
          once.add(key)
          // 그 걸음에 주먹까지 나갔으면 주먹이 민 것과 섞이지만, 주먹도 바깥으로 민다
          const f = run.foes.find((o) => o.id === hit.id)
          const old = f && was.get(f)
          if (!f || !old || f.kind === 'boss') continue
          const [ux, uy] = [old.x - h.x, old.y - h.y]
          if ((f.x - old.x) * ux + (f.y - old.y) * uy < -1e-6 || (!f.air && (f.kx - old.kx) * ux + (f.ky - old.ky) * uy < -1e-6)) bad.pulled++
          if (f.kind !== 'bat' && !old.blocked && run.blocked(f.x, f.y)) bad.stuck++
        }
        if (e.turn === 0 && !e.echo) firsts.set(e.punch, (firsts.get(e.punch) ?? 0) + 1)
      }
      if (slashed && run.events.some((e) => e.type === 'hit' && e.src === 'slash')) due.set(due.size + 1, run.t)
      // 덩치와 정예는 유물과 신의 힘에 안 밀린다. 주먹이 나간 걸음에는 금만 본다
      const heavy = [...was].filter(([f]) => BIG.includes(f.kind) && f.hp > 0)
      for (const [f, old] of heavy) {
        if (f.hp < old.hp) seen.heavy++
        if (slashed ? out(f, old) : f.x !== old.x || f.y !== old.y || f.kx !== old.kx || f.ky !== old.ky) bad.heavy++
      }
      shoved = heavy.flatMap(([f]) => (f.kx || f.ky ? [f] : []))
    }
    for (let i = 0; i < 60 * 60; i++) {
      h.hp = h.max
      for (const kind of big ? BIG : []) if (!run.foes.some((f) => f.kind === kind && gap(f, h) < 120)) Object.assign(run.addFoe(kind, h.x, h.y + (kind === 'brute' ? 60 : -60), REGION, 0, 0), { hp: 1e9, aggro: true })
      was = new Map(run.foes.map((f) => [f, { x: f.x, y: f.y, kx: f.kx, ky: f.ky, hp: f.hp, blocked: run.blocked(f.x, f.y) }]))
      shots = run.bullets.map((b) => ({ b, x: b.x, y: b.y }))
      each(() => {
        // 지운 탄에 맞았으면 그 탄이 날아온 쪽이 적힌다
        const flying = run.foes.filter((f) => f.air)
        const events = tape.step(() => void (bad.heavy += shoved.filter((f) => f.hp > 0 && out(f, was.get(f)!)).length))
        for (const e of events) {
          if (e.type === 'fistFall' && e.by === null) flown.set(e.id, flown.get(e.id)! - 1)
          if (e.type === 'hurt' && gone.some((b) => gap({ x: b.x - b.vx, y: b.y - b.vy }, e.from!) < 1e-6)) bad.shot++
        }
        for (const f of run.foes) if (f.air && !was.get(f)?.blocked && run.blocked(f.x, f.y)) bad.stuck++
        risen = flying.filter((f) => f.hp > 0 && !f.air)
        aloft = new Map(run.foes.filter((f) => f.air).map((f) => [f, { x: f.x, y: f.y }]))
      })
      // 막 일어난 놈이 떠난 자리로 끌려가지 않는다: 떼를 옮기는 손까지 다 지난 뒤에 본다
      for (const f of risen) if (gap(f, was.get(f)!) > 10) bad.leapt++
      // 나는 몸과 누운 몸은 떼를 옮기는 손이 건드리지 않는다
      for (const [f, at] of aloft) if (gap(f, at) > 0) bad.leapt++
    }
    // 아직 나는 몸만 덜 떨어졌다
    const still = new Set(run.fist!.air.filter((a) => a.air!.lie === null).map((a) => a.id))
    for (const [id, n] of flown) if (n !== (still.has(id) ? 1 : 0)) bad.fall++
    // 0.08초가 다 지난 주먹만 센다
    const chain = book.some((id) => id !== ME && id !== NI)
    for (const [n, t] of due) if (t < run.t - 0.1 && (firsts.get(n) ?? 0) !== (chain ? 1 : 0)) bad.first++
    // 첫 유물인 고리가 민 놈에게서 같은 걸음에 되부른 고리가 터진다: 자는 밀리기 앞의 자리로 보니 이 책만 3을 봐준다
    const loose = book.find((id) => id !== ME && id !== NI) === AE && book.filter((id) => id === NI).length === 3
    return { bad: { ...bad, wrongs: wrongs({ ...tape.played, loose }) }, seen, punches: due.size }
  }
  const NONE = { far: 0, twice: 0, pulled: 0, stuck: 0, shot: 0, first: 0, fall: 0, god: 0, leapt: 0, heavy: 0, wrongs: [] }
  it.each(BOOKS.map((book) => ({ name: book.join(' '), book })))('$name: 멀리서 맞은 놈 · 두 번 맞은 놈 · 끌려온 놈 · 벽에 든 놈 · 지운 탄 · 네 자의 줄이 0이고, 놈을 맞힌 주먹마다 첫 유물이 하나다', { timeout: 120_000 }, ({ book }) => {
    let wiped = 0
    for (const seed of [1, 2]) {
      const { bad, seen, punches } = watch(book, seed)
      expect(bad).toEqual(NONE)
      // 볼 것이 있었다
      expect(seen.bursts).toBeGreaterThan(20)
      expect(seen.hits).toBeGreaterThan(20)
      expect(punches).toBeGreaterThan(20)
      wiped += seen.wiped
    }
    if (book.filter((id) => id === AE).length === 3) expect(wiped).toBeGreaterThan(0)
  })
  it.each(MIXED.map((book) => ({ name: book.join(' '), book })))('$name: 다섯을 섞어도 모두 0이고, 떨어짐과 신의 힘이 빠지지 않는다', { timeout: 120_000 }, ({ book }) => {
    const all = { tosses: 0, echoes: 0, gods: 0, heals: 0 }
    for (const seed of [1, 2]) {
      const { bad, seen, punches } = watch(book, seed)
      expect(bad).toEqual(NONE)
      expect(punches).toBeGreaterThan(20)
      for (const k of ['tosses', 'echoes', 'gods', 'heals'] as const) all[k] += seen[k]
    }
    // 볼 것이 있었다
    const n = (id: ShardId) => book.filter((b) => b === id).length
    const chain = book.some((id) => id !== ME && id !== NI)
    expect([all.tosses > 0, all.echoes > 0, all.gods > 0, all.heals > 0]).toEqual([n(ME) > 1, n(NI) > 2 && chain, book.length === 6 && godOf(book) !== null, n(NI) > 1])
  })
  it.each([[ME], [AE], [NI], [ME, AE], [MJ, MJ, MJ, AE, NI, ME]].map((book) => ({ name: book.join(' '), book })))('$name: 덩치와 정예가 떼에 섞여도 모두 0이다. 큰 놈은 유물에 한 걸음도 안 밀리고, 주먹에는 금 안에서만 밀린다', { timeout: 120_000 }, ({ book }) => {
    for (const walk of ['봇', '서기'] as const) {
      const { bad, seen } = watch(book, 1, true, walk)
      expect(bad, walk).toEqual(NONE)
      // 볼 것이 있었다
      expect(seen.heavy).toBeGreaterThan(30)
    }
  })
})

// ===== 끈 것과 같은가 =====

/** 판의 자취: 걸음마다의 자리 · 체력 · 난수를 부른 수 · 적과 사건 */
function trace(seed: number, rules: Rules, walk: WalkName, seconds: number, book: readonly ShardId[] = []) {
  const { run, each } = roam(seed, rules, walk)
  if (run.fist) run.fist.book = book
  const rand = run['rand']
  let calls = 0
  Object.assign(run, { rand: () => (calls++, rand()) })
  const out: string[] = []
  let [sum, bursts] = [0x811c9dc5, 0]
  for (let i = 1; i <= seconds * 60; i++) {
    run.hero.hp = run.hero.max
    each(() => run.step(DT))
    const h = run.hero
    const events = run.events.splice(0)
    bursts += events.filter((e) => e.type === 'fistBurst').length
    const line = [h.x, h.y, h.hp, calls, ...run.foes.flatMap((f) => [f.id, f.x, f.y, f.hp]), ...events.map((e) => e.type)].join()
    for (let k = 0; k < line.length; k++) sum = Math.imul(sum ^ line.charCodeAt(k), 0x01000193) >>> 0
    if (i % 600 === 0) out.push(`${i / 60}초 ${calls} ${sum.toString(36)}`)
  }
  return { out, bursts }
}

describe('끈 것과 같은가', () => {
  for (const walk of ['봇', '화살표'] as const)
    it.each([1, 2, 3, 4])(`빈 책이면 켜도 자리 · 체력 · 난수를 부른 수까지 같다 (${walk}, 씨앗 %i)`, { timeout: 120_000 }, (seed) => {
      const on = trace(seed, { ...RULES, shards: {} }, walk, 120)
      expect(on.out).toEqual(trace(seed, RULES, walk, 120).out)
      expect(on.bursts).toBe(0)
    })
  it.each([[MJ], [AE, AE, AE], [HE, HE], [ME, MJ, NI]].map((book) => ({ name: book.join(' '), book })))('이어 터지는 유물이 하나뿐이면 together 를 켜도 자취가 같다 ($name)', { timeout: 120_000 }, ({ book }) => {
    const [off, on] = [{}, { together: true }].map((shards) => trace(1, { ...RULES, shards }, '봇', 60, book))
    expect(on).toEqual(off)
    expect(off!.bursts).toBeGreaterThan(20)
  })
  it.each([[HE, MJ], [MJ, HE, AE], [AE, HE, MJ]].map((book) => ({ name: book.join(' '), book })))('together 로 걷는 판에서 한 주먹의 유물이 모두 한 놈에게서 터진다 ($name)', { timeout: 60_000 }, ({ book }) => {
    let [both, split] = [0, 0]
    for (const seed of [1, 2]) {
      const { run, each } = roam(seed, { ...RULES, plain: true, shards: { together: true } })
      run.fist!.book = book
      const froms = new Map<number, Set<number>>()
      for (let i = 0; i < 60 * 60; i++) {
        run.hero.hp = run.hero.max
        each(() => run.step(DT))
        // 첫 유물인 아이기스는 내 둘레다
        for (const e of run.events.splice(0)) if (isBurst(e) && e.from !== null) froms.set(e.punch, (froms.get(e.punch) ?? new Set()).add(e.from))
      }
      both += froms.size
      split += [...froms.values()].filter((s) => s.size > 1).length
    }
    expect(both).toBeGreaterThan(40)
    expect(split).toBe(0)
  })
  it('둘이면 together 가 자취를 바꾼다', { timeout: 60_000 }, () => {
    const [off, on] = [{}, { together: true }].map((shards) => trace(1, { ...RULES, shards }, '봇', 30, [MJ, AE]).out)
    expect(on).not.toEqual(off)
  })
  it('책을 꽂아도 주먹 하나에 swing 은 하나고, 주먹 사이는 빈손과 같다', () => {
    const swings = (book: readonly ShardId[]) =>
      stand(book, { foes: [small(1, 30, 0), small(2, 34, 14), small(3, -40, 0)], seconds: 5 }).steps.flatMap((s) => s.events.filter((e) => e.type === 'swing').map(() => Math.round(s.t / DT)))
    const bare = swings([])
    expect(bare.length).toBeGreaterThan(8)
    for (const book of [[MJ], [MJ, AE, HE], [MJ, MJ, MJ, ME, AE, HE], [AE, AE, AE, NI, HE, HE]]) expect(swings(book)).toEqual(bare)
  })
})

describe('책', () => {
  it('조각마다 주먹의 피해가 오르고, 여섯이 차면 신이 있고, 나는 몸은 처음에 없다', () => {
    const run = empty([])
    const bare = run.stats().dmg
    const at = (book: readonly ShardId[]) => {
      run.fist!.book = book
      return [run.stats().dmg / bare, run.fist!.god]
    }
    expect(at([])).toEqual([1, null])
    expect(at([MJ, AE])).toEqual([1.5, null])
    expect(at([MJ, MJ, MJ, ME, AE])).toEqual([2.5, null])
    expect(at([MJ, MJ, MJ, ME, AE, AE])).toEqual([2.75, 'thor'])
    expect(run.fist!.air).toEqual([])
    expect([run.relics, run.classes]).toEqual([{}, []])
  })
  it('쓰러지면 기다리던 터짐은 버려지고, 새 목숨에도 책은 그대로다', () => {
    const run = empty([MJ, AE])
    run.addFoe('brute', run.hero.x + 30, run.hero.y, REGION, 0, 0)
    run.step(DT)
    expect(run.events.some((e) => e.type === 'swing')).toBe(true)
    run.hero.hp = -1e6
    const events: RunEvent[] = []
    for (let i = 0; i < 300 && run.life < 2; i++) {
      run.step(DT)
      events.push(...run.events.splice(0))
    }
    expect(run.life).toBe(2)
    expect(events.some((e) => e.type === 'fistBurst')).toBe(false)
    expect(run.fist!.book).toEqual([MJ, AE])
  })
  it('Start.book 으로 연 봇 판이 3분 돌고, 유물이 터지고, 지닌 옛 유물이 없다', { timeout: 120_000 }, () => {
    const book = [MJ, AE, HE, MJ]
    const night = new Night(seeded(1), { book })
    const view = viewOf(1280, 720)
    night.run.spawnRadius = view.spawn
    night.half = { x: view.half.x / METER, y: view.half.z / METER }
    const { run } = night
    expect([run.relics, run.classes, run.embers, run.meta.carry]).toEqual([{}, [], 0, undefined])
    let [bursts, crits] = [0, 0]
    const old = new Set<string>()
    for (let i = 0; i < 180 * 60; i++) {
      if (night.asking) night.pick(night.botPick())
      if (night.over) night.restart()
      for (const e of night.step(DT, night.botMove())) {
        if (e.type === 'fistBurst') bursts++
        if (e.type === 'hit' && e.crit) crits++
      }
      for (const id of Object.keys(run.relics)) old.add(id)
    }
    expect(bursts).toBeGreaterThan(1)
    // 조각 말고는 세지지 않는 판이다 (plain)
    expect(crits).toBe(0)
    expect([...old]).toEqual([])
    expect(run.fist!.book).toEqual(book)
  })
})
