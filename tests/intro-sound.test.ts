import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'

import type { Audio } from '../src/audio/audio'
import { BEAR_TIME } from '../src/game/bear'
import type { Hero } from '../src/look3d/hero'
import type { Bear } from '../src/look3d/intro/bear'
import type { Cast } from '../src/look3d/intro/film'
import { Loose } from '../src/look3d/intro/loose'
import { MIMICS } from '../src/look3d/intro/mimics'
import { T } from '../src/look3d/intro/script'
import { heard, MAKE, Score, Sound, type Noise } from '../src/look3d/intro/sound'
import { Stage } from '../src/look3d/intro/stage'
import { Land, METER, viewOf } from '../src/look3d/land'
import { Mover } from '../src/look3d/moves'
import { PACKS } from '../src/look3d/pack'
import { Night, REGION } from '../src/look3d/start'

const DT = 1 / 60

/** 데모(night.ts)가 하는 차례 그대로 세운 판과 그 무대. 화면은 없다 */
function open() {
  let s = 7
  const night = new Night(() => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32, { bear: true })
  const view = viewOf(1280, 720)
  night.run.spawnRadius = view.spawn
  night.half = { x: view.half.x / METER, y: view.half.z / METER }
  const land = new Land(night.run.map, REGION)
  const batch = () => ({ add() {}, clear() {}, count: 0, mesh: new THREE.Object3D() })
  const hero = { mover: new Mover(() => 0, PACKS.book), parts: [0, 1, 2, 3].map(() => ({ count: 0 })), update() {} } as unknown as Hero
  const bear = { x: 0, z: 0, yaw: 0, pose: {}, gone: 0, flash: 0, lit: 1, shown: false, world: () => [0, 1, 0] } as unknown as Bear
  const stage = new Stage({ painter: { batch }, land, hero, bear, book: new Loose(hero, []), troupe: { update() {} } } as unknown as Cast, 16 / 9)
  return { night, stage, hero }
}
type Heard = [t: number, name: Noise, far: number]
/** 이번 걸음에 적힌 것을 꺼낸다 */
const take = (stage: Stage, t: number) => stage.score.calls.splice(0).map(([name, far]): Heard => [t, name, far])

describe('인트로의 악보', () => {
  it('대본: 쿵과 느낌표가 제때 나고, 땅이 울릴 때마다 발소리가 나고, 다가올수록 커지고, 풀벌레는 첫 쿵에 그친다', () => {
    const { stage } = open()
    const thumps: number[] = []
    const { dirt } = stage.film
    const { thump } = dirt
    dirt.thump = (...a) => (thumps.push(stage.film.t), thump.apply(dirt, a))
    stage.dawn()
    const all: Heard[] = []
    let [quiet, wind] = [0, 0]
    while (stage.filming) {
      stage.play(DT)
      all.push(...take(stage, stage.film.t))
      if (stage.score.beds.bugs) quiet = stage.film.t
      if (stage.score.beds.wind) wind = stage.film.t
    }
    const steps = all.filter(([, name]) => name === 'step')
    // 보이지 않는 발소리 둘에, 앞발이 땅을 울린 때마다 하나씩
    const due = [...T.thud, ...thumps].sort((a, b) => a - b)
    expect(thumps.length).toBeGreaterThan(5)
    expect(steps.length).toBe(due.length)
    steps.forEach(([t], i) => expect(Math.abs(t - due[i]!), `${i + 1}번째 쿵 ${t}`).toBeLessThan(DT * 1.1))
    const rest = all.filter(([, name]) => name !== 'step')
    expect(rest.map(([, name]) => name)).toEqual(['bang', 'roar', 'growl'])
    for (const [i, at] of [T.bang, T.roar, T.over].entries()) expect(Math.abs(rest[i]![0] - at), rest[i]![1]).toBeLessThan(DT * 1.1)
    const loud = steps.map(([, name, far]) => 20 * Math.log10(heard(name, far)))
    expect(loud.at(-1)! - loud[0]!).toBeGreaterThan(6)
    expect(heard('step', steps.find(([t]) => t >= T.thud[1]!)![2])).toBeGreaterThan(heard('step', steps[0]![2]))
    expect(Math.abs(quiet - T.thud[0]!)).toBeLessThan(DT * 1.1)
    expect(T.over - wind).toBeLessThan(DT * 1.1)
    expect(stage.score.beds).toEqual({ bugs: 0, wind: 0 })
  })

  it('싸움: 내리치는 걸음마다 쿵이 나고, 무너질 때 짚이 한 번 쏟아지고, 1초 뒤부터 음악이 돌아올 때까지 풀벌레가 운다', () => {
    const { night, stage } = open()
    const { run } = night
    stage.skip()
    while (stage.filming) stage.play(DT)
    stage.score.calls.length = 0
    const go = MIMICS.봇(1)
    let [slams, spills, fell, hums, was, held] = [0, 0, Infinity, 0, 0, 0]
    let t = 0
    for (; t < 90 && !stage.free; t += DT) {
      const events = night.step(DT, go(run, night.found))
      if (events.some((e) => e.type === 'kill' && e.kind === 'bear')) fell = t
      stage.fight(run, night.found!, events, DT)
      const names = take(stage, t).map(([, name]) => name)
      expect(names.includes('slam')).toBe(events.some((e) => e.type === 'slam'))
      // 숨은 겨누는 동안에만 들이마시고, 끝까지 차오른 뒤 내리치기 0.2초쯤 전에 끊긴다
      const { breath } = stage.score
      expect(breath > 0).toBe(run.bear?.mind.phase === 'aim')
      if (breath && was) expect(breath).toBeGreaterThanOrEqual(was)
      if (!breath && was && run.bear) {
        expect(was).toBeGreaterThan(0.97)
        held = t
      }
      was = breath
      if (names.includes('slam')) {
        slams++
        expect(Math.abs(t - held - BEAR_TIME.strike)).toBeLessThan(DT * 2)
      }
      if (names.includes('spill')) {
        spills++
        // 마지막 주먹이 닿는 때에 무너진다
        expect(t - fell).toBeLessThan(0.5)
      }
      const { bugs, wind } = stage.score.beds
      expect(bugs).toBe(wind)
      expect(!!bugs, `곰이 진 뒤 ${(t - fell).toFixed(2)}초`).toBe(stage.quiet && night.found!.t > 1)
      hums += bugs * DT
    }
    expect(stage.free).toBe(true)
    expect(slams).toBeGreaterThan(0)
    expect(spills).toBe(1)
    expect(hums).toBeGreaterThan(1)
  })

  it('넘기거나 「처음부터」 하면 건너뛴 장면의 소리는 나지 않는다', () => {
    const { stage, hero } = open()
    stage.dawn()
    while (stage.film.t < T.roar - 1) stage.play(DT)
    stage.skip()
    for (const now of [stage, stage.again(() => new Loose(hero, []))]) {
      expect(now.score.calls).toEqual([])
      expect(now.score.cut).toBe(true)
      now.play(DT)
      expect(now.score.beds.bugs).toBe(0)
      expect(take(now, 0).length).toBeLessThan(2)
    }
  })
})

describe('셈해서 만든 소리', () => {
  it('찌그러지지 않고, 이어지는 소리의 이음매가 튀지 않는다', () => {
    for (const [name, make] of Object.entries(MAKE)) {
      const x = make()
      expect(x.every((v) => Math.abs(v) < 0.8), name).toBe(true)
      let step = 0
      for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs(x[i]! - x[i - 1]!))
      if (name === 'bugs' || name === 'wind') expect(Math.abs(x[0]! - x.at(-1)!), name).toBeLessThanOrEqual(step)
    }
  })
})

/** 울리고 있는 것을 세는 가짜 소리 장치 */
function device(state = 'running') {
  const on = new Set<object>()
  const param = () => ({ value: 1, setTargetAtTime() {}, cancelScheduledValues() {} })
  const node = (more: object = {}) => ({ ...more, connect: <N>(to: N) => to })
  const ctx = {
    state,
    currentTime: 0,
    createGain: () => node({ gain: param() }),
    createBiquadFilter: () => node({ frequency: param(), Q: param() }),
    createBuffer: (_: number, n: number) => ({ getChannelData: () => new Float32Array(n) }),
    createBufferSource: () => {
      const src = node({ playbackRate: param(), loop: false, start: () => on.add(src), stop: () => on.delete(src) })
      return src
    },
  }
  const files = { get: () => ({}) }
  const audio = { ctx, sfx: node({ gain: param() }), buffers: files, enabled: true }
  const loops = () => [...on].filter((s) => (s as { loop: boolean }).loop).length
  return { audio: audio as unknown as Audio & { enabled: boolean }, ctx, all: () => on.size, loops }
}
describe('소리 장치', () => {
  const night = () => Object.assign(new Score(), { beds: { bugs: 1, wind: 1 } })
  it('풀벌레와 바람은 몇 번을 읽어도 하나씩이고, 꺼지면 남지 않는다', async () => {
    const { audio, loops } = device()
    const sound = new Sound(audio)
    await sound.bake()
    const score = night()
    for (let i = 0; i < 5; i++) sound.hear(score)
    expect(loops()).toBe(2)
    // 「처음부터」: 새 무대의 새 악보
    sound.hear(new Score())
    expect(loops()).toBe(0)
    sound.hear(night())
    expect(loops()).toBe(2)
  })
  it('숨은 하나뿐이고, 그치면 남지 않는다', async () => {
    const { audio, all } = device()
    const sound = new Sound(audio)
    await sound.bake()
    const score = new Score()
    for (const k of [0.1, 0.5, 1]) {
      score.breath = k
      sound.hear(score)
      expect(all()).toBe(1)
    }
    // 겨누다가 진 곰, 그리고 「처음부터」
    sound.hear(new Score())
    expect(all()).toBe(0)
  })
  it('자는 장치에는 넣지 않아서, 깨어날 때 밀린 소리가 한꺼번에 나지 않는다', async () => {
    const { audio, ctx, all, loops } = device('suspended')
    const sound = new Sound(audio)
    await sound.bake()
    const score = night()
    for (let i = 0; i < 9; i++) {
      score.call('step', 9)
      sound.hear(score)
    }
    expect(all()).toBe(0)
    ctx.state = 'running'
    sound.hear(score)
    // 지금 나야 하는 풀벌레와 바람만
    expect([all(), loops()]).toEqual([2, 2])
  })
  it('소리를 꺼 두면 새 소리를 내지 않고, 장면을 건너뛰면 나던 소리가 끊긴다', async () => {
    const { audio, all } = device()
    const sound = new Sound(audio)
    await sound.bake()
    const score = new Score()
    audio.enabled = false
    score.call('spill')
    sound.hear(score)
    expect(all()).toBe(0)
    audio.enabled = true
    score.call('spill')
    sound.hear(score)
    expect(all()).toBe(1)
    score.skip()
    sound.hear(score)
    expect(all()).toBe(0)
  })
  it('떨 수 있는 기기는 디딜 때와 내리칠 때 떤다', () => {
    const vibrate = vi.fn()
    vi.stubGlobal('navigator', { vibrate })
    const score = new Score()
    for (const name of ['step', 'bang', 'slam'] as const) score.call(name)
    new Sound(device().audio).hear(score)
    expect(vibrate.mock.calls.map(([ms]) => ms as number)).toEqual([14, 40])
    vi.unstubAllGlobals()
  })
})
