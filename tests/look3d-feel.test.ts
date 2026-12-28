import * as THREE from 'three'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'

import { Audio, CUE, type Cue } from '../src/audio/audio'
import { botMove, botPick } from '../src/dev/bot'
import { GROWS } from '../src/dev/grow-clips'
import { MAP_H, regionX0 } from '../src/game/map'
import type { GrowView } from '../src/game/fist-cue'
import { freshMeta } from '../src/game/meta'
import { Run, type HitSrc, type Rules, type RunEvent } from '../src/game/run'
import { godOf, SEATS, SHARD_IDS, type ShardGod, type ShardId } from '../src/game/shards'
import { Batch, type Painter } from '../src/look3d/draw'
import { DRAWN, Feel, PURSE, REACHED, SWEEP, whose } from '../src/look3d/feel'
import { Troupe } from '../src/look3d/foes'
import { METER, viewOf, type Land } from '../src/look3d/land'
import { DEEP, FLAT, GOLD, laid, MOON, RISE, SHAPE, type Hue, type Lights, type Mark } from '../src/look3d/marks'
import type { Baked } from '../src/look3d/models/clay'
import { Mover } from '../src/look3d/moves'
import { LIFE, MOST, Numbers, SUM, TYPE } from '../src/look3d/numbers'
import { PACKS } from '../src/look3d/pack'
import { add, angleTo, B, JOINT, spin } from '../src/look3d/rig'
import { ShardBook } from '../src/look3d/shard-book'
import { flat, ShardGround } from '../src/look3d/shard-ground'
import { GOD_LIGHT } from '../src/look3d/shard-light'
import { Night, nightMeta, REGION } from '../src/look3d/start'
import { asGod } from '../src/look3d/story/as-god'
import { body, ground, RULES } from './fist-run'
import { begin, grown, hand, play as through, type HandName } from './grow-run'
import type { Size } from './sage-run'

type Of<T extends RunEvent['type']> = Extract<RunEvent, { type: T }>
const only = <T extends RunEvent['type']>(list: readonly RunEvent[], type: T) => list.filter((e): e is Of<T> => e.type === type)
function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}
const DT = 1 / 60
const land = { at: (x: number, y: number) => ({ x: (x - regionX0(REGION)) * METER, z: (y - MAP_H / 2) * METER }), height: () => 0 } as unknown as Land
const newFeel = () => new Feel(land, { play() {} } as unknown as Audio)
/** 봇이 노는 밤숲을 seconds 초 돌리며 걸음마다 본다 */
function play(seed: number, seconds: number, look: (night: Night, events: RunEvent[]) => void) {
  const night = new Night(seeded(seed))
  night.run.spawnRadius = viewOf(390, 844).spawn
  for (let t = 0; t < seconds && !night.over; t += DT) {
    while (night.asking) night.pick(night.botPick())
    look(night, night.step(DT, night.botMove()))
  }
  return night
}

/** 길 위에 가만히 선 주인공과, 몸 끝이 gap 만큼 떨어진 튼튼한 적 하나 */
function stand(rules: Rules, gap: number) {
  const run = new Run(nightMeta(), seeded(5), undefined, rules)
  run.pickQueue.length = 0
  const [x, y] = run.map.route.find(([x]) => x > run.map.shrines[REGION]!.x + 240)!
  Object.assign(run.hero, { x, y })
  // 떠도는 적이 끼어들지 않게 한다
  Object.assign(run, { spawn() {} })
  run.foes = []
  const f = run.addFoe('grunt', x, y, REGION, 1, 0)
  Object.assign(f, { x: x + gap + f.r, hp: 1e9, max: 1e9, speed: 0 })
  return { run, f, step: (n = 1) => Array.from({ length: n }, () => (run.step(DT), run.events.splice(0))).flat() }
}

describe('휘두르면 닿는다 (Rules.sure)', { timeout: 60_000 }, () => {
  it('끄면 26까지만 닿고 14 더 먼 적에게는 헛손질한다. 켜면 휘두르기 시작하는 데까지 닿는다', () => {
    const swing = (rules: Rules, gap: number) => {
      const events = stand(rules, gap).step()
      return [only(events, 'swing').map((e) => Math.round(e.r)), only(events, 'hit').filter((e) => e.src === 'slash').length]
    }
    for (const off of [{}, { sure: false }]) expect([20, 33, 42].map((gap) => swing(off, gap))).toEqual([[[26], 1], [[26], 0], [[], 0]])
    expect([20, 33, 42].map((gap) => swing({ sure: true }, gap))).toEqual([[[40], 1], [[40], 1], [[], 0]])
  })

  it('덧베기는, 끄면 앞서 보던 쪽으로 그대로 나가고 켜면 그때 곁에 있는 적에게로 돈다', () => {
    const again = (rules: Rules, to: { x: number; y: number } | null) => {
      const { run, f, step } = stand(rules, 20)
      run.syn.galeMight = true
      const first = only(step(), 'swing')
      expect(first).toHaveLength(1)
      if (to) Object.assign(f, { x: run.hero.x + to.x, y: run.hero.y + to.y })
      else run.foes = []
      const next = step(9)
      // 주인공도 휘두른 쪽을 본다
      expect(run.hero.face).toBeCloseTo((only(next, 'swing').at(-1) ?? first[0]!).a, 6)
      return [only(next, 'swing').map((e) => +(e.a - first[0]!.a).toFixed(1)), only(next, 'hit').filter((e) => e.src === 'slash').length]
    }
    const behind = { x: -25, y: 0 }
    expect([again({}, behind), again({}, null)]).toEqual([[[0], 0], [[0], 0]])
    const [turned, none] = [again({ sure: true }, behind), again({ sure: true }, null)]
    expect([Math.abs((turned[0] as number[])[0]!), turned[1]]).toEqual([3.1, 1])
    expect(none).toEqual([[], 0])
  })

  it('끄면 지금 게임의 규칙이 한 걸음도 달라지지 않는다. 규칙이나 숫자를 일부러 바꿨으면 이 값을 새로 적는다', () => {
    const digest = (seed: number, rules: Rules) => {
      const run = new Run(seed % 2 ? freshMeta() : nightMeta(), seeded(seed), undefined, rules)
      // 덧베기가 켜진 판도 본다
      if (seed % 2) for (const id of ['megingjord', 'hermes'] as const) run.addRelic(id, true)
      let sum = 0x811c9dc5
      for (let i = 0; i < 60 * 40; i++) {
        if (run.picking) run.choose(botPick(run.picking, run))
        run.move = botMove(run)
        run.step(DT)
        // 맞은 사건에 뒤에 더한 「친 놈의 자리」(from)는 규칙이 아니라 빼고 센다
        for (const c of JSON.stringify([run.events.splice(0), run.hero, run.kills], (k, v) => (k === 'from' && typeof v === 'object' ? undefined : v))) sum = Math.imul(sum ^ c.charCodeAt(0), 0x01000193) >>> 0
      }
      return [sum.toString(16), run.kills]
    }
    // Rules.sure 가 생기기 전(#294)의 규칙에서 뽑은 값
    const before = [['3004e68a', 169], ['79f299ea', 5]]
    expect([digest(1, {}), digest(2, {})]).toEqual(before)
    expect([digest(1, { sure: false }), digest(2, { sure: false })]).toEqual(before)
    expect(digest(1, { sure: true })).not.toEqual(before[0])
  })

  it('데모의 봇은 한 번도 헛손질하지 않는다', () => {
    let swings = 0
    for (const seed of [1, 2]) play(seed, 100, (_, events) => {
      const n = only(events, 'swing').length
      swings += n
      if (n) expect(only(events, 'hit').some((e) => e.src === 'slash')).toBe(true)
    })
    expect(swings).toBeGreaterThan(150)
  })
})

describe('때린 티', { timeout: 60_000 }, () => {
  it('사건에 이름이 없어도 누가 맞았는지 짚는다', () => {
    let [all, right] = [0, 0]
    for (const seed of [3, 4]) {
      const truth: number[] = []
      let run: Run | undefined
      play(seed, 90, (night, events) => {
        if (!run) {
          run = night.run
          const hurt = run.hurtFoe.bind(run)
          run.hurtFoe = (f, ...rest) => {
            if (f.hp > 0) truth.push(f.id)
            hurt(f, ...rest)
          }
          return
        }
        const hits = events.flatMap((e, i) => (e.type === 'hit' ? [whose(events, i, night.run.foes)] : []))
        expect(hits).toHaveLength(truth.length)
        for (const [i, id] of truth.entries()) {
          all++
          if (hits[i] === id) right++
        }
        truth.length = 0
      })
    }
    expect(all).toBeGreaterThan(500)
    expect(right / all).toBeGreaterThan(0.98)
  })

  it('멈춤이 쌓이지 않는다: 붐비는 싸움에서도 열에 하나 반을 넘기지 않고, 한 번에 0.1초를 넘기지 않는다', () => {
    for (const seed of [5, 6]) {
      const feel = newFeel()
      let [held, most, time] = [0, 0, 0]
      play(seed, 90, (night, events) => {
        feel.update(night.run, events, DT)
        // night.ts 의 고리처럼 멈춘 동안에는 규칙이 돌지 않는다
        held += feel.hold
        most = Math.max(most, feel.hold)
        feel.hold = 0
        time += DT
      })
      expect(most).toBeLessThan(0.1)
      expect(held).toBeGreaterThan(1)
      expect(held / (time + held)).toBeLessThan(0.15)
    }
  })

  it('유물이 한꺼번에 때린 것은 세상을 멈추지 않는다', () => {
    const feel = newFeel()
    const { run } = new Night(seeded(1))
    const storm = Array.from({ length: 12 }, (_, i): RunEvent => ({ type: 'hit', x: run.hero.x + i * 4, y: run.hero.y, amt: 900, crit: true, color: '', big: false, src: 'storm', boss: false }))
    for (let i = 0; i < 30; i++) feel.update(run, i % 6 ? [] : storm, DT)
    expect(feel.hold).toBe(0)
    expect(feel.numbers.list.length).toBeLessThanOrEqual(MOST.relic)
  })

  it('쉬지 않고 때려도 밑천만큼만 멈춘다', () => {
    const feel = newFeel()
    const { run } = new Night(seeded(1))
    const { x, y } = run.hero
    let held = 0
    for (let i = 0; i < 600; i++) {
      const blow: RunEvent[] = i % 4 ? [] : [{ type: 'swing', x, y, a: 0, r: 40 }, { type: 'hit', x: x + 20, y, amt: 100, crit: true, color: '', big: false, src: 'slash', boss: false }, { type: 'kill', x: x + 20, y, kind: 'grunt', id: 1000 + i, region: REGION }]
      feel.update(run, blow, DT)
      // 한 장도 못 채우는 멈춤은 끊긴 것처럼만 보인다
      if (feel.hold) expect(feel.hold).toBeGreaterThanOrEqual(0.015)
      held += feel.hold
      feel.hold = 0
    }
    expect(held).toBeGreaterThan(0.5)
    expect(held).toBeLessThanOrEqual(PURSE.most + PURSE.fill * 10 + 1e-6)
  })

  it('어느 쪽을 어느 팔로 베든 날의 한가운데가 벤 쪽을 본다', () => {
    for (let a = -3.1; a < 3.2; a += 0.3)
      for (const tilt of [-0.34, 0, 0.34]) {
        // 셰이더(marks.ts lay)가 하는 대로: 판의 점을 몸 높이의 부채꼴로 옮기면 벤 쪽이 +x 여야 한다
        const [sx, sy] = [Math.cos(a), -Math.sin(a) * DEEP]
        const [px, py] = [sx * Math.cos(tilt) + sy * Math.sin(tilt), sy * Math.cos(tilt) - sx * Math.sin(tilt)]
        const [qx, qy, mid] = [px, -py / FLAT, laid(a, tilt)]
        expect(Math.atan2(qy * Math.cos(mid) - qx * Math.sin(mid), qx * Math.cos(mid) + qy * Math.sin(mid))).toBeCloseTo(0, 6)
      }
    // 규칙의 부채꼴과 같은 너비를 쓴다
    expect(SWEEP).toBe(1.25)
  })
})

describe('맞은 티는 팔에 맞춘다', () => {
  /** 휘두른 장부터 세어 맞은 티가 나는 장 */
  const HIT = Math.ceil(REACHED / DT - 1e-6)

  it('손이 벤 쪽을 지나는 바로 그 장에 맞는다', () => {
    for (const speed of [0, 2.2]) {
      const m = new Mover(() => 0, PACKS.book)
      let z = 0
      /** 벤 쪽(+z)을 보고 선 채로, 또는 그쪽으로 걸으며. 돌려주는 값은 휘두르는 손이 벤 쪽에서 벌어진 각 (도) */
      const step = (arm: number, slash?: number) => {
        z += speed * DT
        m.update({ x: 0, z, slash }, DT)
        const { m: turn, t } = m.bones[arm > 0 ? B.handL : B.handR]!
        const at = add(spin(turn, JOINT.hand(arm)), t)
        return (angleTo(angleTo(m.yaw, 0), Math.atan2(at[0], at[2])) * arm * 180) / Math.PI
      }
      for (let i = 0; i < 60; i++) step(1)
      // 첫 팔은 늘어뜨린 데서 나온다. 싸우는 내내 보이는 것은 그 뒤의 것이다
      for (const [n, arm] of [-1, 1, -1, 1].entries()) {
        const seen = Array.from({ length: 20 }, (_, i) => step(arm, i ? undefined : 0))
        if (!n) continue
        expect(Math.abs(seen[HIT]!)).toBeLessThan(4)
        expect(seen[HIT - 2]).toBeGreaterThan(20)
        expect(seen[HIT + 2]).toBeLessThan(-6)
      }
    }
  })

  it('날이 닿기 전에는 소리도 숫자도 멈춤도 별도 없고, 닿는 장에 한꺼번에 난다. 유물에 맞은 것은 기다리지 않는다', () => {
    const heard: string[] = []
    const feel = new Feel(land, { play: (name: string) => heard.push(name) } as unknown as Audio)
    const { run } = new Night(seeded(1))
    run.foes = []
    const { x, y } = run.hero
    const hit = (src: 'slash' | 'storm', at: number): RunEvent => ({ type: 'hit', x: x + at, y, amt: 100, crit: src === 'slash', color: '', big: src === 'slash', src, boss: false })
    const kill = (kind: 'elite' | 'grunt', at: number, id: number): RunEvent => ({ type: 'kill', x: x + at, y, kind, id, region: REGION })
    const events: RunEvent[] = [{ type: 'swing', x, y, a: 0, r: 40 }, hit('slash', 20), kill('elite', 20, 900), hit('storm', 60), kill('grunt', 60, 901), { type: 'relicFound', from: 'elite', x, y }]
    const log = Array.from({ length: HIT + 2 }, (_, i) => {
      heard.length = 0
      feel.hold = 0
      feel.update(run, i ? [] : events, DT)
      const marks: Mark[] = []
      const to = { add: (m: Mark) => marks.push(m) }
      feel.draw({ ground: to, shade: to, air: to } as unknown as Lights, run, () => true)
      return { heard: heard.join(), numbers: feel.numbers.list.length, hold: feel.hold > 0, shown: feel.shown.map((e) => e.type).join(), blade: marks.some((m) => m.shape[0] === SHAPE.cut), stars: marks.filter((m) => m.shape[0] === SHAPE.burst).length }
    })
    const quiet = { heard: '', numbers: 1, hold: false, shown: '', stars: 1 }
    expect(log[0]).toEqual({ heard: 'swing,hit,kill', numbers: 1, hold: false, shown: 'swing,hit,kill', blade: false, stars: 1 })
    for (let i = 1; i < HIT; i++) expect(log[i], `${i}장`).toEqual({ ...quiet, blade: i * DT >= DRAWN })
    // 날은 닿기 한두 장 앞에 나와 있다
    expect(log[HIT - 1]!.blade).toBe(true)
    expect(log[1]!.blade).toBe(false)
    expect(log[HIT]).toEqual({ heard: 'crit,killBig,chest,levelUp', numbers: 2, hold: true, shown: 'hit,kill,relicFound', blade: true, stars: 2 })
    expect(log[HIT + 1]).toMatchObject({ heard: '', shown: '', hold: false })
  })

  it('구슬과 새겨지는 유물은 음이 오르는 칸을 따로 센다: 사이사이 구슬을 주워도 유물의 음은 한 칸씩 오른다', () => {
    const heard: [string, number][] = []
    const feel = new Feel(land, { play: (cue: string, rate = 1) => heard.push([cue, Math.round(12 * Math.log2(rate))]) } as unknown as Audio)
    const { run } = new Night(seeded(1))
    Object.assign(run, { foes: [], first: true })
    const { x, y } = run.hero
    const gem = { type: 'gem', x, y } as unknown as RunEvent
    const relic = { type: 'relic', id: 'mjolnir', level: 1 } as unknown as RunEvent
    for (const e of [gem, gem, relic, gem, relic, gem, relic]) for (let i = 0; i < 6; i++) feel.update(run, i ? [] : [e], DT)
    expect(heard).toEqual([['gem', 0], ['gem', 1], ['relic', 0], ['gem', 2], ['relic', 1], ['gem', 3], ['relic', 2]])
  })

  it('유물이 낸 별이 자리를 다 채웠어도 벤 적의 별은 뜬다', () => {
    const feel = newFeel()
    const { run } = new Night(seeded(1))
    run.foes = []
    const { x, y } = run.hero
    const hit = (src: 'slash' | 'storm', at: number): RunEvent => ({ type: 'hit', x: x + at, y, amt: 100, crit: false, color: '', big: false, src, boss: false })
    const stars = () => {
      const marks: Mark[] = []
      const to = { add: (m: Mark) => marks.push(m) }
      feel.draw({ ground: to, shade: to, air: to } as unknown as Lights, run, () => true)
      return marks.filter((m) => m.shape[0] === SHAPE.burst).map((m) => Math.round((m.x - land.at(x, y).x) / METER))
    }
    const storm = (n: number) => Array.from({ length: n }, (_, i) => hit('storm', 100 + i * 5))
    feel.update(run, [{ type: 'swing', x, y, a: 0, r: 40 }, hit('slash', 20), hit('slash', 30)], DT)
    for (let i = 1; i < HIT; i++) feel.update(run, storm(20), DT)
    const full = stars()
    expect(full.every((at) => at > 80)).toBe(true)
    feel.update(run, storm(20), DT)
    // 가장 오래된 유물의 별 둘이 자리를 내준다
    const now = stars()
    expect(now.slice(0, -2)).toEqual(full.slice(2))
    expect(now.slice(-2).every((at) => at > 10 && at < 30)).toBe(true)
  })

  it('주먹에서 이어 터진 벼락에 맞은 것은 다른 유물에 맞은 것과 같다. 고리와 호와 신의 힘에 맞은 것에는 별도 숫자도 뜨지 않고, 쓰러지면 짚만 튄다', () => {
    const { run } = new Night(seeded(1))
    run.foes = []
    const { x, y } = run.hero
    const seen = (src: HitSrc, dead: boolean) => {
      const heard: string[] = []
      const feel = new Feel(land, { play: (cue: string) => heard.push(cue) } as unknown as Audio)
      const hit: RunEvent = { type: 'hit', x: x + 60, y, amt: 100, crit: false, color: '', big: false, src, boss: false }
      feel.update(run, dead ? [hit, { type: 'kill', x: x + 60, y, kind: 'grunt', id: 900, region: REGION }] : [hit], DT)
      const marks: Mark[] = []
      const to = { add: (m: Mark) => marks.push(m) }
      feel.draw({ ground: to, shade: to, air: to } as unknown as Lights, run, () => true)
      const count = (shape: number) => marks.filter((m) => m.shape[0] === shape).length
      return { heard: heard.join(), stars: count(SHAPE.burst), numbers: feel.numbers.list.length, straw: count(SHAPE.streak) }
    }
    for (const dead of [false, true]) {
      const storm = seen('storm', dead)
      expect(storm).toEqual({ heard: dead ? 'hit,kill' : 'hit', stars: 1, numbers: 1, straw: dead ? 5 : 0 })
      expect(seen('fistBolt', dead)).toEqual(storm)
      for (const src of ['fistRing', 'fistArc', 'fistGod'] as const) expect(seen(src, dead), src).toEqual({ ...storm, stars: 0, numbers: 0 })
    }
  })

  it('이어 터지는 유물마다 제 소리가 난다. 한 걸음에 같은 유물이 또 터져도 소리는 하나고, 미리 나가는 주먹은 조용하다', () => {
    const heard: [string, number][] = []
    const feel = new Feel(land, { play: (cue: string, rate = 1) => heard.push([cue, rate]) } as unknown as Audio)
    const { run } = new Night(seeded(1))
    const { x, y } = run.hero
    const told = (...events: RunEvent[]) => {
      heard.length = 0
      feel.update(run, events, DT)
      return [...heard]
    }
    const burst = (relic: Of<'fistBurst'>['relic'], how: Partial<Of<'fistBurst'>> = {}): RunEvent => ({ type: 'fistBurst', punch: 1, relic, pieces: 1, turn: 0, of: 1, x, y, a: 0, r: 0, from: null, half: false, hits: [], hops: [], arcs: [], wiped: [], echo: false, ghost: false, ...how })
    const sides = (ghost: boolean): RunEvent => ({ type: 'fistSides', punch: 1, pieces: 1, x, y, r: 40, sides: [1.6, -1.6], again: false, hits: [], ghost })
    const swing: RunEvent = { type: 'swing', x, y, a: 0, r: 40 }
    expect(told(burst('mjolnir'))).toEqual([['thunder', 1.25]])
    expect(told(burst('aegis'))).toEqual([['shock', 1]])
    expect(told(burst('hermes'))).toEqual([['wave', 1.5]])
    // 니케의 옆 주먹은 소리를 더 내지 않고 그 주먹의 소리를 높인다. 어느 사건이 먼저 와도 같고, 다음 주먹은 제 소리로 돌아온다
    expect(told(swing, sides(false))).toEqual([['swing', 1.3]])
    expect(told(sides(false), swing)).toEqual([['swing', 1.3]])
    expect(told(swing)).toEqual([['swing', 1]])
    expect(told(swing, sides(true))).toEqual([['swing', 1]])
    // 니케의 셋째 조각은 첫 유물을 맞은 놈마다 다시 부른다
    expect(told(burst('aegis'), burst('aegis', { echo: true }), burst('aegis', { echo: true }), burst('mjolnir'))).toEqual([['shock', 1], ['thunder', 1.25]])
    expect(told(burst('aegis'))).toEqual([['shock', 1]])
    expect(told(burst('mjolnir', { ghost: true }), burst('aegis', { ghost: true }), burst('hermes', { ghost: true }), sides(true))).toEqual([])
  })

  /** 소리 없는 스피커에 이은 진짜 소리판: 무엇이 언제 울렸나만 적힌다. 너무 잦은 것은 audio.ts 가 제 간격(CUE)대로 거른다 */
  async function speaker() {
    const rang: { t: number; file: string; rate: number }[] = []
    let t = 0
    const knob = () => ({ gain: { value: 0, setTargetAtTime() {} }, connect: <T>(to: T) => to })
    class Silent {
      destination = {}
      get currentTime() {
        return t
      }
      createGain = knob
      decodeAudioData = (b: unknown) => Promise.resolve(b)
      createBufferSource = () => {
        const src = { buffer: null as unknown, playbackRate: { value: 1 }, connect: <T>(to: T) => to, start: () => void rang.push({ t, file: String(src.buffer), rate: src.playbackRate.value }) }
        return src
      }
      resume() {}
    }
    vi.stubGlobal('window', { AudioContext: Silent })
    vi.stubGlobal('fetch', (url: string) => Promise.resolve({ arrayBuffer: () => Promise.resolve(url.split('/').pop()!.replace(/\.mp3.*/, '')) }))
    onTestFinished(() => void vi.unstubAllGlobals())
    const audio = new Audio()
    audio.unlock()
    await vi.waitFor(() => expect(audio['buffers'].size).toBeGreaterThan(20))
    return { audio, rang, at: (now: number) => void (t = now) }
  }
  const SOUND: Record<ShardGod, [Cue, string]> = { thor: ['godThunder', 'thunder'], athena: ['godShock', 'shock'], hermes: ['godWind', 'swing'] }

  it('신의 소리 셋은 이름만 새것이고 있는 파일을 빌린다. 간격과 크기도 그 파일을 쓰던 소리의 것이다', async () => {
    const { audio, rang, at } = await speaker()
    Object.values(SOUND).forEach(([cue, file], i) => {
      at(i)
      audio.play(cue)
      expect(rang.at(-1)).toMatchObject({ t: i, file })
      expect({ ...CUE[cue], file: undefined }).toEqual({ ...CUE[file as Cue], file: undefined })
    })
    // file 을 안 적은 소리는 제 이름의 파일이다
    at(9)
    audio.play('slam')
    expect(rang.map((r) => r.file)).toEqual(['thunder', 'shock', 'swing', 'slam'])
  })

  /** 신이 되는 책: 이어 터지는 유물의 차례가 서로 다른 것과, 니케가 셋이라 첫 유물을 되부르는 것을 하나씩 */
  const CROWNED = (() => {
    const all = new Map<string, readonly ShardId[]>()
    const fill = (held: readonly ShardId[]) => {
      if (held.length < SEATS) return SHARD_IDS.forEach((id) => held.filter((h) => h === id).length < 3 && fill([...held, id]))
      const god = godOf(held)
      const key = [god, ...new Set(held.filter((id) => id !== 'megingjord' && id !== 'nike')), held.filter((id) => id === 'nike').length === 3].join()
      if (god && !all.has(key)) all.set(key, held)
    }
    fill([])
    return [...all.values()]
  })()

  it('신이 되는 책이면 이어 터지는 유물의 차례가 어떻든 신의 힘의 두 소리가 앞의 소리에 먹히지 않는다. 온 화면의 것은 넷이고 더 크게 흔들린다', async () => {
    // 신마다 이어 터지는 차례가 열하나다: 제 유물 하나뿐인 것부터 셋이 다 든 여섯 차례까지
    expect(CROWNED.length).toBeGreaterThanOrEqual(33)
    const map = ground()
    const { audio, rang, at } = await speaker()
    let from = 0
    for (const book of CROWNED) {
      const god = godOf(book)!
      const run = body(1, '컴퓨터', {}, { ...RULES, plain: true, shards: {} }, map)
      run.first = true
      Object.assign(run.hero, { x: regionX0(REGION) + 800, y: MAP_H / 2 })
      run.fist!.book = book
      const spots = ([[34, 0], [30, 22], [44, -14], [20, 38]] as const).map(([x, y]) => {
        const f = Object.assign(run.addFoe('grunt', run.hero.x + x, run.hero.y + y, REGION, 0, 0), { hp: 1e9, max: 1e9 })
        return { f, x: f.x, y: f.y }
      })
      run.fist!.whole({ x: 240, y: 200 })
      const feel = new Feel(land, audio)
      const powers: boolean[] = []
      for (let i = 0; i < 60 * 11.5; i++) {
        // 밀려나고 날아간 놈은 제자리로 데려온다: 놈이 멀면 주먹이 쉰다
        for (const { f, x, y } of spots) if (!f.air) Object.assign(f, { x, y })
        from += DT
        at(from)
        run.step(DT)
        const told = run.events.splice(0)
        const had = rang.length
        feel.update(run, told, DT)
        const heard = rang.slice(had).map(({ file, rate }) => [file, rate] as const)
        /** 그 파일이 그 빠르기로 울렸나. 빠르기는 표의 vary 만큼 흔들린다 */
        const loud = (file: string, cue: Cue, rate: number) => heard.filter(([f, r]) => f === file && Math.abs(r / rate - 1) <= CUE[cue].vary + 1e-9).length
        for (const e of only(told, 'fistGod')) {
          powers.push(e.whole)
          const [cue, file] = SOUND[god]
          const name = `${book.join(' ')} ${e.whole ? '온 화면' : '5초'}`
          expect(loud('slam', 'slam', e.whole ? 1 : 1.1), name).toBe(1)
          expect(loud(file, cue, e.whole ? 0.7 : 0.75), name).toBeGreaterThanOrEqual(1)
          for (const more of ['unlock', 'relic'] as const) expect(loud(more, more, 1), `${name} ${more}`).toBe(e.whole ? 1 : 0)
          expect(feel['quake'], `${name} 흔들림`).toBeGreaterThanOrEqual(e.whole ? 1.25 : 0.7)
        }
      }
      // 온 화면이 먼저고, 거기서부터 5초마다다
      expect(powers, book.join(' ')).toEqual([true, false, false])
      from += 1
    }
  })

  it('적도 날이 닿기 전에는 하얘지지 않고 서 있다. 세상이 멈추는 장에는 이미 하얗고 밀려나 있다', () => {
    const { run, f, step } = stand({ sure: true }, 20)
    const feel = newFeel()
    const troupe = new Troupe({ add() {}, batch: () => undefined } as unknown as Painter, land)
    const inside = troupe as unknown as { bodies: Map<number, { lean: number }>; white(b: unknown): number; struck(b: unknown): number }
    troupe.update(run, [], DT)
    const seen = Array.from({ length: HIT + 1 }, (_, i) => {
      const events = step()
      expect(only(events, 'swing')).toHaveLength(i ? 0 : 1)
      if (!i) expect(f.flash).toBeGreaterThan(0.1)
      troupe.update(run, events, DT)
      feel.update(run, events, DT)
      const b = inside.bodies.get(f.id)!
      return { white: inside.white(b), back: inside.struck(b), hold: feel.hold > 0 }
    })
    for (const [i, now] of seen.slice(0, HIT - 1).entries()) expect(now, `${i}장`).toEqual({ white: 0, back: 0, hold: false })
    expect(seen[HIT]!.hold).toBe(true)
    expect(seen[HIT]!.white).toBe(1)
    expect(seen[HIT]!.back).toBeGreaterThan(0.7)
  })

  /** 튼튼한 적 하나를 베는 판. go 는 한 걸음 나아간 뒤 그 적이 밀려난 거리(미터)와 흰 정도를 돌려준다 */
  function cut(rules: (run: Run) => void = () => {}) {
    const { run, f, step } = stand({ sure: true }, 20)
    rules(run)
    const troupe = new Troupe({ add() {}, batch: () => undefined } as unknown as Painter, land)
    const inside = troupe as unknown as { bodies: Map<number, { shove: { x: number; z: number }; lean: number }>; fallen: unknown[]; white(b: unknown): number; struck(b: unknown): number }
    troupe.update(run, [], DT)
    return {
      run, f, inside,
      go(stopped = false) {
        const events = stopped ? [] : step()
        troupe.update(run, events, stopped ? 0 : DT, run.foes, DT)
        const b = inside.bodies.get(f.id)
        return { events, out: b ? inside.struck(b) * Math.hypot(b.shove.x, b.shove.z) : 0, white: b ? inside.white(b) : 0 }
      },
    }
  }

  it('잇달아 베인 적은 밀려난 데서 이어 밀린다: 한 장 만에 제자리로 튀거나, 흰빛이 꺼졌다 켜지지 않는다', () => {
    const { go } = cut((run) => (run.syn.galeMight = true))
    const log = Array.from({ length: 40 }, () => go())
    // 0.12초 뒤에 한 번 더 벤다: 첫 베기에 밀려난 몸이 아직 돌아오지 않았다
    const again = log.findIndex((l, i) => i > 0 && only(l.events, 'swing').length > 0)
    expect(again * DT).toBeCloseTo(0.12, 1)
    expect(log[again]!.out).toBeGreaterThan(0.1)
    for (let i = 1; i < 30; i++) expect(log[i - 1]!.out - log[i]!.out, `${i}장`).toBeLessThan(0.056)
    // 첫 흰빛은 제 빠르기로 사그라들고, 둘째 날이 닿는 장에 다시 하얘진다
    for (let i = HIT + 1; i < again + HIT - 1; i++) expect(log[i - 1]!.white - log[i]!.white, `${i}장`).toBeLessThan(0.2)
    expect(log[again]!.white).toBeGreaterThan(0.6)
    expect(log[again + HIT]!.white).toBe(1)
  })

  it('맞자마자 유물을 주워 세상이 멈춰도, 그동안 하얘졌다가 돌아온다. 다시 흐를 때 뒤늦게 번쩍이지 않는다', () => {
    for (const before of [1, HIT + 2]) {
      const { go, f } = cut()
      for (let i = 0; i < before; i++) go()
      expect(f.flash).toBeGreaterThan(0)
      const stopped = Array.from({ length: 40 }, () => go(true))
      expect(Math.max(...stopped.map((l) => l.white))).toBeGreaterThan(0.8)
      expect(stopped.at(-1)).toMatchObject({ out: 0, white: 0 })
      const later = Array.from({ length: 6 }, () => go())
      expect(later.map((l) => l.white)).toEqual([0, 0, 0, 0, 0, 0])
    }
  })
})

/** 성장의 사건은 짝인 kill 이 쓰러져 보일 때 함께 나온다 (#386) */
describe('성장의 사건도 날이 닿을 때까지 미룬다', { timeout: 600_000 }, () => {
  const HIT = Math.ceil(REACHED / DT - 1e-6)
  const run = new Night(seeded(1)).run
  const { x, y } = run.hero
  const swing: RunEvent = { type: 'swing', x, y, a: 0, r: 40 }
  const hit = (src: HitSrc, at: number): RunEvent => ({ type: 'hit', x: x + at, y, amt: 9, crit: false, color: '', big: false, src, boss: false })
  const kill = (id: number, at: number): RunEvent => ({ type: 'kill', x: x + at, y, kind: 'grunt', id, region: REGION })
  const gain = (at: number, rim: number): RunEvent => ({ type: 'rimGain', x: x + at, y, rim })
  const full: RunEvent = { type: 'rimFull', level: 2 }
  const rise = (n: number): RunEvent => ({ type: 'shardRise', again: false, spots: Array.from({ length: n }, (_, i) => ({ id: 'nike' as const, part: i, x, y, near: false, hold: 0 })) })
  /** 걸음마다 준 사건과, 걸음마다 나온 사건의 이름. rimGain 은 몫까지 */
  const shown = (...steps: RunEvent[][]) => {
    const feel = newFeel()
    const name = (e: RunEvent) => (e.type === 'rimGain' ? `빛 ${e.rim}` : e.type === 'kill' ? `쓰러짐 ${e.id}` : e.type)
    return Array.from({ length: steps.length + HIT + 1 }, (_, i) => (feel.update(run, steps[i] ?? [], DT), feel.shown.map(name).join()))
  }

  it('주먹에 쓰러진 놈의 빛은 그놈과 함께, 유물에 쓰러진 놈의 빛은 바로 나온다. 바로 앞의 사건이 아니라 자리로 짝짓는다', () => {
    const log = shown([swing, hit('slash', 20), kill(1, 20), hit('storm', 60), kill(2, 60), gain(20, 0.1), gain(60, 0.2)])
    expect(log[0]).toBe('swing,hit,쓰러짐 2,빛 0.2')
    expect(log.slice(1, HIT).join('')).toBe('')
    expect(log[HIT]).toBe('hit,쓰러짐 1,빛 0.1')
  })
  it('같은 자리에서 주먹과 유물에 하나씩 쓰러져도 저마다 제 짝과 나온다', () => {
    const log = shown([swing, hit('slash', 20), kill(1, 20), hit('storm', 20), kill(2, 20), gain(20, 0.1), gain(20, 0.2)])
    expect([log[0], log[HIT]]).toEqual(['swing,hit,쓰러짐 2,빛 0.2', 'hit,쓰러짐 1,빛 0.1'])
  })
  it('다 찬 것은 아직 안 나온 마지막 빛과 함께 나온다. 다음 걸음에 차도, 앞의 빛만 밀렸어도 그렇다. 밀린 빛이 없으면 바로다', () => {
    const slashed = [swing, hit('slash', 20), kill(1, 20)]
    expect(shown([...slashed, gain(20, 1), full])[HIT]).toBe('hit,쓰러짐 1,빛 1,rimFull')
    expect(shown([...slashed, gain(20, 1)], [full])[HIT]).toBe('hit,쓰러짐 1,빛 1,rimFull')
    expect(shown([...slashed, hit('storm', 60), kill(2, 60), gain(20, 0.9), gain(60, 1), full])[HIT]).toBe('hit,쓰러짐 1,빛 0.9,rimFull')
    expect(shown([swing, hit('storm', 60), kill(2, 60), gain(60, 1), full])[0]).toBe('swing,hit,쓰러짐 2,빛 1,rimFull')
  })
  it('큰 몬스터가 쓰러진 것과 떨군 하나는 그놈의 kill 과 함께 나온다. 셋이 솟는 것과 유물에 쓰러진 것은 안 미룬다', () => {
    const down: RunEvent = { type: 'bigDown', id: 7, x: x + 21, y }
    expect(shown([swing, hit('slash', 20), kill(7, 20), down, rise(1)])[HIT]).toBe('hit,쓰러짐 7,bigDown,shardRise')
    expect(shown([swing, hit('storm', 20), kill(7, 20), down, rise(1)])[0]).toBe('swing,hit,쓰러짐 7,bigDown,shardRise')
    const three = shown([swing, hit('slash', 20), kill(1, 20), gain(20, 1), full, rise(3)])
    expect([three[0], three[HIT]]).toEqual(['swing,shardRise', 'hit,쓰러짐 1,빛 1,rimFull'])
  })
  it('다시 일어서면 앞 목숨에 미뤄 둔 것이 나오지 않는다', () => {
    const log = shown([swing, hit('slash', 20), kill(1, 20), gain(20, 1), full], [{ type: 'revive', x, y }])
    expect(log).toEqual(['swing', 'revive', ...Array.from({ length: HIT + 1 }, () => '')])
  })

  it('다시 일어서면 앞 목숨에 미뤄 둔 맞음의 별과 숫자도 터지지 않는다', () => {
    const hits = (then: RunEvent[]) => {
      const feel = newFeel()
      const { run } = new Night(seeded(1))
      feel.update(run, [swing, hit('slash', 20), kill(1, 20)], DT)
      feel.update(run, then, DT)
      for (let i = 0; i <= HIT; i++) feel.update(run, [], DT)
      return [(feel as unknown as { bursts: unknown[] }).bursts.length, feel.numbers.list.length]
    }
    // 안 일어서면 둘 다 뜬다
    expect(Math.min(...hits([]))).toBeGreaterThan(0)
    expect(hits([{ type: 'revive', x, y }])).toEqual([0, 0])
  })

  /** 무엇을 시켜도 받아 주는 빈 문서에 세운 책과 땅의 조각. 걸음마다 나온 사건과 규칙의 모습을 먹이고 그린다. soon 은 안 미룬 사건을 그대로 받는 땅이다: 견줄 것 */
  function pictures() {
    const pen = new Proxy({} as Record<string, unknown>, { get: (o, k) => (k in o ? o[k as string] : () => ({ addColorStop() {} })), set: (o, k, v) => ((o[k as string] = v), true) })
    const make = () => ({ style: {}, width: 0, height: 0, getContext: () => pen, append() {}, appendChild: (e: unknown) => e, before() {}, after() {}, setAttribute() {}, getBoundingClientRect: () => ({ left: 18, bottom: 636, width: 204 }) })
    vi.stubGlobal('document', { createElement: make, querySelector: make })
    for (const [k, v] of Object.entries({ innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1 })) vi.stubGlobal(k, v)
    const book = new ShardBook(make() as unknown as Element)
    const [late, soon] = [0, 0].map(() => ({ ground: new ShardGround({ add() {} }, land), at: null as { u: number; v: number } | null, most: 0, lost: 0 })) as [Falling, Falling]
    interface Falling {
      ground: ShardGround
      /** 지난 장에 조각이 있던 화면의 자리 */
      at: { u: number; v: number } | null
      /** 떨어지는 동안 한 장에 가장 크게 움직인 거리와, 조각이 없던 장 */
      most: number
      lost: number
    }
    const inside = book as unknown as { keys: { base: string }; lights: { t: number; gain: number }[] }
    book.show(1)
    return {
      book,
      late,
      soon,
      /** 책에 그려진 테두리의 몫과 가고 있는 빛 */
      rim: () => parseFloat(inside.keys.base),
      lights: () => [...inside.lights],
      step({ run, growth }: Night, events: readonly RunEvent[], shown: readonly RunEvent[]) {
        const { now } = growth!
        const { x, z } = land.at(run.hero.x, run.hero.y)
        const big = run.foes.find((f) => f.id === now.big?.id && f.hp > 0)
        const at = big && land.at(big.x, big.y)
        const eye = { at: (px: number, py: number) => land.at(px, py), cx: x, cz: z - 0.9, half: { x: 12.48, z: 12.24 } }
        book.update(shown, now, DT)
        book.draw(eye)
        for (const g of [late, soon]) {
          g.ground.update(g === late ? shown : events, now, DT)
          g.ground.draw(eye, at ? { x: at.x, y: 1.75, z: at.z } : null, { x, y: 0, z, yaw: 0 })
          const { loose, risen } = g.ground.frame
          const next = loose ? flat(loose.at) : risen.length === 1 ? { u: flat(risen[0]!.foot).u, v: flat(risen[0]!.foot).v + risen[0]!.high } : null
          // 쓰러뜨린 걸음부터 집기 앞까지. 집은 걸음에는 책으로 날아간다
          if (now.stage === 'last' && (now.phase === 'rise' || now.phase === 'up')) {
            if (!next) g.lost++
            else if (g.at) g.most = Math.max(g.most, Math.hypot(next.u - g.at.u, next.v - g.at.v))
          }
          g.at = next
        }
        for (const { sounds } of [book, late.ground, soon.ground]) sounds.length = 0
      },
    }
  }

  it('책이 신이 되는 걸음에 여는 소리는 화면의 책이 내는 하나뿐이고, 손맛은 소리도 흔들림도 더하지 않는다', () => {
    onTestFinished(() => void vi.unstubAllGlobals())
    const { book, late } = pictures()
    const { run } = new Night(seeded(1))
    const last = GROWS.find((c) => c.name === '마지막 조각, 토르')!
    for (const clip of [last, asGod(last, 'athena'), asGod(last, 'hermes'), GROWS.find((c) => c.name === '신이 안 된 책')!]) {
      const heard: string[] = []
      const feel = new Feel(land, { play: (cue: string) => heard.push(cue) } as unknown as Audio)
      const { events } = clip.steps.find((s) => s.events.some((e) => e.type === 'bookGod'))!
      const view = clip.views.at(-1)!.view
      expect(events.map((e) => e.type)).toEqual(['shardSet', 'bookGod'])
      feel.update(run, events as RunEvent[], DT)
      expect([heard, feel.shake()]).toEqual([[], { x: expect.closeTo(0, 12), z: expect.closeTo(0, 12) }])
      book.update(feel.shown, view, DT)
      late.ground.update(feel.shown, view, DT)
      const all = [book, late.ground].flatMap(({ sounds }) => sounds.splice(0)).map(([cue]) => cue)
      expect(all.filter((cue) => cue === 'unlock'), clip.name).toHaveLength(1)
      book.clear()
      late.ground.clear()
    }
  })

  it('진짜 한 판을 두 손 · 두 화면 · 씨앗 셋으로 끝의 떼까지 돌려도 사건이 제 차례에 한 번씩 나오고, 테두리는 닿은 빛만큼만 차고, 마지막 조각은 가슴에서 이어 떨어진다', () => {
    onTestFinished(() => void vi.unstubAllGlobals())
    const wrong: string[] = []
    const seen = { 판: 0, 밀린빛: 0, 바로빛: 0, 다참: 0, 큰놈: 0, 난빛: 0, 걷힌빛: 0 }
    for (const size of ['컴퓨터', '휴대폰'] as Size[])
      for (const name of ['봇', '화살표'] as HandName[])
        for (const seed of [1, 2, 3]) {
          const n = begin(seed, size)
          const feel = newFeel()
          const drawn = pictures()
          /** 이번 책에서 빛으로 받은 가장 큰 몫, 난 빛의 몫의 합, 다 찬 뒤 흐른 걸음, 지난 장의 테두리 */
          let [told, given, since, rim] = [0, 0, Infinity, 0]
          const bad = { 먼저찬장: 0, 줄어든장: 0, 몫이다른장: 0 }
          /** 사건마다 나온 차례 */
          const order = new Map<RunEvent, number>()
          const [asked, mates]: [RunEvent[], [RunEvent, RunEvent][]] = [[], []]
          let last: RunEvent | undefined
          const say = (what: string) => wrong.push(`${size} ${name} ${seed}: ${what}`)
          const feed = (events: readonly RunEvent[]) => {
            feel.update(n.run, events, DT)
            for (const e of feel.shown) {
              order.has(e) ? say(`${e.type} 두 번`) : order.set(e, order.size)
              if (e.type === 'rimGain') told = Math.max(told, e.rim)
              else if (e.type === 'rimFull') since = 0
              else if (e.type === 'shardSet') [told, given, since, rim] = [0, 0, Infinity, 0]
            }
            const was = drawn.lights()
            drawn.step(n, events, feel.shown)
            const [lights, { phase, rim: want }] = [drawn.lights(), n.growth!.now]
            const fresh = lights.filter((m) => !was.includes(m))
            seen.난빛 += fresh.length
            given += fresh.reduce((n, m) => n + m.gain, 0)
            // 떠난 빛이 닿기 앞에 사라졌다. 꽂힐 때 치우는 것은 뺀다
            if (told) seen.걷힌빛 += was.filter((m) => m.t > 0 && m.t < 0.55 - 1e-9 && !lights.includes(m)).length
            if (Math.abs(given - told) > 0.001) bad.몫이다른장++
            const now = drawn.rim()
            if (now < rim - 0.0011) bad.줄어든장++
            if (since === Infinity && phase !== 'rise' && phase !== 'up' && now > told - lights.reduce((n, m) => n + m.gain, 0) + 0.001) bad.먼저찬장++
            // 빛이 0.93초 안에 다 닿는다
            if (since++ === 60 && Math.abs(now - want) > 0.001) say(`다 찬 책의 테두리가 ${now}, 규칙은 ${want}`)
            rim = now
          }
          const done = through(n, hand(n, name, seed), () => n.growth!.stage === 'sage', (events) => {
            asked.push(...grown(events))
            const kills = only(events, 'kill')
            for (const e of events) {
              if (e.type === 'rimGain') mates.push([e, kills.splice(kills.findIndex((k) => k.x === e.x && k.y === e.y), 1)[0]!])
              if (e.type === 'bigDown') mates.push([e, only(events, 'kill').find((k) => k.id === e.id)!])
              if (e.type === 'rimFull' && last) mates.push([e, last])
              if (e.type === 'rimGain') last = e
            }
            feed(events)
            for (const e of only(events, 'rimGain')) order.has(e) ? seen.바로빛++ : seen.밀린빛++
          })
          for (let i = 0; i <= HIT; i++) feed([])
          if (!done) say('끝까지 못 감')
          for (const [what, times] of Object.entries(bad)) if (times) say(`${what} ${times}`)
          const { late, soon } = drawn
          if (late.lost) say(`떨어지는 조각이 없던 장 ${late.lost}`)
          // 선 자리의 흔들림(1초에 0.13m)이 늦은 만큼 다르다: 한 장에 3mm 까지
          if (late.most > soon.most + 0.003) say(`조각이 한 장에 ${late.most.toFixed(3)}m, 제때 온 판은 ${soon.most.toFixed(3)}m`)
          for (const e of asked) if (!order.has(e)) say(`${e.type} 잃음`)
          for (const [e, mate] of mates) if (!(order.get(mate)! < order.get(e)!)) say(`${e.type} 이 ${mate?.type} 보다 먼저`)
          seen.판++
          seen.다참 += only(asked, 'rimFull').length
          seen.큰놈 += only(asked, 'bigDown').length
        }
    expect(wrong).toEqual([])
    expect(seen.판).toBe(12)
    expect(seen.큰놈).toBe(12)
    expect(seen.다참).toBeGreaterThanOrEqual(12 * 4)
    // 밀린 것과 바로 나온 것이 둘 다 있어야 견준 것이다
    expect(Math.min(seen.밀린빛, seen.바로빛)).toBeGreaterThan(100)
    // 날다가 허공에서 걷히는 빛은 스물에 하나 아래다
    expect(seen.걷힌빛 / seen.난빛).toBeLessThan(0.05)
  })

  it('유물에 쓰러진 큰 몬스터의 조각은 쥐는 장 없이 그 걸음에 가슴에서 떠난다. 주먹이면 날이 닿을 때까지 쥔다', () => {
    onTestFinished(() => void vi.unstubAllGlobals())
    for (const [src, held] of [['storm', 0], ['slash', HIT]] as [HitSrc, number][]) {
      const [feel, { ground }] = [newFeel(), pictures().late]
      const at = land.at(x, y)
      const eye = { at: (px: number, py: number) => land.at(px, py), cx: at.x, cz: at.z - 0.9, half: { x: 12.48, z: 12.24 } }
      const away: GrowView = { ...new Night(seeded(1), { grow: true }).growth!.now, phase: 'away', t: 0, spots: [], big: null }
      const step = (view: GrowView, events: RunEvent[], chest: Parameters<ShardGround['draw']>[1]) => {
        feel.update(run, events, DT)
        ground.update(feel.shown, view, DT)
        ground.draw(eye, chest, { x: at.x, y: 0, z: at.z, yaw: 0 })
        return [!!(ground as unknown as { kept: unknown }).kept, ground.frame.loose!.at] as const
      }
      const chest = { x: at.x + 1, y: 1.75, z: at.z }
      const [, from] = step({ ...away, big: { id: 7, shard: 'nike', part: 0, hp: 1 } }, [], chest)
      const spots = [{ id: 'nike' as const, part: 0, x: x + 40, y, near: false, hold: 0 }]
      const seen = Array.from({ length: HIT + 4 }, (_, i) => step({ ...away, phase: 'rise', t: i * DT, spots }, i ? [] : [swing, hit(src, 20), kill(7, 20), { type: 'bigDown', id: 7, x: x + 20, y }, rise(1)], null))
      expect(seen.filter(([kept]) => kept).length, src).toBe(held)
      expect(seen.findIndex(([, p]) => Math.hypot(p.x - from.x, p.y - from.y) > 1e-9), src).toBe(held + 1)
    }
  })

  it('사건을 미뤄 둔 채 쓰러지거나 「처음부터」를 눌러도, 일어난 걸음부터 미뤄 둔 사건과 쥐어 둔 모습이 없다', () => {
    onTestFinished(() => void vi.unstubAllGlobals())
    for (const type of ['rimGain', 'bigDown'] as const)
      for (const way of ['쓰러짐', '처음부터'] as const) {
        const n = begin(2, '컴퓨터')
        const [feel, drawn] = [newFeel(), pictures()]
        const inside = feel as unknown as { swings: { due: unknown; late: RunEvent[] }[] }
        const waiting = () => inside.swings.flatMap((s) => (s.due ? s.late : []))
        const kept = () => (drawn.late.ground as unknown as { kept: unknown }).kept
        /** night.ts 가 할 일이다 (15b): 일어서는 걸음에 그림을 비운다 */
        const feed = (events: readonly RunEvent[]) => {
          feel.update(n.run, events, DT)
          if (events.some((e) => e.type === 'revive')) for (const p of [drawn.book, drawn.late.ground]) p.clear()
          drawn.step(n, events, feel.shown)
        }
        const walk = hand(n, '봇', 2)
        through(n, walk, (_, events) => events.some((e) => e.type === type), feed)
        expect(waiting().some((e) => e.type === type), `${type} ${way}`).toBe(true)
        expect(!!kept()).toBe(type === 'bigDown')
        const old = new Set(waiting())
        if (way === '쓰러짐') n.run.hero.hp = -1e9
        else n.restart()
        let up = false
        for (let i = 0; i < 3600 && !up; i++) {
          const events = n.step(DT, walk(n))
          feed(events)
          up = events.some((e) => e.type === 'revive')
        }
        expect(up, `${type} ${way} 일어남`).toBe(true)
        for (let i = 0; i < 12; i++) {
          expect([waiting().filter((e) => old.has(e)).length, feel.shown.filter((e) => old.has(e)).length, kept()], `${type} ${way} ${i}`).toEqual([0, 0, null])
          expect(drawn.rim()).toBeCloseTo(n.growth!.now.rim, 2)
          feed(n.step(DT, { x: 0, y: 0 }))
        }
      }
  })
})

describe('그려진 그대로', () => {
  const HIT = Math.ceil(REACHED / DT - 1e-6)
  interface Pose {
    x: number
    yaw: number
    thrust: number
    speed: number
    step: number
  }
  /** 적 하나를 베며 걸음마다 그 몸이 그려진 그대로를 적는다: 제자리에서 주인공의 반대쪽으로 벗어난 거리와 땅에서 뜬 높이(미터), 키와 너비의 배율, 흰빛(음수) 또는 흩어진 시간(양수) */
  function film(frames: number, hp: number, before: (run: Run, i: number, b: Pose) => void = () => {}) {
    const { run, f, step } = stand({ sure: true }, 20)
    f.hp = f.max = hp
    const batch = new Batch(new THREE.BufferGeometry(), new THREE.Material(), 8, true)
    const troupe = new Troupe({ add() {}, batch: () => batch } as unknown as Painter, land)
    troupe.join('goat', {} as Baked)
    const inside = troupe as unknown as Record<'bodies' | 'fallen', Map<number, Pose>>
    const who = () => [...inside.bodies.values(), ...inside.fallen.values()][0]
    const none = { add() {} }
    const hero = land.at(run.hero.x, run.hero.y)
    // 다 자란 몸에서 시작한다
    for (let i = 0; i < 30; i++) troupe.update(run, [], DT)
    return Array.from({ length: frames }, (_, i) => {
      if (hp > 1) before(run, i, who()!)
      troupe.update(run, step(), DT)
      troupe.draw({ ground: none, shade: none, air: none } as unknown as Lights, hero.x, hero.z, { x: 9, z: 9 })
      const b = who()
      if (!b || !batch.count) return null
      const m = batch.mesh.instanceMatrix.array
      return { out: m[12]! - b.x - Math.sin(b.yaw) * b.thrust, up: m[13]!, tall: Math.hypot(m[4]!, m[5]!, m[6]!), wide: Math.hypot(m[0]!, m[1]!, m[2]!), act: batch.act!.array[3]! }
    })
  }

  it('베인 적은 날이 닿는 장에 온통 하얗게, 납작해진 채 주인공의 반대쪽으로 밀려나 있고, 0.3초 안에 제 모습으로 돌아온다', () => {
    const log = film(HIT + 20, 1e9)
    const rest = log[0]!
    for (const [i, now] of log.entries()) {
      if (i >= HIT - 1 && i < HIT + 17) continue
      expect(Math.abs(now!.act), `${i}장`).toBe(0)
      expect(now!.out, `${i}장`).toBeCloseTo(0, 3)
      expect(now!.tall / rest.tall, `${i}장`).toBeCloseTo(1, 3)
    }
    expect(log[HIT]!.act).toBe(-1)
    expect(log[HIT]!.out).toBeGreaterThan(0.15)
    expect(log[HIT]!.tall / rest.tall).toBeLessThan(0.93)
    expect(log[HIT]!.wide / rest.wide).toBeGreaterThan(1.04)
  })

  it('쓰러뜨린 적은 날이 닿을 때까지 멀쩡히 서 있다가, 하얗게 부풀고, 흩어져 1.2초 뒤에 없다', () => {
    const log = film(HIT + 85, 1)
    const rest = log[0]!
    for (let i = 0; i < HIT - 1; i++) expect([Math.abs(log[i]!.act), log[i]!.tall / rest.tall], `${i}장`).toEqual([0, 1])
    const first = log.findIndex((now) => now && now.act > 0)
    expect(first - HIT).toBeGreaterThanOrEqual(2)
    expect(first - HIT).toBeLessThanOrEqual(3)
    for (let i = HIT; i < first; i++) expect(log[i]!.act, `${i}장`).toBe(-1)
    expect(log[HIT]!.out).toBeGreaterThan(0.2)
    expect(log[first - 1]!.wide / rest.wide).toBeGreaterThan(1.08)
    expect(log[first + 30]!.act - log[first]!.act).toBeCloseTo(0.5, 2)
    const gone = log.indexOf(null)
    expect((gone - first) * DT).toBeCloseTo(1.2, 1)
    expect(log.slice(gone).every((now) => now === null)).toBe(true)
  })

  it('유물에 맞은 적은 기다리지 않고 옅게 하얘진다', () => {
    // 휘두르지 못하게 하고, 규칙이 번쩍이라고만 한다
    const log = film(20, 1e9, (run, i) => {
      Object.assign(run, { atk: 9 })
      if (i === 5) run.foes[0]!.flash = 0.14 + DT
    })
    expect(Math.abs(log[4]!.act)).toBe(0)
    expect(log[5]!.act).toBeLessThan(-0.45)
    expect(log[5]!.act).toBeGreaterThan(-0.6)
    expect(Math.abs(log[15]!.act)).toBe(0)
  })

  it('고리와 호와 신의 힘에 맞은 적도 다른 유물에 맞은 것과 똑같이 하얘진다', () => {
    const white = (src: HitSrc) => {
      const { run, f } = stand({ sure: true }, 60)
      const batch = new Batch(new THREE.BufferGeometry(), new THREE.Material(), 8, true)
      const troupe = new Troupe({ add() {}, batch: () => batch } as unknown as Painter, land)
      troupe.join('goat', {} as Baked)
      for (let i = 0; i < 30; i++) troupe.update(run, [], DT)
      f.flash = 0.14
      troupe.update(run, [{ type: 'hit', x: f.x, y: f.y - f.r, amt: 10, crit: false, color: '', big: false, src, boss: false }], DT)
      const none = { add() {} }
      const { x, z } = land.at(run.hero.x, run.hero.y)
      troupe.draw({ ground: none, shade: none, air: none } as unknown as Lights, x, z, { x: 9, z: 9 })
      return batch.act!.array[3]!
    }
    const storm = white('storm')
    expect(storm).toBeLessThan(-0.45)
    for (const src of ['fistBolt', 'fistRing', 'fistArc', 'fistGod'] as const) expect(white(src), src).toBe(storm)
    // 주먹에 맞은 것은 날이 닿을 때까지 기다린다: 이 확인이 무엇이나 하얗다고 하지 않는다
    expect(Math.abs(white('slash'))).toBe(0)
  })

  it('뛰어오르던 적은 날이 닿는 장에 걸음이 끊긴다', () => {
    const log = film(HIT + 14, 1e9, (_run, _i, b) => Object.assign(b, { speed: 3, step: Math.PI / 2 }))
    expect(log[HIT - 2]!.up).toBeGreaterThan(0.15)
    expect(log[HIT]!.up).toBeLessThan(log[HIT - 2]!.up / 2)
    expect(log.at(-1)!.up).toBeCloseTo(log[HIT - 2]!.up, 1)
  })

  /** 휘두르고 맞히며 걸음마다 그려진 빛을 모은다 */
  function shine(run: Run, feel: Feel, events: RunEvent[], frames: number) {
    return Array.from({ length: frames }, (_, i) => {
      feel.update(run, i ? [] : events, DT)
      const marks: Mark[] = []
      const to = { add: (m: Mark) => marks.push(m) }
      feel.draw({ ground: to, shade: to, air: to } as unknown as Lights, run, () => true)
      const of = (shape: number) => marks.filter((m) => m.shape[0] === shape)
      return { blade: of(SHAPE.cut), stars: of(SHAPE.burst), straw: of(SHAPE.streak), shake: feel.shake() }
    })
  }

  it('날은 가슴 높이에서 벤 쪽으로 나가고, 팔이 바뀔 때마다 기울기가 엇갈리고, 0.3초 안에 거둔다', () => {
    const feel = newFeel()
    const { run } = new Night(seeded(1))
    run.foes = []
    const { x, y } = run.hero
    // 오른팔이 먼저다 (moves.ts)
    for (const [a, side] of [[0.4, -1], [2.2, 1], [-1.9, -1]] as const) {
      const log = shine(run, feel, [{ type: 'swing', x, y, a, r: 40 }], 24)
      const blades = log.flatMap((l) => l.blade)
      expect(blades.length * DT).toBeGreaterThan(0.12)
      expect(log.slice(18).every((l) => !l.blade.length)).toBe(true)
      for (const m of blades) {
        expect(Math.sign(m.turn!)).toBe(side)
        expect(m.shape[2]).toBeCloseTo(laid(a, m.turn!), 6)
        expect(m.y).toBeGreaterThan(0.6)
        expect(m.y).toBeLessThan(1.1)
      }
    }
  })

  it('별은 그새 걸어간 적의 몸에서 크게 맞을수록 크게 터지고, 짚은 때린 쪽으로 날고, 화면도 그쪽으로 튕긴다. 모두 곧 사라진다', () => {
    const sizes = (['hit', 'crit', 'kill'] as const).map((rank) => {
      const feel = newFeel()
      const { run, f } = stand({ sure: true }, 20)
      const { x, y } = run.hero
      const from = { x: f.x, y: f.y }
      const events: RunEvent[] = [{ type: 'swing', x, y, a: 0, r: 40 }, { type: 'hit', x: f.x, y: f.y - 6, amt: 100, crit: rank === 'crit', color: '', big: false, src: 'slash', boss: false }]
      if (rank === 'kill') events.push({ type: 'kill', x: f.x, y: f.y, kind: 'grunt', id: f.id, region: REGION })
      else Object.assign(f, { flash: 0.14, x: f.x + 8 })
      const log = shine(run, feel, events, HIT + 40)
      const now = log[HIT]!
      expect(now.stars).toHaveLength(1)
      const [star] = now.stars
      // 주인공은 왼쪽에 있다: 별은 몸보다 조금 왼쪽에 뜨고 오른쪽으로 뻗는다
      expect(star!.x - land.at(rank === 'kill' ? from.x : f.x, 0).x).toBeCloseTo(-0.2, 1)
      expect(star!.turn).toBeCloseTo(0, 6)
      expect(Number.isInteger(star!.shape[2])).toBe(true)
      const far = (l: (typeof log)[number]) => l.straw.reduce((s, m) => s + m.x, 0) / l.straw.length
      expect(now.straw.length).toBeGreaterThanOrEqual(5)
      expect(far(log[HIT + 6]!)).toBeGreaterThan(far(now) + 0.1)
      // 카메라가 왼쪽으로 밀리면 세상은 오른쪽으로 튕긴다
      expect(now.shake.x).toBeLessThan(-0.01)
      /** 닿은 뒤로 마지막까지 남아 있는 시간 (초) */
      const lasts = (on: (l: (typeof log)[number]) => boolean) => log.reduce((s, l, i) => (on(l) ? (i - HIT) * DT : s), 0)
      expect(lasts((l) => l.stars.length > 0)).toBeLessThan(0.16)
      expect(lasts((l) => l.straw.length > 0)).toBeLessThan(0.6)
      expect(lasts((l) => Math.abs(l.shake.x) > 1e-9)).toBeLessThan(0.11)
      return star!.shape[1]
    })
    expect(sizes[0]).toBeGreaterThan(0.3)
    expect(sizes[1]).toBeGreaterThan(sizes[0]! * 1.2)
    expect(sizes[2]).toBeGreaterThan(sizes[1]! * 1.2)
  })

  it('책이 신이 되면 날은 여느 날의 꼴 그대로 그 신의 빛깔이고, 맞은 별도 그 신의 것이다. 하늘이 고른 토르는 번개 날에 금빛 그대로다', () => {
    /** 오른쪽의 적을 한 번 베는 동안 그려진 날과 별 */
    const cut = (how: object) => {
      const { run, f } = stand({ sure: true }, 20)
      const { x, y } = run.hero
      const now = Object.create(run, Object.fromEntries(Object.entries(how).map(([k, value]) => [k, { value }]))) as Run
      f.flash = 0.14
      const feel = newFeel()
      const marks: Mark[] = []
      const to = { add: (m: Mark) => marks.push({ ...m, shape: [...m.shape] }) }
      for (let i = 0; i < 24; i++) {
        feel.update(now, i ? [] : [{ type: 'swing', x, y, a: 0.3, r: 40 }, { type: 'hit', x: f.x, y: f.y - 6, amt: 100, crit: false, color: '', big: false, src: 'slash', boss: false }], DT)
        feel.draw({ ground: to, shade: to, air: to } as unknown as Lights, now, () => true)
      }
      const of = (...shapes: number[]) => marks.filter((m) => shapes.includes(m.shape[0]))
      return { blades: of(SHAPE.cut, SHAPE.slash), stars: of(SHAPE.burst) }
    }
    const book = (god: ShardGod | null) => cut({ fist: { book: [], god, air: [] } })
    const hues = (marks: readonly Mark[]) => [...new Set(marks.map((m) => m.hue.join()))]
    const plain = (marks: readonly Mark[]) => marks.map(({ hue: _, ...m }) => m)
    const none = book(null)
    expect([none.blades.length > 8, none.stars.length > 5]).toEqual([true, true])
    expect([hues(none.blades), hues(none.stars)]).toEqual([[MOON.join()], [MOON.join()]])
    // 토르의 날은 확정한 14번을 그린 빛깔이다 (story/film.ts)
    const own: Record<ShardGod, Hue> = { thor: [1.9, 1.32, 0.42], athena: GOD_LIGHT.athena, hermes: GOD_LIGHT.hermes }
    for (const god of ['thor', 'athena', 'hermes'] as const) {
      const now = book(god)
      expect([hues(now.blades), hues(now.stars)], god).toEqual([[own[god].join()], [GOD_LIGHT[god].join()]])
      expect([plain(now.blades), plain(now.stars)], `${god}: 빛깔 말고는 여느 날과 같다`).toEqual([plain(none.blades), plain(none.stars)])
    }
    expect(new Set(Object.values(own).map((h) => h.join())).size).toBe(3)
    const old = cut({ hasClass: (id: string) => id === 'thor' })
    expect([hues(old.blades), hues(old.stars)]).toEqual([[GOLD.join()], [GOLD.join()]])
    expect(old.blades.every((m) => m.shape[0] === SHAPE.slash)).toBe(true)
    expect(old.blades).toHaveLength(none.blades.length)
  })

  it('숫자는 맞은 적의 머리 높이에 뜨고, 다시 일어나면 앞 판의 숫자가 남지 않는다', () => {
    const feel = newFeel()
    const { run } = new Night(seeded(1))
    run.foes = []
    const { x, y } = run.hero
    const hit = (at: number, big: boolean): RunEvent => ({ type: 'hit', x: x + at, y: y - 6, amt: 100, crit: false, color: '', big, src: 'storm', boss: false })
    feel.update(run, [hit(30, false)], DT)
    feel.update(run, [hit(80, true)], DT)
    expect(feel.numbers.list.map((p) => p.at.y)).toEqual([1.25, 1.8])
    feel.update(run, [{ type: 'revive', x, y }], DT)
    expect(feel.numbers.list).toHaveLength(0)
  })

  it('주인공이 막 다쳤으면 피해 숫자가 그 머리 위를 비워 준다', () => {
    const feel = newFeel()
    const { run } = new Night(seeded(1))
    run.foes = []
    const { x, y } = run.hero
    // 주인공의 바로 뒤에 선 적: 그 숫자는 주인공의 머리 위에 뜬다
    const hit: RunEvent = { type: 'hit', x, y: y - 6 - 1.6 / METER, amt: 100, crit: false, color: '', big: false, src: 'storm', boss: false }
    const side = (events: RunEvent[]) => {
      feel.update(run, events, DT)
      const [p] = feel.numbers.list
      return Math.abs(p!.at.x + p!.off!.u - land.at(x, y).x)
    }
    expect(side([hit])).toBeLessThan(0.1)
    for (let t = 0; t < LIFE; t += DT) feel.update(run, [], DT)
    expect(side([{ type: 'hurt', x, y, amt: 5, big: false }, hit])).toBeGreaterThan(0.45)
    for (let t = 0; t < LIFE; t += DT) feel.update(run, [], DT)
    expect(side([hit])).toBeLessThan(0.1)
  })
})

describe('피해 숫자', () => {
  afterEach(() => vi.unstubAllGlobals())
  const spot = (x: number, z = 0) => ({ x, y: 0, z })
  const empty = { foes: [] } as unknown as Run

  it('한 적에게 하나뿐이다: 잇달아 맞으면 더하고, 치명타가 섞이면 금빛이 된다', () => {
    const n = new Numbers()
    n.hit(7, spot(1), 1.2, 100, false, true)
    n.update(empty, land, spot(0), 0.3)
    n.hit(7, spot(1), 1.2, 250, true, false)
    n.hit(7, spot(1), 1.2, 50, false, false)
    expect(n.list).toHaveLength(1)
    expect(n.list[0]).toMatchObject({ amt: 400, crit: true, cut: true, t: 0 })
    n.update(empty, land, spot(0), LIFE + 0.01)
    expect(n.list).toHaveLength(0)
  })

  it('끊이지 않고 맞는 적의 숫자는 1초마다 새로 센다: 1초 치를 넘지 않고, 늘 하나이고, 제자리에서 바뀐다', () => {
    const n = new Numbers()
    const told: number[] = []
    let was: { u: number; v: number } | undefined
    for (let i = 0; i < 600; i++) {
      // 0.2초마다 100씩. 첫 1초에는 치명타가 섞인다
      if (i % 12 === 0) n.hit(7, spot(2), 1.2, 100, i === 24, true)
      n.update(empty, land, spot(0), DT)
      expect(n.list).toHaveLength(1)
      const [p] = n.list
      told.push(p!.amt)
      expect(p!.crit, `${i}째 걸음`).toBe(i >= 24 && i < 60)
      if (was && i > 30) expect(Math.hypot(p!.off!.u - was.u, p!.off!.v - was.v)).toBeLessThan(0.01)
      was = { ...p!.off! }
    }
    expect(Math.max(...told)).toBe(500)
    // 1초가 지난 뒤 맞은 그 걸음에 한 대 치로 돌아간다
    expect(told.flatMap((v, i) => (i && v < told[i - 1]! ? [i] : []))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => k * 60))
    expect(told.filter((v) => v === 100).length).toBe(120)
  })

  it('드문드문 맞는 적의 새 숫자는 뜨자마자 옅어지지 않고, 새로 맞은 그 한 대만으로 센다', () => {
    const n = new Numbers()
    for (let i = 0; i < 300; i++) {
      // 0.5초마다 100씩. 1초마다 새 숫자를 여는 한 대는 유물의 것과 벤 것이 번갈아 온다
      const slash = i % 120 >= 60
      if (i % 30 === 0) n.hit(7, spot(2), 1.2, 100, false, (i % 60 === 0) === slash)
      n.update(empty, land, spot(0), DT)
      expect(n.list, `${i}째 걸음`).toHaveLength(1)
      const [p] = n.list
      expect(p!.t).toBeCloseTo(((i % 30) + 1) * DT)
      expect([p!.amt, p!.cut]).toEqual(i % 60 < 30 ? [100, slash] : [200, true])
    }
  })

  it('1초 안에 쓰러지는 적의 숫자는 맞은 것을 모두 더한다', () => {
    const n = new Numbers()
    for (let i = 0; i < Math.round(SUM / DT); i++) {
      n.hit(7, spot(2), 1.2, 10, false, true)
      n.update(empty, land, spot(0), DT)
    }
    expect(n.list[0]!.amt).toBe(600)
  })

  it('여섯까지만, 유물이 준 것은 셋까지만 뜬다. 자리가 모자라면 유물이 준 것과 오래된 것부터 비우고, 벤 것은 유물에 밀리지 않는다', () => {
    const n = new Numbers()
    const ids = () => n.list.map((p) => p.id)
    for (let i = 0; i < 20; i++) n.hit(i, spot(i), 1.2, 10, false, false)
    expect(ids()).toEqual([0, 1, 2])
    n.update(empty, land, spot(0), LIFE * 0.6)
    n.hit(20, spot(0), 1.2, 10, false, false)
    expect(ids()).toEqual([1, 2, 20])
    for (let i = 30; i < 34; i++) n.hit(i, spot(i), 1.2, 10, false, true)
    expect(ids()).toEqual([2, 20, 30, 31, 32, 33].slice(-MOST.all))
    for (let i = 40; i < 50; i++) n.hit(i, spot(i), 1.2, 10, false, true)
    expect(ids()).toEqual([30, 31, 32, 33, 40, 41])
    const cut = ids()
    n.update(empty, land, spot(0), LIFE * 0.9)
    n.hit(99, spot(0), 1.2, 10, false, false)
    expect(ids()).toEqual(cut)
  })

  it('멈춘 동안에도 겹치지 않게, 맞은 그 걸음에 자리를 잡는다', () => {
    const n = new Numbers()
    for (let i = 0; i < 4; i++) n.hit(i, spot(2 + i * 0.05), 1.2, 1000, false, true)
    n.update(empty, land, spot(0), DT)
    const rows = n.list.map((p) => p.off!.v).sort((a, b) => a - b)
    expect(rows).toHaveLength(3)
    for (const [i, v] of rows.entries()) if (i) expect(v - rows[i - 1]!).toBeGreaterThan(TYPE.hit / 38.5 - 0.01)
  })

  it('뭉친 적들의 숫자가 세로로 쌓이지 않는다: 제 적에게서 멀리 밀려날 것은 띄우지 않는다', () => {
    const n = new Numbers()
    for (let i = 0; i < 6; i++) n.hit(i, spot(2 + i * 0.05), 1.2, 9000 - i, false, true)
    n.update(empty, land, spot(0), DT)
    expect(n.list.map((p) => p.id)).toEqual([0, 1, 2])
  })

  it('맞은 적의 머리를 따라간다. 쓰러지면 그 자리에 머문다', () => {
    const n = new Numbers()
    const { run } = new Night(seeded(2))
    const f = run.addFoe('grunt', run.hero.x + 60, run.hero.y, REGION, 1, 0)
    n.hit(f.id, { ...land.at(f.x, f.y), y: 0 }, 1.25, 10, false, true)
    f.x += 40
    n.update(run, land, spot(-50), DT)
    expect(n.list[0]!.at).toMatchObject({ ...land.at(f.x, f.y), y: 1.25 })
    const at = { ...n.list[0]!.at }
    f.hp = 0
    f.x += 40
    n.update(run, land, spot(-50), DT)
    expect(n.list[0]!.at).toEqual(at)
  })

  it('어디에 몰려 있어도 자리를 잡고, 서로와 주인공의 몸을 덮지 않는다', () => {
    const rand = seeded(9)
    for (let round = 0; round < 300; round++) {
      const n = new Numbers()
      // 셋에 하나는 주인공의 앞쪽(화면 아래)에 뭉쳐 있다: 서로 밀려 올라오며 몸에 닿는다
      const [wide, down] = round % 3 ? [2, 0] : [0.6, 2.8]
      const at = Array.from({ length: MOST.all }, () => spot((rand() - 0.5) * wide, down + (rand() - 0.5) * wide))
      at.forEach((p, i) => n.hit(i, p, 1.25, 10 ** (1 + Math.floor(rand() * 4)), rand() < 0.5, true))
      for (let i = 0; i < 30; i++) n.update(empty, land, spot(0), DT)
      const box = n.list.map((p) => {
        const font = (p.crit ? TYPE.crit : TYPE.hit) / 38.5
        return { u: p.at.x + p.off!.u, v: p.at.y * Math.cos((35 * Math.PI) / 180) - p.at.z * DEEP + p.off!.v, w: String(p.amt).length * 0.66 * font, h: font }
      })
      expect(box.length).toBeGreaterThan(1)
      for (const a of box) expect(Math.abs(a.u) > 0.45 + a.w / 2 - 0.01 || a.v < -0.09 || a.v > 1.49).toBe(true)
      for (const [i, a] of box.entries()) for (const b of box.slice(0, i)) expect(Math.abs(a.u - b.u) > (a.w + b.w) / 2 - 0.01 || Math.abs(a.v - b.v) > (a.h + b.h) / 2 - 0.01).toBe(true)
    }
  })

  it('막 다친 동안에는 주인공의 머리 위에 뜬 잃은 체력도 덮지 않는다', () => {
    // hud.ts 는 화면 높이의 43%에 잃은 체력을 띄운다. 카메라는 주인공의 발보다 0.9미터 위를 본다
    for (const [w, h] of [[390, 844], [1280, 720]] as const) {
      const meter = w / 2 / viewOf(w, h).half.x
      const lost = { low: (h * 0.07) / meter + 0.9 * DEEP, high: (h * 0.07 + 33) / meter + 0.9 * DEEP }
      // 그 자리에 숫자가 뜰 만큼 뒤에 선 적
      const z = -(lost.low - 1.25 * RISE - 0.34 + 0.2) / DEEP
      const put = (hurt: boolean) => {
        const n = new Numbers()
        n.hit(1, spot(0.1, z), 1.25, 1234, false, true)
        for (let i = 0; i < 20; i++) n.update(empty, land, spot(0), DT, hurt)
        const [p] = n.list
        return { u: p!.at.x + p!.off!.u, v: p!.at.y * RISE - p!.at.z * DEEP + p!.off!.v }
      }
      const [calm, sore] = [put(false), put(true)]
      expect(calm.v > lost.low && calm.v < lost.high && Math.abs(calm.u) < 0.2).toBe(true)
      expect(Math.abs(sore.u)).toBeGreaterThan(0.45)
    }
  })

  it('휴대폰에서 보통 13px, 치명타 17px을 넘는 순간이 없다', () => {
    const made: { textContent: string; style: { cssText: string; opacity: string } }[] = []
    let layer: { ariaHidden?: string } = {}
    const element = (tag: string) => {
      const el = { textContent: '', style: { cssText: '', opacity: '' }, appendChild: (e: unknown) => (made.push(e as (typeof made)[number]), e) }
      if (tag === 'div') layer = el as typeof layer
      return el
    }
    vi.stubGlobal('document', { createElement: element, querySelector: () => ({ after() {} }) })
    for (const [w, h, most] of [[390, 844, 1], [844, 390, 1], [1280, 720, 1.4], [2560, 1440, 1.4]] as const) {
      vi.stubGlobal('innerWidth', w)
      vi.stubGlobal('innerHeight', h)
      vi.stubGlobal('devicePixelRatio', 2)
      made.length = 0
      const n = new Numbers()
      n.hit(1, spot(1), 1.2, 1234, false, true)
      n.hit(2, spot(-1), 1.2, 56789, true, true)
      for (let t = DT; t < LIFE - DT; t += DT) {
        n.update(empty, land, spot(0), DT)
        n.show(0, 0, viewOf(w, h).half.x)
        expect(made.map((e) => e.textContent)).toEqual(['1234', '56789'])
        for (const [i, top] of [TYPE.hit, TYPE.crit].entries()) {
          const css = made[i]!.style.cssText
          // 첫째는 오른쪽, 둘째는 왼쪽의 적이다. 둘 다 화면의 한가운데보다 위에 뜨고, 치명타만 금빛이다
          const [, left, up] = /translate\((-?[\d.]+)px,(-?[\d.]+)px\)/.exec(css)!.map(Number)
          expect(i ? left! < w / 2 - 20 : left! > w / 2 + 20).toBe(true)
          expect(up).toBeLessThan(h / 2 - 20)
          expect(css.includes('#ffd84a')).toBe(!!i)
          const clear = Number(/opacity:([\d.]+)/.exec(css)![1])
          if (t < LIFE * 0.5) expect(clear).toBe(1)
          if (t > LIFE * 0.9) expect(clear).toBeLessThan(0.4)
          const size = Number(/font-size:([\d.]+)px/.exec(css)![1]) * Number(/scale\(([\d.]+)\)/.exec(css)![1])
          expect(size).toBeGreaterThan(top * 0.6)
          expect(size).toBeLessThanOrEqual(top * most + 0.05)
        }
      }
      // 흐려진 숫자가 층에 남아 있어도 화면을 읽어 주는 도구는 읽지 않는다
      expect(layer.ariaHidden).toBe('true')
      // 거둔 것은 감추고 다음 숫자가 이어 쓴다
      n.clear()
      expect(made.map((e) => e.style.opacity)).toEqual(['0', '0'])
      n.hit(3, spot(1), 1.2, 5, false, true)
      n.update(empty, land, spot(0), DT)
      n.show(0, 0, viewOf(w, h).half.x)
      expect(made).toHaveLength(2)
    }
  })
})
