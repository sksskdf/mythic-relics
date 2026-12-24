import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Audio } from '../src/audio/audio'
import { MAP_H, regionX0 } from '../src/game/map'
import { Run, type Rules, type RunEvent } from '../src/game/run'
import type { Painter } from '../src/look3d/draw'
import { DRAWN, Feel, PURSE, REACHED, SWEEP, whose } from '../src/look3d/feel'
import { Troupe } from '../src/look3d/foes'
import { METER, viewOf, type Land } from '../src/look3d/land'
import { DEEP, FLAT, laid, SHAPE, type Lights, type Mark } from '../src/look3d/marks'
import { Mover } from '../src/look3d/moves'
import { LIFE, MOST, Numbers, TYPE } from '../src/look3d/numbers'
import { PACKS } from '../src/look3d/pack'
import { add, angleTo, B, JOINT, spin } from '../src/look3d/rig'
import { Night, nightMeta, REGION } from '../src/look3d/start'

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
      return [only(next, 'swing').map((e) => +(e.a - first[0]!.a).toFixed(1)), only(next, 'hit').filter((e) => e.src === 'slash').length]
    }
    const behind = { x: -25, y: 0 }
    expect([again({}, behind), again({}, null)]).toEqual([[[0], 0], [[0], 0]])
    const [turned, none] = [again({ sure: true }, behind), again({ sure: true }, null)]
    expect([Math.abs((turned[0] as number[])[0]!), turned[1]]).toEqual([3.1, 1])
    expect(none).toEqual([[], 0])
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
      const blow: RunEvent[] = i % 10 ? [] : [{ type: 'swing', x, y, a: 0, r: 40 }, { type: 'hit', x: x + 20, y, amt: 100, crit: true, color: '', big: false, src: 'slash', boss: false }, { type: 'kill', x: x + 20, y, kind: 'grunt', id: 1000 + i, region: REGION }]
      feel.update(run, blow, DT)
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
      for (const arm of [-1, 1, -1, 1]) {
        const seen = Array.from({ length: 20 }, (_, i) => step(arm, i ? undefined : 0))
        if (arm < 0 && z <= speed * DT * 81) continue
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
    const events = [{ type: 'swing', x, y, a: 0, r: 40 } satisfies RunEvent, hit('slash', 20), kill('elite', 20, 900), hit('storm', 60), kill('grunt', 60, 901)]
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
    expect(log[HIT]).toEqual({ heard: 'crit,killBig', numbers: 2, hold: true, shown: 'hit,kill', blade: true, stars: 2 })
    expect(log[HIT + 1]).toMatchObject({ heard: '', shown: '', hold: false })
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
      const at = Array.from({ length: MOST.all }, () => spot((rand() - 0.5) * 2, (rand() - 0.5) * 2))
      at.forEach((p, i) => n.hit(i, p, 1.25, 10 ** (1 + Math.floor(rand() * 4)), rand() < 0.5, true))
      for (let i = 0; i < 30; i++) n.update(empty, land, spot(0), DT)
      const box = n.list.map((p) => {
        const font = (p.crit ? TYPE.crit : TYPE.hit) / 38.5
        return { u: p.at.x + p.off!.u, v: p.at.y * Math.cos((35 * Math.PI) / 180) - p.at.z * DEEP + p.off!.v, w: String(p.amt).length * 0.66 * font, h: font }
      })
      expect(box.length).toBeGreaterThan(1)
      for (const [i, a] of box.entries()) for (const b of box.slice(0, i)) expect(Math.abs(a.u - b.u) > (a.w + b.w) / 2 - 0.01 || Math.abs(a.v - b.v) > (a.h + b.h) / 2 - 0.01).toBe(true)
    }
  })

  it('휴대폰에서 보통 13px, 치명타 17px을 넘는 순간이 없다', () => {
    const made: { textContent: string; style: { cssText: string; opacity: string } }[] = []
    const element = () => {
      const el = { textContent: '', style: { cssText: '', opacity: '' }, appendChild: (e: unknown) => (made.push(e as (typeof made)[number]), e) }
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
          const size = Number(/font-size:([\d.]+)px/.exec(css)![1]) * Number(/scale\(([\d.]+)\)/.exec(css)![1])
          expect(size).toBeGreaterThan(top * 0.6)
          expect(size).toBeLessThanOrEqual(top * most + 0.05)
        }
      }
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
