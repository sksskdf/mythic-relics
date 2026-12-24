import { describe, expect, it } from 'vitest'

import { BEAR_TIME, M, type BearPhase } from '../src/game/bear'
import { MAP_H, regionX0 } from '../src/game/map'
import { SIZE, type Hero } from '../src/look3d/hero'
import { Acting } from '../src/look3d/intro/acting'
import { bearCues } from '../src/look3d/intro/beast'
import { Loose } from '../src/look3d/intro/loose'
import { bearAt, eyeAt, fightEye, HERO, T, TILT_COS, TILT_SIN, track, type Eye } from '../src/look3d/intro/script'
import { Mover } from '../src/look3d/moves'
import { PACKS } from '../src/look3d/pack'
import { B } from '../src/look3d/rig'
import { REGION } from '../src/look3d/start'
import { openRun } from './bear-run'

/** 인트로의 대본이 규칙에 넘겨주는 자리와, 대본과 규칙이 함께 쓰는 연기 */
const DT = 1 / 60

describe('대본에서 규칙으로', () => {
  it('넘기는 앞뒤 한 장에서 주인공과 곰의 자리 차이가 5cm 아래다', () => {
    const run = openRun(1)
    const at = (p: { x: number; y: number }) => ({ x: (p.x - regionX0(REGION)) / M, z: (p.y - MAP_H / 2) / M })
    const [x, z] = track(HERO, T.over - DT, false) as [number, number]
    const bear = bearAt(T.over - DT)
    run.step(DT)
    const [hero, now] = [at(run.hero), at(run.bear!.mind.body)]
    expect(Math.hypot(hero.x - x, hero.z - z)).toBeLessThan(0.05)
    expect(Math.hypot(now.x - bear.x, now.z - bear.z)).toBeLessThan(0.05)
    // 보는 쪽도 이어진다 (라디안)
    expect(Math.abs(Math.PI / 2 - run.bear!.mind.body.face - bear.yaw)).toBeLessThan(0.06)
  })
  it('밝아지기 시작한 때부터 조작이 넘어올 때까지 17초를 넘지 않는다', () => {
    expect(T.over - T.light).toBeLessThanOrEqual(17)
  })
})

describe('카메라', () => {
  const inside = (eye: Eye, aspect: number, x: number, y: number, z: number) => {
    const u = (x - eye.x) / eye.wide
    const v = ((y * TILT_COS - (z - eye.z) * TILT_SIN) / eye.wide) * aspect
    return Math.abs(u) <= 1 && Math.abs(v) <= 1
  }
  const both = (eye: Eye, aspect: number, hero: { x: number; z: number }, bear: { x: number; z: number }, tall: number, why: string) => {
    expect(inside(eye, aspect, hero.x, 0, hero.z) && inside(eye, aspect, hero.x, 1.8, hero.z), `${why}: 주인공`).toBe(true)
    for (const s of [-2.6, 2.6]) expect(inside(eye, aspect, bear.x + s, 0, bear.z) && inside(eye, aspect, bear.x, tall, bear.z), `${why}: 곰`).toBe(true)
  }
  it.each([['PC', 16 / 9], ['휴대폰', 390 / 844]] as const)('%s: 곰과 마주친 뒤부터 둘이 늘 화면 안에 있다', (name, aspect) => {
    for (let t = T.roar; t <= T.over; t += 0.1) {
      const [x, z] = track(HERO, t, false) as [number, number]
      both(eyeAt(t, aspect), aspect, { x, z }, bearAt(t), 3.3, `${name} ${t.toFixed(1)}초`)
    }
    for (const [dx, dz] of [[3.2, 0], [-3.2, 0.5], [6, 0], [2.5, -2.5], [0.5, 3.4], [-1, -3.4]] as const)
      for (const up of [0, 1]) both(fightEye({ x: 15, z: 0 }, { x: 15 + dx, z: dz }, up, aspect), aspect, { x: 15, z: 0 }, { x: 15 + dx, z: dz }, up ? 5.7 : 3.3, `${name} 싸움 ${dx},${dz} ${up}`)
    // 겨누는 동안에는 원의 둘레까지, 일어선 곰의 머리와 함께
    for (const [dx, dz] of [[-3.5, 0], [0, 3], [3.5, 1], [-2.5, -2]] as const) {
      const [hero, bear, zone] = [{ x: 15, z: 0 }, { x: 18, z: -0.5 }, { x: 15 + dx, z: dz, r: 2, k: 1 }]
      const eye = fightEye(hero, bear, 1, aspect, zone)
      both(eye, aspect, hero, bear, 5.7, `${name} 겨눔 ${dx},${dz}`)
      for (const [x, z] of [[-2, 0], [2, 0], [0, 2]] as const) expect(inside(eye, aspect, zone.x + x, 0, zone.z + z), `${name} 원 ${dx},${dz}`).toBe(true)
    }
  })
})

describe('곰의 몸짓', () => {
  it('상태가 바뀌는 순간에 튀지 않는다', () => {
    const chain: [BearPhase, number][] = [['shove', BEAR_TIME.shove], ['aim', BEAR_TIME.aim], ['strike', BEAR_TIME.strike], ['stuck', BEAR_TIME.stuck], ['rest', BEAR_TIME.rest]]
    for (let i = 1; i < chain.length; i++) {
      const [was, now] = [bearCues(...chain[i - 1]!), bearCues(chain[i]![0], 0)]
      for (const k of ['roar', 'shove', 'rear', 'slam'] as const) expect(Math.abs(was[k] - now[k]), `${chain[i - 1]![0]} → ${chain[i]![0]} ${k}`).toBeLessThan(0.01)
    }
  })
  it('겨누는 동안 끝까지 일어서고, 규칙이 때리는 순간에 앞발이 땅에 닿는다', () => {
    expect(bearCues('aim', 1)).toMatchObject({ rear: 1, slam: 0 })
    expect(bearCues('strike', 0.05).slam).toBe(0)
    expect(bearCues('strike', BEAR_TIME.strike).slam).toBe(1)
    expect(bearCues('stuck', 0.8).slam).toBe(1)
  })
})

describe('대본이 물러난 뒤', () => {
  const make = () => {
    const m = new Mover(() => 0, PACKS.book)
    m.face(1)
    return m
  }
  /** 두 몸을 똑같이 움직인다: 서 있다가 걷다가 주먹을 휘두른다 */
  const drive = (m: Mover, t: number) => m.update({ x: 15 / SIZE + Math.max(0, t - 1) * 2, z: 0, down: false, relics: [], ...(Math.abs(t % 0.4) < DT / 2 ? { slash: 1.4 } : {}) } as never, DT)
  /** 뼈가 놓인 자리의 가장 큰 차이 (to 번째 뼈 앞까지) */
  const far = (a: Mover, b: Mover, to = 99) => Math.max(...a.bones.slice(0, to).map((r, i) => Math.hypot(...r.t.map((v, k) => v - b.bones[i]!.t[k]!))))

  it('덧입힌 몸짓을 걷으면 손대지 않은 몸과 한 치도 다르지 않다', () => {
    const [own, plain] = [make(), make()]
    const acting = new Acting(own)
    acting.set({ brace: 1, reel: 1 })
    for (let i = 1; i <= 30; i++) for (const m of [own, plain]) drive(m, i * DT)
    expect(far(own, plain)).toBeGreaterThan(0.05)
    acting.release()
    for (let i = 31; i <= 200; i++) {
      for (const m of [own, plain]) drive(m, i * DT)
      // 끌리던 옷자락만 잠깐 남았다가 잦아든다
      expect(far(own, plain, B.hem1)).toBe(0)
      if (i > 90) expect(far(own, plain)).toBeLessThan(0.001)
    }
  })
  it('책을 끼고 나면 책과 등짐도 손대지 않은 몸과 같아진다', () => {
    const [own, plain] = [make(), make()]
    const part = () => ({ count: 0 })
    const book = new Loose({ mover: own, parts: [part(), part(), part(), part()] } as unknown as Hero, [])
    book.at = [15, 0.3, 1]
    for (let i = 1; i <= 30; i++) for (const m of [own, plain]) drive(m, i * DT)
    expect(own.tome!.home).toBe(false)
    book.wear()
    let i = 31
    for (; i < 200 && !own.tome!.home; i++) for (const m of [own, plain]) drive(m, i * DT)
    expect(own.tome!.home).toBe(true)
    book.release()
    for (; i < 700; i++) for (const m of [own, plain]) drive(m, i * DT)
    expect(far(own, plain)).toBeLessThan(0.002)
  })
})
