import type { Mesh } from 'three'
import { describe, expect, it, vi } from 'vitest'

import { FIST_GUESS } from '../src/data/fist'
import { RELICS } from '../src/data/relics'
import { clipAt, type Clip } from '../src/dev/fist-clips'
import { GROWS } from '../src/dev/grow-clips'
import type { GrowEvent, GrowView } from '../src/game/fist-cue'
import type { ShardId } from '../src/game/shards'
import { HERO_NEAR, type Painter } from '../src/look3d/draw'
import { TINT } from '../src/look3d/grow-art'
import { Hero } from '../src/look3d/hero'
import { DEEP, RISE, type Spot } from '../src/look3d/marks'
import { PACKS } from '../src/look3d/pack'
import { ARROW, arrowAt, buried, ShardArrows, type Pointer } from '../src/look3d/shard-arrows'
import { above, beat, flat, heart, nameAt, ShardGround, type Glass, type Label } from '../src/look3d/shard-ground'
import { LIGHT, type Framing } from '../src/look3d/shard-light'

/** 땅에 솟은 조각과 짧은 화살표 (#375) */

/** 그림판에 구운 것: 무엇을 어느 칸에 어떤 밝기로 그렸나 */
const drawn = vi.hoisted(() => [] as { what: string; id: string; i: number; x: number; y: number; bright: number }[])
vi.mock('../src/look3d/grow-book', async (real) => ({
  ...(await real<object>()),
  drawGhost: (_: unknown, id: string, x: number, y: number) => void drawn.push({ what: 'ghost', id, i: 0, x, y, bright: 1 }),
  drawShard: (_: unknown, id: string, i: number, x: number, y: number, _s: number, bright = 1) => void drawn.push({ what: 'shard', id, i, x, y, bright }),
}))
/** 이름의 글자가 붙는 가짜 문서 */
class El {
  children: El[] = []
  textContent = ''
  style = { opacity: '', raw: '', set cssText(v: string) { this.raw = v; this.opacity = /opacity:([^;]+)/.exec(v)?.[1] ?? '' } }
  appendChild(e: El) { this.children.push(e); return e }
  after(e: El) { this.children.push(e) }
  getContext() { return new Proxy({}, { get: () => () => {}, set: () => true }) }
}
const canvas = new El()
Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, document: { createElement: () => new El(), querySelector: () => canvas } })

const METER = 0.052
const land = { at: (x: number, y: number) => ({ x: x * METER, z: y * METER }), height: () => 0 }
const eye: Framing = { at: land.at, cx: 0, cz: -0.9, half: { x: 12.48, z: 12.24 } }
const clip = (name: string) => GROWS.find((c) => c.name === name)!
const UP = FIST_GUESS.rise + 2 * FIST_GUESS.stagger
const EMPTY: GrowView = { phase: 'away', t: 0, spots: [], seats: [], mate: null, rim: 0, level: 1, god: null, big: null }

function setup() {
  const meshes: Mesh[] = []
  const painter = { add: (m: object) => void meshes.push(m as Mesh) }
  const [ground, arrows] = [new ShardGround(painter, land), new ShardArrows(painter, land)]
  /** 한 걸음 나아가고 그린다 */
  const step = (view: GrowView, events: readonly { type: string }[] = [], dt = 1 / 60, hero = { x: 0, z: 0 }, chest: Spot | null = null) => {
    const body = { ...hero, y: 0, yaw: 0 }
    ground.update(events, view, dt)
    arrows.update(view, dt)
    ground.draw(eye, chest, body)
    arrows.draw(eye, body)
    return ground.frame
  }
  return { meshes, ground, arrows, step, layer: () => canvas.children.at(-1)!, shown: () => meshes.filter((m) => m.visible).length }
}
/** 편을 1초에 fps 장으로 until 까지 튼다 */
function play(c: Clip, until: number, fps = 60, watch: (t: number, s: ReturnType<typeof setup>) => void = () => {}, chest?: (t: number) => Spot | null) {
  const s = setup()
  for (let i = 0; i <= Math.round(until * fps); i++) {
    const t = i / fps
    const still = clipAt(c, t + 1e-9)
    const events = c.steps.filter((e) => e.t > t - 1 / fps + 1e-6 && e.t <= t + 1e-6).flatMap((e) => e.events)
    s.step(still.view!, events, 1 / fps, { x: still.hero[0] * METER, z: still.hero[1] * METER }, chest?.(t) ?? null)
    watch(t, s)
  }
  return s
}

describe('솟고 가라앉는다', () => {
  const first = clip('첫 셋, 묠니르')
  it('셋이 0.63초에 다 솟고, 다가간 하나만 밝아지고 커진다', () => {
    expect(play(first, UP / 2).ground.frame.risen.map((r) => r.k).sort()).not.toEqual([1, 1, 1])
    const half = play(first, UP / 2).ground.frame.risen.map((r) => r.k)
    expect(half[0]).toBeGreaterThan(half[1]! + 0.1)
    expect(half[1]).toBeGreaterThan(half[2]! + 0.1)
    const calm = play(first, 1.5).ground.frame
    expect(calm.shade.holes.length).toBe(4)
    expect(play(first, UP + 0.02).ground.frame.risen.map((r) => r.k)).toEqual([1, 1, 1])
    expect(new Set(calm.risen.map((r) => `${r.size} ${r.bright}`)).size).toBe(1)
    const [a, b, near] = play(first, 2.2).ground.frame.risen
    expect([a!.size, a!.bright, b!.size, b!.bright]).toEqual([calm.risen[0]!.size, calm.risen[0]!.bright, calm.risen[0]!.size, calm.risen[0]!.bright])
    expect(near!.size).toBeGreaterThan(a!.size * 1.05)
    expect(near!.bright).toBeGreaterThan(a!.bright * 1.75)
  })
  it('집은 뒤 남은 둘이 0.95초에 걸쳐 가라앉고, 그 끝에 어둠이 0이다. 어둠은 꽂힌 뒤에 걷힌다', () => {
    const [taken, end] = [2.25, 2.25 + FIST_GUESS.linger + FIST_GUESS.sink]
    const seen: [number, number, number, number][] = []
    const { ground, shown } = play(first, end + 0.1, 60, (t, s) => seen.push([t, s.ground.frame.risen.length, s.ground.frame.risen[0]?.gone ?? 1, s.ground.frame.shade.deep]))
    const at = (t: number) => seen.reduce((a, b) => (Math.abs(b[0] - t) < Math.abs(a[0] - t) ? b : a))
    expect(at(taken - 0.05)[1]).toBe(3)
    expect(at(taken + 0.02)[1]).toBe(2)
    expect(at(taken + 0.1)[2]).toBe(0)
    expect(at(taken + 0.5)[2]).toBeGreaterThan(0.2)
    expect(at(taken + 0.5)[3]).toBe(at(1.5)[3])
    expect(at(taken + 0.75)[3]).toBeLessThan(at(1.5)[3])
    expect(ground.frame.risen).toEqual([])
    expect(at(end + 0.02)[3]).toBe(0)
    // 흙먼지와 빛의 고리도 다 졌다
    expect(shown()).toBe(0)
  })
  it('안 집어 가라앉은 셋은 자취가 없고, 다시 솟을 때 새 자리에 빛의 고리와 함께 선다', () => {
    const again = clip('가라앉았다 다시')
    const hidden = play(again, 3)
    expect([hidden.shown(), hidden.arrows.list.length]).toEqual([0, 0])
    const waves: number[] = []
    const { ground } = play(again, 5, 60, (t, s) => (s.ground as unknown as { storm: { flashes: unknown[] } }).storm.flashes.length && waves.push(t))
    expect(ground.frame.risen.map((r) => r.foot.x.toFixed(2))).toEqual(clipAt(again, 5).view!.spots.map((s) => (s.x * METER).toFixed(2)))
    expect(waves[0]).toBeCloseTo(4, 1)
    expect(waves.at(-1)! - waves[0]!).toBeCloseTo(0.7, 1)
    expect(ground.sounds).toEqual([['chest', 0.8]])
  })
  it('빛의 고리는 테두리가 찰 때(rimFull)가 아니라 솟을 때다', () => {
    const { ground, step, shown } = setup()
    step(EMPTY, [{ type: 'rimFull' }])
    expect([shown(), ground.sounds.length]).toEqual([0, 0])
  })
  it('떨군 하나에는 이름도 어둠도 빛의 고리도 없다', () => {
    let waves = 0
    const last = play(clip('마지막 조각, 토르'), 3, 60, (_, s) => (waves += (s.ground as unknown as { storm: { flashes: unknown[] } }).storm.flashes.length)).ground.frame
    expect(waves).toBe(0)
    expect([last.risen.length, last.names.length, last.shade.deep]).toEqual([1, 0, 0])
  })
})

// ===== 이름과 화살표의 자리 =====
const NAMES: Record<ShardId, number> = { mjolnir: 2.6, megingjord: 4.3, aegis: 3.5, hermes: 6.3, nike: 4.6 }
/** 문양이 차지하는 네모 (emblem.ts 와 grow-art.ts 의 줄에서 잰 것) */
const ART: Record<ShardId, readonly [number, number, number, number]> = {
  mjolnir: [-0.73, 0.68, 0.71, -0.76], megingjord: [-0.75, 0.75, 0.56, -0.85], aegis: [-0.71, 0.69, 0.78, -0.72], hermes: [-0.81, 0.81, 0.75, -0.73], nike: [-0.72, 0.78, 0.81, -0.74],
}
const SCREENS = [[390, 844, 5.07], [844, 390, 12.48], [1280, 720, 12.48]] as const
const TURN = Array.from({ length: 24 }, (_, k) => [Math.cos((k * Math.PI) / 12) * 3.2, Math.sin((k * Math.PI) / 12) * 3.2] as const)
/** 터 앞의 좁은 목에 진짜로 선 셋 */
const NECK = [[4.58, -1.04], [3.75, -2.71], [2.08, -4.38]] as const
type Box = readonly [l: number, r: number, t: number, b: number]
const cross = (a: Box, b: Box) => Math.min(a[1], b[1]) > Math.max(a[0], b[0]) && Math.min(a[2], b[2]) > Math.max(a[3], b[3])
interface Layout {
  name: (id: ShardId, foot: Spot, hero: Spot, glass: Glass, first: { high?: boolean }) => Label | null
  arrow: (foot: Spot, hero: Spot) => Pointer
}
const RIGHT: Layout = { name: (id, foot, hero, glass, first) => nameAt(id, foot, (first.high ??= above(foot, hero)), glass), arrow: arrowAt }

/** 유물 다섯을 세 크기의 스물일곱 자리에 세워 보고, 기준에 걸린 것을 센다 */
function judge({ name, arrow }: Layout) {
  const bad: Record<string, number> = {}
  const miss = (what: string, wrong: boolean) => wrong && (bad[what] = (bad[what] ?? 0) + 1)
  for (const [w, h, wide] of SCREENS) {
    const px = w / 2 / wide
    const see = (hero: Spot) => {
      const glass: Glass = { w, h, cx: hero.x, cz: hero.z - 0.9, half: { x: wide, z: h / 2 / px / DEEP } }
      const mid = flat({ x: glass.cx, y: 0, z: glass.cz })
      const [me, view]: Box[] = [flat(hero)].flatMap(({ u, v }): Box[] => [[u - 0.45, u + 0.45, v + 1.5, v - 0.1], [mid.u - wide, mid.u + wide, mid.v + h / 2 / px, mid.v - h / 2 / px]])
      return { glass, body: me!, view: view!, book: [view![0], view![0] + 222 / px, view![3] + 205 / px, view![3]] as Box }
    }
    const font = 25 * Math.max(0.8, Math.min(w / 1280, h / 720))
    for (const id of Object.keys(NAMES) as ShardId[])
      for (const [x, z] of [...TURN, ...NECK]) {
        const [foot, zero, first] = [{ x, y: 0, z }, { x: 0, y: 0, z: 0 }, {}]
        const box = (n: Label): Box => [n.u - (NAMES[id] * font) / px / 2, n.u + (NAMES[id] * font) / px / 2, n.v + font / px / 2, n.v - font / px / 2]
        const { glass, body, view, book } = see(zero)
        const label = name(id, foot, zero, glass, first)
        const to = heart(foot)
        if (!label) {
          miss('문양이 화면 밖', true)
          continue
        }
        const [l, r, t, b] = box(label)
        miss('이름이 화면 밖', l < view[0] || r > view[1] || t > view[2] || b < view[3])
        miss('이름이 몸에', cross([l, r, t, b], body))
        miss('이름이 책에', cross([l, r, t, b], book))
        for (const go of [0.5, 0.86]) {
          const hero = { x: x * go, y: 0, z: z * go }
          const later = name(id, foot, hero, see(hero).glass, first)
          miss('걸어가면 이름이 몸에', !!later && cross(box(later), see(hero).body))
          miss('위아래가 바뀜', !!later && later.v > to.v !== label.v > to.v)
        }
        const a = arrow(foot, zero)
        const [al, ar, at, ab] = ART[id]
        miss('화살표가 몸에', buried(a, body) > 0.5)
        miss('화살표가 문양에', buried(a, [to.u + al, to.u + ar, to.v + at, to.v + ab]) > 0.5)
        const off = Math.atan2(to.v - a.v, to.u - a.u) - a.turn
        miss('5도 넘게', Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > (5 * Math.PI) / 180)
      }
  }
  return bad
}

describe('이름과 화살표의 자리', () => {
  it('유물 다섯을 세 크기의 스물일곱 자리에서 봐도 걸리는 것이 없다', () => expect(judge(RIGHT)).toEqual({}))

  const same = (l: Label | null, change: (l: Label) => Partial<Label>) => l && { ...l, ...change(l) }
  const WRONG: [string, Partial<Layout>, string][] = [
    ['이름을 늘 아래에 두면', { name: (id, foot, _h, glass) => nameAt(id, foot, false, glass) }, '걸어가면 이름이 몸에'],
    ['위아래를 장마다 다시 고르면', { name: (id, foot, hero, glass) => nameAt(id, foot, above(foot, hero), glass) }, '위아래가 바뀜'],
    ['화면 옆으로 나간 이름을 안 밀면', { name: (id, foot, hero, glass, first) => same(RIGHT.name(id, foot, hero, glass, first), () => ({ u: foot.x })) }, '이름이 화면 밖'],
    ['화살표를 땅의 1.2m 고리에 두면', { arrow: (foot) => ({ ...flat({ x: (foot.x / Math.hypot(foot.x, foot.z)) * 1.2, y: 0, z: (foot.z / Math.hypot(foot.x, foot.z)) * 1.2 }), turn: Math.atan2(-foot.z * DEEP, foot.x) }) }, '화살표가 몸에'],
    ['땅의 각을 화면에 그대로 쓰면', { arrow: (foot) => { const turn = -Math.atan2(foot.z, foot.x); return { u: Math.cos(turn) * ARROW.ring, v: ARROW.heart + Math.sin(turn) * ARROW.ring, turn } } }, '5도 넘게'],
  ]
  it.each(WRONG)('%s 걸린다', (_, wrong, what) => expect(judge({ ...RIGHT, ...wrong })[what]).toBeGreaterThan(0))

  it('그리는 것도 그 셈을 쓴다: 위쪽 조각의 이름은 위에, 걸어가도 그대로다', () => {
    const c = clip('첫 셋, 묠니르')
    const side = (t: number) => play(c, t).ground.frame.names.map((n) => [n.id, n.v > heart({ x: 0, y: 0, z: clipAt(c, t).view!.spots.find((s) => s.id === n.id)!.y * METER }).v])
    expect(side(1.5)).toEqual([['aegis', false], ['hermes', true], ['mjolnir', false]])
    expect(side(2.2)).toEqual(side(1.5))
    // 이름이 없는 자리: 문양의 가운데가 화면 밖이다
    expect(nameAt('mjolnir', { x: 13, y: 0, z: 0 }, false, { ...eye, w: 1280, h: 720 })).toBeNull()
  })
  it('화살표 셋은 다 솟은 때 크기와 짙기가 같고, 코앞의 것만 옅어진다. 가라앉으면 함께 꺼진다', () => {
    const c = clip('첫 셋, 묠니르')
    expect(play(c, UP + 0.1).arrows.list.map((a) => a.alpha)).toEqual([1, 1, 1])
    expect(play(c, 0.1).arrows.list[0]!.alpha).toBeCloseTo(0.5, 5)
    const close = play(c, 2.2).arrows.list.map((a) => a.alpha)
    expect(close.slice(0, 2)).toEqual([1, 1])
    expect(close[2]).toBeLessThan(1)
    expect(close[2]).toBeGreaterThanOrEqual(0.35)
    expect(play(c, 2.3).arrows.list).toEqual([])
  })
  /** 문양의 가운데가 몸 가운데에서 a 도 쪽 3m에 보이는 발치 */
  const toward = (a: number): Spot => ({ x: 3 * Math.cos((a * Math.PI) / 180), y: 0, z: (heart({ x: 0, y: 0, z: 0 }).v - ARROW.heart - 3 * Math.sin((a * Math.PI) / 180)) / DEEP })
  it('고리의 반지름은 바로 위에서 1.05m, 옆과 아래에서 0.9m고, 그 사이는 끊기지 않는다. 넓혀도 각은 그대로다 (#401)', () => {
    const at = (a: number) => arrowAt(toward(a), { x: 0, y: 0, z: 0 })
    const ring = (a: number) => Math.hypot(at(a).u, at(a).v - ARROW.heart)
    expect(ring(90)).toBeCloseTo(1.05, 6)
    for (const a of [0, 180, -30, -90, -150]) expect(ring(a), `${a}도`).toBeCloseTo(0.9, 6)
    for (let a = -90; a < 270; a += 2) {
      expect(Math.abs(ring(a + 2) - ring(a)), `${a}도`).toBeLessThan(0.006)
      const off = at(a).turn - (a * Math.PI) / 180
      expect(Math.atan2(Math.sin(off), Math.cos(off)), `${a}도`).toBeCloseTo(0, 6)
    }
  })
  it('다섯 유물이 저마다 3.2m 바로 위에 있고 그 땅이 0.1m 낮아도, 다 솟은 때 화살표가 옅어지지 않는다 (#401)', () => {
    for (const id of Object.keys(ART) as ShardId[])
      for (const low of [0, -0.1]) {
        const arrows = new ShardArrows({ add: () => {} }, { ...land, height: (_x: number, z: number) => (z < -1.6 ? low : 0) })
        arrows.update({ ...EMPTY, phase: 'up', t: 1, spots: [{ id, part: 0, x: 0, y: -3.2 / METER, hold: 0, near: false }] }, 1 / 60)
        arrows.draw(eye, { x: 0, y: 0, z: 0, yaw: 0 })
        expect(arrows.list.map((a) => a.alpha), `${id} ${low}`).toEqual([1])
      }
  })
  it('떨군 하나에는 화살표가 하나고, 큰 화살표가 켜지는 데서 꺼진다', () => {
    const { arrows, step } = setup()
    const at = (x: number): GrowView => ({ ...EMPTY, phase: 'up', t: 1, spots: [{ id: 'mjolnir', part: 1, x: x / METER, y: 0, hold: 0, near: false }] })
    expect((step(at(0.91 * eye.half.x)), arrows.list.length)).toBe(1)
    expect((step(at(0.93 * eye.half.x)), arrows.list.length)).toBe(0)
  })
})

it('3.2m 안의 조각과 기둥은 주인공보다 뒤에 있다', () => {
  // 화면의 깊이(카메라 쪽이 +): 몸의 가장 뒤는 발치에서 0.3m 뒤의 땅이다
  const depth = (p: Spot) => p.y * DEEP + p.z * RISE
  const heel = HERO_NEAR + depth({ x: 0, y: 0, z: -0.3 })
  const spot = (id: ShardId, x: number, z: number) => ({ id, part: 1, x: x / METER, y: z / METER, hold: 1, near: true })
  for (let z = 0.2; z <= 3.2; z += 0.1)
    for (const spots of [[spot('mjolnir', 0, z), spot('aegis', 3, 0), spot('hermes', -3, 0)], [spot('megingjord', 0, z)]]) {
      const { meshes, step } = setup()
      step({ ...EMPTY, phase: 'up', t: 1, spots })
      const read = (m: Mesh, name: string, i: number) => { const a = m.geometry.getAttribute(name); return [a.getX(i), a.itemSize > 1 ? a.getY(i) : 0, a.itemSize > 2 ? a.getZ(i) : 0, a.itemSize > 3 ? a.getW(i) : 0] as const }
      const count = (m: Mesh) => (m.geometry as unknown as { instanceCount: number }).instanceCount
      const plates = meshes.find((m) => m.geometry.getAttribute('tile'))!
      expect(count(plates)).toBeGreaterThan(2)
      for (let i = 0; i < count(plates); i++) {
        const [x, y, zz, near] = read(plates, 'at', i)
        const tall = read(plates, 'box', i)[1]
        const lean = read(plates, 'lean', i)[0]
        // 몸을 덮는 높이에서만 본다: 발끝은 0.1m 아래다
        for (let q = -1; q <= 1; q += 0.1) if (flat({ x, y, z: zz }).v + q * tall > -0.1) expect(depth({ x, y, z: zz }) + near + lean * (0.5 - 0.5 * q)).toBeLessThan(heel)
      }
      // 떨어진 하나의 하늘까지 선 기둥: 어둠과 땅의 빛 다음에 올린 판이다
      const air = meshes[3]!
      if (spots.length > 1) continue
      expect([air.visible, count(air)]).toEqual([true, 3])
      for (let i = 0; i < 3; i++) {
        const [x, y, zz, near] = read(air, 'at', i)
        expect(depth({ x, y, z: zz }) + near).toBeLessThan(heel)
      }
    }
})

describe('마지막 하나', () => {
  const thor = clip('마지막 조각, 토르')
  const chest = (t: number): Spot | null => (t < 2 ? { x: clipAt(thor, t).foes[0]!.x * METER - 0.9, y: 1.75, z: 0.2 } : null)
  it('가슴의 토막이 걸음을 따라가고, 걷는 동안에만 0.6초마다 땅이 울린다', () => {
    const thumps: number[] = []
    play(thor, 1.95, 60, (t, { ground }) => {
      const { loose } = ground.frame
      expect(flat(loose!.at).u).toBeCloseTo(chest(t)!.x - 0.8 * loose!.size, 5)
      for (const [cue] of ground.sounds.splice(0)) if (cue === 'slam') thumps.push(t)
    }, chest)
    expect(thumps.length).toBe(3)
    expect(thumps[2]! - thumps[1]!).toBeCloseTo(0.6, 1)
    expect(thumps[2]).toBeLessThan(1.75)
    // 서 있으면 울리지 않는다
    const { ground, step } = setup()
    for (let i = 0; i < 180; i++) step({ ...EMPTY, big: { id: 9, shard: 'aegis', part: 1, hp: 1 } }, [], 1 / 60, undefined, { x: 2, y: 1.75, z: 0 })
    expect(ground.sounds).toEqual([])
  })
  it('쓰러지면 튀어 올라, bigDown 이 아니라 view.spots 의 자리에 선다', () => {
    const { step } = setup()
    const spots = [{ id: 'megingjord' as const, part: 2, x: 60, y: 20, hold: 0, near: false }]
    const big: GrowView = { ...EMPTY, big: { id: 9, shard: 'megingjord', part: 2, hp: 1 } }
    const core = { x: 2.3, y: 1.75, z: 0 }
    const held = step(step(big, [], 1 / 60, undefined, core) && big, [], 1 / 60, undefined, core).loose!
    const events: GrowEvent[] = [{ type: 'bigDown', id: 9, x: 60, y: 0 }, { type: 'shardRise', again: false, spots }]
    const down = step({ ...EMPTY, phase: 'rise', spots }, events)
    expect(down.loose!.at).toEqual(held.at)
    const high = step({ ...EMPTY, phase: 'rise', t: 0.2, spots }, [], 0.2).loose!
    expect(flat(high.at).v).toBeGreaterThan(flat(held.at).v + 0.5)
    const end = step({ ...EMPTY, phase: 'rise', t: FIST_GUESS.rise, spots }, [], 0.25).loose!
    const foot = { x: 60 * METER, y: 0, z: 20 * METER }
    expect(flat(end.at).u).toBeCloseTo(heart(foot).u, 5)
    // 내려앉는 끝에는 선 조각의 흔들림이 들어 있다
    expect(flat(end.at).v).toBeCloseTo(heart(foot).v + Math.sin(FIST_GUESS.rise * 2.6) * 0.05, 5)
    const up = step({ ...EMPTY, phase: 'up', t: 0.4, spots }, [], 0.4)
    expect(up.risen[0]!.foot).toEqual(foot)
    expect(up.gilt).toEqual({ foot, k: 1, tall: 1 })
    // 사건이 없었으면 땅에서 솟는다
    expect(setup().step({ ...EMPTY, phase: 'rise', t: 0.2, spots }).risen.length).toBe(1)
  })
  it('집히면 조각은 그 장에 없고 금빛 기둥만 0.35초에 옅어진다. 사건 없이 사라지면 기둥도 없다', () => {
    const spots = [{ id: 'megingjord' as const, part: 2, x: 60, y: 0, hold: 0, near: true }]
    for (const taken of [true, false]) {
      const { step, shown } = setup()
      step({ ...EMPTY, phase: 'up', t: 1, spots })
      const after = step(EMPTY, taken ? [{ type: 'shardTake' }] : [])
      expect([after.risen.length, after.loose, after.gilt?.k ?? 0]).toEqual([0, null, taken ? 1 : 0])
      if (taken) expect(step(EMPTY, [], 0.2).gilt!.k).toBeCloseTo(1 - 0.2 / 0.35, 5)
      expect(step(EMPTY, [], 0.2).gilt).toBeNull()
      expect(shown()).toBe(0)
    }
  })
  it('신이 되는 순간의 어둠은 세상이 서 있어도(view.t 가 멈춰도) 1.6초 뒤에 0이다', () => {
    const { step } = setup()
    const view: GrowView = { ...EMPTY, t: 0.61, god: 'thor' }
    const deep = [step(view, [{ type: 'bookGod', god: 'thor' } as { type: string }]).shade.deep]
    for (let i = 1; i <= 96; i++) deep.push(step(view).shade.deep)
    expect(deep[12]).toBeGreaterThan(0.7)
    expect(deep[96]).toBeLessThan(1e-9)
    // 신이 안 된 책은 어두워지지 않는다
    expect(play(clip('신이 안 된 책'), 5).ground.frame.shade.deep).toBe(0)
    const none = setup()
    expect((none.step(view, [{ type: 'bookGod', god: null } as { type: string }]), none.step(view).shade.deep)).toBe(0)
  })
  // 등의 두 문양은 0.87에서 0.97초에 켜진다. 짙은 어둠과 금빛 웅덩이와 켜진 두 문양이 한 장에 있어야 확정한 그림이다 (#396, #404)
  it('신이 되는 순간의 어둠은 등의 두 문양이 켜진 다음인 1.45초까지 짙고, 세상이 풀리는 1.6초에 다 걷힌다', () => {
    const { step } = setup()
    const view: GrowView = { ...EMPTY, god: 'thor' }
    const deep = [step(view, [{ type: 'bookGod', god: 'thor' } as { type: string }]).shade.deep]
    for (let i = 1; i <= 96; i++) deep.push(step(view).shade.deep)
    expect(deep[87]).toBeGreaterThanOrEqual(0.95 * Math.max(...deep))
    expect(deep[96]).toBeLessThan(1e-9)
  })
  it.each([['thor', ['mjolnir', 'megingjord']], ['athena', ['aegis', 'nike']], ['hermes', ['hermes', 'nike']]] as const)('%s: 어느 쪽을 보고 서도 등의 두 문양이 다 켜진 채 짙게 어두운 때가 0.35초를 넘고, 책 뒤에 놈이 서 있어도 세상이 다시 돌 때까지 책이 옅어지지 않는다', (god, pair) => {
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2])
      for (const near of [[], [{ x: 0, z: -2, wide: 0.5, deep: 0.1, low: 0, high: 1.3 }]]) {
        const { step } = setup()
        const hero = new Hero({ add() {} } as unknown as Painter, land, [], PACKS.book)
        hero.mover.face(yaw)
        const lit = () => Math.min(...[6, 7].map((i) => Math.max(...hero['glyphs'].lamps.slice(i * 4, i * 4 + 3))))
        for (let i = 0; i < 30; i++) hero.update({ x: 0, z: 0, down: false }, 1 / 60)
        const view: GrowView = { ...EMPTY, god }
        const row = Array.from({ length: 97 }, (_, i) => {
          hero.update({ x: 0, z: 0, down: false, thor: true, pair: [...pair], near }, 1 / 60)
          return { lit: lit(), leaf: hero.mover.tome!['page'], deep: step(view, i ? [] : [{ type: 'bookGod', god } as { type: string }]).shade.deep, glass: hero.mover.tome!.glass }
        })
        const top = Math.max(...row.map((r) => r.deep))
        const where = `${god} ${yaw.toFixed(1)} ${near.length}`
        expect(row.filter((r) => r.lit > 0.8 && r.deep > 0.9 * top).length / 60, where).toBeGreaterThanOrEqual(0.35)
        expect(Math.max(...row.map((r) => r.glass)), where).toBeLessThan(0.05)
        // 낱장이 다 넘어간 다음에 켜진다: 넘어가는 장이 문양을 가리지 않는다
        for (const r of row) if (r.lit > 0.02) expect(r.leaf, where).toBe(-1)
        // 그 뒤에는 옅어져 뒤에 선 놈을 보인다
        for (let i = 0; i < 30; i++) hero.update({ x: 0, z: 0, down: false, thor: true, pair: [...pair], near }, 1 / 60)
        expect(hero.mover.tome!.glass > 0.8, where).toBe(near.length > 0)
      }
  })
  it('박자는 0.1에서 1이다', () => expect([beat(Math.PI / 14), beat((3 * Math.PI) / 14)].map((v) => +v.toFixed(6))).toEqual([1, 0.1]))
})

describe('이어짐', () => {
  it('사건 없이 모습만 바뀌어도 그 모습 그대로다', () => {
    const spots = clipAt(clip('첫 셋, 묠니르'), 1.5).view!.spots
    const { step, ground, shown } = setup()
    expect(step({ ...EMPTY, phase: 'up', t: 1, spots }).risen.map((r) => [r.k, r.gone])).toEqual([[1, 0], [1, 0], [1, 0]])
    expect(ground.frame.shade.deep).toBeGreaterThan(0)
    // 일어서며 다른 자리의 셋으로 바뀐다
    const other = clipAt(clip('가라앉았다 다시'), 5).view!.spots
    expect(step({ ...EMPTY, phase: 'up', t: 1, spots: other }).risen.map((r) => +(r.foot.x / METER).toFixed(1))).toEqual(other.map((s) => s.x))
    step(EMPTY)
    expect([shown(), ground.frame.risen.length, ground.frame.names.length]).toEqual([0, 0, 0])
    // 놓친 큰 몬스터: 사건 없이 view.big 이나 가슴이 없어진다
    const big: GrowView = { ...EMPTY, big: { id: 9, shard: 'aegis', part: 1, hp: 1 } }
    expect(step(big, [], 1 / 60, undefined, { x: 1, y: 1.7, z: 0 }).loose).not.toBeNull()
    expect(step(big).loose).toBeNull()
    expect(step(EMPTY, [], 1 / 60, undefined, { x: 1, y: 1.7, z: 0 }).loose).toBeNull()
  })
  it('같은 유물이 새 자리에 바로 솟으면 이름의 쪽을 다시 정한다', () => {
    const { step } = setup()
    const at = (y: number) => ({ ...EMPTY, phase: 'up' as const, t: 1, spots: [{ id: 'mjolnir' as const, part: 0, x: 0, y, hold: 0, near: false }, { id: 'aegis' as const, part: 0, x: 60, y: 9, hold: 0, near: false }] })
    const high = (y: number) => step(at(y)).names[0]!.v > heart({ x: 0, y: 0, z: y * METER }).v
    expect([high(-60), high(60)]).toEqual([true, false])
  })
  it('규칙이 같은 물건을 고쳐 가며 줘도 지난 장의 값이 바뀌지 않는다', () => {
    const spot = { id: 'mjolnir' as const, part: 0, x: 60, y: 0, hold: 0, near: false }
    const { ground, step } = setup()
    step({ ...EMPTY, phase: 'up', t: 1, spots: [spot] })
    spot.x = 0
    ground.draw(eye, null, { x: 0, y: 0, z: 0, yaw: 0 })
    expect(ground.frame.risen[0]!.foot.x).toBeCloseTo(60 * METER, 6)
  })
  it('clear() 다음 장에 남은 것이 0이다', () => {
    for (const [name, t] of [['첫 셋, 묠니르', 0.3], ['첫 셋, 묠니르', 2.6], ['마지막 조각, 토르', 1.5], ['마지막 조각, 토르', 2.2], ['마지막 조각, 토르', 3.85], ['마지막 조각, 토르', 5]] as const) {
      const { ground, arrows, step, shown } = play(clip(name), t, 60, undefined, () => ({ x: 1, y: 1.7, z: 0 }))
      expect(shown()).toBeGreaterThan(0)
      ground.clear()
      arrows.clear()
      expect(shown()).toBe(0)
      const body = { x: 0, y: 0, z: 0, yaw: 0 }
      ground.draw(eye, null, body)
      arrows.draw(eye, body)
      expect([shown(), arrows.list.length]).toEqual([0, 0])
      step(EMPTY)
      expect([shown(), ground.quake, ground.sounds.length]).toEqual([0, 0, 0])
    }
  })
  it('1초에 30 · 60 · 120장으로 틀어도 같은 때의 자리와 짙기가 같다', () => {
    const round = (v: unknown) => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === 'number' ? Math.round(x * 1e6) / 1e6 + 0 : x)))
    /** 사건이 장의 사이에 오면 장의 수마다 늦게 받는다: 셋 다 제때 받는 때로 옮긴다 */
    const snap = <T extends { t: number }>(list: readonly T[]) => list.map((s) => ({ ...s, t: Math.round(s.t * 30) / 30 }))
    const times = [0.3, 1.7, 2.1, 2.3, 2.5, 2.9, 3.1, 3.9, 4.2, 4.5, 4.7]
    for (const name of ['첫 셋, 묠니르', '가라앉았다 다시', '마지막 조각, 토르']) {
      const c = { ...clip(name), steps: snap(clip(name).steps), views: snap(clip(name).views) }
      const [a, ...rest] = [30, 60, 120].map((fps) => {
        const seen: Record<string, unknown> = {}
        play(c, 4.7, fps, (t, { ground, arrows }) => {
          const at = times.find((s) => Math.abs(s - t) < 1e-6)
          if (at) seen[at] = round([ground.frame, arrows.list])
        })
        return seen
      })
      expect(Object.keys(a!).length).toBe(times.length)
      for (const b of rest) expect(b, name).toEqual(a)
    }
  })
  it('미리 그려 볼 때 셋과 떨군 하나가 함께 서고, 끄면 남지 않는다', () => {
    const { ground, arrows, step, shown } = setup()
    for (const p of [ground, arrows]) p.rehearse(true)
    const { risen, loose, gilt, names, shade } = step(EMPTY)
    expect([risen.length, names.length, !!loose, gilt!.k, shade.deep > 0, arrows.list.length, shown()]).toEqual([5, 5, true, 1, true, 5, 5])
    for (const p of [ground, arrows]) p.rehearse(false)
    step(EMPTY)
    expect(shown()).toBe(0)
  })
})

// ===== 어둠의 차례, 글자, 빛깔, 그림판의 칸 =====
const spot = (id: ShardId, x: number, z: number, part = 0, near = false, hold = 0) => ({ id, part, x: x / METER, y: z / METER, near, hold })
const SET = [spot('mjolnir', 3.2, 0, 2), spot('aegis', -1.6, -2.77, 1), spot('hermes', -1.6, 2.77)]
const rows = (m: Mesh, name: string) => { const a = m.geometry.getAttribute(name); return Array.from({ length: (m.geometry as unknown as { instanceCount: number }).instanceCount }, (_, i) => Array.from(a.array.slice(i * a.itemSize, (i + 1) * a.itemSize)) as number[]) }
describe('판에 나가는 것', () => {
  it('어둠은 현자의 그늘(2.1)과 유물의 빛(2.2) 사이, 이 일의 빛은 2.2 뒤고 적의 예고(4) 앞이다', () => {
    const [veil, ...rest] = setup().meshes.map((m) => m.renderOrder)
    expect(veil).toBeGreaterThan(2.1)
    expect(veil).toBeLessThan(2.2)
    for (const o of rest) expect([o > 2.2, o < 4]).toEqual([true, true])
    expect(rest.at(-1)).toBeGreaterThan(3)
  })
  it('어둠이 걷히는 때: 집었으면 0.61초부터, 안 집었으면 0.15초부터, 둘 다 0.95초에 0', () => {
    const { step } = setup()
    const deep = (n: number, t: number) => step({ ...EMPTY, phase: 'sink', t, spots: SET.slice(0, n) }).shade.deep
    expect([deep(2, 0.6), deep(2, 0.78), deep(2, 0.95)].map((v) => +v.toFixed(3))).toEqual([0.8, 0.4, 0])
    expect([deep(3, 0.14), deep(3, 0.55), deep(3, 0.95)].map((v) => +v.toFixed(3))).toEqual([0.8, 0.4, 0])
  })
  it('가슴의 자리를 모르는 장에는 토막이 없고, 다시 알면 그 자리에 있다', () => {
    const { step } = setup()
    const big = { ...EMPTY, big: { id: 1, shard: 'aegis' as const, part: 1, hp: 1 } }
    const at = { x: 2, y: 1.75, z: 0 }
    expect(step(big, [], 1 / 60, undefined, at).loose).not.toBeNull()
    expect(step(big).loose).toBeNull()
    expect(step(big, [], 1 / 60, undefined, { ...at, x: 5 }).loose!.at.x).toBeGreaterThan(3.5)
  })
  it('이름의 쪽은 처음 본 장의 것이다. 주인공이 위아래로 지나가도 안 바뀐다', () => {
    const { step } = setup()
    const view = { ...EMPTY, phase: 'up' as const, t: 1, spots: SET }
    const side = (z: number) => step(view, [], 1 / 60, { x: 0, z }).names.map((n, i) => n.v > heart({ x: SET[i]!.x * METER, y: 0, z: SET[i]!.y * METER }).v)
    expect(side(0)).toEqual([false, true, false])
    expect(side(-5)).toEqual([false, true, false])
    expect(side(5)).toEqual([false, true, false])
  })
  it('글자는 그 유물의 이름과 빛깔이고, 다시 솟은 셋에서도 맞고, 비우면 다 안 보인다', () => {
    const { step, layer, ground } = setup()
    const seen = () => layer().children.filter((b) => +b.style.opacity > 0.01).map((b) => b.textContent).sort()
    for (const ids of [['mjolnir', 'aegis', 'hermes'], ['nike', 'megingjord', 'aegis']] as ShardId[][]) {
      step(EMPTY)
      step({ ...EMPTY, phase: 'up', t: 1, spots: SET.map((s, i) => ({ ...s, id: ids[i]! })) })
      expect(seen()).toEqual(ids.map((id) => RELICS[id].name).sort())
      for (const b of layer().children) expect(b.style.raw).toContain(TINT[ids.find((id) => RELICS[id].name === b.textContent) ?? (['mjolnir', 'hermes'] as const).find((id) => RELICS[id].name === b.textContent)!].hot)
    }
    ground.clear()
    expect(seen()).toEqual([])
  })
  it('발밑의 빛 · 기둥 · 화살표가 제 유물의 빛깔이다', () => {
    const { step, meshes } = setup()
    step({ ...EMPTY, phase: 'up', t: 1, spots: SET })
    const same = (a: number[], b: readonly number[]) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]!) < 1e-6)
    const foot = [rows(meshes[2]!, 'at'), rows(meshes[2]!, 'hue')]
    expect(foot[0]!.length).toBe(6)
    foot[0]!.forEach((p, i) => { const s = SET.find((s) => Math.abs(s.x * METER - p[0]!) < 1e-3 && Math.abs(s.y * METER - p[2]!) < 1e-3)!; expect(same(foot[1]![i]!, LIGHT[s.id]), s.id).toBe(true) })
    rows(meshes[4]!, 'hue').forEach((h, i) => expect(same(h, LIGHT[SET[i]!.id])).toBe(true))
    const beams = rows(meshes[1]!, 'hue').filter((h) => h[3] === 1)
    expect(beams.length).toBe(3)
    beams.forEach((h, i) => expect(same(h, [1, 3, 5].map((k) => parseInt(TINT[SET[i]!.id].fill.slice(k, k + 2), 16) / 255))).toBe(true))
  })
  it('발치의 빛은 땅의 솟은 결에 묻히지 않게 0.3m 당겨 간다: 솟은 셋도, 떨군 하나도 (#401)', () => {
    for (const spots of [SET, [spot('megingjord', 2, 1, 2)]]) {
      const { step, meshes } = setup()
      step({ ...EMPTY, phase: 'up', t: 1, spots })
      const near = rows(meshes[2]!, 'at').map((p) => p[3]!)
      expect(near.length).toBe(2 * spots.length)
      for (const v of near) expect(v).toBeCloseTo(0.3, 6)
    }
  })
  it('위쪽을 가리키는 화살표는 주인공의 뒤(2.25)에, 옆과 아래를 가리키는 것은 앞(5)에 간다 (#401)', () => {
    const { step, meshes, arrows } = setup()
    const up = heart({ x: 0, y: 0, z: 0 }).v - ARROW.heart
    // 바로 위 · 바로 아래 · 옆에서 3도 위와 아래
    const tilt = 3 * Math.tan(Math.PI / 60)
    for (const [spots, near] of [
      [[spot('mjolnir', 0, -3.2), spot('aegis', 0, 3.2), spot('hermes', 3, (up - tilt) / DEEP)], [2.25, 5, 2.25]],
      [[spot('mjolnir', 3, (up + tilt) / DEEP), spot('aegis', -3, (up + tilt) / DEEP), spot('hermes', -3, (up - tilt) / DEEP)], [5, 5, 2.25]],
    ] as const) {
      step({ ...EMPTY, phase: 'up', t: 1, spots: [...spots] })
      expect(rows(meshes[4]!, 'at').map((p) => p[3])).toEqual(near)
      expect(arrows.list.map((a) => Math.sin(a.turn) > 0)).toEqual(near.map((n) => n < 3))
    }
  })
  it('화살표는 판에도 그 각과 짙기로 간다. 코앞에서 0.35까지, 크기는 셋이 같다', () => {
    const { step, meshes, arrows } = setup()
    step({ ...EMPTY, phase: 'up', t: 1, spots: SET })
    rows(meshes[4]!, 'box').forEach(([c, s, w, h], i) => {
      const to = heart({ x: SET[i]!.x * METER, y: 0, z: SET[i]!.y * METER })
      expect(Math.atan2(s!, c!)).toBeCloseTo(Math.atan2(to.v - 0.7, to.u), 5)
      expect([w, h]).toEqual([Math.fround(0.2), Math.fround(0.22)])
    })
    const alpha = [2.4, 1.8, 1.2, 0.9].map((x) => (step({ ...EMPTY, phase: 'up', t: 1, spots: [spot('mjolnir', x, 0), SET[1]!, SET[2]!] }), arrows.list[0]!.alpha))
    expect(alpha[0]).toBe(1)
    expect(alpha.at(-1)).toBeCloseTo(0.35, 6)
    expect([...alpha].sort((a, b) => b - a)).toEqual(alpha)
    rows(meshes[4]!, 'hue').forEach((h, i) => expect(h[3]).toBeCloseTo(arrows.list[i]!.alpha, 6))
  })
  it('떨군 하나의 화살표는 가로도 세로도 0.92에서 꺼진다', () => {
    const { step, arrows } = setup()
    const on = (x: number, z: number) => (step({ ...EMPTY, phase: 'up', t: 1, spots: [spot('mjolnir', x, z)] }), arrows.list.length)
    expect([0.91, 0.93].flatMap((k) => [on(k * eye.half.x, 0), on(0, -0.9 + k * eye.half.z)])).toEqual([1, 1, 0, 0])
  })
  it('다가간 티는 1초의 장수와 상관없이 0.15초에 다 밝아진다', () => {
    for (const fps of [30, 60, 120]) {
      const { step } = setup()
      const view = (near: boolean) => ({ ...EMPTY, phase: 'up' as const, t: 1, spots: [spot('mjolnir', 1.4, 0, 0, near), SET[1]!, SET[2]!] })
      step(view(false), [], 1 / fps)
      const seen = Array.from({ length: Math.round(0.2 * fps) + 1 }, () => step(view(true), [], 1 / fps).risen[0]!.bright)
      expect(seen[Math.round(fps / 15)], String(fps)).toBeCloseTo(1 + 0.75 * (1 / 15 / 0.15), 5)
      expect(seen.at(-1)).toBeCloseTo(1.75, 6)
    }
  })
  it('판이 읽는 칸에 그 유물의 그 토막이 구워져 있다', () => {
    const { step, meshes } = setup()
    for (const id of ['mjolnir', 'megingjord', 'aegis', 'hermes', 'nike'] as const)
      for (const part of [0, 1, 2]) {
        const others = (['mjolnir', 'aegis', 'hermes'] as const).filter((o) => o !== id).slice(0, 2)
        step({ ...EMPTY, phase: 'sink', t: 0.3, spots: [spot(id, 3.2, 0, part), ...others.map((o, i) => spot(o, -2, i ? 2 : -2))] })
        const [at, tile, hue] = ['at', 'tile', 'hue'].map((n) => rows(meshes[1]!, n))
        const found = tile!.flatMap((t, i) => {
          if (hue![i]![3]! > 0.5 || Math.abs(at![i]![0]! - 3.2) > 1e-3) return []
          const [x, y] = [(t[0]! + t[2]! / 2) * 2048, (t[1]! + t[3]! / 2) * 1280]
          const d = drawn.find((d) => Math.abs(d.x - x) < 0.6 && Math.abs(d.y - y) < 0.6)
          return [d ? `${d.id} ${d.what} ${d.what === 'ghost' ? '' : d.i} ${d.bright}${t[2]! < 0.1 ? ' 번짐' : ''}` : '없는 칸']
        })
        const want = [`${id} ghost  1`, ...Array.from({ length: part }, (_, i) => `${id} shard ${i} 1`), `${id} shard ${part} 1`, `${id} shard ${part} 2 번짐`, `${id} shard ${part} 2`]
        expect(found).toEqual(want)
      }
  })
  it('떨어진 조각이 서 있을 때 비우고 사건 없이 다시 솟으면, 옛 가슴이 아니라 땅에서 솟는다', () => {
    const { step, ground } = setup()
    const lone = [spot('mjolnir', 3, 0, 2)]
    step({ ...EMPTY, big: { id: 1, shard: 'mjolnir', part: 2, hp: 1 } }, [], 1 / 60, undefined, { x: 2, y: 1.75, z: 0 })
    step({ ...EMPTY, phase: 'rise', spots: lone }, [{ type: 'bigDown', id: 1, x: 40, y: 0 } as { type: string }])
    expect(step({ ...EMPTY, phase: 'up', t: 1, spots: lone }, [], 1).risen.length).toBe(1)
    ground.clear()
    const next = step({ ...EMPTY, phase: 'rise', t: 0.2, spots: lone })
    expect([next.risen.length, next.loose]).toEqual([1, null])
  })
})

describe('떨어진 조각의 이음매', () => {
  const lone = [spot('mjolnir', 3, 0, 2)]
  const drop = (s: ReturnType<typeof setup>) => {
    s.step({ ...EMPTY, big: { id: 1, shard: 'mjolnir', part: 2, hp: 1 } }, [], 1 / 60, undefined, { x: 2, y: 1.75, z: 0 })
    s.step({ ...EMPTY, phase: 'rise', spots: lone }, [{ type: 'bigDown', id: 1, x: 40, y: 0 } as { type: string }])
  }
  it('내려앉은 다음 장에 1cm 넘게 튀지 않는다', () => {
    const s = setup()
    drop(s)
    const end = FIST_GUESS.rise
    const last = s.step({ ...EMPTY, phase: 'rise', t: end - 1e-4, spots: lone }, [], end - 1e-4).loose!
    const next = s.step({ ...EMPTY, phase: 'up', t: 0, spots: lone }, [], 1e-4).risen[0]!
    const [a, b] = [flat(last.at), flat(next.foot)]
    expect(Math.hypot(a.u - b.u, a.v - (b.v + next.high))).toBeLessThan(0.01)
    expect(last.size).toBeCloseTo(next.size, 3)
  })
  // ----- 쓰러져 보일 때까지 기다린다 (#386) -----
  const CORE = { x: 2, y: 1.75, z: 0 }
  const big: GrowView = { ...EMPTY, big: { id: 1, shard: 'mjolnir', part: 2, hp: 1 } }
  const down = { type: 'bigDown', id: 1, x: 40, y: 0 } as { type: string }
  /** 규칙은 0초에 조각을 놓고, 쓰러졌다는 사건은 late 걸음 뒤에 온다. 놓인 뒤로 가슴은 null 이다. 장마다 조각의 화면 자리 (없으면 null) */
  const fallen = (late: number, pace: readonly number[], also: (s: ReturnType<typeof setup>, i: number) => void = () => {}) => {
    const s = setup()
    for (let i = 0; i < 4; i++) s.step(big, [], 1 / 60, undefined, CORE)
    s.ground.sounds.length = 0
    const at = () => {
      const { loose, risen } = s.ground.frame
      return loose ? flat(loose.at) : risen[0] ? { u: flat(risen[0].foot).u, v: flat(risen[0].foot).v + risen[0].high } : null
    }
    const seen = [at()]
    let t = 0
    for (let i = 0; t < 1.6; i++) {
      const up = t >= FIST_GUESS.rise - 1e-6
      s.step({ ...EMPTY, phase: up ? 'up' : 'rise', t: up ? t - FIST_GUESS.rise : t, spots: lone }, i === late ? [down] : [], i ? pace[i % pace.length] : 1 / 60)
      seen.push(at())
      also(s, i)
      t += pace[(i + 1) % pace.length]!
    }
    return { s, seen, moves: seen.slice(1).map((p, i) => (p && seen[i] ? Math.hypot(p.u - seen[i]!.u, p.v - seen[i]!.v) : Infinity)) }
  }
  const PACE = [[1 / 60], [1 / 30], [1 / 60, 1 / 25, 1 / 144, 1 / 40]]
  it('쓰러졌다는 사건이 늦어도 조각은 가슴에 그대로 있다가 거기서 튀어 오른다: 사라지는 장도, 제때 온 판보다 크게 움직이는 장도 없다', () => {
    for (const pace of PACE) {
      for (const late of [1, 2, 3]) {
        // 떠난 뒤에 오는 걸음들이 같은 판끼리 견준다: 긴 걸음이 곡선의 어디에 걸리는지에 따라 가장 큰 한 장이 달라진다
        const most = Math.max(...fallen(0, pace.map((_, i) => pace[(i + late) % pace.length]!)).moves)
        expect(most).toBeLessThan(1)
        const { s, seen, moves } = fallen(late, pace)
        for (let i = 1; i <= late + 1; i++) expect(seen[i], `${i}장`).toEqual(seen[0])
        expect(Math.max(...moves)).toBeLessThanOrEqual(most + 1e-9)
        expect(flat({ x: 3, y: 0, z: 0 }).u).toBeCloseTo(seen.at(-1)!.u, 6)
        expect(s.ground.sounds.filter(([cue]) => cue === 'slam')).toEqual([])
      }
    }
    // 1초에 60장이면 날이 닿는 데 다섯 걸음이 든다
    const [soon, late] = [fallen(0, [1 / 60]), fallen(5, [1 / 60])]
    expect(late.seen.slice(1, 7)).toEqual(Array(6).fill(late.seen[0]))
    expect(Math.max(...late.moves)).toBeLessThanOrEqual(Math.max(...soon.moves) + 1e-9)
  })
  it('쓰러졌다는 사건이 끝내 안 오면 0.2초 뒤에 튀어 올라 제자리에 선다. 그 뒤에 와도 다시 떠나지 않는다', () => {
    for (const late of [Infinity, 13, 20, 45]) {
      const { seen, moves } = fallen(late, [1 / 60])
      expect(seen.slice(1, 14)).toEqual(Array(13).fill(seen[0]))
      expect(seen[15]).not.toEqual(seen[0])
      expect(Math.max(...moves)).toBeLessThanOrEqual(Math.max(...fallen(0, [1 / 60]).moves) + 1e-9)
      expect(seen.at(-1)!.u).toBeCloseTo(3, 6)
    }
  })
  it('쥐는 것은 꼭 0.2초다: 1초에 몇 장이든 한 걸음도 더 쥐지 않는다', () => {
    for (const [fps, steps] of [[60, 12], [30, 6], [120, 24], [50, 10]] as const) {
      const s = setup()
      const at = s.step(big, [], 1 / fps, undefined, CORE).loose!.at
      let held = 0
      while (held < 60) {
        const now = s.step({ ...EMPTY, phase: 'rise', t: held / fps, spots: lone }, [], 1 / fps).loose
        if (!now || flat(now.at).u !== flat(at).u || flat(now.at).v !== flat(at).v) break
        held++
      }
      // 놓는 걸음은 가슴의 자리에서 떠나기 시작하니 그 장까지는 같은 자리다
      expect(held, `${fps}장`).toBe(steps + 1)
    }
  })
  it('걷던 큰 몬스터라도 조각을 쥐는 동안에는 발소리와 울림이 없다', () => {
    const s = setup()
    const walk = (i: number) => s.step(big, [], 1 / 60, undefined, { ...CORE, x: CORE.x + i * 0.05 })
    for (let i = 0; i < 90; i++) walk(i)
    const steps = () => s.ground.sounds.filter(([cue]) => cue === 'slam').length
    const before = steps()
    expect(before).toBeGreaterThan(0)
    // 다음 걸음이 떨어지기 바로 앞까지 걷게 한다: 쥐는 동안에도 걸음을 세면 곧바로 울린다
    let i = 90
    while (steps() === before) walk(i++)
    for (let n = 0; n < 34; n++) walk(i++)
    const last = steps()
    for (let n = 0; n < 10; n++) s.step({ ...EMPTY, phase: 'rise', t: n / 60, spots: lone })
    expect(steps()).toBe(last)
  })
  it('가슴의 조각은 어느 유물이든 짚에 안 묻힐 만큼 카메라 쪽으로 나와 있다', () => {
    // 찍어서 잰 것: 1.3m부터 다섯 유물이 앞과 옆에서 다 드러나고, 0.9m면 묠니르가 묻힌다
    for (const shard of ['mjolnir', 'megingjord', 'aegis', 'hermes', 'nike'] as const) {
      const { near } = setup().step({ ...EMPTY, big: { ...big.big!, shard } }, [], 1 / 60, undefined, CORE).loose!
      expect(near, shard).toBeGreaterThanOrEqual(1.3)
    }
  })
  it('늦게 떨어진 조각의 금빛 기둥은 내려앉은 뒤에 선다', () => {
    const early: number[] = []
    fallen(5, [1 / 60], ({ ground: { frame } }) => frame.loose && early.push(frame.gilt?.k ?? 0))
    expect(early.length).toBeGreaterThan(30)
    expect(Math.max(...early)).toBeLessThan(0.05)
  })
  it('놓쳐서 사라진 큰 몬스터의 조각은 쥐지 않고, 쥔 채 비우면 남는 것이 없다', () => {
    const gone = setup()
    gone.step(big, [], 1 / 60, undefined, CORE)
    expect(gone.step(EMPTY, [{ type: 'bigGone', id: 1, x: 40, y: 0 } as { type: string }]).loose).toBeNull()
    const s = setup()
    s.step(big, [], 1 / 60, undefined, CORE)
    expect(s.step({ ...EMPTY, phase: 'rise', spots: lone }).loose).not.toBeNull()
    s.ground.clear()
    expect([s.step(EMPTY).loose, s.shown()]).toEqual([null, 0])
  })
  it('몸을 깊이로 물려 그린 만큼(back) 조각도 물러난다. 안 주면 그대로다', () => {
    const near = (back?: number) => {
      const s = setup()
      const seen = [s.step(big, [], 1 / 60, undefined, { ...CORE, back } as Spot).loose!]
      seen.push(s.step({ ...EMPTY, phase: 'rise', spots: lone }).loose!, s.step({ ...EMPTY, phase: 'rise', spots: lone }, [down]).loose!)
      return { near: seen.map((l) => l.near), at: seen.map((l) => l.at) }
    }
    expect(near(0)).toEqual(near())
    expect(near(1).at).toEqual(near().at)
    near(1).near.forEach((n, i) => expect(n).toBeCloseTo(near().near[i]! - 1, 9))
  })
  it('집힌 뒤 금빛 기둥은 키를 그대로 두고 옅어지기만 해서, 아래 끝이 땅에 붙어 있다', () => {
    const s = setup()
    drop(s)
    const air = () => {
      const m = s.meshes[3]!
      return { at: rows(m, 'at').slice(0, 3), box: rows(m, 'box').slice(0, 3) }
    }
    s.step({ ...EMPTY, phase: 'up', t: 1, spots: lone }, [], 1)
    const full = air()
    expect(full.box.map((b) => b[2])).toEqual([7, 7, 7])
    s.step(EMPTY, [{ type: 'shardTake', id: 'mjolnir', part: 2, seat: 5, x: 0, y: 0, fly: 0.61 } as { type: string }], 1 / 60)
    for (const dt of [0.18, 0.05]) {
      const k = s.step(EMPTY, [], dt).gilt!
      expect(k.k).toBeLessThan(0.6)
      expect(air()).toEqual(full)
    }
  })
  it('clear() 는 미리 그리기도 끈다', () => {
    const { ground, step, shown } = setup()
    ground.rehearse(true)
    ground.clear()
    expect([step(EMPTY).risen.length, shown()]).toEqual([0, 0])
  })
})
