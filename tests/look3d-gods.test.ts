import { DataUtils } from 'three'
import { describe, expect, it } from 'vitest'

import { THOR_RELIC_IDS, THOR_RULE, type ThorRelicId } from '../src/data/classes'
import { botMove, botPick } from '../src/dev/bot'
import { MAP_H, regionX0 } from '../src/game/map'
import { Run, type RunEvent } from '../src/game/run'
import { shore } from '../src/look3d/calls'
import { drawEmblem, emblem, EMBLEM_COLOR, EMBLEM_IDS } from '../src/look3d/emblem'
import { Gods } from '../src/look3d/gods'
import { METER, viewOf } from '../src/look3d/land'
import { Marks, SHAPE, type Mark } from '../src/look3d/marks'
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
/** 토르의 빛을 그리는 대신, 그리라고 시킨 것을 장마다 적어 둔다 */
function paper() {
  let seen: Mark[] = []
  const sheet = { add: (m: Mark) => void seen.push(m), send() {} } as unknown as Marks
  const gods = new Gods({ add() {} }, land, { ground: sheet, air: sheet })
  return {
    gods,
    count: () => seen.length,
    of: (kind: number) => seen.filter((m) => m.shape[0] === kind),
    draw(run: Run) {
      seen = []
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
      place.see(flat(dial!, land.at(run.hero.x, run.hero.y)))
      if (dial!.shape[3] >= 1) full++
    })
    expect([fill.most, place.most]).toEqual([0, 0])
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
    const [place, long] = [worst(), worst()]
    watch('chariot', 14, (run, _, p) => {
      const pts = run.thor!.trail.map((t) => land.at(t.x, t.y))
      const ruts = p.of(SHAPE.rut)
      for (let i = 1; i < pts.length; i++) {
        const [a, b] = [pts[i - 1]!, pts[i]!]
        const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
        const rut = ruts.reduce<Mark | null>((m, r) => (!m || flat(r, mid) < flat(m, mid) ? r : m), null)
        place.see(rut ? flat(rut, mid) : Infinity)
        long.see(rut ? Math.abs(rut.shape[1] * 2 - flat(a, b) - 0.06) : Infinity)
      }
    })
    expect(Math.max(place.most, long.most)).toBeLessThan(1e-9)
    expect(place.n).toBeGreaterThan(5000)
  })

  it('고리 안에 고인 빛과 벼락이 번지는 테는, 규칙이 적이 들었다고 셈하는 자리와 같다', () => {
    const { edge } = THOR_RULE.chariot
    const [off, spill] = [worst(), worst()]
    let calls = 0
    let waits = 0
    let inside = 0
    let was: unknown = null
    watch('chariot', 40, (run, events, p) => {
      for (const e of events) if (e.type === 'thorCall') calls++
      const o = run.thor!.ring
      if (!o) return
      // 부를 수 있는데 고리가 아직 기다린다면 테 안에 적이 없다는 뜻이다
      if (run.thor!.charge >= 1) {
        waits++
        inside += run.foes.filter((f) => f.hp > 0 && shore(o.loop, f.x, f.y) < f.r + edge - 1.5).length
      }
      const [pool] = p.of(SHAPE.pool)
      spill.see(Math.abs(pool!.shape[2] - edge * METER))
      if (o.loop === was) return
      was = o.loop
      // 판의 칸마다 적힌 거리가 규칙의 고리까지의 거리다 (안은 음수)
      const { data, width } = Marks.pool.value!.image as { data: Uint16Array; width: number }
      const side = pool!.w + 0.12 * (Marks.pen.value - 1)
      const loop = o.loop.map(([x, y]): [number, number] => [land.at(x, y).x, land.at(x, y).z])
      const at = (k: number) => (((k + 0.5) / width) * 2 - 1) * side
      for (let i = 0; i < data.length; i++) off.see(Math.abs(DataUtils.fromHalfFloat(data[i]!) - shore(loop, pool!.x + at(i % width), pool!.z + at(Math.floor(i / width)))))
    })
    expect(off.most).toBeLessThan(0.06)
    expect(spill.most).toBeLessThan(1e-9)
    expect(inside).toBe(0)
    expect(calls).toBeGreaterThan(3)
    expect(waits).toBeGreaterThan(10)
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
      // 손이 적 쪽으로 20센티미터 나가 있어, 줄의 가운데는 두 몸의 가운데보다 10센티미터 적 쪽이다
      place.see(flat(cord!, { x: (h.x + b.x) / 2 + ((b.x - h.x) / d) * 0.1, z: (h.z + b.z) / 2 + ((b.z - h.z) / d) * 0.1 }))
      if (l) slack.see(l.k >= 1 === (cord!.shape[2] === 0) ? 0 : 1)
      else pulls++
    })
    expect(place.most).toBeLessThan(1e-9)
    expect(slack.most).toBe(0)
    expect(slack.n).toBeGreaterThan(200)
    expect(pulls).toBeGreaterThan(20)
  })

  it('규칙을 읽기만 한다: 빛을 그린 판과 그리지 않은 판이 끝까지 같다. 한 장에 그리는 수에도 한도가 있다', () => {
    let most = 0
    for (const relic of THOR_RELIC_IDS) {
      const [seen, bare] = [fight(5, relic), fight(5, relic)]
      const p = paper()
      for (let i = 0; i < 30 * 60; i++) {
        p.gods.update(seen.run, seen.step(), DT)
        p.draw(seen.run)
        most = Math.max(most, p.count())
        bare.step()
      }
      const state = ({ run }: typeof seen) => structuredClone({ t: run.t, hero: run.hero, foes: run.foes, kills: run.lifeKills, trail: run.thor!.trail, charge: run.thor!.charge })
      expect(state(seen)).toEqual(state(bare))
    }
    expect(most).toBeLessThan(420)
  })

  it('토르가 아니면 아무것도 그리지 않고, 남은 유물의 규칙이 꺼져 있어도 토르의 빛은 켜진다', () => {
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
