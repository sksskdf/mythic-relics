import { describe, expect, it } from 'vitest'

import { FIST_RULE } from '../src/data/fist'
import { HORDES } from '../src/data/horde'
import { AE, broken, HE, late, ME, missed, MJ, moved, NI, picked, PUNCHES, small, where, type Body, type Clip, type Cue, type Played, type Step } from '../src/dev/fist-clips'
import type { FistBurst, GrowRules, Spot } from '../src/game/fist-cue'
import { Horde } from '../src/game/horde'
import { MAP_H, regionX0, REGION_W } from '../src/game/map'
import type { Foe, Rules, Run, RunEvent } from '../src/game/run'
import type { ShardId } from '../src/game/shards'
import { LAIR_STOP } from '../src/look3d/guide'
import { METER, viewOf } from '../src/look3d/land'
import { Night, REGION } from '../src/look3d/start'
import { body, ground, halfOf, RULES, WALKS, type WalkName } from './fist-run'
import { seeded } from './sage-run'

/**
 * 책의 유물이 주먹에서 이어 터진다 (src/game/fist.ts, #363). 정해진 장면(dev/fist-clips.ts)과 견주고, 거기 있는 자 넷으로 본다.
 * 여기서는 유물의 세기를 재지 않는다: 주먹 수도 걸린 때도 잃은 체력도 적지 않는다
 */

const DT = 1 / 60
type Way = { x: number; y: number }
const gap = (a: Way, b: Way) => Math.hypot(a.x - b.x, a.y - b.y)
const isBurst = (e: Cue | RunEvent): e is FistBurst => e.type === 'fistBurst'

// ===== 판 =====

/** 빈 땅의 가운데에 선 판. 규칙이 스스로 보내는 것도 성소도 치명타도 없다 */
function empty(book: readonly ShardId[], shards: GrowRules['shards'] = {}) {
  const run = body(1, '컴퓨터', {}, { ...RULES, plain: true, shards }, ground())
  run.first = true
  Object.assign(run.hero, { x: regionX0(REGION) + REGION_W / 2, y: MAP_H / 2 })
  run.fist!.book = book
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
  step() {
    const { run } = this
    const was = new Map<number, Way>([...this.bodies].map(([id, f]) => [id, { x: f.x, y: f.y }]))
    const had = run.foes
    for (const f of had) {
      was.set(f.id, { x: f.x, y: f.y })
      this.foes.set(f.id, { id: f.id, kind: f.kind, r: f.r })
    }
    run.step(this.dt)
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
  /** 그 일에 쓰러질 놈: 처음 맞으면 쓰러진다 */
  weak?: readonly number[]
  shots?: readonly Spot[]
  /** 걸음마다 이 자리에 도로 놓는다. 안 넣으면 처음 자리다 */
  at?: (id: number, t: number) => Spot
  seconds?: number
  dt?: number
  shards?: GrowRules['shards']
}
/** 놈들을 못 박아 세우고 친다. 밀려난 것은 쓰러진 몸까지 걸음마다 도로 놓고, 걷지도 벼르지도 않는다. 이름은 세운 쪽의 번호로 바꿔 적는다 */
function stand(book: readonly ShardId[], { foes, weak = [], shots = [], at, seconds = 0.36, dt = DT, shards }: Stage) {
  const run = empty(book, shards)
  const h = run.hero
  const set = foes.map((b) => {
    const f = run.addFoe(b.kind, h.x + b.x, h.y + b.y, REGION, 0, 0)
    return Object.assign(f, { id: b.id, r: b.r, hp: weak.includes(b.id) ? 1e-3 : 1e9 })
  })
  run.bullets = shots.map(([x, y]) => ({ x: h.x + x, y: h.y + y, vx: 0, vy: 0, life: 1e9, dmg: 1 }))
  const tape = new Tape(run, dt)
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    set.forEach((f, k) => {
      const [x, y] = at?.(f.id, i * dt) ?? [foes[k]!.x, foes[k]!.y]
      Object.assign(f, { x: h.x + x, y: h.y + y, kx: 0, ky: 0, stone: 1e9 })
    })
    tape.step()
  }
  return tape
}
/** 유물마다 누구에게서 터졌나 */
const from = (tape: Tape) => tape.bursts.map(({ e }) => `${e.relic} ${e.from}`)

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
          if (isBurst(e) && e.hits.length) {
            const hit = events[i + 1]!
            expect(hit.type === 'hit' && hit.amt / fist, clip.name).toBeCloseTo(FIST_RULE.strong[e.relic][e.pieces - 1]!, 9)
          }
      expect(hits.some((e) => e.crit)).toBe(false)
    }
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
  /** 한 판에서 어긋난 것을 센다. 모두 0이어야 한다. 뒤의 셋은 볼 것이 있었는지다 */
  function watch(book: readonly ShardId[], seed: number) {
    const { run, each } = roam(seed, { ...RULES, plain: true, shards: {} })
    run.fist!.book = book
    const h = run.hero
    const tape = new Tape(run)
    const bad = { far: 0, twice: 0, pulled: 0, stuck: 0, shot: 0, first: 0 }
    const seen = { bursts: 0, hits: 0, wiped: 0 }
    const once = new Set<string>()
    const due = new Map<number, number>()
    const firsts = new Map<number, number>()
    let was = new Map<Foe, Way & { kx: number; ky: number; blocked: boolean }>()
    let shots: { b: (typeof run.bullets)[number]; x: number; y: number }[] = []
    let gone: (typeof run.bullets)[number][] = []
    tape.settled = () => {
      gone = []
      const bursts = run.events.filter(isBurst)
      const slashed = run.events.some((e) => e.type === 'swing')
      for (const e of bursts) {
        seen.bursts++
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
          if ((f.x - old.x) * ux + (f.y - old.y) * uy < -1e-6 || (f.kx - old.kx) * ux + (f.ky - old.ky) * uy < -1e-6) bad.pulled++
          if (f.kind !== 'bat' && !old.blocked && run.blocked(f.x, f.y)) bad.stuck++
        }
        if (e.turn === 0) firsts.set(e.punch, (firsts.get(e.punch) ?? 0) + 1)
      }
      if (slashed && run.events.some((e) => e.type === 'hit' && e.src === 'slash')) due.set(due.size + 1, run.t)
    }
    for (let i = 0; i < 60 * 60; i++) {
      h.hp = h.max
      was = new Map(run.foes.map((f) => [f, { x: f.x, y: f.y, kx: f.kx, ky: f.ky, blocked: run.blocked(f.x, f.y) }]))
      shots = run.bullets.map((b) => ({ b, x: b.x, y: b.y }))
      each(() => {
        // 지운 탄에 맞았으면 그 탄이 날아온 쪽이 적힌다
        for (const e of tape.step()) if (e.type === 'hurt' && gone.some((b) => gap({ x: b.x - b.vx, y: b.y - b.vy }, e.from!) < 1e-6)) bad.shot++
      })
    }
    // 0.08초가 다 지난 주먹만 센다
    for (const [n, t] of due) if (t < run.t - 0.1 && firsts.get(n) !== 1) bad.first++
    const play = { ...tape.played, loose: true }
    return { bad: { ...bad, wrongs: wrongs(play) }, seen, punches: due.size }
  }
  it.each(BOOKS.map((book) => ({ name: book.join(' '), book })))('$name: 멀리서 맞은 놈 · 두 번 맞은 놈 · 끌려온 놈 · 벽에 든 놈 · 지운 탄 · 네 자의 줄이 0이고, 놈을 맞힌 주먹마다 첫 유물이 하나다', { timeout: 120_000 }, ({ book }) => {
    let wiped = 0
    for (const seed of [1, 2]) {
      const { bad, seen, punches } = watch(book, seed)
      expect(bad).toEqual({ far: 0, twice: 0, pulled: 0, stuck: 0, shot: 0, first: 0, wrongs: [] })
      // 볼 것이 있었다
      expect(seen.bursts).toBeGreaterThan(20)
      expect(seen.hits).toBeGreaterThan(20)
      expect(punches).toBeGreaterThan(20)
      wiped += seen.wiped
    }
    if (book.filter((id) => id === AE).length === 3) expect(wiped).toBeGreaterThan(0)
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
  it('조각마다 주먹의 피해가 오르고, 여섯이 차면 신이 있고, 나는 몸은 아직 없다', () => {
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
    let bursts = 0
    const old = new Set<string>()
    for (let i = 0; i < 180 * 60; i++) {
      if (night.asking) night.pick(night.botPick())
      if (night.over) night.restart()
      bursts += night.step(DT, night.botMove()).filter((e) => e.type === 'fistBurst').length
      for (const id of Object.keys(run.relics)) old.add(id)
    }
    expect(bursts).toBeGreaterThan(1)
    expect([...old]).toEqual([])
    expect(run.fist!.book).toEqual(book)
  })
})
