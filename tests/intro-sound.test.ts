import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'

import type { Audio } from '../src/audio/audio'
import { BEAR_TIME } from '../src/game/bear'
import { REACHED } from '../src/look3d/feel'
import type { Hero } from '../src/look3d/hero'
import type { Bear } from '../src/look3d/intro/bear'
import type { Cast } from '../src/look3d/intro/film'
import { Loose } from '../src/look3d/intro/loose'
import { MIMICS } from '../src/look3d/intro/mimics'
import { T } from '../src/look3d/intro/script'
import { heard, MAKE, RATE, Score, SLOW, Sound, SUDDEN, type Noise } from '../src/look3d/intro/sound'
import { Stage } from '../src/look3d/intro/stage'
import { Land, METER, viewOf } from '../src/look3d/land'
import { Mover } from '../src/look3d/moves'
import NIGHT from '../src/look3d/night.ts?raw'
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
      // 풀벌레는 뚝 그친다
      if (stage.filming) expect(stage.score.fade).toBeLessThan(0.05)
      if (stage.score.beds.wind) wind = stage.film.t
    }
    // 첫 쿵만 나뭇가지가 부러지는 소리와 함께 난다
    const steps = all.filter(([, name]) => name === 'step' || name === 'thud')
    expect(steps.map(([, name]) => name).lastIndexOf('thud')).toBe(0)
    // 보이지 않는 발소리 둘에, 앞발이 땅을 울린 때마다 하나씩
    const due = [...T.thud, ...thumps].sort((a, b) => a - b)
    expect(thumps.length).toBeGreaterThan(5)
    expect(steps.length).toBe(due.length)
    steps.forEach(([t], i) => expect(Math.abs(t - due[i]!), `${i + 1}번째 쿵 ${t}`).toBeLessThan(DT * 1.1))
    const rest = all.filter(([, name]) => name !== 'step' && name !== 'thud')
    expect(rest.map(([, name]) => name)).toEqual(['bang', 'roar', 'growl'])
    // 그때를 지난 바로 그 걸음에 난다: 이르지도 늦지도 않다
    for (const [i, at] of [T.bang, T.roar, T.over].entries()) {
      expect(rest[i]![0], rest[i]![1]).toBeGreaterThan(at - 1e-6)
      expect(rest[i]![0], rest[i]![1]).toBeLessThan(at + DT)
    }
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
      expect(names.filter((n) => n === 'slam').length).toBe(events.filter((e) => e.type === 'slam').length)
      // 발소리는 주인공이 선 자리에서 듣는다
      expect(stage.score.ear).toEqual(stage.cast.land.at(run.hero.x, run.hero.y))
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
        // 마지막 주먹이 닿는 바로 그때에 무너진다
        expect(Math.abs(t - fell - REACHED)).toBeLessThan(DT * 1.6)
      }
      const { bugs, wind } = stage.score.beds
      expect(bugs).toBe(wind)
      expect(!!bugs, `곰이 진 뒤 ${(t - fell).toFixed(2)}초`).toBe(stage.quiet && night.found!.t > 1)
      if (bugs) expect(stage.score.fade).toBeGreaterThan(0.2)
      hums += bugs * DT
    }
    expect(stage.free).toBe(true)
    expect(slams).toBeGreaterThan(0)
    expect(spills).toBe(1)
    expect(hums).toBeGreaterThan(1)
  })

  it('곰이 겨누는 도중에 「처음부터」 하면 새 악보에는 숨이 없다', () => {
    const { night, stage, hero } = open()
    stage.skip()
    while (stage.filming) stage.play(DT)
    for (let t = 0; t < 30 && !(stage.score.breath > 0.4); t += DT) stage.fight(night.run, night.found!, night.step(DT, { x: 0, y: 0 }), DT)
    expect(stage.score.breath).toBeGreaterThan(0.4)
    const { score } = stage.again(() => new Loose(hero, []))
    expect(score).not.toBe(stage.score)
    expect(score.breath).toBe(0)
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

/** 온 길이의 크기 (dB) */
const level = (x: Float32Array) => 10 * Math.log10(x.reduce((sum, v) => sum + v * v, 0) / x.length)

describe('셈해서 만든 소리', () => {
  it('셈하는 빠르기를 바꿔도 높이와 길이는 그대로다', () => {
    // 반만 셈하고 사이를 채우는 것(바람 · 으르렁 · 숨)과 온전히 셈하는 것(풀벌레 · 짚)의 [가운데쯤의 높이 (Hz), 길이 (초)]
    const want = { bugs: [4107, 8], wind: [1305, 7], spill: [3842, 1.3], roar: [676, 1.5], growl: [467, 0.65], breath: [3199, 2] } as const
    for (const [name, [pitch, long]] of Object.entries(want)) {
      const x = MAKE[name as keyof typeof MAKE]()
      const steps = x.slice(1).map((v, i) => v - x[i]!)
      const got = (RATE / Math.PI) * Math.asin(10 ** ((level(steps) - level(x)) / 20) / 2)
      expect(Math.abs(got / pitch - 1), `${name} ${got.toFixed(0)}Hz`).toBeLessThan(0.1)
      expect(x.length / RATE, name).toBeCloseTo(long, 2)
    }
  })
  it('숨은 거르개를 지난 뒤에도 크기가 그대로다: 내리치는 소리보다 커지지 않는다', () => {
    // 들이마시기 시작할 때와 끝의 높이, 거기서 브라우저의 거르개(bandpass, Q 1.6)를 지난 크기
    for (const [f, want] of [[420, -26.9], [1500, -21.7]] as const) {
      const w = (2 * Math.PI * f) / RATE
      const a = Math.sin(w) / 3.2
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0
      const out = MAKE.breath().map((x) => {
        const y = (a * (x - x2) + 2 * Math.cos(w) * y1 - (1 - a) * y2) / (1 + a)
        ;[x2, x1, y2, y1] = [x1, x, y1, y]
        return y
      })
      expect(Math.abs(level(out) - want), `${f}Hz에서 ${level(out).toFixed(1)}dB`).toBeLessThan(1)
    }
  })
  it('하나를 만들기 앞마다 쉰다', async () => {
    const sound = new Sound(device().audio)
    const made: number[] = []
    await sound.bake(async () => void made.push(sound['made'].size))
    expect(made).toEqual([0, 1, 2, 3, 4, 5])
    // 데모는 얼굴을 고르는 동안 셈한다: 쉬는 법을 건네지 않으면 누른 얼굴이 묻힌다
    expect(NIGHT).toMatch(/\bsound\.bake\(breathe\)/)
  })
  it('하나를 만들다 실패해도 그것만 빠진다: 이것을 기다리는 숲이 그대로 선다', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { wind } = MAKE
    MAKE.wind = () => {
      throw new RangeError('자리가 모자람')
    }
    const { audio, loops } = device()
    const sound = new Sound(audio)
    await expect(sound.bake()).resolves.toBeUndefined()
    MAKE.wind = wind
    expect(said).toHaveBeenCalledOnce()
    said.mockRestore()
    sound.hear(Object.assign(new Score(), { beds: { bugs: 1, wind: 1 } }))
    expect(loops()).toBe(1)
  })
  it('찌그러지지 않고, 이어지는 소리의 이음매가 튀지 않는다', () => {
    for (const [name, make] of Object.entries(MAKE)) {
      const x = make()
      expect(x.every((v) => Math.abs(v) < 0.8), name).toBe(true)
      let step = 0
      for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs(x[i]! - x[i - 1]!))
      // 한 번 나는 것은 조용한 데서 일어나 조용히 잦아든다: 끊긴 자리에서 딱 소리가 나지 않는다
      const peak = (from: number, to: number) => x.slice(from, to).reduce((m, v) => Math.max(m, Math.abs(v)), 0)
      if (name === 'roar' || name === 'growl' || name === 'spill') expect(Math.max(peak(0, 2), peak(-240, x.length)), name).toBeLessThan(0.05 * peak(0, x.length))
      if (name === 'bugs' || name === 'wind') expect(Math.abs(x[0]! - x.at(-1)!), name).toBeLessThanOrEqual(step)
    }
  })
})

/** 울리고 있는 것을 세는 가짜 소리 장치 */
function device(state = 'running') {
  const on = new Set<object>()
  /** 그리로 가라고 적은 값과 빠르기: [값, 걸리는 시간] */
  type Param = { value: number; to: [number, number][] }
  const param = (): Param => {
    const p = { value: 1, to: [] as [number, number][], setTargetAtTime: (v: number, _: number, k: number) => void p.to.push([v, k]), cancelScheduledValues() {} }
    return p
  }
  const passes: { frequency: Param }[] = []
  const gains: { gain: Param }[] = []
  /** 울린 것마다 무엇을 어떤 높이로 */
  const played: { what: unknown; rate: number }[] = []
  const node = <M extends object>(more: M) => ({ ...more, connect: <N>(to: N) => to })
  const ctx = {
    state,
    currentTime: 0,
    createGain: () => {
      const g = node({ gain: param() })
      gains.push(g)
      return g
    },
    createBiquadFilter: () => {
      const f = node({ frequency: param(), Q: param() })
      passes.push(f)
      return f
    },
    createBuffer: (_: number, n: number) => {
      const data = new Float32Array(n)
      return { data, getChannelData: () => data }
    },
    createBufferSource: () => {
      const src = node({ playbackRate: param(), loop: false, start: () => (played.push({ what: (src as unknown as { buffer: unknown }).buffer, rate: src.playbackRate.value }), on.add(src)), stop: () => on.delete(src) })
      return src
    },
  }
  const files = { get: (url: string) => ({ url }) }
  const audio = { ctx, sfx: node({ gain: param() }), buffers: files, enabled: true }
  const loops = () => [...on].filter((s) => (s as { loop: boolean }).loop).length
  return { audio: audio as unknown as Audio & { enabled: boolean }, ctx, all: () => on.size, loops, passes, gains, played }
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
  it('풀벌레는 첫 쿵에 뚝 그치고, 음악이 돌아올 때는 스러진다', async () => {
    const { audio, gains } = device()
    const sound = new Sound(audio)
    await sound.bake()
    for (const fade of [SUDDEN, SLOW]) {
      sound.hear(night())
      const [bugs] = gains.slice(-2)
      sound.hear(Object.assign(new Score(), { fade }))
      expect(bugs!.gain.to.at(-1)).toEqual([0, fade])
    }
    // 0.15초 안에 안 들린다 (백에 하나 아래)
    expect(Math.exp(-0.15 / SUDDEN)).toBeLessThan(0.01)
    expect(SLOW).toBeGreaterThan(0.2)
  })
  it('부른 소리는 저마다 정말 난다: 있는 파일이거나 만든 것이고, 비어 있지 않다', async () => {
    // 미리 읽어 두는 것(audio.ts)과 같은 주소여야 정말 난다: 아니면 조용히 지나간다
    const files = Object.values(import.meta.glob('../src/assets/sfx/*.mp3', { eager: true, query: '?url', import: 'default' }))
    const names: Noise[] = ['thud', 'step', 'bang', 'roar', 'growl', 'slam', 'spill']
    const heardOf: Record<string, string[]> = {}
    for (const name of names) {
      const { audio, played } = device()
      const sound = new Sound(audio)
      await sound.bake()
      sound.hear(Object.assign(new Score(), { calls: [[name, 0]] }))
      heardOf[name] = played.map(({ what, rate }) => {
        const { url, data } = what as { url?: string; data?: Float32Array }
        if (!url) {
          expect(data!.some((v) => Math.abs(v) > 0.05), name).toBe(true)
          return `만든 것 ${(data!.length / RATE).toFixed(2)}초`
        }
        expect(files, name).toContain(url)
        return `${url.split('/').pop()!.split('?')[0]!} ×${rate}`
      })
    }
    expect(heardOf).toEqual({
      thud: ['slam.mp3 ×0.7', 'thunder.mp3 ×2.5'],
      step: ['slam.mp3 ×0.7', 'killBig.mp3 ×0.6'],
      bang: ['ui.mp3 ×1.5'],
      roar: ['만든 것 1.50초'],
      growl: ['만든 것 0.65초'],
      slam: ['slam.mp3 ×0.62', 'killBig.mp3 ×0.55'],
      spill: ['만든 것 1.30초'],
    })
  })
  it('첫 쿵은 낮은 쿵에 높낮이가 있는 짧은 음을 크게 얹어, 작은 스피커에서도 들린다', () => {
    const { audio, gains, played } = device()
    new Sound(audio).hear(Object.assign(new Score(), { calls: [['thud', 0]] }))
    const loud = played.map(({ what }, i) => [(what as { url: string }).url.split('/').pop()!.split('?')[0], gains[i]!.gain.value])
    expect(loud).toEqual([['slam.mp3', 0.2], ['thunder.mp3', 2]])
  })
  it('숨은 하나뿐이고, 그치면 남지 않는다', async () => {
    const { audio, all, passes, gains } = device()
    const sound = new Sound(audio)
    await sound.bake()
    const score = new Score()
    for (const k of [0.1, 0.5, 1]) {
      score.breath = k
      sound.hear(score)
      expect(all()).toBe(1)
    }
    // 들이마실수록 높고 커진다
    expect(passes.length).toBe(1)
    for (const to of [passes[0]!.frequency.to, gains.at(-1)!.gain.to].map((list) => list.map(([v]) => v))) {
      expect(to.length).toBe(3)
      expect(to[1]!).toBeGreaterThan(to[0]! * 1.2)
      expect(to[2]!).toBeGreaterThan(to[1]! * 1.2)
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
