import { afterEach, describe, expect, it, vi } from 'vitest'

import { FIST_GUESS, FIST_RULE } from '../src/data/fist'
import { clipAt, PUNCHES, type Clip } from '../src/dev/fist-clips'
import { GROWS } from '../src/dev/grow-clips'
import type { GrowCue } from '../src/game/fist-cue'
import { godOf, type ShardGod } from '../src/game/shards'
import { HERO_NEAR } from '../src/look3d/draw'
import { FistLight, type FistSheets } from '../src/look3d/fist-light'
import { GodLight } from '../src/look3d/god-light'
import type { Ground, Sheets } from '../src/look3d/gods'
import { Grow } from '../src/look3d/grow'
import { METER, viewOf, type Land } from '../src/look3d/land'
import { CURL, DEEP, FADED, GOLD, Marks, RISE, SHAPE, SIGNS, SKY, type Mark } from '../src/look3d/marks'
import { GOD_LIGHT, type FistRun } from '../src/look3d/shard-light'
import { asGod } from '../src/look3d/story/as-god'

/** 책이 신이 된 뒤의 빛 (#389): 신이 되는 순간 · 온 화면의 한 번 · 5초마다의 신의 힘. 정해진 편의 사건을 먹여 그려진 표시의 목록을 본다 */

/** 평평한 땅. 규칙의 (0, 0)이 땅의 (0, 0)이다 */
const land: Ground = { at: (x: number, y: number) => ({ x: x * METER, z: y * METER }), height: () => 0 }
const GODS: readonly ShardGod[] = ['thor', 'athena', 'hermes']
type Drawn = Mark & { on: 'ground' | 'air' }
type God = Extract<GrowCue, { type: 'fistGod' }>
const paper = () => {
  const list: Drawn[] = []
  const sheet = (on: Drawn['on']) => ({ add: (m: Mark) => void list.push({ on, ...m }), send() {} }) as unknown as Marks
  const [ground, air] = [sheet('ground'), sheet('air')]
  const sheets: Sheets = { ground, air, body: air, skin: air, dial: ground, tell: air }
  return { list, sheets }
}
const still = (x = 0, y = 0): FistRun => ({ hero: { x, y }, foes: [], fist: null })
/** 사건들을 한 걸음에 주고, 그 뒤 t 초에 그려진 것. 높이는 규칙의 번호로 준다 */
function after(events: readonly { type: string }[], t: number, { fps = 60, high = () => 0, at = [0, 0] as readonly [number, number] }: { fps?: number; high?: (id: number) => number; at?: readonly [number, number] } = {}) {
  const { list, sheets } = paper()
  const light = new GodLight({ add() {} }, land, high, sheets)
  light.update(still(...at), events, 1 / fps)
  for (let i = 0; i < Math.round(t * fps); i++) light.update(still(...at), [], 1 / fps)
  light.draw(still(...at))
  return list
}
const gap = (a: readonly Mark[], b: readonly Mark[]) => {
  const flat = (m: Mark) => Object.entries(m).sort(([p], [q]) => (p < q ? -1 : 1)).flatMap(([k, v]) => [k, ...(Array.isArray(v) ? v : [v])])
  const [p, q] = [a.flatMap(flat), b.flatMap(flat)]
  return p.length !== q.length ? Infinity : p.reduce<number>((most, v, i) => Math.max(most, v === q[i] ? 0 : typeof v === 'number' && typeof q[i] === 'number' ? Math.abs(v - (q[i] as number)) : Infinity), 0)
}
/** 다 옅어져 안 보이는 것은 뺀다 */
const seen = (list: readonly Drawn[]) => list.filter((m) => (m.alpha ?? 1) > 1e-6)

const CROWNED = GROWS.find((c) => c.name === '마지막 조각, 토르')!
const crowned = (god: ShardGod): Clip => (god === 'thor' ? CROWNED : asGod(CROWNED, god))
const cue = <T extends GrowCue['type']>(clip: Clip, type: T) => clip.steps.flatMap((s) => s.events).find((e): e is Extract<GrowCue, { type: T }> => e.type === type)!
/** 온 화면의 한 번. (0, 0)에 선 나에게서 셈하게 가운데를 옮긴다 */
const whole = (god: ShardGod, hits: readonly (readonly [number, number])[] = []): God => ({ type: 'fistGod', punch: 1, god, x: 0, y: 0, r: 0, whole: true, hits: hits.map(([x, y], id) => ({ id, x, y, dead: true })) })
const swing = (a: number) => ({ type: 'swing', a, r: FIST_RULE.reach })
/** 한 걸음의 사건들 */
const told = (...events: (GrowCue | ReturnType<typeof swing>)[]): readonly { type: string }[] => events
/** 온 화면의 것이 친 자리: 하나마다 땅에 빛이 하나씩 비친다 (미터). 날아가는 날의 것은 닿을 때 켜지고 조금 넓다 */
const falls = (list: readonly Drawn[]) => list.filter((m) => m.on === 'ground' && m.shape[0] === SHAPE.glow && (m.w === 1 || m.w === 1.3)).map((m) => [m.x, m.z] as const)
/** 세워 그린 초승달: 온 화면에서는 헤르메스의 날아가는 날뿐이다. 맨 앞의 것은 비치지 않는다 */
const sickles = (list: readonly Drawn[]) => list.filter((m) => m.shape[0] === SHAPE.sickle)
const leads = (list: readonly Drawn[]) => sickles(list).filter((m) => m.alpha === 1)

afterEach(() => vi.unstubAllGlobals())

describe('이름을 바꾼 편', () => {
  it('유물과 신의 이름만 바뀌고, 그 책은 그 신이 되며, 자리와 때는 토르의 편 그대로다', () => {
    const plain = (clip: Clip) => JSON.stringify(clip).replace(/"(mjolnir|megingjord|aegis|nike|hermes|thor|athena)"/g, '""')
    for (const god of ['athena', 'hermes'] as const) {
      const clip = crowned(god)
      const { seats } = cue(clip, 'bookGod')
      expect(godOf(seats.map((s) => s.id))).toBe(god)
      expect([cue(clip, 'bookGod').god, cue(clip, 'fistGod').god, clip.views.at(-1)!.view.god]).toEqual([god, god, god])
      expect(JSON.stringify(clip)).not.toMatch(/"(mjolnir|megingjord|thor)"/)
      expect(plain(clip)).toBe(plain(CROWNED))
    }
  })
})

describe('온 화면의 한 번', () => {
  /** 확정한 14번을 그린 코드(story/film.ts 의 wrath)를 옮긴 것. 그 파일이 견줄 증거라 숫자까지 그대로 적는다 */
  const film = (grow: Grow, a: number, foes: readonly (readonly [number, number])[]) => {
    grow.storm.wave(0, 0, 5.4, 0.22, 0.5)
    for (let i = 0; i < 12; i++) {
      const [x, z] = [(i % 2 ? 1 : -1) * (2.6 + ((i * 0.618) % 1) * 5.6), -3.2 + ((i * 0.381) % 1) * 6]
      grow.sky(x, z, i % 4 ? 0.05 : 0.12, 0.02 + i * 0.012)
    }
    let n = 0
    for (const [dx, dz] of foes) {
      const bare = Math.hypot(dx, dz) < 4 && Math.cos(Math.atan2(dz, dx) - a) > 0.3
      const over = Math.abs(dx) < 1.5 && dz > -5.5 && dz < 0.6
      if (!bare && !over) grow.sky(dx, dz, n % 3 ? 0.055 : 0.1, n * 0.004)
      n++
    }
  }
  /** 주인공 바로 아래쪽 (미터). 14번에는 여기 선 놈이 없다: 곧게 내리는 벼락이 몸을 가로지르는 데다 */
  const below = (x: number, z: number) => Math.abs(x) < 1.3 && z > 0.3
  it('토르의 것은 확정한 14번 그림을 그린 코드가 그리는 것과 똑같다. 나의 바로 아래에 선 놈의 것만 다르다', () => {
    const e = cue(CROWNED, 'fistGod')
    const hits = e.hits.map((h) => ({ ...h, x: h.x - e.x, y: h.y - e.y })).filter((h) => !below(h.x * METER, h.y * METER))
    expect(hits.length).toBeGreaterThan(20)
    for (const a of [0, 2.5]) {
      const [now, old] = [paper(), paper()]
      const [light, grow] = [new GodLight({ add() {} }, land, undefined, now.sheets), new Grow({ add() {} }, land as Land)]
      Object.assign(grow, { sheets: old.sheets })
      // 번개가 다시 꺾이는 때에 딱 맞은 장은 반올림에 갈린다: 그런 장이 없는 걸음으로 튼다
      const dt = 0.0161
      let many = 0
      for (let i = 0; i < 45; i++) {
        light.update(still(), i ? [] : told(swing(a), { ...e, x: 0, y: 0, hits }), dt)
        grow.update(dt, { x: 0, z: 0 })
        if (!i) film(grow, a, hits.map((h) => [h.x * METER, h.y * METER]))
        now.list.length = old.list.length = 0
        light.draw(still())
        grow.draw()
        expect(gap(seen(now.list), seen(old.list)), `${i}째 장`).toBeLessThan(1e-6)
        many += now.list.length
      }
      expect(many).toBeGreaterThan(1500)
    }
  })

  const RING = Array.from({ length: 72 }, (_, i) => [i % 3, (i * 5 * Math.PI) / 180] as const).map(([n, a]) => [Math.cos(a) * [30, 60, 95][n]!, Math.sin(a) * [30, 60, 95][n]!] as const)
  /** 뻗은 쪽의 부채와 나의 앞뒤 (미터) */
  const spared = (x: number, z: number, a: number) => (Math.hypot(x, z) < 4 && Math.cos(Math.atan2(z, x) - a) > 0.3) || (Math.abs(x) < 1.5 && z > -5.5 && z < 0.6)

  /** 화면에서 서로 1m 넘게 떨어진 놈들 (규칙의 길이) */
  const WIDE = Array.from({ length: 108 }, (_, i) => [((i % 12) - 5.5) * 1.05, (((i / 12) | 0) - 4) * 1.9] as const).map(([x, z]) => [x / METER, z / METER] as const)
  /** 화면에서 두 자리의 사이 (미터). 앞뒤로 떨어진 것은 눌려 보인다 */
  const apart = (a: readonly [number, number], b: readonly [number, number]) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * DEEP)
  /** 놈의 자리에 선 줄기의 발치. 토르의 벼락은 아래 끝, 아테나의 기둥은 판의 가운데에서 b 만큼 내려온 데, 헤르메스의 날은 놈에게서 0.15m 더 간 데다 */
  const stems = (god: ShardGod, list: readonly Drawn[], spots: readonly (readonly [number, number])[]) => {
    const feet = list.flatMap((m): (readonly [number, number])[] => {
      if (god === 'thor') return m.shape[0] === SHAPE.bolt && m.w > 5 ? [[m.x + Math.abs(m.w * Math.cos(m.turn!)) * (Math.cos(m.turn!) * Math.sin(m.turn!) > 0 ? -1 : 1), NaN]] : []
      if (god === 'athena') return m.shape[0] === SHAPE.beam ? [[m.x, m.z + m.shape[2] * DEEP]] : []
      const d = Math.hypot(m.x, m.z)
      return m.shape[0] === SHAPE.sickle && m.alpha === 1 ? [[m.x * (1 - 0.15 / d), m.z * (1 - 0.15 / d)]] : []
    })
    return spots.filter(([x, z]) => feet.some(([a, b]) => Math.abs(a - x) < 1e-6 && (Number.isNaN(b) || Math.abs(b - z) < 1e-6)))
  }
  it.each(GODS)('%s: 0.5m 사이로 뭉친 서른 놈에게는 줄기를 화면에서 0.9m 넘게 벌려 세우고, 줄기가 없는 놈도 발치는 밝다', (god) => {
    // 비워 둔 데 밖, 나의 왼쪽 아래다. 옆이 조금씩 어긋나 있어 자리로 줄기를 가른다
    const pack = Array.from({ length: 30 }, (_, i) => [-6 + (i % 6) * 0.5 + ((i / 6) | 0) * 0.013, 1.2 + ((i / 6) | 0) * 0.5] as const)
    const list = after([swing(0), whole(god, pack.map(([x, z]) => [x / METER, z / METER] as const))], 0.2)
    const lit = falls(list)
    expect(lit).toHaveLength(42)
    pack.forEach(([x, z], i) => expect(apart(lit[i + 12]!, [x, z])).toBeLessThan(1e-9))
    const stood = stems(god, list, pack)
    expect(stood.length).toBeGreaterThan(3)
    expect(stood.length).toBeLessThan(12)
    for (const a of stood) for (const b of stood) if (a !== b) expect(apart(a, b)).toBeGreaterThanOrEqual(0.9)
    for (const p of pack) expect(Math.min(...stood.map((s) => apart(s, p)))).toBeLessThan(0.9)
    // 발치의 빛은 줄기가 섰든 안 섰든 같다
    const feet = list.filter((m) => m.on === 'ground' && m.shape[0] === SHAPE.glow && (m.w === 1 || m.w === 1.3)).slice(12)
    expect(new Set(feet.map((m) => `${m.w} ${m.near} ${m.hue}`))).toEqual(new Set([`${god === 'hermes' ? 1.3 : 1} 0.3 ${GOD_LIGHT[god]}`]))
  })
  it.each(GODS)('%s: 솎인 놈이 떠 있으면 발치의 빛도 그 높이에 뜨고, 켜지는 때는 줄기가 섰을 때와 같다', (god) => {
    const two = [[-90, 40], [-84, 40]] as const
    const pair = (t: number) => after([swing(0), whole(god, two)], t, { fps: 500, high: (id) => (id ? 1.1 : 0) }).filter((m) => m.on === 'ground' && m.shape[0] === SHAPE.glow && (m.w === 1 || m.w === 1.3) && m.z === 40 * METER)
    const [low, up] = pair(0.2)
    expect(up!.y - low!.y).toBeCloseTo(1.1, 6)
    // 둘째는 첫째보다 0.004초 늦다. 날에는 차례가 없다
    const first = (n: number) => { for (let i = 0; ; i++) if (pair(i / 500).length > n) return i }
    expect(first(1) - first(0)).toBe(god === 'hermes' ? 0 : 2)
  })
  it.each(GODS)('%s: 0.9m 를 화면에서 잰다: 앞뒤로만 1.4m 떨어진 놈은 솎이고, 1.7m 떨어지거나 옆으로 1m 떨어지면 저마다 선다', (god) => {
    for (const [dx, dz, many] of [[0.01, 1.4, 1], [0.01, 1.7, 2], [1, 0, 2], [0.8, 0, 1]] as const) {
      const two = [[-5, 1], [-5 + dx, 1 + dz]] as const
      const list = after([swing(0), whole(god, two.map(([x, z]) => [x / METER, z / METER] as const))], 0.2)
      expect(stems(god, list, two), `${dx} ${dz}`).toHaveLength(many)
      expect(falls(list)).toHaveLength(14)
    }
  })

  it.each(GODS)('%s: 뻗은 쪽의 부채와 나의 앞뒤에 선 놈은 하나도 안 치고, 나머지 놈은 하나씩 친다', (god) => {
    for (const a of [0, 1.2, -2.6]) {
      const list = after([swing(a), whole(god, RING)], 0.33)
      const due = RING.map(([x, y]) => [x * METER, y * METER] as const).filter(([x, z]) => !spared(x, z, a))
      expect(due.length).toBeGreaterThan(30)
      expect(due.length).toBeLessThan(65)
      // 앞의 열둘은 빈 데의 것이다
      const hit = falls(list).slice(12)
      expect(hit.length).toBe(due.length)
      hit.forEach(([x, z], i) => expect(Math.hypot(x - due[i]![0], z - due[i]![1])).toBeLessThan(1e-9))
    }
  })
  it('토르: 나의 바로 아래에 선 놈의 벼락은 비스듬히 와서 허리 위를 안 가로지른다', () => {
    // 화면에서 발은 0, 허리는 0.7, 머리 꼭대기는 1.5 언저리다
    const across = (m: Drawn, up: number) => m.x + ((up - (m.y * RISE - m.z * DEEP)) * Math.cos(m.turn!)) / Math.sin(m.turn!)
    let many = 0
    for (let x = -1.25; x <= 1.25; x += 0.25)
      for (const z of [0.65, 1, 2, 3.5, 6, 9]) {
        const list = after([swing(-Math.PI / 2), whole('thor', [[x / METER, z / METER]])], 0.2)
        // 하늘에서 오는 줄기: 빈 데 열둘의 것 다음이 그놈의 것이다
        const bolts = list.filter((m) => m.shape[0] === SHAPE.bolt && m.w > 5)
        expect(bolts).toHaveLength(13)
        const mine = bolts.at(-1)!
        // 발치는 그놈에게 닿는다
        expect(across(mine, -z * DEEP)).toBeCloseTo(x, 6)
        for (const up of [0.7, 1.1, 1.5]) expect(Math.abs(across(mine, up))).toBeGreaterThan(0.55)
        many++
      }
    expect(many).toBe(66)
  })
  it('부채는 바로 앞 주먹이 뻗은 쪽이다: 그 앞의 주먹이나 가운데에서 본 쪽이 아니다', () => {
    const east = [[60, 0], [62, 12]] as const
    // 서쪽을 친 다음 주먹이 동쪽으로 나갔다
    expect(falls(after([swing(Math.PI), swing(0), whole('thor', east)], 0.3))).toHaveLength(12)
    expect(falls(after([swing(0), swing(Math.PI), whole('thor', east)], 0.3))).toHaveLength(14)
  })
  it.each(GODS)('%s: 맞은 놈이 없어도 고리가 퍼지고 빈 데 열둘을 치며, 신이 되는 순간의 사건이 앞에 없어도 그렇다', (god) => {
    const list = after([whole(god)], 0.3)
    expect(falls(list)).toHaveLength(12)
    const ring = list.filter((m) => m.shape[0] === SHAPE.ring && m.shape[1] > 5)
    expect(ring).toHaveLength(1)
    expect(ring[0]!.shape[1]).toBeCloseTo(5.4, 6)
    expect(ring[0]!.hue).toEqual(GOD_LIGHT[god])
  })
  it('빛깔은 그 신의 것 하나뿐이다. 헤르메스의 날아가는 날만 그 빛깔을 띤 흰빛이다', () => {
    for (const god of GODS) {
      const list = after([swing(0), whole(god, RING)], 0.12)
      const keen = leads(list)
      expect(new Set(list.filter((m) => !keen.includes(m)).map((m) => String(m.hue)))).toEqual(new Set([String(GOD_LIGHT[god])]))
      expect(keen.length > 0).toBe(god === 'hermes')
      for (const { hue: [r, g, b] } of keen) {
        // 풀빛이 가장 세고, 나머지 둘도 그 반에 가깝게 올라와 희다. 화면에 번질 만큼 밝다
        expect(g).toBeGreaterThan(2.2)
        for (const c of [r, b]) expect(c / g).toBeGreaterThan(0.44)
        expect(Math.max(r, b)).toBeLessThan(g * 0.8)
      }
    }
  })
  /** 화면에서 본 쪽. 땅의 앞뒤는 DEEP 만큼 눌린다 */
  const onScreen = (x: number, z: number) => [x / Math.hypot(x, z * DEEP), (-z * DEEP) / Math.hypot(x, z * DEEP)] as const
  it('아테나의 것은 친 자리마다 하늘까지 선 빛기둥 하나와, 발치에서 1.5에서 2.0m까지 퍼지는 고리 하나다', () => {
    // 화면에서 0.9m 넘게 벌려 세운다: 더 붙은 놈에게는 발치의 빛만 남는다
    const events = [swing(0), whole('athena', WIDE.slice(0, 40))]
    const spots = falls(after(events, 0.3))
    expect(spots.length).toBeGreaterThan(25)
    const beams = after(events, 0.3).filter((m) => m.shape[0] === SHAPE.beam)
    const rings = after(events, 0.5).filter((m) => m.shape[0] === SHAPE.shock)
    expect(rings).toHaveLength(spots.length)
    for (const [x, z] of spots) {
      // 나와 겹치는 기둥은 둘로 나뉜다. 발치는 판의 가운데에서 b 만큼 내려온 데다
      const own = beams.filter((m) => Math.abs(m.x - x) < 1e-9 && Math.abs(m.z + m.shape[2] * DEEP - z) < 1e-9).sort((a, b) => a.shape[2] - b.shape[2])
      expect([1, 2]).toContain(own.length)
      expect(own.at(-1)!.shape[2] + own.at(-1)!.h).toBeCloseTo(SKY, 6)
      expect(own[0]!.shape[2] - own[0]!.h).toBeLessThan(0)
      if (own[1]) expect(own[0]!.shape[2] + own[0]!.h).toBeCloseTo(own[1].shape[2] - own[1].h, 6)
      const ring = rings.filter((m) => Math.hypot(m.x - x, m.z - z) < 1e-9)
      expect(ring).toHaveLength(1)
      expect(ring[0]!.shape[1]).toBeGreaterThan(1.5)
      expect(ring[0]!.shape[1]).toBeLessThan(2)
    }
  })
  it('헤르메스의 날은 하늘에서 내리지 않는다: 모두 내 몸 밖에서 한꺼번에 나서서, 먼 놈에게도 0.15초 안에 닿아 그 몸 앞에 선다', () => {
    // 가까운 놈부터 화면 끝의 놈까지
    const hits = Array.from({ length: 40 }, (_, i) => [Math.cos(i * 0.7) * (45 + i * 5), Math.sin(i * 0.7) * (45 + i * 5)] as const)
    const events = [swing(0), whole('hermes', hits)]
    const spots = falls(after(events, 0.3))
    expect(spots.length).toBeGreaterThan(35)
    const at = (t: number) => leads(after(events, t))
    const out = (m: Mark) => Math.hypot(m.x, m.z)
    let was = at(0)
    expect(was).toHaveLength(spots.length)
    for (const m of was) expect(out(m)).toBeCloseTo(0.55, 6)
    for (let i = 1; i <= 8; i++) {
      const now = at(i / 60)
      now.forEach((m, k) => {
        expect(out(m)).toBeGreaterThan(out(was[k]!) + 0.001)
        expect(m.y).toBeCloseTo(0.9, 6)
      })
      was = now
    }
    for (const t of [0.15, 0.2, 0.3, 0.4]) {
      // 토르의 벼락이 그칠 때까지 하나도 안 빠지고 서 있는다
      expect(at(t)).toHaveLength(spots.length)
      at(t).forEach((m, k) => {
        const [x, z] = spots[k]!
        const d = Math.hypot(x, z)
        // 놈에게서 0.15m 더 간 데다
        expect(Math.hypot(m.x - (x / d) * (d + 0.15), m.z - (z / d) * (d + 0.15))).toBeLessThan(1e-6)
      })
    }
    expect(at(0.48)).toEqual([])
    // 발치의 빛은 날이 거의 다 왔을 때 켜진다
    expect(falls(after(events, 0.06))).toEqual([])
    expect(falls(after(events, 0.12))).toHaveLength(spots.length)
  })
  it('날의 굽은 등은 화면에서 본 나가는 쪽이고, 처음부터 다 뻗은 얇은 꼴이다. 옅은 날 둘은 그 뒤를 따라오다 0.2초에는 없다', () => {
    const events = [swing(0), whole('hermes', RING)]
    for (let i = 0; i <= 18; i++) {
      const list = after(events, i / 60)
      const [lead, all] = [leads(list), sickles(list)]
      for (const m of all) {
        const [x, up] = onScreen(m.x, m.z)
        expect(Math.sin(m.turn!) * x - Math.cos(m.turn!) * up).toBeCloseTo(1, 6)
        expect(m.shape[3]).toBeGreaterThanOrEqual(0.6)
        expect(m.shape[2]).toBeLessThan(m.shape[1] * Math.sin(CURL) * 0.4)
      }
      const ghosts = all.filter((m) => m.alpha !== 1)
      if (i === 5) expect(ghosts).toHaveLength(lead.length * 2)
      if (i > 11) expect(ghosts).toEqual([])
      for (const g of ghosts) {
        expect(g.alpha!).toBeLessThanOrEqual(0.5)
        // 같은 줄 위의 제 날보다 나에게 가깝다
        const own = lead.filter((m) => Math.abs(m.x * g.z - m.z * g.x) < 1e-6 && m.x * g.x + m.z * g.z > 0)
        expect(own.length).toBeGreaterThan(0)
        expect(Math.hypot(g.x, g.z)).toBeLessThan(Math.max(...own.map((m) => Math.hypot(m.x, m.z))))
      }
    }
  })
  it('나의 몸과 겹쳐 보이는 날은 나의 뒤에 있다', () => {
    let many = 0
    for (let i = 0; i <= 18; i++)
      for (const m of sickles(after([swing(0), whole('hermes', RING)], i / 60)))
        if (Math.abs(m.x) < 0.9 && m.z * DEEP - m.y * RISE < 0.9) {
          many++
          // 짙은 테는 몸보다 0.4m 뒤에 그려지고, 몸은 앞뒤로 0.25m 두껍다
          expect(m.z * RISE + m.y * DEEP + m.near!).toBeLessThan(HERO_NEAR - 0.65)
        }
    expect(many).toBeGreaterThan(100)
  })
  it('떠 있는 놈의 것은 터진 그 장의 높이만큼 올라간다. 뒤에 그놈이 내려와도 그대로다', () => {
    for (const god of GODS) {
      // 빈 데 열둘보다 아래라, 거기 있는 것은 모두 그놈의 것이다
      const at = [-60, 80] as const
      const [low, tall] = [0, 1.1].map((up) => after([swing(0), whole(god, [at])], 0.2, { high: () => up })) as [Drawn[], Drawn[]]
      // 번개와 빛기둥은 판의 가운데가 하늘 쪽에 있고, 날은 놈에게서 0.15m 더 간 데 선다
      const foot = (m: Drawn) => m.z + (m.shape[0] === SHAPE.bolt ? SKY / 2 : m.shape[0] === SHAPE.beam ? m.shape[2] : 0) * DEEP
      const own = (list: Drawn[]) => list.filter((m) => Math.abs(foot(m) - at[1] * METER) < 0.16)
      expect(own(low).length).toBe({ thor: 9, athena: 4, hermes: 2 }[god])
      expect(own(tall).length).toBe(own(low).length)
      own(low).forEach((m, i) => expect(own(tall)[i]!.y - m.y).toBeCloseTo(1.1, 6))
      let up = 1.1
      const { list, sheets } = paper()
      const light = new GodLight({ add() {} }, land, () => up, sheets)
      light.update(still(), [swing(0), whole(god, [at])], 1 / 60)
      up = 0
      for (let i = 0; i < 12; i++) light.update(still(), [], 1 / 60)
      light.draw(still())
      expect(gap(list, tall)).toBeLessThan(1e-9)
    }
  })
  it.each([[390, 844], [768, 1024], [844, 390], [1280, 720]] as const)('%i×%i: 빈 데 열둘이 모두 화면 안에 있고, 넓은 화면의 자리는 14번의 셈 그대로다', (w, h) => {
    vi.stubGlobal('innerWidth', w)
    vi.stubGlobal('innerHeight', h)
    const { half } = viewOf(w, h)
    const spots = falls(after([whole('thor')], 0.3))
    expect(spots).toHaveLength(12)
    for (const [x, z] of spots) {
      expect(Math.abs(x)).toBeLessThanOrEqual(half.x - 0.5 + 1e-9)
      expect(Math.abs(z)).toBeLessThan(half.z)
      expect(Math.abs(x)).toBeGreaterThanOrEqual(2.6)
    }
    if (half.x > 8.7) spots.forEach(([x, z], i) => expect([x, z]).toEqual([(i % 2 ? 1 : -1) * (2.6 + ((i * 0.618) % 1) * (8.2 - 2.6)), -3.2 + ((i * 0.381) % 1) * 6]))
  })
  it.each(GODS)('%s: 놈 쉰을 한꺼번에 쳐도 버려지는 빛과 표시가 없다', (god) => {
    let [over, most] = [0, 0]
    const add = vi.spyOn(Marks.prototype, 'add').mockImplementation(function (this: Marks) {
      const me = this as unknown as { n: number; cap: number }
      if (me.n++ >= me.cap) over++
    })
    const send = vi.spyOn(Marks.prototype, 'send').mockImplementation(function (this: Marks) {
      const me = this as unknown as { n: number }
      most = Math.max(most, me.n)
      me.n = 0
    })
    // 모두 비우는 데 밖에, 쉰이 다 줄기를 받게 벌려 세운다. 바로 앞에 5초의 것이 터진 때와 겹쳐 본다
    const far = WIDE.filter(([x, y]) => !spared(x * METER, y * METER, 0)).slice(0, 50)
    expect(far).toHaveLength(50)
    const light = new GodLight({ add() {} }, land)
    const flashes = () => (light as unknown as { bag: { flashes: unknown[] } }).bag.flashes.length
    light.update(still(), told({ type: 'bookGod', god, seats: [], x: 0, y: 0 }, { ...whole(god), whole: false, r: FIST_RULE.god.r }), 1 / 60)
    const before = flashes()
    light.update(still(), [swing(0), whole(god, far)], 1 / 60)
    const each = { thor: 3, athena: 3, hermes: 2 }[god]
    expect(flashes()).toBe(before + 1 + 62 * each)
    for (let i = 0; i < 60; i++) {
      light.draw(still())
      light.update(still(), [], 1 / 60)
    }
    add.mockRestore()
    send.mockRestore()
    expect(most).toBeGreaterThan(62)
    expect(over).toBe(0)
  })
})

describe('신이 되는 순간', () => {
  const crown = (god: ShardGod | null) => ({ type: 'bookGod', god, seats: [], x: 0, y: 0 })
  const pool = (list: readonly Drawn[]) => list.filter((m) => m.shape[0] === SHAPE.glow && m.w === 2.6)
  it('금빛 고리가 5.2m까지 퍼지고, 발밑의 웅덩이는 0.34초부터 1.04초까지 밝아져 1.6초부터 1.9초까지 걷힌다. 세 신이 같다', () => {
    const bright = (t: number) => pool(after([crown('thor')], t, { fps: 100 }))[0]?.alpha ?? 0
    expect([0.3, 1.92].map((t) => bright(t))).toEqual([0, 0])
    expect(bright(0.69)).toBeCloseTo(0.225, 2)
    for (const t of [1.05, 1.3, 1.59]) expect(bright(t)).toBeCloseTo(0.45, 2)
    expect(bright(1.75)).toBeCloseTo(0.225, 2)
    const ring = after([crown('thor')], 0.4).filter((m) => m.shape[0] === SHAPE.ring)
    expect(ring).toHaveLength(1)
    expect(ring[0]!.shape[1]).toBeCloseTo(5.2, 6)
    for (const t of [0.1, 0.5, 1.2]) for (const god of ['athena', 'hermes'] as const) expect(gap(after([crown(god)], t), after([crown('thor')], t))).toBe(0)
    for (const m of after([crown('athena')], 0.6)) expect(m.hue).toEqual(GOLD)
  })
  it('신이 되지 못한 책은 고리 하나뿐이다', () => {
    for (let t = 0; t < 2; t += 0.1) {
      const list = after([crown(null)], t)
      expect(list.every((m) => m.shape[0] === SHAPE.ring)).toBe(true)
      expect(list.length).toBe(t < 0.88 ? 1 : 0)
    }
  })
  it('걸어가도 그 자리에 있다', () => {
    const { list, sheets } = paper()
    const light = new GodLight({ add() {} }, land, undefined, sheets)
    light.update(still(), [crown('thor')], 1 / 60)
    for (let i = 1; i <= 66; i++) light.update(still(i, i / 2), [], 1 / 60)
    light.draw(still(66, 33))
    expect(pool(list)).toHaveLength(1)
    expect([pool(list)[0]!.x, pool(list)[0]!.z]).toEqual([0, 0])
  })
})

describe('5초마다의 신의 힘', () => {
  const power = (god: ShardGod, x = 0, y = 0): God => ({ type: 'fistGod', punch: 1, god, x, y, r: FIST_RULE.god.r, whole: false, hits: [] })
  /** 표시가 가운데에서 가장 멀리 닿는 데 (미터). 고리는 그 반지름까지고, 문양과 바람은 판에 그려진 만큼만이다 */
  const reach = (m: Drawn, x: number, z: number) => {
    const d = Math.hypot(m.x - x, m.z - z)
    const [shape, a] = m.shape
    if (shape === SHAPE.ring || shape === SHAPE.shock || shape === SHAPE.scar) return d + a
    if (shape === SHAPE.emblem) return m.w === m.h ? d + m.w * 0.87 : Math.max(d, m.h * 0.74 * 1.09)
    return Math.hypot(Math.abs(Math.cos(m.turn ?? 0)) * m.w, Math.abs(Math.sin(m.turn ?? 0)) * m.w) + d
  }
  it('가운데와 반지름은 셋이 같다: 사건의 자리에서 규칙의 64까지고, 바람은 그 바깥으로 안 나간다', () => {
    for (const god of GODS)
      for (const [x, y] of [[0, 0], [33, 0], [-20, 26]] as const) {
        let far = 0
        for (let t = 0; t < 1.5; t += 1 / 30) for (const m of seen(after([swing(0.7), power(god, x, y)], t))) far = Math.max(far, reach(m, x * METER, y * METER))
        expect(far, god).toBeLessThanOrEqual(FIST_RULE.god.r * METER + 1e-6)
        expect(far, god).toBeGreaterThan(FIST_RULE.god.r * METER - 1e-3)
        // 가운데는 33까지 당겨 오니 나에게서 5m 밖으로 안 나간다
        expect(Math.hypot(x, y) * METER + far).toBeLessThanOrEqual(FIST_RULE.edge * METER + 1e-6)
      }
  })
  it('정해진 세 편에서도 가운데는 사건의 자리고, 그때의 나에게서 5m 밖에는 안 닿는다', () => {
    const cast = PUNCHES.flatMap((clip) => clip.steps.flatMap((s) => s.events.flatMap((e) => (e.type === 'fistGod' ? [{ e, home: clipAt(clip, s.t).hero }] : []))))
    expect(cast.map(({ e }) => e.god)).toEqual(['thor', 'athena', 'hermes'])
    for (const { e, home } of cast) {
      const [x, z, far] = [e.x * METER, e.y * METER, Math.hypot(e.x - home[0], e.y - home[1]) * METER]
      let most = 0
      for (let t = 0; t < 1.5; t += 1 / 30)
        for (const m of seen(after(told(swing(0), e), t, { at: home }))) {
          if (m.shape[0] === SHAPE.ring || m.shape[0] === SHAPE.shock) expect([m.x, m.z], e.god).toEqual([x, z])
          most = Math.max(most, far + reach(m, x, z))
        }
      expect(most, e.god).toBeLessThanOrEqual(FIST_RULE.edge * METER + 0.01)
      expect(most, e.god).toBeGreaterThan(far + FIST_RULE.god.r * METER - 1e-3)
    }
  })
  it('바람은 나간 쪽에서 돌기 시작해 한 바퀴를 채운다: 마주 본 문양 둘이 돌고, 안쪽의 작은 둘이 더 빨리 돈다', () => {
    const at = (t: number) => after([swing(0.7), power('hermes')], t)
    const [first, next] = [at(0), at(0.1)]
    expect(first).toHaveLength(4)
    const turned = first.map((m, i) => next[i]!.turn! - m.turn!)
    expect(first[0]!.turn).toBeCloseTo(0.7 - 0.5, 6)
    // 번진 빛이 판의 끝에서 반듯하게 잘리지 않게 부른다
    expect(new Set(first.map((m) => m.shape[1]))).toEqual(new Set([SIGNS.indexOf('wind') + FADED]))
    for (const i of [0, 2]) expect(first[i + 1]!.turn! - first[i]!.turn!).toBeCloseTo(Math.PI, 6)
    expect(first.map((m) => m.w / first[0]!.w).map((v) => +v.toFixed(2))).toEqual([1, 1, 0.62, 0.62])
    expect(turned[0]!).toBeGreaterThan(0.5)
    expect(turned[2]!).toBeGreaterThan(turned[0]! * 1.4)
    expect(at(0.62)).toEqual([])
  })
  it('꼴은 셋이 저마다다: 토르는 고리와 갈라진 땅과 번개, 아테나는 고리와 올빼미, 헤르메스는 바람뿐이다', () => {
    const shapes = (god: ShardGod) => [...new Set(after([power(god)], 0.2).map((m) => m.shape[0]))].sort((a, b) => a - b)
    const sorted = (...s: number[]) => s.sort((a, b) => a - b)
    expect(shapes('thor')).toEqual(sorted(SHAPE.shock, SHAPE.ring, SHAPE.scar, SHAPE.bolt))
    expect(shapes('athena')).toEqual(sorted(SHAPE.shock, SHAPE.ring, SHAPE.emblem))
    expect(shapes('hermes')).toEqual([SHAPE.emblem])
    for (const god of GODS) for (const m of after([power(god)], 0.2)) expect(m.hue).toEqual(GOD_LIGHT[god])
    // 올빼미는 땅에만 찍힌다: 그 위에 선 놈의 몸과 뒤섞이지 않는다
    const owl = after([power('athena')], 0.2).filter((m) => m.shape[0] === SHAPE.emblem)
    expect(owl).toHaveLength(1)
    expect(owl[0]!.near).toBeLessThan(0.5)
  })
})

describe('치우기와 미리 켜기', () => {
  const EVENTS = (god: ShardGod) => [swing(0.4), { type: 'bookGod', god, seats: [], x: 0, y: 0 }, { ...whole(god), whole: false, r: FIST_RULE.god.r }, whole(god, [[60, 10], [-70, 20], [-50, -40]])]
  it('치우면 다음 장에 아무것도 없고, 다시 틀면 같은 그림이 나온다', () => {
    const { list, sheets } = paper()
    const light = new GodLight({ add() {} }, land, undefined, sheets)
    const play = () => {
      light.update(still(), EVENTS('thor'), 1 / 60)
      for (let i = 0; i < 9; i++) light.update(still(), [], 1 / 60)
      list.length = 0
      light.draw(still())
      return [...list]
    }
    const first = play()
    expect(first.length).toBeGreaterThan(60)
    light.clear()
    list.length = 0
    light.draw(still())
    expect(list).toEqual([])
    expect(gap(play(), first)).toBe(0)
  })
  it('1초에 30장 · 60장 · 120장으로 틀어도 같은 때의 그림은 같다', () => {
    for (const god of GODS)
      for (let i = 0; i <= 54; i += 3) {
        const [a, b, c] = [30, 60, 120].map((fps) => after(EVENTS(god), i / 30, { fps }))
        expect(gap(a!, b!), `${god} ${i}`).toBeLessThan(1e-6)
        expect(gap(c!, b!), `${god} ${i}`).toBeLessThan(1e-6)
      }
  })
  it('미리 켜 보는 장에 싸움 중에 쓰는 모양이 모두 있고, 끄면 비어 있다', () => {
    const used = new Set<number>()
    for (const god of GODS) for (let t = 0; t < 1.8; t += 1 / 15) for (const m of after(EVENTS(god), t)) used.add(m.shape[0])
    const { list, sheets } = paper()
    const light = new GodLight({ add() {} }, land, undefined, sheets)
    light.rehearse(true)
    light.draw(still())
    const lit = new Set(list.map((m) => m.shape[0]))
    expect([...used].filter((s) => !lit.has(s))).toEqual([])
    light.rehearse(false)
    list.length = 0
    light.draw(still())
    expect(list).toEqual([])
  })
})

describe('주먹의 빛이 품는다', () => {
  it('넘긴 넷만으로 온 화면의 것이 그려지고 치워진다. 떠 있는 높이는 나중에 끼운 것을 읽는다', () => {
    const { list, sheets } = paper()
    const fists = new FistLight({ add() {} }, land, { ...sheets, half: sheets.ground } as FistSheets)
    fists.high = () => 1.1
    const at = [-60, 0] as const
    const show = () => {
      fists.update(still(), [swing(0), whole('thor', [at])], 1 / 60)
      for (let i = 0; i < 12; i++) fists.update(still(), [], 1 / 60)
      list.length = 0
      fists.draw(still())
      return [...list]
    }
    const lit = show()
    expect(falls(lit)).toHaveLength(13)
    expect(lit.find((m) => m.shape[0] === SHAPE.glow && m.w === 1 && Math.abs(m.x - at[0] * METER) < 1e-9)!.y).toBeCloseTo(0.05 + 1.1, 6)
    fists.clear()
    list.length = 0
    fists.draw(still())
    expect(list).toEqual([])
    fists.rehearse(true)
    fists.draw(still())
    expect(new Set(list.map((m) => m.shape[0]))).toContain(SHAPE.scar)
  })
  it('끝의 편을 처음부터 틀면 온 화면은 신이 된 뒤 첫 주먹에 한 번뿐이고, 신이 안 된 책에는 없다', () => {
    for (const god of [...GODS, null]) {
      const clip = god ? crowned(god) : GROWS.find((c) => c.name === '신이 안 된 책')!
      const { list, sheets } = paper()
      const fists = new FistLight({ add() {} }, land, { ...sheets, half: sheets.ground } as FistSheets)
      const times: number[] = []
      for (let i = 0; i <= clip.long * 60; i++) {
        const told = clip.steps.filter((s) => s.t > (i - 1) / 60 + 1e-9 && s.t <= i / 60 + 1e-9).flatMap((s) => s.events)
        fists.update(still(50), told, 1 / 60)
        list.length = 0
        fists.draw(still(50))
        if (falls(list).length || sickles(list).length) times.push(i / 60)
      }
      const at = clip.steps.find((s) => s.events.some((e) => e.type === 'fistGod'))?.t
      if (!god) expect([at, times]).toEqual([undefined, []])
      else {
        expect(times[0]! - at!).toBeLessThan(0.05)
        expect(at! - cueAt(clip, 'bookGod')).toBeCloseTo(FIST_GUESS.calm + FIST_GUESS.first, 6)
        expect(times.at(-1)! - times[0]!).toBeLessThan(0.7)
      }
    }
  })
})
const cueAt = (clip: Clip, type: GrowCue['type']) => clip.steps.find((s) => s.events.some((e) => e.type === type))!.t
