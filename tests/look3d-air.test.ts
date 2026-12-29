import { describe, expect, it } from 'vitest'

import type { Audio } from '../src/audio/audio'
import { FIST_GUESS, FIST_RULE } from '../src/data/fist'
import { clipAt, PUNCHES, where, type Clip } from '../src/dev/fist-clips'
import { GROWS } from '../src/dev/grow-clips'
import type { Airborne } from '../src/game/fist-cue'
import type { Run, RunEvent } from '../src/game/run'
import { HERO_NEAR, type Batch, type Painter } from '../src/look3d/draw'
import { Feel } from '../src/look3d/feel'
import { FistLight } from '../src/look3d/fist-light'
import { MASKS, Troupe, type Mask } from '../src/look3d/foes'
import { readHero } from '../src/look3d/hero'
import { EARTH } from '../src/look3d/intro/dirt'
import { METER, type Land } from '../src/look3d/land'
import { DEEP, RISE, SHAPE, type Lights, type Mark, type Marks } from '../src/look3d/marks'
import { MODELS } from '../src/look3d/models'
import type { Baked } from '../src/look3d/models/clay'
import { CHEST } from '../src/look3d/models/wild'
import type { FistRun } from '../src/look3d/shard-light'
import { Night } from '../src/look3d/start'

/**
 * 메긴교르드에 맞아 나는 몸과 큰 몬스터, 그 몸에 붙는 별 · 숫자 · 벼락, 주먹과 함께 도는 니케의 날, 미리 나가는 주먹 (#376).
 * 정해진 편(dev/fist-clips.ts)을 데모(night.ts)와 같은 차례로 먹여, 몸마다 그려진 행렬과 표시를 본다
 */

/** 땅은 조금 기울었다: 높이를 땅에서 재는지가 드러난다. 주인공이 선 (0, 0)이 땅의 (0, 0)이다 */
const land = { at: (x: number, y: number) => ({ x: x * METER, z: y * METER }), height: (x: number, z: number) => 0.3 + 0.05 * x - 0.04 * z } as unknown as Land
const source = import.meta.glob<string>('../src/look3d/draw.ts', { query: '?raw', import: 'default', eager: true })['../src/look3d/draw.ts']!
const CLIPS = [...PUNCHES, ...GROWS]
const named = (name: string) => CLIPS.find((c) => c.name === name)!
const EPS = 1e-6
/** 막 맞은 놈의 번쩍임 (run.ts) */
const FLASH = 0.14
/** 「메 2」에서 나는 놈들. 1과 2는 주먹에 쓰러진 몸이다 */
const EIGHT = [1, 2, 3, 4, 5, 6, 7, 8]

type M = ArrayLike<number>
/** 그려진 몸 하나: 탈과 행렬과 몸짓의 칸. act[3]은 하얘진 정도(음수)나 흩어진 시간이다 */
interface Drawn {
  mask: Mask
  m: M
  act: number[]
}
/** fist 는 주먹의 빛(fist-light.ts)이 그린 것인가 */
type Marked = Mark & { on: 'shade' | 'ground' | 'air' | 'half'; fist: boolean }
type Point = readonly [number, number, number]
/** 모델의 점이 놓인 자리. 행렬의 빈 칸 셋(3 · 7 · 11)은 깊이를 싣는 데라 안 읽는다 */
const place = (m: M, [x, y, z]: Point) => ({ x: m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, y: m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, z: m[2]! * x + m[6]! * y + m[10]! * z + m[14]! })
/** 몸이 곧게 선 데서 기운 각 (도) */
const tilt = (m: M) => (Math.acos(m[5]! / Math.hypot(m[4]!, m[5]!, m[6]!)) * 180) / Math.PI
const above = (p: { x: number; y: number; z: number }) => p.y - land.height(p.x, p.z)
/** 몸이 도는 가운데 (foes.ts 의 core): 몸 크기의 0.75배 높이다 */
const MID = [0, 0.75, 0] as const
/** 선 판에 그은 줄의 두 끝: 화면의 가로와 세로 (미터) */
const ends = (m: Mark) => {
  const [u, v] = [m.x, m.y * RISE - m.z * DEEP]
  const [c, s] = [Math.cos(m.turn ?? 0) * m.w, Math.sin(m.turn ?? 0) * m.w]
  return [[u - c, v - s], [u + c, v + s]] as const
}

/** 데모의 부품 한 벌: 몸 · 맞은 티 · 주먹의 빛. 어느 몸의 행렬인지는 put 에 넘어온 것으로 안다. high 를 주면 뜬 높이를 그것으로 갈아 끼운다 */
class Stage {
  readonly bodies = new Map<number, Drawn>()
  readonly marks: Marked[] = []
  readonly heard: string[] = []
  readonly troupe: Troupe
  readonly feel: Feel
  readonly fist: FistLight
  private readonly to: Lights
  constructor(high?: (id: number) => number) {
    let now = 0
    const masks = [...MASKS]
    const batch = () => {
      const mask = masks.shift()!
      return {
        count: 0, next: () => 0, send() {}, tint: { array: { set() {} } }, sway: { array: { set() {} } },
        mesh: { setMatrixAt: (_: number, m: { elements: number[] }) => void this.bodies.set(now, { mask, m: [...m.elements], act: [] }) },
        act: { array: { set: (act: number[]) => void (this.bodies.get(now)!.act = act) } },
      } as unknown as Batch
    }
    this.troupe = new Troupe({ add() {}, batch } as unknown as Painter, land)
    for (const mask of MASKS) this.troupe.join(mask, {} as Baked)
    const inner = this.troupe as unknown as { put(b: { id: number }, ...rest: unknown[]): void }
    const put = inner.put.bind(this.troupe)
    inner.put = (b, ...rest) => ((now = b.id), put(b, ...rest))
    const sheet = (on: Marked['on'], fist: boolean) => ({ add: (m: Mark) => void this.marks.push({ on, fist, ...m }), send() {} }) as unknown as Marks
    this.to = { shade: sheet('shade', false), ground: sheet('ground', false), air: sheet('air', false) } as unknown as Lights
    this.feel = new Feel(land, { play: (cue: string) => void this.heard.push(cue) } as unknown as Audio)
    const [ground, air, half] = [sheet('ground', true), sheet('air', true), sheet('half', true)]
    this.fist = new FistLight({ add() {} }, land, { ground, air, half, body: air, skin: air, dial: ground, tell: air })
    this.feel.high = this.fist.high = high ?? this.troupe.high
  }
  /** still 이면 세상이 섰다: 몸은 0초를 나아가고 그림의 시계만 간다 */
  step(run: Run, events: readonly RunEvent[], dt = 1 / 60, still = false) {
    const seen = run as Run & FistRun
    if (events.some((e) => e.type === 'revive')) this.fist.clear()
    this.troupe.update(run, [...events], still ? 0 : dt, run.foes, dt)
    this.feel.update(run, events, dt)
    this.fist.update(seen, this.feel.shown, dt)
    this.bodies.clear()
    this.marks.length = 0
    const at = land.at(run.hero.x, run.hero.y)
    const body = { ...at, y: land.height(at.x, at.z), yaw: Math.PI / 2 }
    this.troupe.draw(this.to, at.x, at.z, { x: 12.5, z: 14 })
    this.fist.draw(seen, body)
    this.feel.draw(this.to, run, () => true, body)
  }
}

/** 규칙의 상태 (점검 페이지의 world 와 같다) */
const world = (foes: readonly object[], air: readonly Airborne[] = [], more: object = {}) =>
  ({
    hero: { x: 0, y: 0, moving: false }, bullets: [], relics: {}, gems: [], teles: [], down: 0, thor: null, first: false, blows: true, hasClass: () => false, slotted: () => 0,
    foes: foes.map((f) => ({ aggro: true, wind: 0, dashT: 0, cd: 9, vx: 0, vy: 0, pack: 0, stone: 0, max: 1, speed: 34, hp: 1, flash: 0, ...f })),
    fist: { book: [], god: null, air }, ...more,
  }) as unknown as Run
/** 편을 1초에 fps 장으로 나눈 걸음. 앞의 반 초(t 가 음수)는 서 있는다: 막 나타난 몸은 땅에서 자라나는 중이다 */
function* frames(clip: Clip, fps = 60) {
  for (let i = -fps / 2; i <= Math.round(clip.long * fps); i++) {
    const [was, t] = [(i - 1) / fps, i / fps]
    const told = i < 0 ? [] : clip.steps.filter((s) => s.t > was + EPS && s.t <= t + EPS)
    const struck = new Set(told.flatMap((s) => s.events.flatMap((e) => (e.type === 'hit' ? clip.foes.filter((f) => Math.hypot(where(clip, f.id, s.t)[0] - e.x, where(clip, f.id, s.t)[1] - f.r - e.y) < EPS).map((f) => f.id) : []))))
    const { hero, foes, air } = clipAt(clip, i < 0 ? -1 : t + EPS)
    const run = world(foes.map((f) => ({ ...f, flash: struck.has(f.id) ? FLASH : f.flash })), air, { hero: { x: hero[0], y: hero[1], moving: false } })
    yield { t, run, events: told.flatMap((s) => s.events) as RunEvent[] }
  }
}
/** 편을 틀어 장마다 본다 */
function play(clip: Clip, look: (stage: Stage, t: number, run: Run) => void, fps = 60) {
  const stage = new Stage()
  for (const { t, run, events } of frames(clip, fps)) {
    stage.step(run, events, 1 / fps)
    if (t > -EPS) look(stage, t, run)
  }
}
/** 그 때에 가장 가까운 장인가 */
const same = (t: number, at: number) => Math.abs(t - at) < 1 / 120
const lit = (stage: Stage, shape: number, fist: boolean) => stage.marks.filter((m) => m.fist === fist && m.shape[0] === shape)

describe('날아가는 몸', () => {
  it('「메 2」: 여덟이 모두 1.4m 넘게 뜬다. 옆으로 멎은 자리는 규칙의 것이고, 쓰러진 둘은 땅에 닿은 뒤에야 곧게 서서 흩어진다', () => {
    const top = new Map<number, number>()
    const aloft = new Map<number, number>()
    const gone = new Map<number, { t: number; lean: number }>()
    let seen = 0
    play(named('메 2'), ({ bodies, troupe }, t, run) => {
      for (const id of EIGHT) {
        const { m, act } = bodies.get(id)!
        const up = troupe.high(id)
        top.set(id, Math.max(top.get(id) ?? 0, up))
        if (up > 0) aloft.set(id, t)
        if (act[3]! > 0 && !gone.has(id)) gone.set(id, { t, lean: tilt(m) })
        if (t > 0.1 - EPS && t < 0.3 + EPS) expect(up, `${id}의 ${t.toFixed(3)}초`).toBeGreaterThan(0.05)
        // 뜬 높이는 땅에서 잰 것이고, 그려진 몸이 그만큼 떠 있다 (맞고 납작해진 만큼은 봐준다)
        if (up > 0) expect(Math.abs(above(place(m, MID)) - up - 0.75 * Math.hypot(m[4]!, m[5]!, m[6]!)), `${id}의 ${t.toFixed(3)}초`).toBeLessThan(0.15)
      }
      if (!same(t, 1 / 3)) return
      for (const { id, x, y } of run.fist!.air) {
        const mid = place(bodies.get(id)!.m, MID)
        expect(Math.hypot(mid.x - x * METER, mid.z - y * METER), `${id}의 자리`).toBeLessThan(0.1)
        seen++
      }
    })
    expect(seen).toBe(8)
    expect(Math.min(...EIGHT.map((id) => top.get(id)!))).toBeGreaterThan(1.4)
    // 확정한 10번의 가장 높은 몸이 2.44m다
    expect(Math.max(...EIGHT.map((id) => top.get(id)!))).toBeLessThan(2.44)
    expect([...gone.keys()].sort()).toEqual([1, 2])
    for (const [id, { t, lean }] of gone) {
      expect(t - aloft.get(id)!, `${id}`).toBeGreaterThan(0)
      expect(t - aloft.get(id)!, `${id}`).toBeLessThan(0.1 + EPS)
      expect(lean, `${id}`).toBeLessThan(15)
    }
  })

  it('「메 2」의 흙먼지는 놈마다 땅에 닿은 장에 인다. 규칙이 떨어졌다고 한 0.33초에는 아직 하나도 없다', () => {
    const landed: number[] = []
    let was: number[] = []
    play(named('메 2'), (stage, t) => {
      const up = EIGHT.filter((id) => stage.troupe.high(id) > 0)
      const dust = stage.marks.filter((m) => m.hue === EARTH)
      for (const id of was.filter((id) => !up.includes(id))) {
        landed.push(id)
        const mid = place(stage.bodies.get(id)!.m, MID)
        expect(dust.filter((d) => Math.hypot(d.x - mid.x, d.z - mid.z) < 0.75).length, `${id}의 둘레`).toBeGreaterThanOrEqual(9)
      }
      was = up
      if (same(t, 1 / 3)) expect([up.length, dust.length]).toEqual([8, 0])
      // 먼지는 적어도 반 초 산다: 그동안은 닿은 놈마다 아홉씩 쌓인다
      if (t < 1.1) expect(dust.length, `${t.toFixed(3)}초`).toBe(9 * landed.length)
    })
    expect(landed.sort()).toEqual(EIGHT)
  })

  it('「메 2」: 주먹 뒤 0.36초에 여덟의 뒤마다 흰 줄이 둘씩 있다. 똑바로 난 놈의 줄은 확정한 10번처럼 거의 눕는다', () => {
    let seen = 0
    play(named('메 2'), (stage, t, run) => {
      const lines = stage.marks.filter((m) => m.on === 'air' && m.shape[0] === SHAPE.streak && m.shape[1] === 0.8)
      if (t < 0.08) expect(lines).toHaveLength(0)
      if (!same(t, 0.3667)) return
      expect(lines).toHaveLength(16)
      for (const { id, x, y } of run.fist!.air) {
        const mine = lines.filter((m) => Math.abs(m.z - 0.1 - y * METER) < EPS)
        expect(mine, `${id}`).toHaveLength(2)
        for (const m of mine) {
          // 몸의 뒤에서, 뜬 몸의 높이에 있다
          expect(x * METER - m.x, `${id}`).toBeGreaterThan(0.4)
          expect(Math.abs(above(m) - 0.75 - stage.troupe.high(id)), `${id}`).toBeLessThan(0.75)
          const lean = (m.turn! * 180) / Math.PI
          if (id === 1) expect([lean > 5, lean < 12], `${lean.toFixed(1)}도`).toEqual([true, true])
        }
        seen++
      }
    })
    expect(seen).toBe(8)
  })

  it.each([30, 60, 120])('세상이 서면 흰 줄은 0.1초에 반이 되고 0.2초에 없어졌다가, 다시 돌면 0.1초에 돌아온다. 몸은 뜬 그대로다: 1초에 %i장', (fps) => {
    const far = FIST_RULE.toss.far / FIST_RULE.toss.t
    /** 던져진 지 s 초인 놈 하나 */
    const thrown = (s: number) => {
      const x = 30 + far * Math.max(0, s)
      return world([{ id: 1, kind: 'grunt', x, y: 0, r: 5 }], s < 0 ? [] : [{ id: 1, x, y: 0, hp: 1, air: { dx: 1, dy: 0, t: s, lie: null } }])
    }
    const half = Math.round(FIST_RULE.toss.t * 30) / 60
    const flown = () => {
      const stage = new Stage()
      for (let i = -30; i <= Math.round(half * 60); i++) stage.step(thrown(i / 60), i ? [] : [{ type: 'fistToss', punch: 1, id: 1, x: 30, y: 0, dx: 1, dy: 0, dead: false }])
      return stage
    }
    const alpha = (stage: Stage) => {
      const lines = stage.marks.filter((m) => m.on === 'air' && m.shape[0] === SHAPE.streak && m.shape[1] === 0.8)
      expect(lines).toHaveLength(2)
      return lines[0]!.alpha!
    }
    const [stood, twin] = [flown(), flown()]
    const [full, high, run] = [alpha(stood), stood.troupe.high(1), thrown(half)]
    expect([full > 0.05, high > 0.5]).toEqual([true, true])
    const hold = (sec: number) => {
      for (let i = 0; i < Math.round(sec * fps); i++) stood.step(run, [], 1 / fps, true)
      return alpha(stood) / full
    }
    expect(hold(0.1)).toBeCloseTo(0.5, 6)
    expect(hold(0.1)).toBeCloseTo(0, 6)
    expect(hold(1.4)).toBe(0)
    expect(stood.troupe.high(1)).toBeCloseTo(high, 6)
    // 서지 않은 판의 같은 때와 견준다. 몸이 땅에 닿기 앞이라 천천히 돌린다
    for (let i = 1; i <= Math.round(0.1 * fps); i++) {
      for (const stage of [stood, twin]) stage.troupe.update(run, [], 1e-4, run.foes, 1 / fps)
      for (const stage of [stood, twin]) stage.step(run, [], 0)
      expect(alpha(stood) / alpha(twin), `${i}째 장`).toBeCloseTo(Math.min(1, i / fps / 0.1), 6)
    }
  })

  it('주인공의 바로 위아래로 난 몸에는 흰 줄이 없다: 줄이 주인공을 가로지른다', () => {
    for (const [dx, dy, lines] of [[0, 1, 0], [0, -1, 0], [1, 0, 2], [-1, 0, 2]] as const) {
      const stage = new Stage()
      const at = (s: number) => [dx, dy].map((d) => d * (30 + FIST_RULE.toss.far * Math.min(1, s / FIST_RULE.toss.t))) as [number, number]
      for (let i = -30; i < 18; i++) {
        const s = Math.max(0, i / 60)
        const [x, y] = at(s)
        const air = i < 0 ? [] : [{ id: 1, x, y, hp: 1, air: { dx, dy, t: Math.min(FIST_RULE.toss.t, s), lie: s < FIST_RULE.toss.t ? null : s - FIST_RULE.toss.t } }]
        stage.step(world([{ id: 1, kind: 'grunt', x, y, r: 5 }], air), i ? [] : [{ type: 'fistToss', punch: 1, id: 1, x, y, dx, dy, dead: false }])
      }
      expect(stage.troupe.high(1)).toBeGreaterThan(1)
      expect(stage.marks.filter((m) => m.shape[0] === SHAPE.streak && m.shape[1] === 0.8), `${dx}, ${dy}`).toHaveLength(lines)
    }
  })

  // 규칙은 벽에 막힌 놈을 그 자리에 둔 채 때만 흘린다: 그놈도 제자리에서 솟았다가 내려온다 (#382)
  it.each([['산 몸', 1], ['쓰러진 몸', 0]] as const)('흰 줄은 던져진 자리에서 0.5m 넘게 간 다음부터 있다: 벽에 막혀 그만큼 못 간 몸에는 없다. 뜬 채 또 던져지면 거기서부터 다시 센다 (%s)', (_, hp) => {
    const { far, t: over } = FIST_RULE.toss
    /** 장과 장 사이에 던진다: 규칙은 던진 걸음에 벌써 한 걸음 옮겨 놓는다 */
    const when = [0.07, 0.385]
    /** 던져진 지 s 초 된 몸이 간 거리 (미터). wall 에서 막힌다 */
    const went = (s: number, wall: number) => Math.min(wall, far * METER * Math.max(0, Math.min(1, s / over)))
    // 두 번 던진다: 저마다 벽까지의 거리와, 줄이 그어지는가
    const cases = [[0, 9, [false, true]], [0.4, 0.47, [false, false]], [0.6, 0, [true, false]], [9, 0.47, [true, false]], [9, 9, [true, true]]] as const
    for (const [dx, dy] of [[1, 0], [0.28, 0.96]] as const) for (const [a, b, drawn] of cases) {
      const stage = new Stage()
      const [lines, top] = [[0, 0], [0, 0]]
      for (let i = -30; i < 57; i++) {
        const t = i / 60
        const n = t > when[1]! ? 1 : 0
        const age = t - when[n]!
        const gone = went(age, [a, b][n]!)
        // 맞은 몸은 날기 앞에 0.15m 밀린다. 거기가 던져진 자리다
        const spot = (n ? 0.3 + went(9, a) : age > 0 ? 0.15 : 0) / METER
        const at = (d: number) => ({ x: 60 + dx * d, y: dy * d })
        const { x, y } = at(spot + gone / METER)
        const air = age > 0 ? [{ id: 1, x, y, hp, air: { dx, dy, t: Math.min(over, age), lie: age < over ? null : age - over } }] : []
        const events = [
          ...(hp || i ? [] : [{ type: 'hit', x, y: y - 5, amt: 20, crit: false, color: '', big: false, src: 'slash', boss: false }, { type: 'kill', x, y, kind: 'grunt', id: 1, region: 6 }]),
          ...(age > 0 && age < 1 / 60 ? [{ type: 'fistToss', punch: 1, id: 1, ...at(spot), dx, dy, dead: !hp }] : []),
        ] as RunEvent[]
        stage.step(world(hp || i < 0 ? [{ id: 1, kind: 'grunt', x, y, r: 5 }] : [], air), events)
        const [up, seen] = [stage.troupe.high(1), stage.marks.filter((m) => m.shape[0] === SHAPE.streak && m.shape[1] === 0.8).length]
        expect(seen, `${dx}, ${a} · ${b}: ${t.toFixed(3)}초, ${gone.toFixed(2)}m`).toBe(up > 0.2 && gone > 0.5 ? 2 : 0)
        lines[n]! += seen
        top[n] = Math.max(top[n]!, up)
      }
      expect([Math.min(...top) > 1.4, lines.map((k) => k > 20)], `${dx}, ${a} · ${b}`).toEqual([true, drawn])
    }
  })

  it('떠 있는 놈을 또 던지면 그 높이와 각에서 이어 난다: 한 장에 0.3m 넘게 튀지 않고, 눕던 몸이 서지 않고, 제 꼭대기까지만 다시 오른다. 흰 줄은 그 몸이 가는 쪽으로 눕고, 흙먼지는 마지막에 땅에 닿은 장에만 인다', () => {
    const { far, t: over } = FIST_RULE.toss
    for (const id of [1, 5, 8]) {
      const stage = new Stage()
      // 주먹마다 맞는 놈이다
      const tosses = [0.08, 0.47, 0.87, 1.27]
      const top = tosses.map(() => 0)
      let [was, lean, dusty] = [0, 0, -1]
      const path: { up: number; since: number; line: number | undefined }[] = []
      for (let i = -30; i < 130; i++) {
        const t = i / 60
        const thrown = tosses.filter((at) => t > at - EPS)
        const age = t - (thrown.at(-1) ?? 9)
        const x = 30 + thrown.reduce((s, at) => s + far * Math.min(1, (t - at) / over), 0)
        const air = thrown.length && age < over + 0.4 ? [{ id, x, y: 0, hp: 1, air: { dx: 1, dy: 0, t: Math.min(over, age), lie: age < over ? null : age - over } }] : []
        const told = (at: number) => t > at - EPS && t - 1 / 60 <= at - EPS
        const events = tosses.flatMap((at) => [
          ...(told(at) ? [{ type: 'fistToss', punch: 1, id, x, y: 0, dx: 1, dy: 0, dead: false }] : []),
          ...(told(at + over) ? [{ type: 'fistFall', id, by: null, x, y: 0 }] : []),
        ])
        stage.step(world([{ id, kind: 'grunt', x, y: 0, r: 5 }], air), events as unknown as RunEvent[])
        const up = stage.troupe.high(id)
        expect(Math.abs(up - was), `${id}의 ${t.toFixed(3)}초`).toBeLessThan(0.3)
        const now = tilt(stage.bodies.get(id)!.m)
        if (thrown.length > 1 && air.length) expect(now, `${id}의 ${t.toFixed(3)}초`).toBeGreaterThan(lean - 2)
        lean = now
        if (thrown.length) top[thrown.length - 1] = Math.max(top[thrown.length - 1]!, up)
        path.push({ up, since: age, line: stage.marks.find((m) => m.shape[0] === SHAPE.streak && m.shape[1] === 0.8)?.turn })
        const dust = stage.marks.filter((m) => m.hue === EARTH).length
        if (dust && dusty < 0) {
          dusty = t
          expect([dust, up, was > 0]).toEqual([9, 0, true])
        }
        was = up
      }
      for (const high of top) expect(Math.abs(high - top[0]!), `${id}: ${top.map((v) => v.toFixed(2))}`).toBeLessThan(0.03)
      expect(dusty, `${id}`).toBeGreaterThan(1.27 + 0.5)
      // 그 장의 앞뒤로 오른 높이가 그때의 빠르기다. 내려올 때도 줄은 1.5m/s로 오르는 만큼은 선다
      let lines = 0
      for (const [i, p] of path.entries()) {
        const [before, after] = [path[i - 1], path[i + 1]]
        if (p.line === undefined || !before?.up || !after?.up || after.since < p.since || p.since < before.since) continue
        const rise = Math.max(1.5, (after.up - before.up) * 30)
        expect(Math.abs(p.line - Math.atan2(rise * RISE, (far * METER) / over)), `${id}의 ${i}째 장`).toBeLessThan(0.005)
        lines++
      }
      expect(lines, `${id}`).toBeGreaterThan(60)
    }
  })

  // 규칙은 주먹이 나간 때에 쓰러졌다고 하고, 몸은 날이 닿은 때(0.08초 뒤)에 던진다. 그 사이의 한 장에 벌떡 섰다가 다시 날았다 (#382)
  it.each([30, 60, 120])('누워 있다가 주먹에 쓰러진 몸은 누운 그대로 날이 닿기를 기다렸다가, 누운 데서 이어 난다: 1초에 %i장', (fps) => {
    const { far, t: over } = FIST_RULE.toss
    /** 던져진 지 s 초 된 몸이 옆으로 간 거리와 규칙의 값 */
    const gone = (s: number) => far * Math.max(0, Math.min(1, s / over))
    const thrown = (s: number) => ({ dx: 1, dy: 0, t: Math.min(over, s), lie: s < over ? null : s - over })
    // 0초의 주먹이 쓰러뜨릴 때, 날아온 놈에 부딪혀 누운 지 0.2초 된 놈과 저도 던져져 날아온 지 0.56초 된 놈. 날아온 놈은 번호가 이른 때(0.53에서 0.55초)에 땅에 닿는 것들이다
    const knocked = { ids: [1, 5, 8], since: 0.2, rest: () => 30, lie: (s: number) => ({ dx: 1, dy: 0, t: over, lie: s }) }
    const flown = { ids: [2, 5, 10], since: 0.56, rest: (s: number) => 10 + gone(s), lie: thrown }
    for (const { id, since, rest, lie } of [knocked, flown].flatMap(({ ids, ...how }) => ids.map((id) => ({ id, ...how })))) {
      const stage = new Stage()
      let [lean, lain, top] = [0, 0, 0]
      for (let i = -fps; i < fps * 0.5; i++) {
        const t = i / fps
        // 날이 닿은 때에 던진다
        const [s, age] = [t + since, t - FIST_GUESS.first]
        const x = rest(s) + gone(age)
        const air = age > -EPS ? [thrown(age)] : s > -EPS ? [lie(Math.max(0, s))] : []
        const events = [{ type: 'hit', x, y: -5, amt: 20, crit: false, color: '', big: false, src: 'slash', boss: false }, { type: 'kill', x, y: 0, kind: 'grunt', id, region: 6 }]
        stage.step(world(i < 0 ? [{ id, kind: 'grunt', x, y: 0, r: 5 }] : [], air.map((air) => ({ id, x, y: 0, hp: i < 0 ? 1 : 0, air }))), i ? [] : (events as RunEvent[]), 1 / fps)
        const now = tilt(stage.bodies.get(id)!.m)
        if (i === 0) expect(stage.troupe.high(id), `${id}가 쓰러질 때`).toBe(0)
        if (i >= 0) {
          expect(now, `${id}의 ${t.toFixed(3)}초`).toBeGreaterThan(lean - 2)
          top = Math.max(top, stage.troupe.high(id))
        } else lain = now
        lean = now
      }
      expect([lain > 70, top > 1.4], `${id}`).toEqual([true, true])
    }
  })

  it('맞고도 걷는 놈의 숫자는 그놈을 따라 걷는다', () => {
    const stage = new Stage()
    for (let i = 0; i < 20; i++) {
      const x = 30 + i
      const hit: RunEvent = { type: 'hit', x, y: -5, amt: 20, crit: false, color: '', big: false, src: 'slash', boss: false }
      stage.step(world([{ id: 7, kind: 'grunt', x, y: 0, r: 5, flash: i ? 0 : FLASH }]), i ? [] : [hit])
      expect(stage.feel.numbers.list.map((p) => +p.at.x.toFixed(6))).toEqual([+(x * METER).toFixed(6)])
    }
  })

  it('웅크렸던 늑대는 몸을 펴고 난다. 나는 몸은 주인공이 어디로 가도 돌아보지 않는다', () => {
    const wolf = (x: number) => ({ id: 3, kind: 'runner', x, y: 0, r: 5, wind: 0.2 })
    const [still, walks] = [new Stage(), new Stage()]
    for (let i = 0; i < 30; i++) for (const stage of [still, walks]) stage.step(world([wolf(40)]), [])
    expect(still.bodies.get(3)!.mask).toBe('crouch')
    for (let i = 0; i < 24; i++) {
      const s = i / 60
      const x = 40 + FIST_RULE.toss.far * Math.min(1, s / FIST_RULE.toss.t)
      const air = [{ id: 3, x, y: 0, hp: 1, air: { dx: 1, dy: 0, t: Math.min(FIST_RULE.toss.t, s), lie: s < FIST_RULE.toss.t ? null : s - FIST_RULE.toss.t } }]
      still.step(world([wolf(x)], air), [])
      walks.step(world([wolf(x)], air, { hero: { x: 100, y: 60 - i * 5, moving: true } }), [])
      const [a, b] = [still, walks].map((stage) => stage.bodies.get(3)!) as [Drawn, Drawn]
      expect([a.mask, b.mask]).toEqual(['wolf', 'wolf'])
      for (const p of [[0, 0, 0], [0, 1.5, 0], [0, 1, 1]] as const) expect(place(b.m, p)).toEqual(place(a.m, p))
    }
  })

  it('「메 3」: 날아온 놈에 부딪힌 2는 뜨지 않고 그 자리에 누웠다가 다시 선다', () => {
    const { pos } = MODELS.goat!.make().bake()
    let [seen, was] = [0, 0]
    play(named('메 3'), ({ bodies, troupe }, t) => {
      expect(troupe.high(2), `${t.toFixed(3)}초`).toBe(0)
      const { m } = bodies.get(2)!
      if (t < 0.28) expect(tilt(m), `${t.toFixed(3)}초`).toBeLessThan(30)
      if (same(t, 0.42)) {
        let low = 9
        for (let i = 0; i < pos.length; i += 3) low = Math.min(low, above(place(m, [pos[i]!, pos[i + 1]!, pos[i + 2]!])))
        expect(low).toBeLessThan(0.2)
        expect(low).toBeGreaterThan(-0.05)
        expect(tilt(m)).toBeGreaterThan(70)
        seen++
      }
      // 0.70초에 목록에서 빠지면 벌떡 서지 않고, 0.15초에 걸쳐 선다
      if (t > 0.6) expect(was - tilt(m), `${t.toFixed(3)}초`).toBeLessThan(15)
      was = tilt(m)
      if (t > 0.87) {
        expect(was, `${t.toFixed(3)}초`).toBeLessThan(15)
        seen++
      }
    })
    expect(seen).toBeGreaterThan(20)
  })

  it('부딪혀 누웠다가 서던 놈이 또 부딪히면 서던 각에서 이어 눕는다', () => {
    const { t: over } = FIST_RULE.toss
    const { lie } = FIST_GUESS
    // 눕기가 끝나고 서는 데 0.15초다. 그 가운데에 또 부딪힌다
    const again = lie + 0.075
    const stage = new Stage()
    let [was, lain, half] = [0, 0, 0]
    for (let i = -30; i < 60; i++) {
      const t = i / 60
      const since = t > again - EPS ? t - again : t
      const down = i >= 0 && since < lie
      stage.step(world([{ id: 2, kind: 'grunt', x: 40, y: 0, r: 5 }], down ? [{ id: 2, x: 40, y: 0, hp: 1, air: { dx: 1, dy: 0, t: over, lie: since } }] : []), [])
      const now = tilt(stage.bodies.get(2)!.m)
      if (half) expect(now, `${t.toFixed(3)}초`).toBeGreaterThan(was - 1)
      if (t < again && t + 1 / 60 >= again) half = now
      if (t > 0.2 && t < 0.3) lain = now
      // 다 눕는 데 0.1초다
      if (t > again + 0.1) expect(now, `${t.toFixed(3)}초`).toBeCloseTo(lain, 1)
      if (t > again + 0.3) break
      was = now
    }
    expect([lain > 70, half > 25, half < 60], `${half.toFixed(0)}도`).toEqual([true, true, true])
  })

  it('「메 3」의 흙먼지는 날아와 땅에 닿은 1과 3에게만 인다: 제자리에 넘어진 2에게는 없다', () => {
    const landed = new Set<number>()
    const up = new Set<number>()
    play(named('메 3'), ({ marks, troupe }, t) => {
      for (const id of [1, 2, 3])
        if (troupe.high(id) > 0) up.add(id)
        else if (up.has(id)) landed.add(id)
      if (t < 1.1) expect(marks.filter((m) => m.hue === EARTH).length, `${t.toFixed(3)}초`).toBe(9 * landed.size)
    })
    expect([...landed].sort()).toEqual([1, 3])
  })

  it('「날아가는 놈에게서」: 0.20초의 고리는 뜬 몸의 바로 아래에서 퍼지고, 그놈의 숫자는 뜬 몸의 머리 위에 있다', () => {
    let seen = 0
    play(named('날아가는 놈에게서'), (stage, t) => {
      if (!same(t, 0.2)) return
      const rings = lit(stage, SHAPE.shock, true)
      expect(rings).toHaveLength(1)
      const mid = place(stage.bodies.get(1)!.m, MID)
      expect(Math.hypot(rings[0]!.x - mid.x, rings[0]!.z - mid.z)).toBeLessThan(0.1)
      const up = stage.troupe.high(1)
      expect(up).toBeGreaterThan(1)
      expect(above(stage.feel.numbers.list.find((p) => p.id === 1)!.at)).toBeCloseTo(1.25 + up, 6)
      seen++
    })
    expect(seen).toBe(1)
  })

  it('1초에 30장 · 60장 · 120장으로 틀어도, 규칙이 옮기는 동안 같은 때의 높이와 넘어간 각이 같다', () => {
    let seen = 0
    for (const clip of PUNCHES.filter((c) => c.steps.some((s) => s.events.some((e) => e.type === 'fistToss')))) {
      const poses = [30, 60, 120].map((fps) => {
        const out = new Map<string, { t: number; up: number; roll: number; lean: number }>()
        play(clip, ({ bodies, troupe }, t, run) => {
          if (Math.abs(t * 30 - Math.round(t * 30)) > EPS) return
          const { bodies: alive, fallen } = troupe as unknown as { bodies: Map<number, { roll: number }>; fallen: { id: number; roll: number }[] }
          // 쓰러진 몸은 땅에 닿은 뒤로 곧게 서서 흩어진다: 떠 있는 동안만 견준다
          for (const { id, hp } of run.fist!.air) if (hp > 0 || troupe.high(id) > 0) out.set(`${clip.name} ${Math.round(t * 30)} ${id}`, { t, up: troupe.high(id), roll: (alive.get(id) ?? fallen.find((b) => b.id === id)!).roll, lean: tilt(bodies.get(id)!.m) })
        }, fps)
        return out
      })
      for (const [key, a] of poses[0]!)
        for (const other of poses.slice(1)) {
          const b = other.get(key)!
          expect(Math.abs(b.up - a.up), key).toBeLessThan(1e-4)
          expect(Math.abs(b.roll - a.roll), key).toBeLessThan(1e-4)
          // 그려진 각에는 맞고 휜 것이 섞여 있다: 던져진 뒤 0.12초 안에 다 풀린다
          expect(Math.abs(b.lean - a.lean), key).toBeLessThan(a.t < 0.2 - EPS ? 6 : 0.5)
          seen++
        }
    }
    expect(seen).toBeGreaterThan(200)
  })
})

describe('뜬 몸에 붙는 빛', () => {
  const lifted = (id: number) => id * 0.1

  it('「메 2」의 벼락은 줄의 두 끝이 저마다 제 놈의 높이에 있고, 튀는 빛살도 그렇다', () => {
    const [flat, high] = [new Stage(() => 0), new Stage(lifted)]
    const clip = named('메 2')
    const burst = clip.steps.flatMap((s) => s.events).find((e) => e.type === 'fistBurst')!
    /** 벼락이 닿는 자리: 화면의 가로와 세로 */
    const spot = (id: number, [x, y]: readonly [number, number]) => [x * METER, (land.height(x * METER, y * METER) + 0.8 + lifted(id)) * RISE - y * METER * DEEP]
    const close = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!) < 1e-6
    let seen = 0
    for (const { t, run, events } of frames(clip)) {
      for (const stage of [flat, high]) stage.step(run, events)
      if (!same(t, 0.1833)) continue
      const bolts = lit(high, SHAPE.bolt, true)
      const [twigs, lines] = [bolts.slice(0, 4), bolts.slice(4)]
      for (const m of twigs) expect(ends(m).some((p) => close(p, spot(burst.from!, [burst.x, burst.y])))).toBe(true)
      expect(lines).toHaveLength(3)
      const path = [burst.from!, ...burst.hops.map((h) => h.id)]
      expect(new Set(path).size).toBe(4)
      lines.forEach((m, i) => {
        const [a, b] = ends(m)
        expect(close(a, spot(path[i]!, burst.hops[i]!.from)), `${i + 1}째 줄의 시작`).toBe(true)
        expect(close(b, spot(path[i + 1]!, burst.hops[i]!.to)), `${i + 1}째 줄의 끝`).toBe(true)
      })
      // 빛살은 놈마다 땅의 번쩍임 하나와 줄 여섯이고, 켠 차례대로 그려진다
      const rays = [flat, high].map((s) => lit(s, SHAPE.streak, true))
      const glows = lit(high, SHAPE.glow, true)
      expect([glows.length, rays[1]!.length]).toEqual([4, 24])
      glows.forEach((m, i) => expect(above(m), `${path[i]}의 번쩍임`).toBeCloseTo(0.05 + lifted(path[i]!), 6))
      rays[1]!.forEach((m, i) => expect(m.y - rays[0]![i]!.y, `${i}째 빛살`).toBeCloseTo(lifted(path[Math.floor(i / 6)]!), 6))
      seen++
    }
    expect(seen).toBe(1)
  })

  it('「메 2」의 별과 튀는 짚과 숫자는 저마다 제 놈의 높이만큼 올라간다. 숫자는 뜬 뒤에도 그놈을 따라간다: 주먹에 쓰러져 나는 몸의 것도 빈 땅에 남지 않는다', () => {
    let k = 0.1
    const [flat, high] = [new Stage(() => 0), new Stage((id) => id * k)]
    const clip = named('메 2')
    let [stars, pops, moved, dead] = [0, 0, 0, 0]
    for (const { t, run, events } of frames(clip)) {
      if (t > 0.25) k = 0.3
      for (const stage of [flat, high]) stage.step(run, events)
      const [low, up] = [lit(flat, SHAPE.burst, false), lit(high, SHAPE.burst, false)]
      expect(up).toHaveLength(low.length)
      if (same(t, 0.0833)) {
        // 짚은 놈마다 몇 가닥씩, 맞은 차례대로 튄다
        const straws = [flat, high].map((s) => s.marks.filter((m) => !m.fist && String(m.hue) === '1.25,0.95,0.5')) as [Marked[], Marked[]]
        const rose = straws[1].map((m, i) => +(m.y - straws[0][i]!.y).toFixed(3))
        expect(new Set(rose)).toEqual(new Set(EIGHT.map((id) => +lifted(id).toFixed(3))))
      }
      if (same(t, 0.0833))
        for (const [i, m] of up.entries()) {
          // 막 뜬 별의 주인: 별은 주인공 쪽으로 0.2m 나온 데서 터진다
          const [who, next] = clip.foes.map(({ id }) => {
            const [x, y] = where(clip, id, t).map((v) => v * METER) as [number, number]
            const far = Math.hypot(x, y)
            return { id, gap: Math.hypot(m.x - x + (x / far) * 0.2, m.z - y + (y / far) * 0.2) }
          }).sort((a, b) => a.gap - b.gap) as [{ id: number; gap: number }, { id: number; gap: number }]
          expect([who.gap < 0.15, next.gap > 0.25]).toEqual([true, true])
          expect(m.y - low[i]!.y, `${who.id}의 별`).toBeCloseTo(lifted(who.id), 6)
          stars++
        }
      const [a, b] = [flat, high].map((s) => s.feel.numbers.list) as [Feel['numbers']['list'], Feel['numbers']['list']]
      expect(b.map((p) => p.id)).toEqual(a.map((p) => p.id))
      for (const [i, p] of b.entries()) {
        const alive = run.foes.some((f) => f.id === p.id)
        const body = [...run.foes, ...run.fist!.air].find((f) => f.id === p.id)
        // 다 누워 목록에서 빠진 몸의 숫자는 그 자리에 남는다
        expect(p.at.y - a[i]!.at.y, `${t.toFixed(3)}초 ${p.id}의 숫자`).toBeCloseTo(p.id! * k, 6)
        if (body) expect([p.at.x, p.at.z], `${t.toFixed(3)}초 ${p.id}의 숫자`).toEqual([body.x * METER, body.y * METER])
        if (k > 0.1) alive ? moved++ : dead++
        else pops++
      }
    }
    expect([stars > 7, pops > 20, moved > 20, dead > 20]).toEqual([true, true, true, true])
  })

  it('어느 편에서도 땅에 누운 고리 · 호 · 날은 뜬 높이를 따르지 않는다: 맞는 넓이라 그 자리에 남는다. 첫 조각의 신발은 맞은 몸 앞에 서는 날이라 그놈만큼 올라간다', () => {
    const LAID: readonly number[] = [SHAPE.shock, SHAPE.ring, SHAPE.sickle, SHAPE.flank, SHAPE.cut]
    const used = new Set<number>()
    const stands = (m: Marked) => m.on === 'air' && m.shape[0] === SHAPE.sickle
    let stood = 0
    for (const clip of CLIPS) {
      const [flat, high] = [new Stage(() => 0), new Stage(lifted)]
      let one = { t: Infinity, stop: null as number | null }
      for (const { t, run, events } of frames(clip)) {
        for (const e of events) if (e.type === 'fistBurst' && e.relic === 'hermes' && e.pieces === 1) one = { t, stop: e.arcs[0]!.stop }
        for (const stage of [flat, high]) stage.step(run, events)
        const [low, up] = [flat, high].map((s) => s.marks.filter((m) => LAID.includes(m.shape[0]))) as [Marked[], Marked[]]
        const who = `${clip.name} ${t.toFixed(3)}초`
        expect(up.filter((m) => !stands(m)), who).toEqual(low.filter((m) => !stands(m)))
        for (const m of up) if (!stands(m)) used.add(m.shape[0])
        const [a, b] = [low, up].map((l) => l.filter(stands)) as [Marked[], Marked[]]
        // 0.11초에 닿는다: 그때부터는 다 올라가 있다
        if (b.length && t > one.t + 0.11) {
          expect(b.map((m, i) => m.y - a[i]!.y), who).toEqual([expect.closeTo(one.stop === null ? 0 : lifted(one.stop), 6)])
          stood++
        }
      }
    }
    expect(used).toEqual(new Set(LAID))
    expect(stood).toBeGreaterThan(20)
  })
})

describe('큰 몬스터', () => {
  const CORE = { core: { id: 'megingjord', part: 2 } }
  const elite = (more: object = {}) => ({ id: 8, kind: 'elite', x: 60, y: 0, r: 10, ...more })
  /** 반 초 세워 다 자란 놈들 */
  const stand = (...foes: object[]) => {
    const stage = new Stage()
    for (let i = 0; i < 30; i++) stage.step(world(foes), [])
    return stage
  }
  /** 몸을 카메라 쪽으로 당기는 깊이. 셰이더(draw.ts)의 PULL 줄과 같은 셈이다: 그 줄이 그대로인지는 첫 시험이 본다 */
  const PULL = 'gl_Position.z += projectionMatrix[2][2] * (instanceMatrix[0][3] - (w.y - instanceMatrix[2][3]) * instanceMatrix[1][3]);'
  const pull = (m: M, y: number) => m[3]! - (y - m[11]!) * m[7]!
  /** 여덟 쪽 (땅에서 길이 1) */
  const WAYS = Array.from({ length: 8 }, (_, i) => [Math.cos, Math.sin].map((of) => +of((i * Math.PI) / 4).toFixed(9)) as [number, number])

  it('같은 번호의, 유물 지닌 정예의 1.7배로 선다', () => {
    for (const id of [1, 8, 90]) {
      const tall = (more: object) => {
        const { m } = stand(elite({ id, ...more })).bodies.get(id)!
        return Math.hypot(m[4]!, m[5]!, m[6]!)
      }
      expect(tall(CORE) / tall({ relic: 'mjolnir', pack: 0 }), `${id}`).toBeCloseTo(1.7, 6)
      for (const pack of [0, 1]) expect(stand(elite({ id, ...CORE, pack })).bodies.get(id)!.mask).toBe('eliteGoat')
    }
  })

  it('troupe.core 는 그려진 몸의 가슴이다: 여덟 쪽 어디서 어디를 보고 젖혀도, 주인공 아래쪽에서 물려 그려지는 동안에도 떨어지지 않는다. back 은 가슴이 물려 그려진 깊이다', () => {
    for (const [x, y] of WAYS)
      for (const blow of [undefined, { t: 0.05, total: 0.7, x: 0, y: 0 }, { t: 0.4, total: 0.7, x: 30, y: 30 }]) {
        const stage = stand(elite({ ...CORE, x: x * 60, y: y * 60, blow }))
        const { m } = stage.bodies.get(8)!
        const [chest, core] = [place(m, CHEST), stage.troupe.core!]
        expect(Math.hypot(core.x - chest.x, core.y - chest.y, core.z - chest.z)).toBeLessThan(1e-9)
        expect(above(core)).toBeGreaterThan(1)
        expect(core.back).toBeCloseTo(-pull(m, core.y), 9)
        expect([core.back === 0, core.back > 1.2]).toEqual([y <= 0, y > 0])
        // 아래쪽에 선 것만 물린다: 발은 그 자리에 두고 키만큼 뒤로 눕힌다
        expect(m[7]! > 0, `${x}, ${y}`).toBe(y > 0)
        // 이보다 더 물리면 몸이 땅에 묻힌다
        expect(m[7]!).toBeLessThan(1 / DEEP)
        const feet = place(m, [0, 0, 0])
        if (y > 0) expect(m[11]).toBeCloseTo(land.height(x * 60 * METER, y * 60 * METER), 9)
        if (y > 0 && !blow) expect(Math.abs(pull(m, feet.y))).toBeLessThan(0.2)
      }
  })

  // 가슴에는 마지막 조각이 제 빛깔로 놓인다. 삼킨 유물의 금빛까지 겹치면 하얗게 씻겨 무슨 조각인지 안 보인다 (#382)
  it('가슴과 발치에 금빛이 없다. 유물을 삼킨 여느 정예는 젖혀진 가슴에서도 샌다', () => {
    const blow = { t: 0.4, total: 0.7, x: 30, y: 30 }
    const glows = (stage: Stage) => stage.marks.filter((d) => d.shape[0] === SHAPE.glow)
    expect(glows(stand(elite({ ...CORE, blow })))).toEqual([])
    const stage = stand(elite({ relic: 'mjolnir', pack: 0, blow }))
    const [floor, heart, ...more] = glows(stage)
    expect([floor!.on, heart!.on, more.length]).toEqual(['ground', 'shade', 0])
    const chest = place(stage.bodies.get(8)!.m, CHEST)
    for (const k of ['x', 'y', 'z'] as const) expect(heart![k]).toBeCloseTo(chest[k], 9)
  })

  it('쓰러진 장부터 가슴이 없다. 쓰러졌다는 말 없이 사라져도, 화면 밖이어도 없고, 번호가 달라져 다시 오면 다시 있다', () => {
    const stage = stand(elite(CORE))
    expect(stage.troupe.core).not.toBeNull()
    stage.step(world([]), [{ type: 'kill', x: 60, y: 0, kind: 'elite', id: 8, region: 6 } as RunEvent])
    // 쓰러진 몸은 아직 서 있다
    expect([stage.troupe.core, stage.bodies.has(8)]).toEqual([null, true])
    stage.step(world([elite({ ...CORE, id: 9 })]), [])
    expect(stage.troupe.core).not.toBeNull()
    stage.step(world([]), [])
    expect(stage.troupe.core).toBeNull()
    expect(stand(elite({ ...CORE, x: -(12.5 + 5.6) / METER })).troupe.core).toBeNull()
  })

  it('머리와 그림자가 화면에 걸치는 데까지 그린다: 왼쪽으로 5.2m, 아래로 7.5m. 여느 정예는 전과 같다', () => {
    const seen = (more: object, left: number, down: number) => stand(elite({ ...more, x: left && -(12.5 + left) / METER, y: down && (14 + down) / METER })).bodies.has(8)
    expect([seen(CORE, 5.1, 0), seen(CORE, 5.3, 0), seen(CORE, 0, 7.4), seen(CORE, 0, 7.6)]).toEqual([true, false, true, false])
    const old = { relic: 'mjolnir' }
    expect([seen(old, 3.4, 0), seen(old, 3.6, 0), seen(old, 0, 4.4), seen(old, 0, 4.6)]).toEqual([true, false, true, false])
  })

  it('숫자는 큰 몸의 머리 위에 뜬다. 쓰러뜨린 한 방도 그렇다', () => {
    for (const [more, tall] of [[{}, 1.8], [CORE, 1.8 * 1.7]] as const) {
      const stage = stand(elite(more))
      const hit = { type: 'hit', x: 60, y: -10, amt: 9, crit: false, color: '#ffffff', big: true, src: 'fistBolt', boss: false } as RunEvent
      stage.step(world([elite({ ...more, flash: FLASH })]), [hit])
      expect(above(stage.feel.numbers.list[0]!.at)).toBeCloseTo(tall, 6)
      stage.feel.numbers.clear()
      stage.step(world([]), [hit, { type: 'kill', x: 60, y: 0, kind: 'elite', id: 8, region: 6 } as RunEvent])
      expect(stage.feel.numbers.list[0]!.tall).toBeCloseTo(tall, 6)
    }
  })

  /** 주인공이 가려지는 몫. 주인공은 땅의 (0, 0)에 선 가로 0.6m · 키 1.75m의 판이고, 카메라 쪽으로 당겨 그린다 */
  const cover = ({ pos, idx }: Baked, m: M) => {
    const [cols, rows, foot] = [18, 42, land.height(0, 0) * RISE]
    const [dx, dy] = [0.6 / cols, (1.75 * RISE) / rows]
    const n = pos.length / 3
    const [U, V, D] = [new Float32Array(n), new Float32Array(n), new Float32Array(n)]
    for (let i = 0; i < n; i++) {
      const p = place(m, [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!])
      U[i] = p.x + 0.3
      V[i] = p.y * RISE - p.z * DEEP - foot
      D[i] = p.z * RISE + p.y * DEEP + pull(m, p.y)
    }
    const near = new Float32Array(cols * rows).fill(-1e9)
    for (let t = 0; t < idx.length; t += 3) {
      const [i, j, k] = [idx[t]!, idx[t + 1]!, idx[t + 2]!]
      const [x0, x1] = [Math.max(0, Math.ceil(Math.min(U[i]!, U[j]!, U[k]!) / dx - 0.5)), Math.min(cols - 1, Math.floor(Math.max(U[i]!, U[j]!, U[k]!) / dx - 0.5))]
      const [y0, y1] = [Math.max(0, Math.ceil(Math.min(V[i]!, V[j]!, V[k]!) / dy - 0.5)), Math.min(rows - 1, Math.floor(Math.max(V[i]!, V[j]!, V[k]!) / dy - 0.5))]
      const det = (V[j]! - V[k]!) * (U[i]! - U[k]!) + (U[k]! - U[j]!) * (V[i]! - V[k]!)
      if (x0 > x1 || y0 > y1 || Math.abs(det) < 1e-12) continue
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const [u, v] = [(x + 0.5) * dx - U[k]!, (y + 0.5) * dy - V[k]!]
          const a = ((V[j]! - V[k]!) * u + (U[k]! - U[j]!) * v) / det
          const b = ((V[k]! - V[i]!) * u + (U[i]! - U[k]!) * v) / det
          if (a >= 0 && b >= 0 && a + b <= 1) near[y * cols + x] = Math.max(near[y * cols + x]!, a * D[i]! + b * D[j]! + (1 - a - b) * D[k]!)
        }
    }
    let hid = 0
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (near[y * cols + x]! > (((y + 0.5) * dy + foot) / RISE) * DEEP + HERO_NEAR) hid++
    return hid / (cols * rows)
  }
  /** 물리지 않고 그렸다면 */
  const unsunk = (m: M) => Array.from(m, (v, i) => (i === 7 || i === 11 ? 0 : v))

  it('여덟 쪽 1m에서 7m 어디에 서도 주인공을 지금의 정예(33%)보다 많이 가리지 않는다. 물리지 않으면 넘는다', { timeout: 60_000 }, () => {
    expect(source).toContain(PULL)
    const baked = MODELS.eliteGoat!.make().bake()
    let [worst, loose] = [0, 0]
    for (const [x, y] of WAYS)
      for (let far = 1; far <= 7; far++) {
        const { m } = stand(elite({ ...CORE, x: (x * far) / METER, y: (y * far) / METER })).bodies.get(8)!
        worst = Math.max(worst, cover(baked, m))
        loose = Math.max(loose, cover(baked, unsunk(m)))
      }
    expect(worst).toBeLessThanOrEqual(0.33)
    expect(loose).toBeGreaterThan(0.6)
  })

  it('나에게 붙어 있다가 바로 아래로 날아가는 놈도 그렇다', { timeout: 60_000 }, () => {
    const baked = MODELS.goat!.make().bake()
    const { far, t: over } = FIST_RULE.toss
    let [worst, loose, seen] = [0, 0, 0]
    for (let id = 1; id <= 6; id++) {
      const stage = stand({ id, kind: 'grunt', x: 0, y: 15, r: 5 })
      for (let i = 0; i < 39; i++) {
        const s = i / 60
        const y = 15 + far * Math.min(1, s / over)
        stage.step(world([{ id, kind: 'grunt', x: 0, y, r: 5 }], [{ id, x: 0, y, hp: 1, air: { dx: 0, dy: 1, t: Math.min(over, s), lie: s < over ? null : s - over } }]), [])
        if (i % 2 || !stage.troupe.high(id)) continue
        const { m } = stage.bodies.get(id)!
        worst = Math.max(worst, cover(baked, m))
        loose = Math.max(loose, cover(baked, unsunk(m)))
        seen++
      }
    }
    expect(seen).toBeGreaterThan(80)
    expect(worst).toBeLessThanOrEqual(0.33)
    expect(loose).toBeGreaterThan(0.45)
  })
})

describe('주먹과 함께 도는 니케의 날', () => {
  /** 주먹의 날(feel.ts)과 니케의 날(fist-light.ts) */
  const pair = (stage: Stage) => [lit(stage, SHAPE.cut, false), stage.marks.filter((m) => m.fist && (m.shape[0] === SHAPE.flank || m.shape[0] === SHAPE.cut))] as const

  it('「니 1」: 양옆의 날은 주먹의 날과 같은 때에 나와 같은 때에 지고, 크기와 높이가 같다. 기울지 않는다', () => {
    let seen = 0
    play(named('니 1'), (stage, t) => {
      const [[punch], sides] = pair(stage)
      expect(sides, `${t.toFixed(3)}초`).toHaveLength(punch ? 2 : 0)
      for (const m of sides) {
        expect([m.x, m.y, m.z, m.w, m.h, m.near, m.shape[0], m.shape[1], m.turn]).toEqual([punch!.x, punch!.y, punch!.z, punch!.w, punch!.h, punch!.near, SHAPE.flank, punch!.shape[1], 0])
        expect(m.shape[3] % 2).toBeCloseTo(punch!.shape[3] % 2, 6)
      }
      seen += sides.length
    })
    expect(seen).toBeGreaterThan(20)
  })

  it('「혼자 온 덩치」: 주먹의 날과 엇갈려 기운 날이 하나 더 있다. 팔이 바뀌어도 늘 반대로 기울고 거꾸로 돈다', () => {
    const clip = named('혼자 온 덩치')
    const first = clip.steps.find((s) => s.t === 0)!.events.filter((e) => e.type === 'swing' || e.type === 'fistSides') as unknown as RunEvent[]
    const stage = new Stage()
    const ways = new Set<number>()
    for (let i = -30; i < 90; i++) {
      const due = [0, 0.39, 0.78].filter((at) => i / 60 > at - EPS && (i - 1) / 60 <= at - EPS)
      stage.step(world(clip.foes), due.flatMap(() => first))
      const [punch, again] = pair(stage)
      expect(again).toHaveLength(punch.length)
      punch.forEach((p, n) => {
        const m = again[n]!
        expect(Math.abs(p.turn!)).toBeGreaterThan(0.2)
        expect(p.turn! + m.turn!).toBeCloseTo(0, 6)
        expect(p.shape[3] > 1.5).toBe(m.shape[3] < 1.5)
        expect([m.shape[0], m.shape[1]]).toEqual([p.shape[0], p.shape[1]])
        ways.add(Math.sign(p.turn!))
      })
    }
    expect(ways.size).toBe(2)
  })
})

it('미리 나가는 주먹에는 별도 숫자도 소리도 멈칫도 없고, 팔이 움직이지 않는다', () => {
  const early = PUNCHES.filter((c) => c.name.startsWith('미리'))
  expect(early).toHaveLength(5)
  for (const clip of early) {
    const stage = new Stage()
    let drawn = 0
    for (const { run, events } of frames(clip)) {
      stage.step(run, events)
      expect([lit(stage, SHAPE.burst, false).length, lit(stage, SHAPE.cut, false).length, stage.feel.numbers.list.length, stage.feel.hold], clip.name).toEqual([0, 0, 0, 0])
      expect(readHero(run, events, land).slash, clip.name).toBeUndefined()
      drawn += stage.marks.filter((m) => m.fist).length
    }
    expect(stage.heard, clip.name).toEqual([])
    expect(drawn, clip.name).toBeGreaterThan(10)
  }
})

// 쓰러지면 3.4초 뒤에, 다시 하기를 누르면 바로 다음 걸음에 성소에서 일어난다. 앞 목숨의 벼락과 떠 있던 높이가 남으면 그 화면의 빈 땅에 뜬다 (#382)
describe('책을 든 판에서 쓰러지거나 다시 하면', () => {
  it.each(['쓰러진다', '다시 한다'])('%s: 일어선 걸음부터 앞 목숨의 빛도 흙먼지도 하나도 없고, 떠 있는 몸도 쓰러진 몸도 없다', { timeout: 30_000 }, (how) => {
    let s = 5
    const night = new Night(() => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32, { book: ['mjolnir', 'aegis', 'megingjord', 'megingjord'], endless: true })
    const { run } = night
    const stage = new Stage()
    const met = new Set<number>()
    /** 규칙은 떨어졌다고 했는데 그려진 몸은 아직 떠 있는 놈: 땅에 닿으면 흙먼지가 일 차례다 */
    const falling = new Set<number>()
    const go = () => {
      if (night.asking) night.pick(night.botPick())
      const events = night.step(1 / 60, night.botMove())
      stage.step(run, events)
      for (const f of run.foes) met.add(f.id)
      for (const e of events) if (e.type === 'fistFall' && e.by === null) falling.add(e.id)
      for (const id of falling) if (!(stage.troupe.high(id) > 0)) falling.delete(id)
      return events
    }
    const lights = () => stage.marks.filter((m) => m.fist).length
    const flying = () => [...met].filter((id) => stage.troupe.high(id) > 0.3).length
    const dust = () => stage.marks.filter((m) => m.hue === EARTH).length
    const dead = () => (stage.troupe as unknown as { fallen: unknown[] }).fallen.length
    // 벼락과 고리가 켜져 있고, 몸이 떠 있고, 곧 떨어져 흙먼지를 낼 놈이 있고, 앞서 떨어진 놈의 먼지와 쓰러진 몸이 남은 장까지 간다
    for (let i = 0; i < 60 * 60 && !(lights() > 9 && flying() && falling.size && dust() && dead()); i++) go()
    expect(lights()).toBeGreaterThan(9)
    for (const some of [flying, () => falling.size, dust, dead]) expect(some()).toBeGreaterThan(0)
    if (how === '쓰러진다') run.hero.hp = -1e6
    else night.restart()
    const { life } = run
    let events = go()
    for (let i = 0; i < 300 && !events.some((e) => e.type === 'revive'); i++) events = go()
    expect([run.life, lights(), run.fist!.air.length, dust(), dead()]).toEqual([life + 1, 0, 0, 0, 0])
    // 앞 목숨의 주먹에서 뒤늦게 터지는 유물도, 떠 있던 몸이 뒤늦게 떨어지며 일으키는 흙먼지도 없다: 새 주먹이 나갈 때까지 비어 있다
    let empty = 0
    for (; empty < 120 && !events.some((e) => e.type === 'swing'); empty++) {
      expect([lights(), flying(), dust(), dead(), events.filter((e) => e.type === 'fistBurst').length]).toEqual([0, 0, 0, 0, 0])
      events = go()
    }
    // 떠 있던 몸이 땅에 닿기까지(0.62초)보다 길게 봤다
    expect(empty).toBeGreaterThan(40)
  })
})
