import { DataUtils } from 'three'
import { describe, expect, it } from 'vitest'

import { THOR_RELIC_IDS, THOR_RULE, type ThorRelicId } from '../src/data/classes'
import { botMove, botPick } from '../src/dev/bot'
import { MAP_H, regionX0 } from '../src/game/map'
import { Run, type RunEvent } from '../src/game/run'
import { Calls, shore } from '../src/look3d/calls'
import { drawEmblem, emblem, EMBLEM_COLOR, EMBLEM_IDS } from '../src/look3d/emblem'
import { Gods, Storm } from '../src/look3d/gods'
import { METER, viewOf } from '../src/look3d/land'
import { Marks, SHAPE, span, type Mark } from '../src/look3d/marks'
import { DEMO_RELICS, nightMeta, REGION } from '../src/look3d/start'

describe('유물의 문양', () => {
  it('데모의 유물 일곱과 토르의 남은 셋이 모두 있다', () => {
    expect([...EMBLEM_IDS].sort()).toEqual([...DEMO_RELICS, ...THOR_RELIC_IDS].sort())
  })

  it('획의 점이 모두 제 칸 안에 있고, 바깥 줄만 그리면 획이 준다', () => {
    for (const id of EMBLEM_IDS) {
      const all = emblem(id)
      for (const strokes of [all, emblem(id, { fine: false, tiny: true })]) {
        const spread = ([0, 1] as const).map((k) => {
          const at = strokes.flatMap((s) => s.path.map((p) => p[k]))
          expect(Math.max(...at.map(Math.abs)), id).toBeLessThan(1.15)
          return Math.max(...at) - Math.min(...at)
        })
        // 허리띠처럼 납작한 것도 한쪽으로는 칸을 채운다
        expect(Math.max(...spread), id).toBeGreaterThan(1.7)
        expect(Math.min(...spread), id).toBeGreaterThan(1.1)
      }
      expect(emblem(id, { plain: true }).length, id).toBeLessThan(all.length)
      expect(EMBLEM_COLOR[id]).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  it('바탕 빛깔을 주지 않으면 바탕을 칠하지 않고, 그린 뒤 캔버스를 되돌려 놓는다', () => {
    const calls: string[] = []
    const g = new Proxy({} as CanvasRenderingContext2D, { get: (_, name) => () => calls.push(String(name)), set: () => true })
    const count = (name: string) => calls.filter((c) => c === name).length
    drawEmblem(g, 'gloves', 0, 0, 40)
    const bare = count('fill')
    expect(count('save')).toBe(count('restore'))
    calls.length = 0
    drawEmblem(g, 'gloves', 0, 0, 40, { fill: '#000' })
    expect(count('fill')).toBeGreaterThan(bare)
  })
})

// ===== 토르의 빛 =====
function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}
const land = {
  at: (x: number, y: number) => ({ x: (x - regionX0(REGION)) * METER, z: (y - MAP_H / 2) * METER }),
  height: (x: number, z: number) => Math.sin(x * 0.3) * 0.1 + Math.cos(z * 0.4) * 0.1,
}
/** 그리는 대신, 그리라고 시킨 것을 어느 판의 것인지와 함께 적어 둔다 */
function sheets() {
  const seen: (Mark & { flat: boolean })[] = []
  const sheet = (flat: boolean) => ({ add: (m: Mark) => void seen.push({ ...m, flat }), send() {} }) as unknown as Marks
  return { seen, of: (kind: number) => seen.filter((m) => m.shape[0] === kind), to: { ground: sheet(true), air: sheet(false) } }
}
function paper() {
  const { seen, of, to } = sheets()
  const gods = new Gods({ add() {} }, land, to)
  return {
    gods,
    seen,
    of,
    draw(run: Run) {
      seen.length = 0
      gods.draw(run)
    },
  }
}
/** 토르가 되어 남은 유물 하나를 고른 봇의 싸움. relic 을 안 주면 토르만 된다 */
function fight(seed: number, relic?: ThorRelicId, on = true) {
  const run = new Run(nightMeta(), seeded(seed), undefined, on ? { thor: { kills: 40 } } : {})
  run.spawnRadius = viewOf(390, 844).spawn
  if (relic) {
    run.thor!.again()
    run.thor!.take(relic)
  }
  return {
    run,
    step() {
      while (run.picking) run.choose(botPick(run.picking, run))
      run.move = botMove(run)
      run.step(1 / 60)
      return run.events.splice(0)
    },
  }
}
const DT = 1 / 60
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

describe('토르의 빛은 규칙의 자리 그대로다', { timeout: 120_000 }, () => {
  /** 봇의 싸움을 돌리며 걸음마다 그려 본다 */
  const watch = (relic: ThorRelicId, seconds: number, look: (run: Run, events: RunEvent[], p: ReturnType<typeof paper>) => void) => {
    for (const seed of [3, 14]) {
      const { run, step } = fight(seed, relic)
      const p = paper()
      for (let i = 0; i < seconds * 60; i++) {
        const events = step()
        p.gods.update(run, events, DT)
        p.draw(run)
        if (run.down <= 0 && run.thor!.relic) look(run, events, p)
      }
    }
  }
  /** 가장 크게 어긋난 것만 붙든다 */
  const worst = () => {
    let most = 0
    let n = 0
    return { see: (off: number) => { most = Math.max(most, Number.isFinite(off) ? off : Infinity); n++ }, get most() { return most }, get n() { return n } }
  }

  it('찬 고리는 규칙이 센 만큼 차고, 주인공의 발밑에 있다', () => {
    const [fill, place] = [worst(), worst()]
    let full = 0
    watch('hook', 12, (run, _, p) => {
      const [dial] = p.of(SHAPE.dial)
      fill.see(Math.abs(dial!.shape[3] - run.thor!.charge))
      place.see(flat(dial!, land.at(run.hero.x, run.hero.y)) + Math.abs(dial!.y - land.height(dial!.x, dial!.z) - 0.05))
      if (dial!.shape[3] >= 1) full++
    })
    expect(fill.most).toBe(0)
    expect(place.most).toBeLessThan(1e-9)
    expect(full).toBeGreaterThan(60)
  })

  it('쇠장갑의 막은 받은 쪽에, 규칙의 손이 닿는 거리에 선다. 천둥의 고리는 규칙이 셈한 크기까지 퍼진다', () => {
    const [turn, reach, place, size] = [worst(), worst(), worst(), worst()]
    const open: { x: number; z: number; r: number; t: number; most: number }[] = []
    watch('gloves', 30, (run, events, p) => {
      for (const e of events) {
        if (e.type === 'thorCatch') {
          const [wall] = p.of(SHAPE.wall)
          turn.see(Math.abs(wall!.shape[1] - Math.atan2(e.dy, e.dx)))
          reach.see(Math.abs(wall!.shape[2] - THOR_RULE.gloves.reach * METER))
          place.see(flat(wall!, land.at(run.hero.x, run.hero.y)))
        } else if (e.type === 'thunder') open.push({ ...land.at(e.x, e.y), r: e.r * METER, t: 0, most: 0 })
      }
      const rings = p.of(SHAPE.ring)
      for (const o of [...open]) {
        o.t += DT
        for (const m of rings) if (flat(m, o) < 1e-9 && m.shape[1] <= o.r + 1e-9) o.most = Math.max(o.most, m.shape[1])
        if (o.t < 0.4) continue
        size.see(o.r - o.most)
        open.splice(open.indexOf(o), 1)
      }
    })
    expect(Math.max(turn.most, reach.most, place.most)).toBeLessThan(1e-9)
    expect(size.most).toBeLessThan(1e-6)
    expect(Math.min(turn.n, size.n)).toBeGreaterThan(4)
  })

  it('염소 수레의 자국은 규칙이 남긴 점들을 빠짐없이 잇는다', () => {
    const [place, long, turn] = [worst(), worst(), worst()]
    watch('chariot', 14, (run, _, p) => {
      const pts = run.thor!.trail.map((t) => land.at(t.x, t.y))
      const ruts = p.of(SHAPE.rut)
      for (let i = 1; i < pts.length; i++) {
        const [a, b] = [pts[i - 1]!, pts[i]!]
        const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
        const rut = ruts.reduce<Mark | null>((m, r) => (!m || flat(r, mid) < flat(m, mid) ? r : m), null)
        place.see(rut ? flat(rut, mid) : Infinity)
        long.see(rut ? Math.abs(rut.shape[1] * 2 - flat(a, b) - 0.06) : Infinity)
        turn.see(rut ? Math.abs(Math.sin(rut.turn! - Math.atan2(b.z - a.z, b.x - a.x))) : Infinity)
      }
    })
    expect(Math.max(place.most, long.most, turn.most)).toBeLessThan(1e-9)
    expect(place.n).toBeGreaterThan(5000)
  })

  it('고리 안에 고인 빛과 벼락이 번지는 테는, 규칙이 적이 들었다고 셈하는 자리와 같다', () => {
    const { edge } = THOR_RULE.chariot
    const [off, spill] = [worst(), worst()]
    let calls = 0
    let waits = 0
    let inside = 0
    let loops = 0
    watch('chariot', 40, (run, events, p) => {
      for (const e of events) {
        if (e.type === 'thorCall') calls++
        if (e.type !== 'thorLoop') continue
        loops++
        // 판의 칸마다 적힌 거리가 규칙의 고리까지의 거리다 (안은 음수). 닫자마자 친 고리도 마찬가지다
        const [pool] = p.of(SHAPE.pool)
        const { data, width } = Marks.pool.value!.image as { data: Uint16Array; width: number }
        const side = pool!.w + 0.12 * (Marks.pen.value - 1)
        const loop = e.loop.map(([x, y]): [number, number] => [land.at(x, y).x, land.at(x, y).z])
        const at = (k: number) => (((k + 0.5) / width) * 2 - 1) * side
        for (let i = 0; i < data.length; i++) off.see(Math.abs(DataUtils.fromHalfFloat(data[i]!) - shore(loop, pool!.x + at(i % width), pool!.z + at(Math.floor(i / width)))))
        spill.see(Math.abs(pool!.shape[2] - edge * METER))
      }
      const o = run.thor!.ring
      // 부를 수 있는데 고리가 아직 기다린다면 테 안에 적이 없다는 뜻이다
      if (!o || run.thor!.charge < 1) return
      waits++
      inside += run.foes.filter((f) => f.hp > 0 && shore(o.loop, f.x, f.y) < f.r + edge - 1.5).length
    })
    expect(off.most).toBeLessThan(0.01)
    expect(spill.most).toBeLessThan(1e-9)
    expect(inside).toBe(0)
    expect(Math.min(calls, loops)).toBeGreaterThan(3)
    expect(waits).toBeGreaterThan(10)
  })

  it('고리가 닫힌 것과 벼락이 친 것은 따로 보인다: 규칙이 한 걸음에 둘을 셈해도, 닫히고 0.1초 넘게 지나서 번쩍인다', () => {
    let closed = null as number | null
    let once = 0
    const gaps: number[] = []
    watch('chariot', 40, (run, events, p) => {
      const names = events.map((e) => e.type)
      if (names.includes('thorLoop')) closed = run.t
      if (names.includes('thorLoop') && names.includes('thorCall')) once++
      const [pool] = p.of(SHAPE.pool)
      if (closed === null || !pool || pool.shape[3] <= 0) return
      gaps.push(run.t - closed)
      closed = null
    })
    expect(once).toBeGreaterThan(3)
    expect(gaps.length).toBeGreaterThanOrEqual(once)
    expect(Math.min(...gaps)).toBeGreaterThan(0.1)
  })

  it('낚싯줄은 주인공과 걸린 적을 잇고, 규칙이 센 만큼 팽팽하다. 끌려오는 동안에도 놓지 않는다', () => {
    const [place, slack] = [worst(), worst()]
    let pulls = 0
    let held: number | null = null
    watch('hook', 24, (run, events, p) => {
      const l = run.thor!.line
      for (const e of events) {
        if (e.type === 'thorPull') held = e.id
        if (e.type === 'thorCall') held = null
      }
      const id = l?.id ?? held
      if (id === null) return
      const [cord] = p.of(SHAPE.cord)
      const f = run.foes.find((o) => o.id === id)!
      const [h, b] = [land.at(run.hero.x, run.hero.y), land.at(f.x, f.y)]
      const d = flat(h, b)
      // 적 쪽으로 20센티미터 내민 손에서 적의 몸까지. 줄은 왼쪽 끝에서 오른쪽 끝으로 그린다
      const hand = { x: h.x + ((b.x - h.x) / d) * 0.2, z: h.z + ((b.z - h.z) / d) * 0.2 }
      const ends = [{ ...hand, y: land.height(hand.x, hand.z) + 0.95 }, { ...b, y: land.height(b.x, b.z) + 0.75 }].sort((p, q) => p.x - q.x)
      const want = span(ends[0]!, ends[1]!)
      place.see(flat(cord!, want) + Math.abs(cord!.y - want.y) + Math.abs(cord!.shape[1] - want.half) + Math.abs(Math.sin(cord!.turn! - want.turn)))
      if (l) slack.see(Math.abs(cord!.shape[2] - 0.55 * (1 - l.k) * Math.min(1, want.half)))
      else pulls++
    })
    expect(Math.max(place.most, slack.most)).toBeLessThan(1e-9)
    expect(slack.n).toBeGreaterThan(200)
    expect(pulls).toBeGreaterThan(20)
  })

  it('쇠장갑의 굵은 벼락은 받은 쪽과 가장 나란한 적에게 돌아간다. 코앞에서 받은 적이면 밀려날 자리까지 나간다', () => {
    /** 오른쪽에서 날아온 것을 받고 그 벼락에 hits 가 맞았을 때, 굵은 줄기가 닿는 곳 */
    const aim = (hits: { x: number; z: number }[], shooter: { x: number; z: number } | null = null) => {
      const level = { ...land, height: () => 0 }
      const storm = new Storm(level)
      const calls = new Calls(level, storm)
      const { run } = fight(1, 'gloves')
      const { x, y } = run.hero
      const me = land.at(x, y)
      const place = (p: { x: number; z: number }) => ({ x: me.x + p.x, z: me.z + p.z })
      const events: RunEvent[] = [
        { type: 'thorCatch', what: 'shot', x, y, dx: 1, dy: 0, called: true },
        { type: 'thorCall', relic: 'gloves', x, y, r: THOR_RULE.r, hits: hits.length },
      ]
      storm.update(0, me)
      calls.update(run, events, 0)
      calls.struck('gloves', { x, y }, hits.map(place), shooter && place(shooter))
      storm.update(0.1, me)
      const { of, to } = sheets()
      storm.draw(to)
      const thick = of(SHAPE.bolt).filter((m) => m.shape[2] > 0.05)
      expect(thick).toHaveLength(1)
      // 줄기의 가운데와 손의 자리에서 반대쪽 끝을 되짚는다
      const palm = me.x + THOR_RULE.gloves.reach * METER + 0.28
      return [2 * thick[0]!.x - palm - me.x, 2 * thick[0]!.z - me.z * 2]
    }
    const near = (got: number[], want: number[]) => got.forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 9))
    near(aim([{ x: 3.1, z: 1.6 }, { x: 2.6, z: 0.1 }]), [2.6, 0.1])
    near(aim([{ x: 3.1, z: 1.6 }, { x: 0.6, z: 0.1 }]), [2.3, 0])
    near(aim([{ x: 2.6, z: 0.1 }], { x: 5, z: 0.4 }), [5, 0.4])
    near(aim([]), [THOR_RULE.r * METER, 0])
  })

  it('벼락을 부른 막은 바로 뒤에 막기만 한 막에 덮이지 않고, 유물을 무르면 함께 지워진다', () => {
    const { run } = fight(1, 'gloves')
    const p = paper()
    const caught = (dx: number, called: boolean): RunEvent => ({ type: 'thorCatch', what: 'shot', x: run.hero.x, y: run.hero.y, dx, dy: 0, called })
    const see = (events: RunEvent[]) => {
      p.gods.update(run, events, DT)
      p.draw(run)
      return p.of(SHAPE.wall).map((m) => m.shape[1])
    }
    expect(see([caught(1, true)])).toEqual([0])
    expect(see([caught(-1, false)]).sort()).toEqual([0, Math.PI])
    run.thor!.again()
    expect(see([])).toEqual([])
    run.thor!.take('hook')
    expect(see([])).toEqual([])
  })

  it('규칙을 읽기만 한다: 빛을 그린 판과 그리지 않은 판이 끝까지 같다. 한 장에 그리는 수에도 한도가 있고, 길이가 없는 번개는 그리지 않는다', () => {
    let most = 0
    const lying = new Set<number>([SHAPE.ring, SHAPE.glow, SHAPE.rut, SHAPE.dial, SHAPE.pool])
    const standing = new Set<number>([SHAPE.wall, SHAPE.cord, SHAPE.aura])
    let stray = 0
    for (const relic of THOR_RELIC_IDS) {
      const [seen, bare] = [fight(5, relic), fight(5, relic)]
      const p = paper()
      for (let i = 0; i < 30 * 60; i++) {
        p.gods.update(seen.run, seen.step(), DT)
        p.draw(seen.run)
        most = Math.max(most, p.seen.length)
        // 눕는 것은 땅의 판에, 서는 것은 선 판에
        for (const m of p.seen) if ((m.flat ? standing : lying).has(m.shape[0]) || (m.shape[0] === SHAPE.bolt && m.w < 0.01)) stray++
        bare.step()
      }
      const state = ({ run }: typeof seen) => structuredClone({ t: run.t, hero: run.hero, foes: run.foes, kills: run.lifeKills, trail: run.thor!.trail, charge: run.thor!.charge })
      expect(state(seen)).toEqual(state(bare))
    }
    expect(most).toBeLessThan(420)
    expect(stray).toBe(0)
  })

  it('토르가 아니면 오라와 찬 고리가 없고, 남은 유물의 규칙이 꺼져 있어도 토르의 빛은 켜진다', () => {
    const { run, step } = fight(3, undefined, false)
    const p = paper()
    let before = 0
    let after = 0
    for (let i = 0; i < 20 * 60; i++) {
      p.gods.update(run, step(), DT)
      p.draw(run)
      if (run.down > 0) continue
      if (!run.hasClass('thor')) before += p.of(SHAPE.aura).length + p.of(SHAPE.dial).length
      else after += p.of(SHAPE.aura).length
      if (i !== 300) continue
      for (const id of ['mjolnir', 'megingjord'] as const) while ((run.relics[id] ?? 0) < 5) run.addRelic(id, true)
      run.pickFrom = 'fuse'
      run.choose({ id: 'fuse', cls: 'thor', level: 0, synergy: null })
    }
    expect(run.thor).toBeNull()
    expect(before).toBe(0)
    expect(after).toBeGreaterThan(30)
  })

  it('주인공 뒤의 그늘(그리는 차례 3)과 예고 · 베기를 담은 판(4 · 5)보다 먼저, 땅과 나무와 적(0 · 1)보다는 나중에 그린다', () => {
    const order: number[] = []
    new Gods({ add: (o) => void order.push(o.renderOrder) }, land)
    expect(order).toHaveLength(2)
    expect(Math.min(...order)).toBeGreaterThan(1)
    expect(Math.max(...order)).toBeLessThan(3)
  })
})
