import type { Mesh } from 'three'
import { describe, expect, it } from 'vitest'

import { FIST_GUESS } from '../src/data/fist'
import { clipAt, type Clip } from '../src/dev/fist-clips'
import { GROWS } from '../src/dev/grow-clips'
import type { GrowEvent, GrowView } from '../src/game/fist-cue'
import type { ShardId } from '../src/game/shards'
import { HERO_NEAR } from '../src/look3d/draw'
import { DEEP, RISE, type Spot } from '../src/look3d/marks'
import { ARROW, arrowAt, buried, ShardArrows, type Pointer } from '../src/look3d/shard-arrows'
import { above, beat, flat, heart, nameAt, ShardGround, type Glass, type Label } from '../src/look3d/shard-ground'
import type { Framing } from '../src/look3d/shard-light'

/** 땅에 솟은 조각과 짧은 화살표 (#375) */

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
  return { meshes, ground, arrows, step, shown: () => meshes.filter((m) => m.visible).length }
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
    expect(near!.bright).toBeGreaterThan(a!.bright * 1.3)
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
    expect(flat(end.at).v).toBeCloseTo(heart(foot).v, 5)
    const up = step({ ...EMPTY, phase: 'up', t: 0.4, spots }, [], 0.4)
    expect(up.risen[0]!.foot).toEqual(foot)
    expect(up.gilt).toEqual({ foot, k: 1 })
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
  it('신이 되는 순간의 어둠은 세상이 서 있어도(view.t 가 멈춰도) 1.4초 뒤에 0이다', () => {
    const { step } = setup()
    const view: GrowView = { ...EMPTY, t: 0.61, god: 'thor' }
    const deep = [step(view, [{ type: 'bookGod', god: 'thor' } as { type: string }]).shade.deep]
    for (let i = 1; i <= 84; i++) deep.push(step(view).shade.deep)
    expect(deep[12]).toBeGreaterThan(0.7)
    expect(deep[84]).toBe(0)
    // 신이 안 된 책은 어두워지지 않는다
    expect(play(clip('신이 안 된 책'), 5).ground.frame.shade.deep).toBe(0)
    const none = setup()
    expect((none.step(view, [{ type: 'bookGod', god: null } as { type: string }]), none.step(view).shade.deep)).toBe(0)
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
