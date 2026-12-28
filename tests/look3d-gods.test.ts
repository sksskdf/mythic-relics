import { DataUtils, GreaterDepth, type Mesh, type Object3D, type ShaderMaterial } from 'three'
import { describe, expect, it } from 'vitest'

import { THOR_RELIC_IDS, THOR_RULE, type ThorRelicId } from '../src/data/classes'
import { FIST_GUESS } from '../src/data/fist'
import { RELIC_IDS, type RelicId } from '../src/data/relics'
import { botMove, botPick } from '../src/dev/bot'
import { MAP_H, regionX0 } from '../src/game/map'
import { Run, type Foe, type RunEvent } from '../src/game/run'
import type { ShardGod } from '../src/game/shards'
import { Calls, shore } from '../src/look3d/calls'
import { HERO_NEAR } from '../src/look3d/draw'
import { drawEmblem, emblem, EMBLEM_COLOR, EMBLEM_IDS } from '../src/look3d/emblem'
import { Gods, Storm, type Sheets, type Stand } from '../src/look3d/gods'
import { TINT, type Piece } from '../src/look3d/grow-art'
import { drawShard } from '../src/look3d/grow-book'
import { SIZE } from '../src/look3d/hero'
import { METER, viewOf } from '../src/look3d/land'
import { BODY, DEEP, Marks, RISE, SHAPE, SIGNS, span, type Mark } from '../src/look3d/marks'
import { JOINT } from '../src/look3d/rig'
import { GOD_LIGHT } from '../src/look3d/shard-light'
import { DEMO_RELICS, nightMeta, REGION } from '../src/look3d/start'

describe('유물의 문양', () => {
  it('데모의 유물 일곱과 토르의 남은 셋, 니케의 날개가 모두 있다', () => {
    expect([...EMBLEM_IDS].sort()).toEqual([...DEMO_RELICS, ...THOR_RELIC_IDS, 'nike'].sort())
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

  it('책에서 유물을 세 조각으로 갈라도 빈 조각이 없다: 어느 조각에나 문양의 줄이 든다', () => {
    /** 조각의 테두리(처음 오린 모양)와, 그은 줄의 점들 */
    const trace = (id: Piece, i: number) => {
      let [path, edge]: [number[][], number[][] | null] = [[], null]
      const inked: number[][] = []
      const acts: Record<string, (...at: number[]) => void> = {
        beginPath: () => (path = []),
        moveTo: (x, y) => path.push([x!, y!]),
        lineTo: (x, y) => path.push([x!, y!]),
        clip: () => (edge ??= path),
        stroke: () => inked.push(...path),
      }
      drawShard(new Proxy({} as CanvasRenderingContext2D, { get: (_, name) => acts[String(name)] ?? (() => {}), set: () => true }), id, i, 0, 0, 1)
      return { edge: edge!, inked }
    }
    const inside = (edge: number[][], [x, y]: number[]) =>
      edge.reduce((odd, [ax, ay], k) => {
        const [bx, by] = edge[(k + 1) % edge.length]!
        return ay! > y! !== by! > y! && x! < ax! + ((bx! - ax!) * (y! - ay!)) / (by! - ay!) ? !odd : odd
      }, false)
    for (const id of Object.keys(TINT) as Piece[]) {
      // 허리띠는 문양이 아니라 제 그림이고, 위아래가 아니라 옆으로 가른다 (grow-art.ts)
      if (id === 'megingjord') continue
      const share = [0, 1, 2].map((i) => {
        const { edge, inked } = trace(id, i)
        return inked.filter((p) => inside(edge, p)).length / inked.length
      })
      expect(share.reduce((a, b) => a + b), id).toBeCloseTo(1, 1)
      for (const v of share) expect(v, id).toBeGreaterThan(0.05)
    }
  })

  it('유물을 얻는 순간의 빛은 문양 판(SIGNS)에 그림이 있는 유물에만 켜진다: 없는 칸을 그리지 않는다', () => {
    /** 적도 구슬도 없는 판에서 그 유물을 얻고 2초 동안 그린 것 */
    const gain = (id: RelicId) => {
      const run = new Run(nightMeta(), seeded(1))
      run.foes.length = run.gems.length = 0
      for (const own of Object.keys(run.relics) as RelicId[]) delete run.relics[own]
      run.relics[id] = 1
      const p = paper()
      const all: Mark[] = []
      for (let i = 0; i < 120; i++) {
        p.gods.update(run, i ? [] : [{ type: 'relic', id, level: 1 }], DT)
        p.draw(run)
        all.push(...p.seen)
      }
      return all
    }
    const lit = RELIC_IDS.filter((id) => {
      const all = gain(id)
      const signs = [...new Set(all.filter((m) => m.shape[0] === SHAPE.emblem).map((m) => m.shape[1]))]
      if (all.length) expect(signs, id).toEqual([(SIGNS as readonly string[]).indexOf(id)])
      return all.length > 0
    })
    // 메긴교르드는 토르가 되는 장면이 맡는다
    expect(lit).toEqual(RELIC_IDS.filter((id) => (SIGNS as readonly string[]).includes(id) && id !== 'megingjord'))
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
  const seen: (Mark & { on: keyof Sheets; flat: boolean })[] = []
  const sheet = (on: keyof Sheets) => ({ add: (m: Mark) => void seen.push({ ...m, on, flat: on === 'ground' || on === 'dial' }), send() {} }) as unknown as Marks
  const to: Sheets = { ground: sheet('ground'), air: sheet('air'), body: sheet('body'), skin: sheet('skin'), dial: sheet('dial'), tell: sheet('tell') }
  return { seen, of: (kind: number) => seen.filter((m) => m.shape[0] === kind), to }
}
function paper() {
  const { seen, of, to } = sheets()
  const gods = new Gods({ add() {} }, land, to)
  return {
    gods,
    seen,
    of,
    draw(run: Run, body?: Stand) {
      seen.length = 0
      gods.draw(run, body)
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

describe('책이 신이 된 몸의 빛 (#389)', () => {
  const GODS: readonly ShardGod[] = ['thor', 'athena', 'hermes']
  /** 적도 구슬도 없는 판에서 책만 그 신이 된 때. god 이 null 이면 아직 아니다 */
  const base = new Run(nightMeta(), seeded(1))
  base.foes.length = base.gems.length = 0
  const holding = (god: ShardGod | null, down = 0) => Object.create(base, { fist: { value: { book: [], god, air: [] } }, down: { value: down } }) as Run
  const { x, y } = base.hero
  const crown = (god: ShardGod | null): RunEvent => ({ type: 'bookGod', god, seats: [], x, y })
  /** 한 걸음 보내고 그린다 */
  const walk = () => {
    const p = paper()
    return Object.assign(p, {
      step(god: ShardGod | null, events: RunEvent[] = [], dt = DT, down = 0) {
        p.gods.update(holding(god, down), events, dt)
        p.draw(holding(god, down))
        return p.seen
      },
    })
  }
  const hues = (marks: readonly Mark[]) => [...new Set(marks.map((m) => m.hue.join()))]

  it('책이 신이 된 걸음부터 등의 책이 펼쳐지는 1.4초 동안은 빛이 없고, 그다음 그 신의 빛깔로 켜진다. 몸에서 튀는 번개는 토르뿐이다', () => {
    for (const god of GODS)
      for (const fps of [30, 60, 120]) {
        const p = walk()
        const name = `${god} ${fps}장`
        for (let i = 0; i < fps; i++) expect(p.step(null, [], 1 / fps), name).toEqual([])
        let first = 0
        for (let i = 0; i < fps * 3; i++) {
          const seen = p.step(god, i ? [] : [crown(god)], 1 / fps)
          if (seen.length && !first) first = i / fps
        }
        expect(first, name).toBeGreaterThanOrEqual(FIST_GUESS.calm - 1e-6)
        expect(first, name).toBeLessThan(FIST_GUESS.calm + 1.5 / fps)
        expect([p.of(SHAPE.aura).length, p.of(SHAPE.glow).length, p.of(SHAPE.bolt).length > 0], name).toEqual([1, 1, god === 'thor'])
        expect(hues([...p.of(SHAPE.aura), ...p.of(SHAPE.glow)]), name).toEqual([GOD_LIGHT[god].join()])
        // 다 켜진 것은 하늘이 고른 토르의 것과 같은 세기다
        expect(p.of(SHAPE.aura)[0]!.alpha, name).toBeGreaterThan(0.8)
      }
  })

  it('여섯을 꽂고 시작하면 첫 걸음부터 켜지고, 신이 못 된 책은 여섯이 차도 켜지지 않는다', () => {
    for (const god of GODS) {
      const p = walk()
      p.step(god)
      expect(p.of(SHAPE.aura), god).toHaveLength(1)
    }
    const p = walk()
    for (let i = 0; i < 200; i++) expect(p.step(null, i ? [] : [crown(null)])).toEqual([])
  })

  it('쓰러지면 꺼지고, 책이 펼쳐지다 쓰러졌어도 다시 일어나면 기다리지 않고 켜진다', () => {
    for (const god of GODS) {
      const p = walk()
      for (let i = 0; i < 60; i++) p.step(god)
      expect(p.of(SHAPE.aura), god).toHaveLength(1)
      expect(p.step(god, [], DT, 1), god).toEqual([])
      for (let i = 0; i < 60; i++) p.step(god, [], DT, 1)
      p.step(god, [crown(god)])
      for (let i = 0; i < 20; i++) expect(p.step(god), god).toEqual([])
      p.step(god, [{ type: 'revive', x, y }])
      p.step(god)
      expect(p.of(SHAPE.aura), god).toHaveLength(1)
    }
  })
})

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

  it('쇠장갑의 막은 받은 쪽에, 규칙의 손이 닿는 거리에 선다. 천둥의 충격파는 규칙이 셈한 크기까지 퍼진다', () => {
    const [turn, reach, place, size, lift] = [worst(), worst(), worst(), worst(), worst()]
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
      const waves = p.of(SHAPE.shock)
      for (const o of [...open]) {
        o.t += DT
        for (const m of waves) if (flat(m, o) < 1e-9 && m.shape[1] <= o.r + 1e-9) {
          o.most = Math.max(o.most, m.shape[1])
          // 평평한 판이라 앞 테가 지나는 땅의 가운데 높이에 놓인다: 파묻히지도 떠 있지도 않다
          const rim = Array.from({ length: 32 }, (_, i) => land.height(o.x + Math.cos((i / 16) * Math.PI) * o.r, o.z + Math.sin((i / 16) * Math.PI) * o.r))
          lift.see(Math.abs(m.y - 0.06 - rim.reduce((a, b) => a + b, 0) / rim.length))
        }
        if (o.t < 0.4) continue
        size.see(o.r - o.most)
        open.splice(open.indexOf(o), 1)
      }
    })
    expect(Math.max(turn.most, reach.most, place.most)).toBeLessThan(1e-9)
    expect(size.most).toBeLessThan(1e-6)
    expect(lift.most).toBeLessThan(0.02)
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

  it('고리가 닫힌 것과 벼락이 친 것은 따로 보인다: 규칙이 한 걸음에 둘을 셈해도, 닫히고 0.1초 넘게 지나서 땅이 번쩍이고 하늘에서 벼락이 선다', () => {
    let once = 0
    /** 닫힌 때부터 땅이 번쩍일 때까지, 하늘에서 첫 굵은 벼락이 설 때까지 */
    const gaps = { ground: [] as number[], sky: [] as number[] }
    let closed = { at: 0, ground: true, sky: true }
    watch('chariot', 40, (run, events, p) => {
      const names = events.map((e) => e.type)
      if (names.includes('thorLoop')) closed = { at: run.t, ground: false, sky: false }
      if (names.includes('thorLoop') && names.includes('thorCall')) once++
      const now = {
        ground: p.of(SHAPE.pool).some((m) => m.shape[3] > 0),
        // 저절로 친 천둥의 줄기(0.14)보다 굵고(부른 것은 0.16으로 서서 가늘어진다), 하늘까지 닿는 것
        sky: p.of(SHAPE.bolt).some((m) => m.shape[2] > 0.145 && m.w > 3),
      }
      for (const k of ['ground', 'sky'] as const)
        if (now[k] && !closed[k]) {
          closed[k] = true
          gaps[k].push(run.t - closed.at)
        }
    })
    expect(once).toBeGreaterThan(3)
    for (const seen of [gaps.ground, gaps.sky]) {
      expect(seen.length).toBeGreaterThanOrEqual(once)
      expect(Math.min(...seen)).toBeGreaterThan(0.1)
    }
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
      if (l) slack.see(Math.abs(cord!.shape[2] - 0.55 * (1 - l.k) * Math.min(1, want.half) * Math.cos(want.turn)))
      else pulls++
    })
    expect(Math.max(place.most, slack.most)).toBeLessThan(1e-9)
    expect(slack.n).toBeGreaterThan(200)
    expect(pulls).toBeGreaterThan(20)
  })

  it('끌려온 자국은 걸려 있던 자리에서 시작해 벼락이 떨어진 자리에서 끝난다', () => {
    const off = worst()
    let from: { x: number; z: number } | null = null
    watch('hook', 24, (_, events, p) => {
      const hit = events.find((e) => e.type === 'thorCall')
      if (hit && from) {
        const to = land.at(hit.x, hit.y)
        const half = flat(from, to) / 2
        // 가운데 줄의 두 끝
        const ends = p.of(SHAPE.streak).filter((m) => m.shape[2] === 0.07).map((m) => ([-1, 1] as const).map((k) => ({ x: m.x + Math.cos(m.turn!) * m.w * k, z: m.z + Math.sin(m.turn!) * m.w * k })))
        if (half > 0.1) off.see(Math.min(...ends.map(([a, b]) => flat(a!, from!) + flat(b!, to))))
        from = null
      }
      const pull = events.find((e) => e.type === 'thorPull')
      if (pull) from = land.at(pull.x, pull.y)
    })
    expect(off.n).toBeGreaterThan(5)
    expect(off.most).toBeLessThan(1e-9)
  })

  it('줄이 끊기면 늘어지며 사그라들고, 벼락이 되면 그 자리에서 사라진다', () => {
    const { run, step } = fight(3, 'hook')
    const p = paper()
    const cords = (events: RunEvent[] = []) => {
      p.gods.update(run, events, DT)
      // 몸은 규칙의 자리보다 조금 뒤처져 있다
      const { x, z } = land.at(run.hero.x, run.hero.y)
      p.draw(run, { x: x + 0.3, y: 0, z: z - 0.2 })
      return p.of(SHAPE.cord)
    }
    for (let i = 0; i < 600 && !run.thor!.line; i++) step()
    const tight = { ...run.thor!.line!, k: 1 }
    const rope = (now: typeof tight | null) => Object.defineProperty(run.thor, 'line', { get: () => now, configurable: true })
    rope(tight)
    const held = cords()
    expect(held).toHaveLength(1)
    // 걸린 적이 쓰러졌다: 팽팽하던 줄도 한 장 만에 없어지지 않고, 쥐고 있던 자리에서 늘어진다
    rope(null)
    expect(flat(cords()[0]!, held[0]!)).toBeLessThan(1e-9)
    const left = [cords(), cords(), cords()].map(([m]) => m!)
    expect(left.map((m) => m.shape[2])).toEqual(left.map((m) => m.shape[2]).sort((a, b) => a - b))
    expect(left.map((m) => m.alpha)).toEqual(left.map((m) => m.alpha).sort((a, b) => b! - a!))
    for (let i = 0; i < 20; i++) cords()
    expect(cords()).toEqual([])
    rope(tight)
    expect(cords()).toHaveLength(1)
    rope(null)
    expect(cords([{ type: 'thorCall', relic: 'hook', x: run.hero.x, y: run.hero.y, r: THOR_RULE.r, hits: 0 }])).toEqual([])
    // 그 자리에 떨어지는 벼락은 저절로 치는 천둥(0.14)의 곱절로 굵다. 곁의 줄기(0.16)가 대신 서는 것이 아니다
    expect(Math.max(...p.of(SHAPE.bolt).filter((m) => m.w > 3).map((m) => m.shape[2]))).toBeGreaterThan(0.25)
  })

  it('몸에 붙은 빛은 그려진 몸을 따르고, 맞고 때리는 자리는 규칙의 자리를 지킨다. 번개와 막과 줄은 그려진 몸의 뒤에 선다', () => {
    const lag = { x: 0.3, z: -0.2 }
    const name = new Map<number, string>(Object.entries(SHAPE).map(([k, id]) => [id, k]))
    /** 몸과 함께 옮겨 간 것과 그대로 있는 것의 이름. 어느 쪽도 아니면 어긋난 것이다 */
    const [moves, stays] = [new Set<string>(), new Set<string>()]
    const [away, front, cord, skin] = [worst(), worst(), worst(), worst()]
    let beams = 0
    for (const relic of THOR_RELIC_IDS) {
      const { run, step } = fight(3, relic)
      // 같은 싸움을 둘이 그린다: 하나는 몸이 규칙의 자리에, 하나는 조금 뒤처져 있다
      const [here, late] = [paper(), paper()]
      for (let i = 0; i < 30 * 60; i++) {
        const events = step()
        const { x, z } = land.at(run.hero.x, run.hero.y)
        const body = { x: x + lag.x, y: land.height(x + lag.x, z + lag.z), z: z + lag.z }
        for (const p of [here, late]) p.gods.update(run, events, DT)
        here.draw(run)
        late.draw(run, body)
        if (run.down > 0) continue
        away.see(Math.hypot(Marks.hero.value.x - body.x, Marks.hero.value.y - body.y - BODY.up, Marks.hero.value.z - body.z))
        expect(late.seen.length).toBe(here.seen.length)
        late.seen.forEach((m, n) => {
          const kind = name.get(m.shape[0])!
          // 카메라 쪽으로 당긴 깊이가 몸과 짙은 테의 바로 뒤를 넘지 않는다. 앞쪽 땅에 떨어지는 하늘 벼락만 땅에 묻히지 않게 조금 당긴다. 튀는 빛살은 그 발치의 땅에서 재고, 몸 둘레에서는 어차피 잦아든다
          const limit = HERO_NEAR - 0.75 + (body.z - m.z) * RISE - Math.max(0, m.y) * DEEP
          if (kind === 'beam') {
            const [mid, feet] = [m.y * RISE - m.z * DEEP, body.y * RISE - body.z * DEEP]
            if (Math.abs(m.x - body.x) < m.w + 0.5 && mid + m.h > feet + 0.05 && mid - m.h < feet + 1.6 * RISE) front.see(m.near! - HERO_NEAR + 0.4 - ((body.z - m.z) * RISE + (body.y - m.y) * DEEP))
            beams++
            return
          }
          // 몸 위를 타는 번개만 짙은 테(-0.4)와 몸 사이에 있다: 거꾸로 견주므로 테 위에는 그려지지 않는다
          if (m.on === 'skin') skin.see(Math.abs(m.near! - HERO_NEAR + 0.2))
          else if (!m.flat && kind !== 'streak') front.see((m.near ?? 0) - Math.max(kind === 'bolt' && m.w > 3 ? 0.12 : -9, limit))
          if (kind === 'cord') return
          const was = here.seen[n]!
          const off = [m.x - was.x, m.z - was.z] as const
          const moved = Math.hypot(...off) > 0.1
          ;(moved ? moves : stays).add(kind === 'bolt' ? `${m.on} bolt` : kind)
          away.see(moved ? Math.hypot(off[0] - lag.x, off[1] - lag.z) : Math.hypot(...off))
        })
        const l = run.thor!.line
        const f = l && run.foes.find((o) => o.id === l.id)
        const [rope] = late.of(SHAPE.cord)
        if (!rope || !f) continue
        const b = land.at(f.x, f.y)
        const d = flat(body, b)
        const hand = { x: body.x + ((b.x - body.x) / d) * 0.2, z: body.z + ((b.z - body.z) / d) * 0.2 }
        cord.see(Math.abs(rope.x - (hand.x + b.x) / 2) + Math.abs(rope.z - (hand.z + b.z) / 2))
      }
    }
    expect([away.most, front.most, cord.most].map((v) => Math.max(0, +v.toFixed(9)))).toEqual([0, 0, 0])
    expect(skin.most).toBeLessThan(0.1)
    // 오라와 그 땅의 빛, 몸에서 뻗고 몸 위를 타는 번개, 발밑의 고리와 다 찬 순간 거기서 퍼지는 고리, 머리 위에 뜬 얻은 문양과 그 짙은 판
    expect([...moves].sort()).toEqual(['aura', 'body bolt', 'dial', 'emblem', 'glow', 'ring', 'shade', 'skin bolt'])
    // 막과 받은 손, 자국, 닫힌 고리, 천둥
    expect([...stays].sort()).toEqual(['air bolt', 'emblem', 'glow', 'ground bolt', 'pool', 'ring', 'rut', 'scar', 'shade', 'shock', 'streak', 'wall'])
    expect(cord.n).toBeGreaterThan(200)
    expect(beams).toBeGreaterThan(200)
  })

  it('아주 큰 고리도 가운데까지 차오른다', () => {
    const { run } = fight(1, 'chariot')
    const p = paper()
    const r = 110
    const loop = Array.from({ length: 90 }, (_, i): [number, number] => [run.hero.x + r * Math.cos(i * 0.0698), run.hero.y + r * Math.sin(i * 0.0698)])
    const { x, y } = run.hero
    p.gods.update(run, [{ type: 'thorLoop', x, y, r, loop, t: 2.5 } as RunEvent], DT)
    Object.defineProperty(run.thor, 'ring', { get: () => ({ x, y, r, loop, t: 2 }), configurable: true })
    for (let i = 0; i < 30; i++) p.gods.update(run, [], DT)
    p.draw(run)
    const { data } = Marks.pool.value!.image as { data: Uint16Array }
    const deepest = Math.max(...Array.from(data, (v) => -DataUtils.fromHalfFloat(v)))
    expect(deepest).toBeGreaterThan(5)
    expect(p.of(SHAPE.pool)[0]!.shape[1]).toBeGreaterThan(deepest + 0.1)
  })

  it('쇠장갑의 굵은 벼락은 받은 쪽과 가장 나란한 적을 꿰뚫고 나가고, 하늘에서는 그 적에게 떨어진다', () => {
    const PALM = THOR_RULE.gloves.reach * METER + 0.36
    /** w 쪽에서 날아온 것을 받고 그 벼락에 hits 가 맞았을 때: 굵은 줄기가 닿는 곳, 그 줄기가 손 밖으로 드러난 길이, 하늘에서 떨어진 자리 */
    const aim = (hits: { x: number; z: number }[], shooter: { x: number; z: number } | null = null, w = { x: 1, z: 0 }) => {
      const level = { ...land, height: () => 0 }
      const storm = new Storm(level)
      const calls = new Calls(level, storm)
      const { run } = fight(1, 'gloves')
      const { x, y } = run.hero
      const me = land.at(x, y)
      const place = (p: { x: number; z: number }) => ({ x: me.x + p.x, z: me.z + p.z })
      const events: RunEvent[] = [
        { type: 'thorCatch', what: 'shot', x, y, dx: w.x, dy: w.z, called: true },
        { type: 'thorCall', relic: 'gloves', x, y, r: THOR_RULE.r, hits: hits.length },
      ]
      storm.update(0, me)
      calls.update(run, events, 0)
      calls.struck('gloves', { x, y }, hits.map(place), shooter && place(shooter))
      storm.update(0.16, me)
      const { of, to } = sheets()
      storm.draw(to)
      const wide = of(SHAPE.bolt).filter((m) => m.shape[2] > 0.12)
      const [back, sky] = [wide.filter((m) => m.w < 3), wide.filter((m) => m.w > 3)]
      expect([back.length, sky.length]).toEqual([1, 1])
      const [b, s] = [back[0]!, sky[0]!]
      expect(b.mine).toBe(true)
      // 손의 문양이 가리는 네모(가로 0.53, 세로 0.6)를 벗어난 만큼
      const [u, v] = [Math.abs(Math.cos(b.turn!)), Math.abs(Math.sin(b.turn!))]
      const fall: [number, number] = [s.x + Math.cos(s.turn!) * s.w - me.x, s.z + (s.y * DEEP) / RISE - me.z]
      return {
        // 줄기의 가운데와 손의 자리에서 반대쪽 끝을 되짚는다
        end: [2 * (b.x - me.x) - w.x * PALM, 2 * (b.z - me.z) - w.z * PALM],
        shown: 2 * b.w - Math.min(0.53 / u, 0.6 / v),
        fall,
        // 그쪽으로 한 걸음(0.8) 가 있을 주인공을 비켜 가나
        clear: storm.open({ x: me.x + fall[0] - w.x * 0.799, z: me.z + fall[1] - w.z * 0.799 }),
      }
    }
    const near = (got: number[], want: number[]) => got.forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 9))
    const both = (got: ReturnType<typeof aim>, want: number[]) => [got.end, got.fall].forEach((at) => near(at, want))
    both(aim([{ x: 3.1, z: 1.6 }, { x: 3.2, z: 0.1 }]), [3.2, 0.1])
    both(aim([{ x: 3.2, z: 0.1 }], { x: 5, z: 0.4 }), [5, 0.4])
    both(aim([], { x: 0.5, z: -6 }, { x: 0, z: -1 }), [0.5, -6])
    both(aim([]), [THOR_RULE.r * METER, 0])
    // 코앞에서 받은 적은 밀려난 자리에서 맞는다. 어느 쪽에서 받아도 굵은 줄기는 손 밖으로 드러난다
    near(aim([{ x: 3.1, z: 1.6 }, { x: 0.6, z: 0.1 }]).fall, [2.3, 0])
    for (let i = 0; i < 24; i++) {
      const w = { x: Math.cos((i * Math.PI) / 12), z: Math.sin((i * Math.PI) / 12) }
      const { end, shown, fall, clear } = aim([{ x: w.x * 0.9, z: w.z * 0.9 }], null, w)
      expect(shown).toBeGreaterThan(0.55)
      expect(end[0]! * w.x + end[1]! * w.z).toBeGreaterThan(2.3)
      // 하늘에서는 그 적의 자리에, 그러나 주인공의 머리 위는 비켜서 떨어진다
      expect(Math.hypot(fall[0] - w.x * 2.3, (fall[1] - w.z * 2.3) * DEEP)).toBeLessThan(0.75)
      expect(clear).toBe(true)
    }
  })

  it('편 손은 받은 쪽에 서고, 등 뒤에서 받으면 머리 위로 올라온다', () => {
    const { run } = fight(1, 'gloves')
    const { x, y } = run.hero
    const me = land.at(x, y)
    /** 손의 자리와, 몸 가운데에서 화면 위로 떨어진 거리 */
    const hand = (dx: number, dy: number) => {
      const p = paper()
      p.gods.update(run, [{ type: 'thorCatch', what: 'shot', x, y, dx, dy, called: false }], DT)
      p.draw(run)
      const signs = p.of(SHAPE.emblem)
      expect(signs).toHaveLength(1)
      const { x: hx, y: hy, z: hz } = signs[0]!
      // 한 판은 담은 차례로 그린다: 짙은 바탕이 손보다 먼저, 같은 자리에 깔린다
      const plate = p.seen.findIndex((m) => m.on === 'tell' && m.shape[0] === SHAPE.shade)
      expect(plate).toBeGreaterThanOrEqual(0)
      expect(plate).toBeLessThan(p.seen.indexOf(signs[0]!))
      expect(p.seen[plate]).toMatchObject({ x: hx, y: hy, z: hz })
      expect(hx - me.x).toBeCloseTo(dx * (THOR_RULE.gloves.reach * METER + 0.36), 9)
      expect(hz - me.z).toBeCloseTo(dy * (THOR_RULE.gloves.reach * METER + 0.36), 9)
      return { up: hy - land.height(hx, hz), seen: (hy - Marks.hero.value.y) * RISE + (me.z - hz) * DEEP }
    }
    const [side, front, back] = [hand(1, 0), hand(0, 1), hand(0, -1)]
    expect(front.up).toBeCloseTo(side.up, 9)
    // 머리 꼭대기와 등의 책(0.8)보다 위에 손의 가운데가 온다
    expect(back.seen).toBeGreaterThan(0.9)
    expect(back.up).toBeLessThan(1.6)
  })

  it('부르기 앞에 나온 맞음은 저절로 친 벼락이 되고, 굵은 벼락은 부른 뒤의 맞음으로 간다', () => {
    const shoot = (early: boolean) => {
      const { run } = fight(1, 'gloves')
      const p = paper()
      const { x, y } = run.hero
      const me = land.at(x, y)
      const hit = (dx: number, dy: number): RunEvent => ({ type: 'hit', x: x + dx, y: y + dy - 6, amt: 1, crit: false, color: '#fff', big: false, src: 'storm', boss: false })
      const call: RunEvent[] = [
        { type: 'thorCatch', what: 'shot', x, y, dx: 1, dy: 0, called: true },
        { type: 'thorCall', relic: 'gloves', x, y, r: THOR_RULE.r, hits: 1 },
        { type: 'thunder', x, y, r: THOR_RULE.r },
        hit(50, 30),
      ]
      p.gods.update(run, early ? [hit(50, 0), ...call] : call, DT)
      // 받은 쪽으로 돌아가는 굵은 벼락은 0.09초 뒤에 나간다
      for (let i = 0; i < 7; i++) p.gods.update(run, [], DT)
      p.draw(run)
      const bolts = p.of(SHAPE.bolt).filter((m) => !m.flat && m.w > 0.5)
      const thick = bolts.filter((m) => m.shape[2] > 0.05 && Math.abs(Math.sin(m.turn ?? 0)) < 0.8)
      expect(thick).toHaveLength(1)
      return { z: 2 * (thick[0]!.z - me.z), sky: bolts.filter((m) => Math.abs(Math.sin(m.turn ?? 0)) > 0.9).length }
    }
    const [alone, both] = [shoot(false), shoot(true)]
    expect(alone.z).toBeCloseTo(30 * METER, 6)
    expect(both.z).toBeCloseTo(30 * METER, 6)
    expect(both.sky).toBeGreaterThan(alone.sky)
  })

  it('부른 벼락에서 튀는 번개는 그 벼락보다 먼저 튀지 않는다', () => {
    const wait = (called: boolean) => {
      const { run } = fight(1, 'gloves')
      const p = paper()
      const { x, y } = run.hero
      const call: RunEvent[] = [
        { type: 'thorCatch', what: 'shot', x, y, dx: 1, dy: 0, called: true },
        { type: 'thorCall', relic: 'gloves', x, y, r: THOR_RULE.r, hits: 1 },
      ]
      // 옆의 두 적 사이로 튀는 것
      const chain: RunEvent = { type: 'bolt', pts: [[x + 50, y], [x + 80, y]] }
      for (let i = 0; i < 30; i++) {
        p.gods.update(run, i ? [] : [...(called ? call : []), { type: 'thunder', x, y, r: THOR_RULE.r }, chain], DT)
        p.draw(run)
        if (p.of(SHAPE.bolt).some((m) => !m.flat && Math.abs(m.x - land.at(x + 65, y).x) < 1e-6)) return i * DT
      }
      return 9
    }
    expect(wait(false)).toBe(0)
    expect(wait(true)).toBeGreaterThan(0.08)
    expect(wait(true)).toBeLessThan(0.2)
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

  it('한 장에 규칙이 두세 걸음을 돌거나 멈춰 있어도, 그릴 때 정하는 빛은 한 번씩만 서고 놓치지 않는다', () => {
    const { run, step } = fight(3, 'hook')
    const p = paper()
    const body = () => {
      const { x, z } = land.at(run.hero.x, run.hero.y)
      return { x: x + 0.3, y: 0, z: z - 0.2 }
    }
    let rings = 0
    for (let i = 0; i < 400; i++) {
      for (let k = 0; k < 3; k++) p.gods.update(run, step(), DT)
      p.draw(run, body())
      const n = p.seen.length
      rings += p.of(SHAPE.ring).length
      // 세상이 멈춘 장: 다시 그려도 번개나 고리가 더 서지 않는다
      p.draw(run, body())
      expect(p.seen.length).toBe(n)
    }
    expect(rings).toBeGreaterThan(0)

    // 앞 걸음에서 이어진 줄이 뒤 걸음에서 끊겨도, 마지막으로 그린 자리에서 늘어진다
    const rope = (now: unknown) => Object.defineProperty(run.thor, 'line', { get: () => now, configurable: true })
    const foe = run.foes.find((f) => f.hp > 0)!
    rope({ id: foe.id, k: 1 })
    p.gods.update(run, [], DT)
    p.draw(run, body())
    const [held] = p.of(SHAPE.cord)
    p.gods.update(run, [], DT)
    rope(null)
    p.gods.update(run, [], DT)
    p.draw(run, body())
    expect(flat(p.of(SHAPE.cord)[0]!, held!)).toBeLessThan(1e-9)

    // 쓰러지기 바로 앞에 몸에서 튀던 번개는 되살아난 뒤에 이어지지 않는다
    for (let i = 0; i < 60; i++) p.gods.update(run, [], DT)
    run.down = 1
    p.gods.update(run, [{ type: 'down' } as RunEvent], DT)
    p.draw(run, body())
    run.down = 0
    p.draw(run, body())
    expect(p.of(SHAPE.aura)).toHaveLength(1)
    expect(p.of(SHAPE.bolt)).toEqual([])
  })

  it('쓰러지면 토르의 빛이 모두 꺼진다', () => {
    const { run, step } = fight(5, 'chariot')
    const p = paper()
    for (let i = 0; i < 120; i++) p.gods.update(run, step(), DT)
    p.draw(run)
    expect(p.seen.length).toBeGreaterThan(20)
    // 진짜 판도 켜졌다가 함께 꺼진다
    const real = new Gods({ add() {} }, land)
    const lit = () => Object.values((real as unknown as { sheets: Sheets }).sheets).filter((s) => s.mesh.visible).length
    for (let i = 0; i < 30; i++) real.update(run, step(), DT)
    real.draw(run)
    expect(lit()).toBeGreaterThan(3)
    run.down = 1
    real.draw(run)
    expect(lit()).toBe(0)
    p.draw(run)
    expect(p.seen).toEqual([])

    // 처음부터 다시 하면 쓰러져 있는 동안 없이 바로 일어선다. 토르가 아닌 새 몸에 앞에서 두르던 빛이 남지 않는다
    const { run: fresh } = fight(5, undefined, false)
    expect(fresh.hasClass('thor')).toBe(false)
    p.gods.update(fresh, [{ type: 'revive', x: fresh.hero.x, y: fresh.hero.y }], DT)
    p.draw(fresh)
    expect(p.seen).toEqual([])
  })

  it('주인공에게서 나간 번개는 튄 적마다 끝까지 그리고, 천둥에 맞은 적에게서 튀는 잔번개만 한 걸음에 다섯까지 그린다', () => {
    const { run } = fight(1)
    const { x, y } = run.hero
    /** 사건을 준 뒤 0.2초 동안 선 판에 그려진 마디들의 가운데 (화면의 옆 자리로 가른다) */
    const legs = (events: RunEvent[]) => {
      const p = paper()
      const seen = new Set<string>()
      for (let i = 0; i <= 12; i++) {
        p.gods.update(run, i ? [] : events, DT)
        p.draw(run)
        for (const m of p.of(SHAPE.bolt)) if (m.on === 'air') seen.add(`${m.x.toFixed(6)} ${m.z.toFixed(6)}`)
      }
      return seen
    }
    // 묠니르는 단계가 높고 짝이 맞으면 열한 마리까지 튄다
    const foes = Array.from({ length: 11 }, (_, i): [number, number] => [x + 20 + i * 14, y + (i % 2) * 24])
    const path: [number, number][] = [[x, y], ...foes]
    const middles = foes.map((b, i) => {
      const a = path[i]!
      const at = land.at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
      return `${at.x.toFixed(6)} ${at.z.toFixed(6)}`
    })
    expect([...legs([{ type: 'bolt', pts: path }])].sort()).toEqual(middles.sort())
    // 몸에서 몸으로, 땅이 아니라 가슴께를 잇는다
    const p = paper()
    p.gods.update(run, [{ type: 'bolt', pts: path }], DT)
    p.gods.update(run, [], DT)
    p.draw(run)
    const [first] = p.of(SHAPE.bolt).filter((m) => m.on === 'air')
    const ends = [path[0]!, path[1]!].map(([a, b]) => land.at(a, b))
    expect(first!.y - ends.reduce((sum, e) => sum + land.height(e.x, e.z) / 2, 0)).toBeCloseTo(0.7, 9)
    // 잔번개. 제 자신에게 튄 길이 없는 것은 그리지도 세지도 않는다
    const crumbs = Array.from({ length: 7 }, (_, i): RunEvent => ({ type: 'bolt', pts: [[x + 40, y], [x + 40, y], [x + 60 + i, y]] }))
    expect(legs(crumbs).size).toBe(5)
    // 잔번개가 많아도 주인공에게서 나간 것은 끊기지 않는다
    expect(legs([...crumbs, { type: 'bolt', pts: path }]).size).toBe(5 + 11)
  })

  it('하늘에서 떨어지는 벼락은 모두 그때 맞은 적의 발밑에 선다', () => {
    for (const relic of [undefined, 'chariot', 'hook'] as const) {
      const [off, count] = [worst(), new Set<string>()]
      for (const seed of [3, 14]) {
        const { run, step } = fight(seed, relic)
        if (!relic) run.thor!.again()
        // 규칙이 누구를 어디서 맞혔는지 그 자리에서 적는다. 처치로 떨어지는 벼락은 쓰러진 자리다
        const struck: { x: number; z: number; t: number }[] = []
        const rule = run as unknown as { hurtFoe(f: Foe, amt: number, col: string, big: boolean, src: string): void }
        const hurt = rule.hurtFoe.bind(run)
        rule.hurtFoe = (f, amt, col, big, src) => {
          hurt(f, amt, col, big, src)
          if (src === 'storm') struck.push({ ...land.at(f.x, f.y), t: run.t })
        }
        const { of, seen, to } = sheets()
        const gods = new Gods({ add() {} }, { ...land, height: () => 0 }, to)
        for (let i = 0; i < 40 * 60; i++) {
          const events = step()
          for (const e of events) if (e.type === 'kill') struck.push({ ...land.at(e.x, e.y), t: run.t })
          gods.update(run, events, DT)
          seen.length = 0
          gods.draw(run)
          if (run.down > 0 || run.thor!.relic !== (relic ?? null)) continue
          for (const m of of(SHAPE.bolt)) {
            // 하늘까지 닿는 것만. 제게 떨어지는 것(유물을 고를 때)은 따로 본다
            if (m.w < 3 || m.mine) continue
            const foot = { x: m.x + Math.cos(m.turn!) * m.w, z: m.z + (m.y * DEEP) / RISE }
            off.see(Math.min(...struck.filter((p) => run.t - p.t < 1).map((p) => flat(p, foot))))
            count.add(`${foot.x.toFixed(3)} ${foot.z.toFixed(3)}`)
          }
        }
      }
      // 맞은 적은 그 걸음에 한두 번 밀려난다 (0.21까지). 작은 적의 몸 반지름보다 짧다
      expect(off.most, relic).toBeLessThan(0.25)
      expect(count.size, relic).toBeGreaterThan(30)
    }
  })

  it('토르가 되거나 남은 유물을 고르면 굵은 번개가 제 몸에 내리꽂히고, 고른 유물의 문양이 발밑에 켜진다. 충격파의 고리는 규칙의 크기까지 퍼진다', () => {
    const { run } = fight(1)
    const { x, y } = run.hero
    const me = land.at(x, y)
    /** 사건을 준 뒤 steps 걸음 동안 그린 것 */
    const after = (e: RunEvent, steps: number) => {
      const p = paper()
      const all: Mark[] = []
      for (let i = 0; i < steps; i++) {
        p.gods.update(run, i ? [] : [e], DT)
        p.draw(run)
        all.push(...p.seen)
      }
      return all
    }
    /** 제 몸에 내리꽂히는 가장 굵은 줄기가 0.1초 안에 서 있나, 그 발치가 몸에서 얼마나 먼가 */
    const down = (all: Mark[]) => {
      const mine = all.filter((m) => m.shape[0] === SHAPE.bolt && m.w > 3 && m.mine)
      const wide = Math.max(0, ...mine.map((m) => m.shape[2]))
      return { wide, far: Math.max(...mine.map((m) => Math.abs(m.x + Math.cos(m.turn!) * m.w - me.x))) }
    }
    const signs = (all: Mark[]) => new Set(all.filter((m) => m.shape[0] === SHAPE.emblem && m.y < 1).map((m) => SIGNS[m.shape[1]]))
    const born = after({ type: 'fuse', cls: 'thor', x, y, first: true, patron: false }, 6)
    expect(down(born).wide).toBeGreaterThan(0.3)
    expect(down(born).far).toBeLessThan(0.3)
    expect([...signs(born)]).toEqual(['mjolnir'])
    for (const relic of THOR_RELIC_IDS) {
      const picked = after({ type: 'thorRelic', relic, x, y }, 6)
      expect(down(picked).wide).toBeGreaterThan(0.2)
      expect(down(picked).far).toBeLessThan(0.05)
      expect([...signs(picked)]).toEqual([relic])
    }
    // 처치에서 떨어지는 벼락(라그나로크): 규칙은 하늘의 점을 y를 빼서 적는다. 쓰러진 자리에 내리꽂힌다
    const fallen = after({ type: 'bolt', pts: [[x + 60, y - 70], [x + 60, y]] }, 6).filter((m) => m.shape[0] === SHAPE.bolt && m.w > 3)
    expect(fallen.length).toBeGreaterThan(3)
    for (const m of fallen) {
      const foot = { x: m.x + Math.cos(m.turn!) * m.w, z: m.z + ((m.y - land.height(me.x + 60 * METER, me.z)) * DEEP) / RISE }
      expect(flat(foot, land.at(x + 60, y))).toBeLessThan(0.01)
    }
    // 아이기스의 충격파와 그 위에 뜬 앞 테
    for (const kind of [SHAPE.shock, SHAPE.ring]) {
      const rings = after({ type: 'ring', x, y, r: 50 }, 30).filter((m) => m.shape[0] === kind)
      expect(rings.length).toBeGreaterThan(10)
      expect(Math.max(...rings.map((m) => m.shape[1]))).toBeCloseTo(50 * METER, 6)
      expect(rings.every((m) => flat(m, me) < 1e-9)).toBe(true)
    }
  })

  it('벼락 하나는 굵게 0.4초 넘게 서 있고, 친 땅은 주인공의 키만큼 갈라져 1초 넘게 식는다: 짧고 가늘면 싸우는 동안 눈에 띄지 않는다', () => {
    const { run } = fight(1)
    // 저절로 친 천둥에 맞은 적 하나
    const [x, y] = [run.hero.x + 60, run.hero.y - 20]
    const p = paper()
    const last = new Map<number, number>()
    let [wide, size] = [0, 0]
    for (let i = 0; i < 120; i++) {
      p.gods.update(run, i ? [] : [{ type: 'hit', x, y: y - 6, amt: 10, crit: false, color: '', big: false, src: 'storm', boss: false }], DT)
      p.draw(run)
      for (const m of p.seen) {
        if (Math.abs(m.x - land.at(x, y).x) > 2 || (m.alpha ?? 1) < 0.15) continue
        last.set(m.shape[0], i * DT)
        if (m.shape[0] === SHAPE.scar) size = m.shape[1]
        // 반쯤 지났을 때의 굵기
        if (m.shape[0] === SHAPE.bolt && m.w > 3 && i === 15) wide = m.shape[2]
      }
    }
    expect(last.get(SHAPE.bolt)).toBeGreaterThan(0.4)
    expect(last.get(SHAPE.beam)).toBeGreaterThan(0.4)
    expect(last.get(SHAPE.scar)).toBeGreaterThan(1)
    expect(wide).toBeGreaterThan(0.08)
    expect(size * 2).toBeGreaterThan(1.56 * 2)
  })

  it('하늘에서 치는 벼락은 주인공의 바로 아래쪽에 떨어질 때만 비스듬히 와서 몸을 안 가로지른다. 발치는 늘 그 자리다', () => {
    const level = { ...land, height: () => 0 }
    for (let x = -2; x <= 2; x += 0.25)
      for (const z of [-4, 0.65, 2, 6]) {
        const storm = new Storm(level)
        storm.update(0, { x: 0, z: 0 })
        storm.strike(x, z, 0.16)
        const { of, to } = sheets()
        storm.draw(to)
        const [bolt, ...more] = of(SHAPE.bolt).filter((m) => m.w > 5)
        expect(more).toEqual([])
        // 화면에서 발은 0, 허리는 0.7, 머리 꼭대기는 1.5 언저리다
        const across = (up: number) => bolt!.x + ((up - (bolt!.y * RISE - bolt!.z * DEEP)) * Math.cos(bolt!.turn!)) / Math.sin(bolt!.turn!)
        expect(across(-z * DEEP)).toBeCloseTo(x, 6)
        const near = z > 0.3 && Math.abs(x) < 1.3
        // 20m 위에서 옆으로 벌어진 만큼: 비껴 오는 것은 11m, 나머지는 1.5m 안이다
        const lean = Math.abs(across(20 - z * DEEP) - x)
        near ? expect(lean).toBeGreaterThan(10) : expect(lean).toBeLessThan(1.6)
        if (near) for (const up of [0.7, 1.1, 1.5]) expect(Math.abs(across(up))).toBeGreaterThan(0.55)
      }
  })
  it('규칙을 읽기만 한다: 빛을 그린 판과 그리지 않은 판이 끝까지 같다. 한 장에 그리는 수에도 한도가 있고, 길이가 없는 번개는 그리지 않는다', () => {
    let most = 0
    const lying = new Set<number>([SHAPE.ring, SHAPE.rut, SHAPE.dial, SHAPE.pool, SHAPE.shock, SHAPE.scar])
    const standing = new Set<number>([SHAPE.wall, SHAPE.cord, SHAPE.aura, SHAPE.shade, SHAPE.beam])
    let stray = 0
    for (const relic of THOR_RELIC_IDS) {
      const [seen, bare] = [fight(5, relic), fight(5, relic)]
      const p = paper()
      for (let i = 0; i < 30 * 60; i++) {
        p.gods.update(seen.run, seen.step(), DT)
        p.draw(seen.run)
        most = Math.max(most, p.seen.length)
        // 눕는 것은 땅의 판에, 서는 것은 선 판에. 머리 위에 뜬 문양의 둥근 테만 선 고리다
        for (const m of p.seen) if (((m.flat ? standing : lying).has(m.shape[0]) && !(m.on === 'tell' && m.shape[0] === SHAPE.ring)) || (m.shape[0] === SHAPE.bolt && m.w < 0.01)) stray++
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

  it('예고 · 베기를 담은 판(그리는 차례 4 · 5)보다 먼저, 땅과 나무와 적(0 · 1)보다는 나중에 그린다. 몸에서 나는 빛은 주인공 뒤의 그늘(3)에 묻히지 않고, 규칙을 알리는 것은 그 빛에 묻히지 않는다', () => {
    const order: number[] = []
    const depth: number[] = []
    new Gods({ add: (o) => void (order.push(o.renderOrder), depth.push(((o as Mesh).material as ShaderMaterial).depthFunc)) }, land)
    const [ground, air, body, skin, dial, tell] = order
    expect(order).toHaveLength(6)
    expect(Math.min(...order)).toBeGreaterThan(1)
    expect(Math.max(ground!, air!)).toBeLessThan(3)
    expect(Math.min(body!, skin!)).toBeGreaterThan(3)
    expect(Math.min(dial!, tell!)).toBeGreaterThan(Math.max(body!, skin!))
    expect(Math.max(...order)).toBeLessThan(4)
    // 몸 위를 타는 번개는 저보다 앞에 놓인 것, 곧 몸 위에만 그려진다
    expect(depth.map((d) => d === GreaterDepth)).toEqual([false, false, false, true, false, false])
    // 규칙을 알리는 것: 발밑의 고리, 막과 편 손과 그 뒤의 짙은 바탕, 걸린 줄과 바늘, 얻은 문양과 그 테
    const on = new Map<string, Set<string>>()
    const name = new Map<number, string>(Object.entries(SHAPE).map(([k, id]) => [id, k]))
    for (const relic of THOR_RELIC_IDS)
      watch(relic, 20, (_, __, p) => {
        for (const m of p.seen) on.set(m.on, (on.get(m.on) ?? new Set()).add(name.get(m.shape[0])!))
      })
    expect([...on.get('dial')!]).toEqual(['dial'])
    expect([...on.get('tell')!].sort()).toEqual(['cord', 'emblem', 'ring', 'shade', 'wall'])
    expect([...on.get('body')!].sort()).toEqual(['aura', 'bolt'])
    expect([...on.get('skin')!]).toEqual(['bolt'])
    for (const kind of ['dial', 'cord', 'wall', 'shade']) for (const s of ['ground', 'air']) expect(on.get(s)!.has(kind)).toBe(false)
  })

  it('토르인 동안에는 어느 장을 멈춰도 몸에서 빛과 번개가 양쪽으로 고르게 난다. 남은 유물을 고르면 모두 한 단계 세지고, 몸 위의 번개는 얼굴에 닿지 않는다', () => {
    const look = (relic?: ThorRelicId) => {
      const { run, step } = fight(3, relic)
      if (!relic) run.thor!.again()
      const p = paper()
      const [reach, pool, root] = [worst(), worst(), worst()]
      let pale = 0
      const counts = new Set<string>()
      /** 왼쪽과 오른쪽에서 가장 위로 뻗은 각 */
      const high = [0, 0] as [number, number]
      let [top, low] = [0, 9]
      /** 오라와 땅의 빛이 가장 옅을 때의 세기 */
      const faint = [9, 9] as [number, number]
      for (let i = 0; i < 20 * 60; i++) {
        p.gods.update(run, step(), DT)
        p.draw(run)
        // 막 되었을 때는 부풀었다가 가라앉는다
        if (run.down > 0 || i < 120 || !!run.thor!.relic !== !!relic) continue
        const [aura] = p.of(SHAPE.aura)
        reach.see(aura!.shape[2])
        const ground = p.of(SHAPE.glow).find((m) => flat(m, aura!) < 1e-9)!
        pool.see(ground.w)
        for (const [k, m] of [aura!, ground].entries()) faint[k] = Math.min(faint[k]!, m.alpha! * Math.max(...m.hue))
        const [body, skin] = (['body', 'skin'] as const).map((on) => p.of(SHAPE.bolt).filter((m) => m.on === on))
        const { x, z } = land.at(run.hero.x, run.hero.y)
        // 키 큰 적이 가까우면 몸 위의 번개를 거둘 때가 있다: 다음 시험에서 본다
        const near = run.foes.some((f) => (f.kind === 'elite' || f.kind === 'boss') && flat(land.at(f.x, f.y), { x, z }) < 8)
        if (!near) counts.add(`${body!.length} ${skin!.length}`)
        for (const m of body!) {
          const [u, v] = [-Math.cos(m.turn!), -Math.sin(m.turn!)]
          const side = u < 0 ? 0 : 1
          high[side] = Math.max(high[side], Math.atan2(v, Math.abs(u)))
          low = Math.min(low, m.y - land.height(x, z) - (Math.abs(v) * m.w) / RISE)
          // 두 끝 가운데 하나는 몸에 뿌리를 둔다
          root.see(Math.min(Math.abs(m.x + u * m.w - x), Math.abs(m.x - u * m.w - x)))
          if (m.hue[0] <= m.hue[2] || m.alpha! < 0.3) pale++
          // 길수록 크게 꺾이므로 판도 길이만큼 높아야 반듯하게 잘리지 않는다
          expect(m.h).toBeGreaterThan(m.w * 0.75)
        }
        for (const m of skin!) top = Math.max(top, m.y - land.height(x, z) + (Math.abs(Math.sin(m.turn!)) * m.w) / RISE)
      }
      return { reach: reach.most, pool: pool.most, root: root.most, pale, counts: [...counts], high, top, low, faint, n: reach.n }
    }
    const [thor, grown] = [look(), look('hook')]
    expect(Math.min(thor.n, grown.n)).toBeGreaterThan(300)
    expect(Math.max(thor.root, grown.root)).toBeLessThan(0.3)
    // 막 되었을 때를 지나면 언제나 금빛으로 또렷하다
    expect([thor.pale, grown.pale]).toEqual([0, 0])
    expect(thor.counts).toEqual(['6 2'])
    expect(grown.counts).toEqual(['9 3'])
    for (const [left, right] of [thor.high, grown.high]) {
      expect(Math.min(left, right)).toBeGreaterThan(1)
      expect(Math.max(left, right)).toBeLessThan(1.3)
    }
    // 오라는 화면에 번지기 시작하는 밝기(1.3)를 넘고, 땅의 빛은 그보다 옅되 꺼지지 않는다
    for (const [aura, ground] of [thor.faint, grown.faint]) {
      expect(aura).toBeGreaterThan(1.3)
      expect(ground).toBeGreaterThan(0.4)
      expect(ground).toBeLessThan(aura / 2)
    }
    // 땅 밑으로는 뻗지 않는다
    expect(Math.min(thor.low, grown.low)).toBeGreaterThan(0.04)
    expect(grown.reach).toBeGreaterThan(thor.reach * 1.2)
    expect(grown.pool).toBeGreaterThan(thor.pool * 1.2)
    // 몸을 넘기지 않아 그려진 몸이 0.3 뒤처져도 목(머리의 관절)까지 올라오지 않는다
    expect(Math.max(thor.top, grown.top) + 0.3).toBeLessThan(JOINT.head[1] * SIZE)
  })

  it('키 큰 적이 화면에서 주인공을 가리며 앞에 서면 몸 위를 타는 번개를 거둔다: 그대로 그리면 그 적의 탈 위에 뜬다', () => {
    const { run, step } = fight(1, 'hook')
    for (let i = 0; i < 60; i++) step()
    const p = paper()
    for (let i = 0; i < 60; i++) p.gods.update(run, [], DT)
    const [foe] = run.foes
    /** 주인공에게서 오른쪽 · 아래쪽으로 몇 미터 떨어진 데에 하나만 세웠을 때 그려지는 번개의 수 */
    const with1 = (kind: Foe['kind'], right: number, down: number) => {
      run.foes.splice(0, run.foes.length, { ...foe!, kind, x: run.hero.x + right / METER, y: run.hero.y + down / METER })
      p.draw(run)
      return (['body', 'skin'] as const).map((on) => p.of(SHAPE.bolt).filter((m) => m.on === on).length)
    }
    expect([with1('elite', 0, 3), with1('elite', 1, 3), with1('elite', -1, 3), with1('boss', 0.5, 6)]).toEqual([[9, 0], [9, 0], [9, 0], [9, 0]])
    // 곁에 붙거나, 옆이나 뒤에 서거나, 멀거나, 작으면 가리지 않는다
    const clear = [with1('elite', 0, 1), with1('elite', 2.5, 3), with1('elite', -2.5, 3), with1('elite', 0, -3), with1('elite', 0, 5), with1('grunt', 0, 3)]
    expect(clear).toEqual(clear.map(() => [9, 3]))
    // 앞에서 쓰러지면 몸이 흩어지는 동안에도 거두고, 다 흩어지면 다시 탄다. 옆에서 쓰러진 것은 상관없다
    const slain = (right: number, down: number) => {
      run.foes.length = 0
      const kill: RunEvent = { type: 'kill', x: run.hero.x + right / METER, y: run.hero.y + down / METER, kind: 'elite', id: 1, region: REGION }
      return Array.from({ length: 60 }, (_, i) => {
        p.gods.update(run, i ? [] : [kill], DT)
        p.draw(run)
        return p.of(SHAPE.bolt).filter((m) => m.on === 'skin').length
      })
    }
    const after = slain(0, 3)
    expect(after.slice(0, 34).every((n) => n === 0)).toBe(true)
    expect(after.slice(38).every((n) => n === 3)).toBe(true)
    expect(slain(2.5, 3).every((n) => n === 3)).toBe(true)
  })

  it('되는 순간의 망치는 주인공이 그 위쪽을 밟고 서게 화면 아래로 비켜 켜져, 세상이 멈춘 동안(1.25초) 달아올라 있다', () => {
    const { run } = fight(1)
    run.thor!.again()
    const p = paper()
    const { x, y } = run.hero
    const me = land.at(x, y)
    p.gods.update(run, [{ type: 'fuse', cls: 'thor', x, y, first: true, patron: false }], DT)
    const heat: number[] = []
    const far: number[] = []
    for (let i = 0; i < 150; i++) {
      p.gods.update(run, [], DT)
      p.draw(run)
      far.push(p.of(SHAPE.aura)[0]!.shape[2])
      const signs = p.of(SHAPE.emblem).filter((m) => m.flat)
      heat.push(signs[0]?.shape[3] ?? 0)
      if (!signs.length) continue
      const [under, over] = signs
      expect(signs).toHaveLength(2)
      expect(under!.w).toBeCloseTo(3.4, 9)
      expect(signs.every((m) => m.flat && m.mine && m.shape[1] === 0)).toBe(true)
      expect(under!.x).toBeCloseTo(me.x, 9)
      // 문양은 판의 0.74 만큼을 채운다. 발은 문양의 맨 위와 가운데 사이, 곧 망치의 머리를 밟는다
      expect(under!.z - me.z).toBeGreaterThan(0.25 * under!.h * 0.74)
      expect(under!.z - me.z).toBeLessThan(0.8 * under!.h * 0.74)
      // 앞에 선 적에게 비친 빛은 같은 자리에 같은 크기로, 더 옅게 있고, 그래도 주인공의 뒤에 있다
      expect(over).toMatchObject({ x: under!.x, y: under!.y, z: under!.z, w: under!.w, h: under!.h })
      expect(over!.alpha!).toBeLessThan(under!.alpha! * 0.6)
      expect(over!.near!).toBeLessThan(HERO_NEAR - 0.4)
      expect(over!.near!).toBeGreaterThan(under!.near! + 1)
    }
    expect(Math.min(...heat.slice(15, 75))).toBeGreaterThan(0.75)
    expect(heat.at(-1)).toBe(0)
    // 몸의 빛은 되는 순간 부풀었다가 제 크기로 가라앉는다
    expect(Math.max(...far)).toBeGreaterThan(far.at(-1)! * 1.25)
    expect(far.indexOf(Math.max(...far))).toBeLessThan(60)
    expect(far.at(-1)).toBeCloseTo(far.at(-2)!, 2)
  })

  it('토르의 빛만 주인공의 몸 둘레에서 잦아들고, 그 자리는 주인공을 따라간다', () => {
    const calm = (o: Object3D) => ((o as Mesh).material as ShaderMaterial).uniforms.uCalm!.value as number
    const both: number[] = []
    const gods = new Gods({ add: (o) => void both.push(calm(o)) }, land)
    // 땅과 하늘의 빛은 몸 곁에서 옅어질 뿐 꺼지지 않는다. 몸에서 나는 빛(셋째 · 넷째)은 잦아들지 않는 대신, 번져서 몸의 짙은 테를 덮는 밝기까지는 내지 않는다
    expect(both).toEqual([0.6, 0.6, -1, -1, 1, 1])
    expect(calm(new Marks(true, 8, 4).mesh)).toBe(0)
    // 몸에 붙은 것은 세기를 음수로 적어 셰이더에 알린다. 예고와 베기를 담은 판에서는 아무 뜻이 없다
    const strengths = (sheet: Marks) => {
      const mark: Mark = { x: 0, y: 0, z: 0, w: 1, h: 1, shape: [SHAPE.glow, 1, 1, 0], hue: [1, 1, 1], alpha: 0.5 }
      sheet.add(mark)
      sheet.add({ ...mark, mine: true })
      const hue = sheet.mesh.geometry.getAttribute('hue')
      return [hue.getW(0), hue.getW(1)]
    }
    expect(strengths(new Marks(true, 8, 2.2, 1))).toEqual([0.5, -0.5])
    expect(strengths(new Marks(true, 8, 4))).toEqual([0.5, 0.5])
    expect(strengths(new Marks(true, 8, 3.4, -1))).toEqual([0.5, 0.5])
    const { run, step } = fight(3, 'gloves')
    for (let i = 0; i < 120; i++) {
      gods.update(run, step(), DT)
      gods.draw(run)
      const { x, z } = land.at(run.hero.x, run.hero.y)
      expect(Math.hypot(Marks.hero.value.x - x, Marks.hero.value.z - z)).toBeLessThan(1e-9)
      expect(Marks.hero.value.y - land.height(x, z)).toBeCloseTo(BODY.up, 9)
    }
  })

  it('빛이 옅어지는 자리는 몸의 윤곽에 바짝 붙는다: 옆에 선 적과 머리 위의 하늘, 발 앞의 땅의 빛까지 지우면 주인공 둘레가 까만 방울로 보인다', () => {
    const away = (x: number, y: number) => Math.hypot(x, y - Math.min(BODY.high, Math.max(BODY.low, y)))
    // 옆, 머리 꼭대기, 등의 책, 발 (몸 가운데에서 잰 미터)
    for (const [x, y] of [[0.5, 0], [-0.5, 0], [0, 0.7], [0, 0.8], [0, -0.86]] as const) expect(away(x, y)).toBeLessThanOrEqual(BODY.dark + 1e-9)
    for (const [x, y] of [[0.82, 0], [-0.82, 0.3], [0, 1.13], [0, -1.26]] as const) expect(away(x, y)).toBeGreaterThan(BODY.clear)
  })

  it('몸에 붙은 것과 어느 쪽인지 알리는 것은 몸 둘레에서도 그대로고, 번지는 빛은 잦아든다', () => {
    const seen = new Map<string, Set<number>>()
    const add = (what: string, kind: number) => seen.set(what, (seen.get(what) ?? new Set()).add(kind))
    const flare = worst()
    for (const relic of THOR_RELIC_IDS)
      watch(relic, 20, (run, _, p) => {
        for (const m of p.seen) {
          const kind = m.shape[0]
          if (m.on === 'body' || m.on === 'skin') continue
          // 하늘에서 치고 몸에서 튀는 번개는 다음 시험에서 본다: 여기서는 땅을 가르는 것만
          if (kind === SHAPE.bolt && !m.flat) continue
          add(`${m.on} ${m.mine ? '그대로' : '잦아든다'}`, kind)
          if (kind === SHAPE.glow && m.mine) flare.see(flat(m, land.at(run.hero.x, run.hero.y)))
        }
      })
    const list = (what: string) => [...seen.get(what)!].sort((a, b) => a - b)
    // 받은 손과 걸린 줄 · 바늘과 머리 위의 얻은 문양, 발밑의 고리, 바퀴 자국과 고른 유물의 문양(주인공이 밟고 선다), 번개가 떠난 몸의 번쩍임
    expect(list('tell 그대로')).toEqual([SHAPE.ring, SHAPE.shade, SHAPE.cord, SHAPE.emblem])
    expect(list('dial 그대로')).toEqual([SHAPE.dial])
    expect(list('ground 그대로')).toEqual([SHAPE.rut, SHAPE.emblem])
    expect(list('air 그대로')).toEqual([SHAPE.glow])
    expect(flare.most).toBeLessThan(1e-9)
    expect(flare.n).toBeGreaterThan(20)
    // 막은 몸을 두르고 서므로 몸 둘레에서 비운다
    expect(list('tell 잦아든다')).toEqual([SHAPE.wall])
    expect(list('ground 잦아든다')).toEqual([SHAPE.ring, SHAPE.glow, SHAPE.streak, SHAPE.bolt, SHAPE.emblem, SHAPE.pool, SHAPE.shock, SHAPE.scar])
    expect(list('air 잦아든다')).toEqual([SHAPE.streak, SHAPE.beam])
    expect([...seen.keys()]).toHaveLength(7)
  })

  it('번개는 주인공의 몸에 닿거나 몸에서 나가는 것만 몸 둘레에서 그대로다', () => {
    const { run } = fight(1, 'hook')
    const { x, y } = run.hero
    const me = land.at(x, y)
    /** 사건을 준 뒤 steps 걸음 동안 그린 번개들 (땅을 가르는 것은 빼고) */
    const after = (events: RunEvent[], steps: number) => {
      const p = paper()
      const list: ReturnType<typeof p.of> = []
      for (let i = 0; i < steps; i++) {
        p.gods.update(run, i ? [] : events, DT)
        p.draw(run)
        list.push(...p.of(SHAPE.bolt).filter((m) => !m.flat))
      }
      return list
    }
    const sky = (events: RunEvent[]) => after(events, 24).filter((m) => m.w > 3)

    // 되는 순간과 유물을 고를 때: 내 자리에 떨어지는 것만
    const born = sky([{ type: 'fuse', cls: 'thor', x, y, first: true, patron: false }])
    const picked = sky([{ type: 'thorRelic', relic: 'gloves', x, y }])
    for (const m of [...born, ...picked]) expect(!!m.mine).toBe(Math.abs(m.x + Math.cos(m.turn!) * m.w - me.x) < 0.5)
    expect(new Set(born.map((m) => !!m.mine)).size).toBe(2)
    expect(picked.length).toBeGreaterThan(10)

    // 저절로 친 천둥은 적에게 떨어진다
    const rain = sky([{ type: 'thunder', x, y, r: THOR_RULE.r }, { type: 'hit', x: x + 50, y: y - 6, amt: 1, crit: false, color: '#fff', big: false, src: 'storm', boss: false }])
    expect(rain.length).toBeGreaterThan(10)
    expect(rain.some((m) => m.mine)).toBe(false)

    // 튀는 번개는 첫 마디만 주인공에게서 나간다
    const chain = after([{ type: 'bolt', pts: [[x, y], [x + 30, y], [x + 60, y]] }], 12)
    const part = (middle: number) => chain.filter((m) => Math.abs(m.x - me.x - middle * METER) < 1e-6)
    expect(part(15).length).toBeGreaterThan(5)
    expect(part(15).every((m) => m.mine)).toBe(true)
    expect(part(45).length).toBeGreaterThan(5)
    expect(part(45).some((m) => m.mine)).toBe(false)

    // 아무 일이 없는 동안에는 몸에서 튀는 번개만 선다
    const quiet = after([], 60)
    expect(quiet.length).toBeGreaterThan(300)
    expect(quiet.every((m) => m.on === 'body' || m.on === 'skin')).toBe(true)
  })
})
