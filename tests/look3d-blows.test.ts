import { describe, expect, it } from 'vitest'

import type { Audio } from '../src/audio/audio'
import type { FoeKind } from '../src/data/world'
import { BLOW } from '../src/game/blows'
import { MAP_H, regionX0 } from '../src/game/map'
import { Run, type Foe, type Rules, type RunEvent } from '../src/game/run'
import { Danger, dashZone, inside, Truth } from '../src/look3d/danger'
import type { Batch, Painter } from '../src/look3d/draw'
import { Feel } from '../src/look3d/feel'
import { Troupe } from '../src/look3d/foes'
import { readHero } from '../src/look3d/hero'
import { METER, viewOf, type Land } from '../src/look3d/land'
import { GOLD, SHAPE, type Lights, type Mark } from '../src/look3d/marks'
import type { Baked } from '../src/look3d/models/clay'
import { nightMeta, REGION } from '../src/look3d/start'

/** 벼르고 치는 규칙(game/blows.ts)이 눈에 보이는 꼴: 몸짓 · 땅의 자리 · 소리 */

const DT = 1 / 60
function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}
const land = { at: (x: number, y: number) => ({ x: (x - regionX0(REGION)) * METER, z: (y - MAP_H / 2) * METER }), height: () => 0 } as unknown as Land

interface Pose { lean: number; thrust: number; press: number; leap: number; brace: number; dive: number; yaw: number; shove: { x: number; z: number } }
/** 때리지 않고 선 주인공과 (dx, dy)에 선 튼튼한 적 하나. 규칙이 한 걸음 나아갈 때마다 몸짓도 나아간다 */
function stage(kind: FoeKind, dx: number, dy = 0, more: Partial<Foe> = {}, rules: Rules = { blows: true }) {
  const run = new Run(nightMeta(), seeded(5), undefined, rules)
  run.pickQueue.length = 0
  const [x, y] = run.map.route.find(([x, y]) => x > regionX0(REGION) + 300 && [-90, -45, 0, 45, 90].every((a) => [-40, 0, 40].every((b) => !run.blocked(x + a, y + b))))!
  Object.assign(run.hero, { x, y })
  Object.assign(run, { spawn() {}, atk: 1e9, pw: {}, wanderT: 1e9, swarmT: 1e9 })
  for (const p of run.map.packs) (run as unknown as { woke: Set<number> }).woke.add(p.id)
  run.foes = []
  const f = Object.assign(run.addFoe(kind, x, y, REGION, 1, 0), { x: x + dx, y: y + dy, hp: 1e9, max: 1e9, aggro: true, cd: 0, ...more })
  const troupe = new Troupe({ add() {}, batch: () => undefined } as unknown as Painter, land)
  const inside = troupe as unknown as { bodies: Map<number, Pose>; fallen: unknown[]; white(b: Pose): number; struck(b: Pose): number }
  run.events.length = 0
  let steps = 0
  return {
    run, f, troupe, inside,
    go(way = { x: 0, y: 0 }) {
      if (++steps > 1200) throw new Error('스무 초가 지나도 기다리던 일이 없다')
      run.move = way
      run.step(DT)
      const events = run.events.splice(0)
      troupe.update(run, events, DT)
      return { events, body: inside.bodies.get(f.id)! }
    },
  }
}
const mark = () => {
  const list: Mark[] = []
  const keep = { add: (m: Mark) => void list.push(m) }
  return { list, to: { shade: keep, ground: keep, air: keep } as unknown as Lights }
}

describe('벼르고 치는 몸짓', () => {
  it('벼르는 동안 뒤로 젖혔다가 치는 바로 그때 앞으로 덮치고, 곧 제자리로 돌아온다', () => {
    for (const [kind, at] of [['grunt', 20], ['brute', 20], ['elite', 24]] as const) {
      const { f, go } = stage(kind, at)
      const log = Array.from({ length: 90 }, () => {
        const had = f.blow
        const { events, body } = go()
        return { left: f.blow?.t ?? (had && 0), total: (f.blow ?? had)?.total, lean: body.lean, press: body.press, blow: events.some((e) => e.type === 'blow') }
      })
      const from = log.findIndex((l) => l.left !== undefined)
      const land = log.findIndex((l) => l.blow)
      expect((land - from) * DT, kind).toBeCloseTo(BLOW[kind === 'grunt' ? 'small' : 'big'].wind, 1)
      // 다 젖힌 채로 벼르기의 뒤쪽을 보낸다
      const held = log.slice(from, land).filter((l) => l.lean < -0.4)
      expect(held.length * DT, kind).toBeGreaterThan(kind === 'grunt' ? 0.1 : 0.4)
      expect(log[land]!.lean, `${kind} 치는 때`).toBeGreaterThan(0.4)
      expect(log[land]!.press).toBeGreaterThan(0)
      expect(Math.abs(log[land + 25]!.lean), `${kind} 친 뒤`).toBeLessThan(0.05)
    }
  })

  it('치지 않을 때는 닿아 있어도 때리는 몸짓이 없다. 규칙을 끈 판에서는 들이받기를 되풀이한다', () => {
    for (const kind of ['grunt', 'brute', 'elite', 'shooter'] as const) {
      const sway = (rules: Rules) => {
        const { go } = stage(kind, 8, 0, { cd: 1e9 }, rules)
        for (let i = 0; i < 30; i++) go()
        return Math.max(...Array.from({ length: 120 }, () => Math.abs(go().body.lean)))
      }
      expect(sway({ blows: true }), kind).toBe(0)
      // 쏘는 것은 물러나므로 닿아 있지 않는다
      if (kind !== 'shooter') expect(sway({}), `${kind} (끈 판)`).toBeGreaterThan(0.15)
    }
  })

  it('겨눈 자리를 보고 선다: 벼르는 동안 주인공이 비켜도 따라 돌지 않는다', () => {
    const { run, f, go } = stage('brute', 20)
    while (!f.blow) go()
    for (let i = 0; i < 12; i++) go()
    const west = -Math.PI / 2
    let last = 0
    while (f.blow) last = go({ x: 0, y: 1 }).body.yaw
    expect(run.hero.y).toBeGreaterThan(f.y + 25)
    expect(Math.abs(Math.atan2(Math.sin(last - west), Math.cos(last - west)))).toBeLessThan(0.1)
  })

  it('걷고 있는 주인공의 앞을 겨눈 큰 것은 등을 돌리지 않는다: 주인공 쪽을 보다가, 칠 때는 칠 자리를 본다', () => {
    const off = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
    for (const kind of ['brute', 'elite'] as const)
      for (const side of [0, 6, -6, 14, -14, 20, -20]) {
        const { run, f, go } = stage(kind, 46, side)
        const way = { x: 1, y: 0 }
        while (!f.blow) go(way)
        const aim = f.blow
        expect(aim.x - run.hero.x, `${kind} ${side}`).toBeGreaterThan(10)
        let yaw = 0
        while (f.blow) {
          yaw = go(way).body.yaw
          // 주인공이나 칠 자리 가운데 하나는 늘 앞에 둔다
          const [hero, spot] = [Math.atan2(run.hero.x - f.x, run.hero.y - f.y), Math.atan2(aim.x - f.x, aim.y - f.y)]
          expect(Math.min(off(yaw, hero), off(yaw, spot)), `${kind} ${side} ${aim.t.toFixed(2)}`).toBeLessThan(1.1)
        }
        expect(off(yaw, Math.atan2(aim.x - f.x, aim.y - f.y)), `${kind} ${side} 칠 때`).toBeLessThan(0.7)
      }
  })

  it('벼르다 끊긴 몸은 한 장에 튀지 않고 풀린다. 그냥 맞고 쓰러진 몸은 젖혀진 그대로 흩어진다', () => {
    // 뛰어드는 작은 것과 다 젖힌 큰 것이 끊긴다
    for (const [kind, at, left] of [['grunt', 20, 0.05], ['brute', 20, 0.2], ['elite', 24, 0.2]] as const) {
      const { run, f, go } = stage(kind, at)
      while (!f.blow || f.blow.t > left) go()
      const { body } = go()
      let [press, leap] = [body.press, body.leap]
      expect(Math.abs(press) + leap, kind).toBeGreaterThan(0.15)
      run.blows!.cut(f)
      Object.assign(f, { cd: 1e9 })
      for (let i = 0; i < 30; i++) {
        go()
        expect(Math.abs(body.press - press), `${kind} 키`).toBeLessThan(0.1)
        expect(Math.abs(body.leap - leap), `${kind} 높이`).toBeLessThan(0.12)
        ;[press, leap] = [body.press, body.leap]
      }
      expect(Math.abs(press) + leap, kind).toBeLessThan(0.01)
    }
    const fall = (cd: number) => {
      const { run, f, inside, go } = stage('grunt', 20, 0, { cd })
      for (let i = 0; i < 16; i++) go()
      Object.assign(f, { hp: 1 })
      inside.bodies.get(f.id)!.lean = -0.4
      Object.assign(run, { atk: 0 })
      go()
      const [b] = inside.fallen as (Pose & { t: number })[]
      const lean = b!.lean
      for (let i = 0; i < 9; i++) go()
      return b!.lean / lean
    }
    expect(fall(0), '벼르던 몸').toBeLessThan(0.1)
    expect(fall(1e9), '그냥 선 몸').toBeCloseTo(1, 6)
  })

  it('유물을 고르는 창이 닫혀 곧바로 다시 벼르는 몸도 젖힌 데서 튀지 않는다: 한 장에 절반 넘게 서지 않고, 0.15초쯤에 걸쳐 풀렸다가 다시 젖힌다', () => {
    // 창이 닫히고 시간이 흐르지 않는 장이 한 번 끼어도 같다
    for (const [kind, at, left, idle] of [['grunt', 20, 0.14, 0], ['brute', 20, 0.4, 0], ['brute', 20, 0.4, 1], ['brute', 20, 0.12, 0], ['elite', 24, 0.4, 0], ['elite', 24, 0.4, 1]] as const) {
      const { run, f, troupe, inside, go } = stage(kind, at)
      while (!f.blow || f.blow.t > left) go()
      const body = inside.bodies.get(f.id)!
      const pose = () => ({ lean: body.lean, thrust: body.thrust, press: body.press })
      // 창이 떠 있는 동안에는 규칙도 몸짓도 서 있다
      const held = pose()
      for (let i = 0; i < 5; i++) troupe.update(run, [], 0)
      expect(pose(), kind).toEqual(held)
      expect(held.lean, kind).toBeLessThan(-0.5)
      run.blows!.clear()
      for (let i = 0; i < idle; i++) troupe.update(run, [], 0)
      const log = [held, ...Array.from({ length: 12 }, () => (go(), pose()))]
      expect(f.blow?.total! - f.blow?.t!, `${kind} 처음부터 다시 벼른다`).toBeCloseTo(11 * DT, 6)
      for (const part of ['lean', 'thrust', 'press'] as const)
        for (let i = 1; i < log.length; i++) expect(Math.abs(log[i]![part] - log[i - 1]![part]), `${kind} ${left} ${part} ${i}`).toBeLessThan(Math.abs(held[part]) / 2)
      // 0.1초 안에 절반 넘게 풀린다: 느리면 창이 닫히고도 젖힌 채로 있는 것처럼 보인다
      expect(Math.max(...log.slice(0, 7).map((l) => l.lean)), kind).toBeGreaterThan(held.lean / 2)
      // 0.2초 뒤에는 선 데서 벼르는 몸과 같다. 선 데서 벼르는 몸은 늦지 않고 규칙의 때를 따른다
      const fresh = stage(kind, at)
      while (!fresh.f.blow) fresh.go()
      const [lean, wind] = kind === 'grunt' ? [0.6, 0.28] : [0.55, 0.7]
      let now = 0
      while (fresh.f.blow!.t > f.blow!.t + 1e-6) {
        now = fresh.go().body.lean
        const t = fresh.f.blow!.total - fresh.f.blow!.t
        expect(Math.abs(now + lean * Math.sin(Math.min(1, t / wind / 0.7) * Math.PI * 0.5)), `${kind} ${t.toFixed(2)}`).toBeLessThan(0.03)
      }
      expect(Math.abs(now - body.lean), kind).toBeLessThan(0.02)
      // 치는 때는 그대로 맞는다
      let last = body.lean
      while (f.blow) last = go().body.lean
      expect(last, `${kind} 치는 때`).toBeGreaterThan(0.4)
    }
  })

  it('벼르는 큰 것과 웅크린 것은 맞아도 꺾이거나 밀리지 않고 하얘지기만 한다. 벼르지 않을 때는 밀려난다', () => {
    const cut = (kind: FoeKind, cd: number) => {
      const { run, f, inside, go } = stage(kind, 20, 0, { cd })
      // 벼르는 것이면 다 젖히고 겨누는 동안이다. 웅크리는 것은 그보다 짧다
      for (let i = 0; i < (kind === 'runner' ? 12 : 32); i++) go()
      const before = inside.bodies.get(f.id)!.lean
      Object.assign(run, { atk: 0 })
      let [white, bent, out] = [0, 0, 0]
      for (let i = 0; i < 9; i++) {
        const { body } = go()
        Object.assign(run, { atk: 1e9 })
        white = Math.max(white, inside.white(body))
        bent = Math.max(bent, Math.abs(body.lean - before))
        out = Math.max(out, inside.struck(body) * (1 - body.brace) * Math.hypot(body.shove.x, body.shove.z))
      }
      return { white, bent, out }
    }
    for (const kind of ['brute', 'runner'] as const) {
      const [winding, idle] = [cut(kind, 0), cut(kind, 1e9)]
      expect([winding.white, idle.white], kind).toEqual([1, 1])
      expect(winding.out, kind).toBeLessThan(0.02)
      expect(idle.out, kind).toBeGreaterThan(0.08)
      expect(winding.bent, kind).toBeLessThan(0.08)
      expect(idle.bent, kind).toBeGreaterThan(0.1)
    }
  })

  it('벼르다 쓰러지면 버티던 것이 풀려, 마지막에 맞은 대로 밀려나며 흩어진다', () => {
    const { run, f, inside, go } = stage('brute', 20)
    for (let i = 0; i < 24; i++) go()
    Object.assign(f, { hp: 1 })
    Object.assign(run, { atk: 0 })
    go()
    const [b] = inside.fallen as (Pose & { t: number })[]
    for (let i = 0; i < 9; i++) go()
    expect(b!.brace).toBeLessThan(0.05)
    expect(inside.struck(b!) * Math.hypot(b!.shove.x, b!.shove.z)).toBeGreaterThan(0.08)
  })

  it('나는 것은 스칠 길일 때만 내려꽂히고, 몸이 닿는 때에 가장 기울어 있다', () => {
    const fly = (off: number) => {
      const { go } = stage('bat', -70, off, { vx: 64, vy: 0, cd: 9 })
      const log = Array.from({ length: 110 }, () => {
        const { events, body } = go()
        return { dive: body?.dive ?? 0, hurt: events.some((e) => e.type === 'hurt') }
      })
      return { log, most: Math.max(...log.map((l) => l.dive)) }
    }
    const { log } = fly(2)
    const at = log.findIndex((l) => l.hurt)
    expect(at).toBeGreaterThan(30)
    expect(log[at]!.dive).toBeGreaterThan(0.85)
    // 0.5초 앞까지는 그냥 난다
    expect(Math.max(...log.slice(0, at - 32).map((l) => l.dive))).toBe(0)
    expect(log[at + 15]!.dive).toBe(0)
    expect(fly(14).most, '14 비껴 나는 것').toBe(0)
  })
})

describe('땅의 자리와 소리', () => {
  it('큰 것은 벼르는 동안 칠 자리를 땅에 그리고, 작은 것은 그리지 않는다', () => {
    for (const [kind, at] of [['grunt', 20], ['brute', 20], ['elite', 24]] as const) {
      const { run, f, go } = stage(kind, at)
      while (!f.blow) go()
      for (let i = 0; i < 6; i++) go()
      const { list, to } = mark()
      new Danger(land).draw(to, run, run.foes, run.bullets, () => true)
      const zones = list.filter((m) => m.shape[0] === SHAPE.capsule)
      if (kind === 'grunt') {
        expect(zones).toHaveLength(0)
        continue
      }
      const hero = land.at(f.blow!.x, f.blow!.y)
      const r = BLOW.big.r * METER
      expect(zones[0], kind).toMatchObject({ x: hero.x, z: hero.z, shape: [SHAPE.capsule, 0, r, 0] })
      // 벼른 만큼 가운데서 차오른다
      const full = r * Math.sqrt(1 - f.blow!.t / f.blow!.total)
      expect(list.find((m) => m.shape[0] === SHAPE.glow), kind).toMatchObject({ x: hero.x, z: hero.z, w: expect.closeTo(full, 6) })
    }
  })

  it('웅크린 동안의 길은 주인공을 따라 돌지 않는다', () => {
    const { run, f, go } = stage('runner', 40)
    while (f.wind <= 0) go()
    const first = dashZone(f, run)!
    expect(inside(first, run.hero.x, run.hero.y)).toBe(true)
    while (f.wind > 0.02) {
      go({ x: 0, y: 1 })
      const now = dashZone(f, run)!
      expect([now.x2, now.y2]).toEqual([first.x2, first.y2])
    }
    expect(inside(first, run.hero.x, run.hero.y)).toBe(false)
  })

  it('떠 있는 책을 비켜 세우는 셈도 웅크린 동안의 길을 그린 그대로 안다', () => {
    const { run, f, go } = stage('runner', 100, 0, {}, { blows: true, thor: {} })
    run.thor!.again()
    run.events.length = 0
    while (f.wind <= 0) go()
    // 몸은 멀어서 빠지고 길만 남는다
    const path = () => readHero(run, [], land).near!
    const first = path()
    expect(first).toHaveLength(1)
    while (f.wind > 0.02) {
      go({ x: 0, y: 1 })
      expect(path()).toEqual(first)
    }
  })

  it('점검 그림(?truth)의 맞는 자리는, 내달리는 것과 스치지 않은 나는 것의 몸과 겨눈 자리뿐이다', () => {
    const { run, f } = stage('grunt', 12, 0, { cd: 1e9 })
    const spots = (more: Partial<Foe>) => {
      Object.assign(f, { kind: 'grunt', dashT: 0, spent: false, blow: undefined }, more)
      const { list, to } = mark()
      new Truth(land).draw(to, run)
      return list.filter((m) => m.hue[1] < 1).map((m) => Math.round((m.x - land.at(run.hero.x, 0).x) / METER))
    }
    expect(spots({}), '붙어 선 것').toEqual([])
    expect(spots({ kind: 'runner', dashT: 0.2 }), '내달리는 것').toEqual([12])
    expect(spots({ kind: 'runner', dashT: 0.2, spent: true }), '이미 부딪힌 것').toEqual([])
    expect(spots({ kind: 'bat' }), '나는 것').toEqual([12])
    expect(spots({ kind: 'bat', spent: true }), '이미 스친 것').toEqual([])
    expect(spots({ kind: 'elite', blow: { x: run.hero.x + 5, y: run.hero.y, r: BLOW.big.r, t: 0.3, total: 0.8, dmg: 1, by: f.id } }), '벼르는 것').toEqual([5])
  })

  it('큰 것이 치면 쿵 하고 울리며 친 자리에서 흙먼지가 인다. 작은 것은 맞았을 때만 소리가 난다', () => {
    const heard = (big: boolean) => {
      const { run } = stage('grunt', 200)
      const cues: string[] = []
      const feel = new Feel(land, { play: (cue: string) => cues.push(cue) } as unknown as Audio)
      const { x, y } = run.hero
      const e: RunEvent = { type: 'blow', id: 1, x: x + 20, y, r: 24, big }
      feel.update(run, [e], DT)
      const { list, to } = mark()
      feel.draw(to, run, () => true)
      const at = land.at(e.x, e.y)
      const dust = list.filter((m) => Math.hypot(m.x - at.x, m.z - at.z) < 1.5)
      const shake = feel.shake()
      // 먼지는 곧 가라앉는다
      for (let i = 0; i < 90; i++) feel.update(run, [], DT)
      const later = mark()
      feel.draw(later.to, run, () => true)
      return { cues, dust: dust.length, shaken: Math.hypot(shake.x, shake.z) > 0, left: later.list.length }
    }
    const [big, small] = [heard(true), heard(false)]
    expect(big.cues).toEqual(['slam'])
    expect(big.dust).toBeGreaterThan(6)
    expect(big.shaken).toBe(true)
    expect(big.left).toBe(0)
    expect(small).toEqual({ cues: [], dust: 0, shaken: false, left: 0 })
  })

  it('맞으면 붉은 가시가 정말로 친 놈 쪽으로 뻗는다: 더 가까운 것이 있어도, 밀려나지 못했어도. 어디서 왔는지 모르면 아래쪽이다', () => {
    // 화면의 위는 규칙의 -y 다
    for (const [dx, dy, from] of [[30, 0, '친 놈'], [-30, 0, '친 놈'], [0, -30, '친 놈'], [0, 30, '친 놈'], [25, 25, '친 놈'], [0, 30, '모름'], [0, 30, '제자리']] as const) {
      const { run, f } = stage('brute', dx, dy)
      Object.assign(run.addFoe('grunt', run.hero.x, run.hero.y, REGION, 1, 0), { x: run.hero.x - dx / 3, y: run.hero.y - dy / 3 })
      const feel = new Feel(land, { play() {} } as unknown as Audio)
      const { x, y } = run.hero
      const body = { ...land.at(x, y), y: 0, yaw: 0 }
      feel.update(run, [{ type: 'hurt', amt: 5, x, y, big: true, ...(from === '모름' ? {} : { from: from === '제자리' ? { x, y } : { x: f.x, y: f.y } }) }], DT)
      const { list, to } = mark()
      feel.draw(to, run, () => true, body as unknown as Parameters<Feel['draw']>[3])
      // 긴 것이 많이 끄는 가운데
      const [u, v] = list.filter((m) => m.shape[0] === SHAPE.streak).reduce(([u, v], m) => [u + Math.cos(m.turn!) * m.w!, v + Math.sin(m.turn!) * m.w!], [0, 0])
      const off = Math.atan2(v, u) - Math.atan2(-dy * Math.sin((35 * Math.PI) / 180), dx)
      expect(Math.abs(Math.atan2(Math.sin(off), Math.cos(off))), `${dx}, ${dy}, ${from}`).toBeLessThan(0.2)
    }
  })

  it('쇠장갑을 고르면 벼르는 적 쪽으로 마주 걸을 때 손을 내민다', () => {
    const { run, f, go } = stage('brute', 40, 0, {}, { blows: true, thor: {} })
    run.thor!.again()
    run.thor!.take('gloves')
    run.events.length = 0
    f.speed = 0
    for (let i = 0; i < 6; i++) go({ x: 1, y: 0 })
    const flat = { at: (x: number, y: number) => ({ x, z: y }) }
    expect(readHero(run, [], flat).guard, '벼르기 앞').toBeUndefined()
    while (!f.blow) go({ x: 1, y: 0 })
    expect(readHero(run, [], flat).guard).toBeCloseTo(Math.PI / 2)
  })
})

it('유물을 지닌 놈의 가슴 빛은 젖히고 덮치는 몸을 따라간다', () => {
  // 토르의 유물을 삼킨 놈이다. 땅에서 다 자라난 뒤에 벼른다
  const { run, f, go, troupe } = stage('elite', 24, 0, { gift: true, cd: 0.6 })
  /** 선 자리에서 주인공 쪽으로 나온 거리 */
  const out = () => {
    const { list, to } = mark()
    const at = land.at(run.hero.x, run.hero.y)
    troupe.draw(to, at.x, at.z, { x: 12, z: 12 })
    const glow = list.filter((m) => m.hue === GOLD && m.shape[0] === SHAPE.glow).find((m) => m.y > 0.3)!
    return { x: land.at(f.x, f.y).x - glow.x, y: glow.y }
  }
  while (!f.blow) go()
  const stood = out()
  const log: { x: number; y: number }[] = []
  while (f.blow) {
    go()
    log.push(out())
  }
  // 다 젖히면 가슴이 뒤로 물러나고, 덮치는 순간 앞으로 나오며 낮아진다
  expect(Math.min(...log.map((l) => l.x))).toBeLessThan(stood.x - 0.4)
  expect(log.at(-1)!.x).toBeGreaterThan(stood.x + 0.3)
  expect(log.at(-1)!.y).toBeLessThan(stood.y - 0.2)
})

describe('그리는 셈', () => {
  /** 화면에 세운 몸의 키와, 앞이 아래로 기운 정도 (-1~1), 떠 있는 높이, 카메라 쪽으로 당긴 깊이, 발밑 그늘의 자리 */
  const drawn = ({ run, troupe }: ReturnType<typeof stage>, ...masks: ('troll' | 'leafMask' | 'crouch' | 'wolf')[]) => {
    let m: number[] = []
    let foot: number[] = []
    const batch = { count: 0, next: () => 0, send() {}, mesh: { setMatrixAt: (_: number, now: { elements: number[] }) => (m = [...now.elements]) }, tint: { array: { set() {} } }, sway: { array: { set() {} } }, act: { array: { set() {} } } } as unknown as Batch
    Object.assign(troupe, { painter: { batch: () => batch } })
    for (const mask of masks) troupe.join(mask, {} as Baked)
    Object.assign((troupe as unknown as { shades: object }).shades, { setMatrixAt: (_: number, now: { elements: number[] }) => (foot = [...now.elements]) })
    return () => {
      const at = land.at(run.hero.x, run.hero.y)
      troupe.draw(mark().to, at.x, at.z, { x: 12, z: 12 })
      return { tall: Math.hypot(m[4]!, m[5]!, m[6]!), nose: -m[9]! / Math.hypot(m[8]!, m[9]!, m[10]!), x: m[12]!, up: m[13]!, z: m[14]!, ahead: m[3]!, foot: { x: foot[12]!, z: foot[14]! } }
    }
  }

  it('젖힌 몸은 늘어나고 덮친 몸은 납작하다', () => {
    const on = stage('brute', 20)
    const size = drawn(on, 'troll')
    while (!on.f.blow) on.go()
    const sizes: number[] = []
    while (on.f.blow) {
      on.go()
      sizes.push(size().tall)
    }
    expect(Math.max(...sizes) / sizes.at(-1)!).toBeGreaterThan(1.2)
  })

  it('내달리는 것은 뛰어올랐다가 내려서고, 그동안 떼의 앞에 그려진다. 몸과 발밑의 그늘은 선 자리 그대로다', () => {
    const on = stage('runner', 60, 40)
    const pose = drawn(on, 'crouch', 'wolf')
    while (on.f.wind <= 0) on.go()
    expect(pose()).toMatchObject({ up: 0, ahead: 0 })
    while (on.f.dashT <= 0) on.go()
    const log: { up: number; ahead: number }[] = []
    let after = 0
    while (after < 80) {
      const { body } = on.go()
      const at = pose()
      const here = land.at(on.f.x, on.f.y)
      expect([at.foot.x, at.foot.z]).toEqual([here.x, here.z])
      if (on.f.dashT <= 0) {
        // 멈춘 뒤에는 걷는 몸이다: 곧 땅을 딛고, 떼의 제 차례로 돌아간다
        expect(at.ahead).toBe(0)
        if (++after >= 20) expect(body.leap).toBeLessThan(0.005)
        continue
      }
      // 몸을 내민 만큼만 앞에 있다
      expect(at.x - here.x).toBeCloseTo(Math.sin(body.yaw) * body.thrust, 6)
      expect(at.z - here.z).toBeCloseTo(Math.cos(body.yaw) * body.thrust, 6)
      expect(at.up).toBeCloseTo(body.leap, 6)
      log.push({ up: body.leap, ahead: at.ahead })
    }
    expect(Math.max(...log.map((l) => l.up))).toBeGreaterThan(0.25)
    expect(log[0]!.up).toBeLessThan(0.05)
    expect(log.at(-1)!.up).toBeLessThan(0.08)
    // 가운데에서는 몸 하나만큼 앞에 있다
    expect(log[Math.floor(log.length / 2)]!.ahead).toBeGreaterThan(0.9)
  })

  it('내달리는 가운데 주인공이 쓰러지거나 돌로 굳으면, 뛰어오른 채로 떠 있지 않는다', () => {
    for (const how of ['쓰러짐', '굳음']) {
      const { run, f, go } = stage('runner', 60, 40)
      while (f.dashT <= 0) go()
      while (f.dashT > 0.22) go()
      expect(go().body.leap, how).toBeGreaterThan(0.25)
      if (how === '굳음') f.stone = 1
      else run.hero.hp = 0
      for (let i = 0; i < 20; i++) go()
      expect(go().body.leap, how).toBeLessThan(0.005)
    }
  })

  it('나는 것은 솟구쳤다가, 스칠 때 머리를 아래로 두고 내려꽂힌다', () => {
    const on = stage('bat', -70, 2, { vx: 64, vy: 0, cd: 9 })
    const pose = drawn(on, 'leafMask')
    let [calm, top] = [{ nose: 1, up: 0 }, 0]
    for (let i = 0; i < 110; i++) {
      const { events } = on.go()
      const now = pose()
      if (i === 20) calm = now
      top = Math.max(top, now.up)
      if (!events.some((e) => e.type === 'hurt')) continue
      expect(calm.nose).toBeLessThan(0)
      expect(now.nose).toBeGreaterThan(0.6)
      expect(top - calm.up).toBeGreaterThan(0.1)
      expect(top - now.up).toBeGreaterThan(0.25)
      return
    }
    throw new Error('스치지 않았다')
  })

  it('데모의 숲에서 떼는 주인공 곁을 훑고, 그림이 화면에서 다 빠져나간 뒤에 없어진다: 어느 크기에서나, 주인공이 어느 쪽으로 걷고 있어도', { timeout: 60_000 }, () => {
    // 그림이 몸의 가운데에서 뻗는 만큼 (미터): 날개는 양옆으로, 꼬리는 뒤로. 떠 있는 높이만큼은 화면에서 위에 보이고, 그림자는 땅에 있다
    const [wing, tail, shade] = [0.6, 1.25, 0.4]
    const above = 0.55 / Math.tan((35 * Math.PI) / 180)
    for (const [w, h] of [[390, 844], [1280, 720]] as const) {
      const { half, spawn } = viewOf(w, h)
      let [gone, met] = [0, 0]
      for (let i = 0; i < 80; i++) {
        const run = new Run(nightMeta(), seeded(i + 1), undefined, { blows: true })
        run.pickQueue.length = 0
        Object.assign(run, { spawn() {}, atk: 1e9, pw: {}, blocked: () => false, spawnRadius: spawn })
        Object.assign(run.hero, { hp: 1e6, max: 1e6 })
        run.foes = []
        run['swarm'](20)
        const eye = land.at(run.hero.x, run.hero.y)
        const seen = (x: number, z: number) => Math.abs(x - eye.x) < half.x && Math.abs(z - eye.z + 0.9) < half.z
        const shown = (f: Foe) => {
          const { x, z } = land.at(f.x, f.y)
          const [ux, uz] = [f.vx / f.speed, f.vy / f.speed]
          const drawn = [[0, 0], [-tail / 2, 0], [-tail, 0], [0, wing], [0, -wing]].some(([a, b]) => seen(x + ux * a! - uz * b!, z - above + uz * a! + ux * b!))
          return drawn || [[shade, 0], [-shade, 0], [0, shade], [0, -shade]].some(([a, b]) => seen(x + a!, z + b!))
        }
        let last = new Set<Foe>()
        let near = Infinity
        for (let k = 0; k < 60 * 20 && run.foes.length; k++) {
          // 2초마다 다른 쪽으로 걷고, 다섯에 한 번은 서 있는다
          const a = i * 2.4 + Math.floor(k / 120) * 1.7
          run.move = (i + Math.floor(k / 120)) % 5 ? { x: Math.cos(a), y: Math.sin(a) } : { x: 0, y: 0 }
          const had = run.foes
          run.step(DT)
          run.events.length = 0
          for (const f of had) {
            near = Math.min(near, Math.hypot(f.x - run.hero.x, f.y - run.hero.y))
            if (run.foes.includes(f)) continue
            gone++
            expect(last.has(f), `${w}×${h} ${i} ${(k * DT).toFixed(1)}초`).toBe(false)
          }
          // 카메라는 조금 늦게 따라간다 (night.ts 와 같다)
          const at = land.at(run.hero.x, run.hero.y)
          const slow = 1 - Math.exp(-DT * 9)
          eye.x += (at.x - eye.x) * slow
          eye.z += (at.z - eye.z) * slow
          last = new Set(run.foes.filter(shown))
        }
        if (near < 30) met++
      }
      expect(met, `${w}×${h}`).toBeGreaterThan(80 * 0.8)
      // 오래 나란히 나는 잎 말고는 모두 지나가 없어진다
      expect(gone, `${w}×${h}`).toBeGreaterThan(80 * 20 * 0.9)
    }
  })
})
