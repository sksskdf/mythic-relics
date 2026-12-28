import { afterEach, describe, expect, it, vi } from 'vitest'

import { FIST_GUESS, FIST_RULE } from '../src/data/fist'
import { clipAt, PUNCHES, type Clip } from '../src/dev/fist-clips'
import { GROWS } from '../src/dev/grow-clips'
import type { GrowCue } from '../src/game/fist-cue'
import { godOf, type ShardGod } from '../src/game/shards'
import { FistLight, type FistSheets } from '../src/look3d/fist-light'
import { GodLight } from '../src/look3d/god-light'
import type { Ground, Sheets } from '../src/look3d/gods'
import { Grow } from '../src/look3d/grow'
import { METER, viewOf, type Land } from '../src/look3d/land'
import { DEEP, GOLD, Marks, SHAPE, SKY, type Mark } from '../src/look3d/marks'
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
/** 내린 것 하나마다 땅에 하나씩 비치는 빛의 자리 (미터) */
const falls = (list: readonly Drawn[]) => list.filter((m) => m.on === 'ground' && m.shape[0] === SHAPE.glow && m.w === 1).map((m) => [m.x, m.z] as const)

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
  it('토르의 것은 확정한 14번 그림을 그린 코드가 그리는 것과 똑같다', () => {
    const e = cue(CROWNED, 'fistGod')
    const hits = e.hits.map((h) => ({ ...h, x: h.x - e.x, y: h.y - e.y }))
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

  it.each(GODS)('%s: 놈에게 내리는 것은 뻗은 쪽의 부채와 나의 앞뒤에 하나도 없고, 나머지 놈에게는 하나씩 내린다', (god) => {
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
  it('부채는 바로 앞 주먹이 뻗은 쪽이다: 그 앞의 주먹이나 가운데에서 본 쪽이 아니다', () => {
    const east = [[60, 0], [62, 12]] as const
    // 서쪽을 친 다음 주먹이 동쪽으로 나갔다
    expect(falls(after([swing(Math.PI), swing(0), whole('thor', east)], 0.3))).toHaveLength(12)
    expect(falls(after([swing(0), swing(Math.PI), whole('thor', east)], 0.3))).toHaveLength(14)
  })
  it.each(GODS)('%s: 맞은 놈이 없어도 고리와 빈 데 열둘은 내리고, 신이 되는 순간의 사건이 앞에 없어도 그렇다', (god) => {
    const list = after([whole(god)], 0.3)
    expect(falls(list)).toHaveLength(12)
    const ring = list.filter((m) => m.shape[0] === SHAPE.ring && m.shape[1] > 5)
    expect(ring).toHaveLength(1)
    expect(ring[0]!.shape[1]).toBeCloseTo(5.4, 6)
    expect(ring[0]!.hue).toEqual(GOD_LIGHT[god])
  })
  it('빛깔은 그 신의 것 하나뿐이다', () => {
    for (const god of GODS) expect(new Set(after([swing(0), whole(god, RING)], 0.12).map((m) => String(m.hue)))).toEqual(new Set([String(GOD_LIGHT[god])]))
  })
  it('떠 있는 놈의 것은 터진 그 장의 높이만큼 올라간다. 뒤에 그놈이 내려와도 그대로다', () => {
    for (const god of GODS) {
      // 빈 데 열둘보다 아래라, 거기 있는 것은 모두 그놈의 것이다
      const at = [-60, 80] as const
      const [low, tall] = [0, 1.1].map((up) => after([swing(0), whole(god, [at])], 0.16, { high: () => up })) as [Drawn[], Drawn[]]
      const own = (list: Drawn[]) => list.filter((m) => Math.abs(m.z - at[1] * METER) < 1e-6 || (m.shape[0] === SHAPE.bolt && Math.abs(m.z - at[1] * METER + (SKY / 2) * DEEP) < 1e-6))
      expect(own(low).length).toBe({ thor: 9, athena: 3, hermes: 2 }[god])
      expect(own(tall).length).toBe(own(low).length)
      own(low).forEach((m, i) => expect(own(tall)[i]!.y - m.y).toBeCloseTo(1.1, 6))
      let up = 1.1
      const { list, sheets } = paper()
      const light = new GodLight({ add() {} }, land, () => up, sheets)
      light.update(still(), [swing(0), whole(god, [at])], 1 / 60)
      up = 0
      for (let i = 0; i < 10; i++) light.update(still(), [], 1 / 60)
      light.draw(still())
      expect(gap(list, tall)).toBeLessThan(1e-9)
    }
  })
  it.each([[390, 844], [768, 1024], [844, 390], [1280, 720]] as const)('%i×%i: 빈 데 열둘이 모두 화면 안에 내리고, 넓은 화면의 자리는 14번의 셈 그대로다', (w, h) => {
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
  it.each(GODS)('%s: 놈 쉰에게 한꺼번에 내려도 버려지는 빛과 표시가 없다', (god) => {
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
    // 모두 비우는 데 밖에 세운다. 바로 앞에 5초의 것이 터진 때와 겹쳐 본다
    const far = Array.from({ length: 50 }, (_, i) => [Math.cos(i * 0.4) * 110, Math.sin(i * 0.4) * 110] as const).map(([x, y]) => [Math.abs(x) < 32 ? 40 : x, y] as const)
    const light = new GodLight({ add() {} }, land)
    const flashes = () => (light as unknown as { bag: { flashes: unknown[] } }).bag.flashes.length
    light.update(still(), told({ type: 'bookGod', god, seats: [], x: 0, y: 0 }, { ...whole(god), whole: false, r: FIST_RULE.god.r }), 1 / 60)
    const before = flashes()
    light.update(still(), [swing(0), whole(god, far)], 1 / 60)
    const each = { thor: 3, athena: 2, hermes: 2 }[god]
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
  it('금빛 고리가 5.2m까지 퍼지고, 발밑의 웅덩이는 0.34초부터 1.04초까지 밝아져 1.4초부터 1.7초까지 걷힌다. 세 신이 같다', () => {
    const bright = (t: number) => pool(after([crown('thor')], t, { fps: 100 }))[0]?.alpha ?? 0
    expect([0.3, 1.72].map((t) => bright(t))).toEqual([0, 0])
    expect(bright(0.69)).toBeCloseTo(0.225, 2)
    for (const t of [1.05, 1.2, 1.39]) expect(bright(t)).toBeCloseTo(0.45, 2)
    expect(bright(1.55)).toBeCloseTo(0.225, 2)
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
  it('꼴은 셋이 저마다다: 토르는 고리와 갈라진 땅과 번개, 아테나는 고리와 올빼미, 헤르메스는 바람뿐이다', () => {
    const shapes = (god: ShardGod) => [...new Set(after([power(god)], 0.2).map((m) => m.shape[0]))].sort((a, b) => a - b)
    const sorted = (...s: number[]) => s.sort((a, b) => a - b)
    expect(shapes('thor')).toEqual(sorted(SHAPE.shock, SHAPE.ring, SHAPE.scar, SHAPE.bolt))
    expect(shapes('athena')).toEqual(sorted(SHAPE.shock, SHAPE.ring, SHAPE.emblem))
    expect(shapes('hermes')).toEqual([SHAPE.emblem])
    for (const god of GODS) for (const m of after([power(god)], 0.2)) expect(m.hue).toEqual(GOD_LIGHT[god])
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
        if (falls(list).length) times.push(i / 60)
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
