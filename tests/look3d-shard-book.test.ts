// 들여온 css 는 시험에서 빈 글이 된다: 파일에서 읽는다. 이 저장소는 node 의 타입을 들이지 않는다
// @ts-expect-error
import { readFileSync } from 'node:fs'

import { beforeAll, describe, expect, it, vi } from 'vitest'

import { FIST_GUESS } from '../src/data/fist'
import { clipAt, PUNCHES, type Clip } from '../src/dev/fist-clips'
import { BOOKS, GROWS } from '../src/dev/grow-clips'
import type { GrowView } from '../src/game/fist-cue'
import { mateOf, seatsOf, type ShardId } from '../src/game/shards'
import { TINT } from '../src/look3d/grow-art'
import { BOOK, drawShard, glowing, middle, seatAt, SLOT, SMALL, type Page } from '../src/look3d/grow-book'
import { GODS, LastPages, pageAt, PAGES } from '../src/look3d/last-pages'
import { BEAD, calls, edge, lastSeat, ShardBook, sidesOf, winks } from '../src/look3d/shard-book'
import { beat, flat, ShardGround } from '../src/look3d/shard-ground'
import type { Framing } from '../src/look3d/shard-light'

/** 여섯 칸 책과 끝의 세 쪽 (#379). 캔버스는 부른 그리기를 적기만 하는 가짜다 */

// ===== 가짜 화면 =====
const short = (v: unknown): string => (typeof v === 'number' ? String(Math.round(v * 1e4) / 1e4) : typeof v === 'string' ? v : Array.isArray(v) ? `[${v.map(short)}]` : typeof v)
interface Fake {
  tag: string
  log: string[]
  width: number
  height: number
  className: string
  style: Record<string, string>
  kids: Fake[]
  getContext(): CanvasRenderingContext2D
}
/** 화면에서 그 요소가 있는 네모 */
let rect = { left: 18, bottom: 636, width: 204 }
function fake(tag: string): Fake {
  const log: string[] = []
  const state: Record<string, unknown> = {}
  const pen = new Proxy(state, {
    get: (o, k) => (typeof k !== 'string' ? undefined : k in o ? o[k] : (...a: unknown[]) => (log.push(`${k}(${a.map(short)})`), { addColorStop: (...s: unknown[]) => log.push(`stop(${s.map(short)})`) })),
    set: (o, k, v) => ((o[k as string] = v), log.push(`${String(k)}=${short(v)}`), true),
  })
  const e = {
    tag, log, width: 0, height: 0, className: '', style: {} as Record<string, string>, kids: [] as Fake[],
    getContext: () => pen as unknown as CanvasRenderingContext2D,
    append: (...k: Fake[]) => void e.kids.push(...k),
    appendChild: (k: Fake) => (e.kids.push(k), k),
    before: () => {},
    setAttribute: () => {},
    getBoundingClientRect: () => rect,
  }
  return e
}
beforeAll(() => {
  Object.assign(globalThis, { document: { createElement: fake, querySelector: () => ({ after: () => {} }) }, innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1 })
})

/** #379 앞의 grow-book.ts 가 부른 그리기의 도장 */
const FILM: readonly string[] = ['7efc7cc 72', 'caf70dae 87', 'ab0edd4b 919', '7b3c04a9 1385', '1e8b97d1 2190', '69bb5575 1913', 'bd588aee 2084', '3ea4aa88 1981', '990ffe54 2072', 'eec92c6c 2072', 'baab624d 9103']

const METER = 0.052
const eye: Framing = { at: (x, y) => ({ x: x * METER, z: y * METER }), cx: 0, cz: -0.9, half: { x: 12.48, z: 12.24 } }
const named = (name: string): Clip => [...GROWS, ...PUNCHES].find((c) => c.name === name)!
const EMPTY: GrowView = { phase: 'away', t: 0, spots: [], seats: [], mate: null, rim: 0, level: 1, god: null, big: null }
const standing = (held: readonly ShardId[]): GrowView => ({ ...EMPTY, seats: seatsOf(held), mate: held[0] ? (held[0] === 'nike' ? 'aegis' : mateOf(held[0])) : null })

function setup() {
  const at = fake('div') as unknown as Element
  const book = new ShardBook(at)
  book.show(1)
  const inside = book as unknown as { base: Fake; wink: Fake; still: Fake; flash: Fake; spark: Fake; hot: Fake; fly: Fake; pages: Fake; motes: Fake[]; tails: Fake[]; lights: unknown[] }
  const step = (view: GrowView, events: readonly { type: string }[] = [], dt = 1 / 60) => {
    book.update(events, view, dt)
    book.draw(eye)
  }
  return { book, inside, step }
}
/** 편을 1초에 60장으로 until 까지 튼다. 그 장에 새로 적힌 그리기를 watch 에 준다 */
function play(c: Clip, until: number, watch: (t: number, s: ReturnType<typeof setup>) => void = () => {}) {
  const s = setup()
  for (let i = 0; i <= Math.round(until * 60); i++) {
    const t = i / 60
    const events = c.steps.filter((e) => e.t > t - 1 / 60 + 1e-6 && e.t <= t + 1e-6).flatMap((e) => e.events)
    s.step(clipAt(c, t + 1e-9).view ?? standing(c.held), events)
    watch(t, s)
  }
  return s
}
const css = (e: Fake, name: string) => +(e.style.cssText?.match(new RegExp(`${name}:([\\d.]+)`))?.[1] ?? 0)
/** 판이나 빛이 놓인 화면의 자리 */
const spotOf = (e: Fake) => {
  const [x, y] = e.style.cssText!.match(/translate\((-?[\d.]+)px,(-?[\d.]+)px\)/)!.slice(1).map(Number)
  return { x: x! + rect.left, y: y! + rect.bottom - BOOK.h }
}
const scale = (s: ReturnType<typeof setup>) => +(s.inside.pages.style.cssText!.match(/scale\(([\d.]+)\)/)![1]!)

// ===== 무엇이 어디에 그려졌나 =====
const IDS = ['mjolnir', 'megingjord', 'aegis', 'nike', 'hermes'] as const
/**
 * 적힌 그리기에서 앉은 것을 읽는다. 문양은 유물의 바탕 빛깔(fill, 달아오르면 hot)로 채우므로 빛깔이 유물이고,
 * 토막은 자르는 꼴(clip)이, 작은 온 문양은 획의 한가운데가 자리다
 */
function read(log: readonly string[]) {
  const found: { id: ShardId; big: boolean; lit: boolean; x: number; y: number; all: number[][] }[] = []
  let [path, clips, stack, fill]: [number[][], number[][][], number[], string] = [[], [], [], '']
  const mid = (p: readonly number[][]) => [0, 1].map((n) => (Math.min(...p.map((q) => q[n]!)) + Math.max(...p.map((q) => q[n]!))) / 2) as [number, number]
  // 샌들은 두 짝이라 획이 떨어져 있다: 합친 크기가 작은 문양 하나를 넘지 않으면 한 그림이다
  const wide = (p: readonly number[][]) => Math.max(...[0, 1].map((n) => Math.max(...p.map((q) => q[n]!)) - Math.min(...p.map((q) => q[n]!))))
  let shift = { x: 0, y: 0, k: 1 }
  const shifts: (typeof shift)[] = []
  for (const line of log) {
    const [, call, list] = line.match(/^(\w+)\((.*)\)$/) ?? []
    const n = (list ?? '').split(',').map(Number)
    if (call === 'save') (stack.push(clips.length), shifts.push(shift))
    else if (call === 'restore') ((clips.length = stack.pop() ?? 0), (shift = shifts.pop() ?? shift))
    else if (call === 'beginPath') path = []
    else if (call === 'translate') shift = { x: shift.x + n[0]! * shift.k, y: shift.y + n[1]! * shift.k, k: shift.k }
    else if (call === 'scale') shift = { ...shift, k: shift.k * n[0]! }
    else if (call === 'moveTo' || call === 'lineTo') path.push([shift.x + n[0]! * shift.k, shift.y + n[1]! * shift.k])
    else if (call === 'ellipse') path.push([shift.x + (n[0]! - n[2]!) * shift.k, shift.y + n[1]! * shift.k], [shift.x + (n[0]! + n[2]!) * shift.k, shift.y + n[1]! * shift.k])
    else if (call === 'clip') clips.push(path)
    else if (line.startsWith('fillStyle=')) fill = line.slice(10)
    else if (call === 'fill') {
      const id = IDS.find((i) => TINT[i].fill === fill || TINT[i].hot === fill)
      if (!id || !path.length) continue
      // 토막을 자르는 꼴은 쪽의 문양보다 넓다. 획끼리 가리는 것(문양 안의 clip)과 그것으로 갈린다
      const cut = clips.find((c) => Math.max(...c.map((p) => p[0]!)) - Math.min(...c.map((p) => p[0]!)) > 100 || Math.max(...c.map((p) => p[1]!)) - Math.min(...c.map((p) => p[1]!)) > 100)
      const [x, y] = mid(cut ?? path)
      const lit = TINT[id].hot === fill
      const old = found.find((o) => o.id === id && o.big === !!cut && o.lit === lit && (cut ? o.x === x && o.y === y : wide([...o.all, ...path]) < SMALL * 2.3))
      if (!old) found.push({ id, big: !!cut, lit, x, y, all: [...path] })
      else if (!cut) (old.all.push(...path), ([old.x, old.y] = mid(old.all)))
    }
  }
  return found
}

/** 줄들의 짧은 도장 */
const seal = (log: readonly string[]) => {
  let n = 5381
  for (const c of log.join('\n')) n = (n * 33 + c.charCodeAt(0)) % 4294967296
  return `${n.toString(16)} ${log.length}`
}

describe('책의 그림 (grow-book.ts)', () => {
  it('이야기 영상이 부르는 꼴의 그리기가 #379 앞과 똑같다. 파인 자국을 굽는 것까지다', async () => {
    const T = { left: 'mjolnir', right: 'megingjord' } as const
    const pages: Page[] = [
      { got: 0 }, { got: 0, light: 0.6 }, { ...T, got: 1, fresh: 1 }, { ...T, got: 2, light: 0.3 }, { ...T, got: 2, light: 1, wink: [0.7, 0.7] }, { ...T, got: 3, call: 0.8 }, { ...T, got: 5, wink: [0, 0.5] },
      { ...T, got: 5, fresh: 0.4 }, { ...T, got: 6, whole: 0.8, fresh: 0.5 }, { ...T, got: 6, whole: 1 }, { left: 'aegis', got: 3, others: [{ id: 'sleipnir', got: 2 }, { id: 'hermes', got: 1 }] },
    ]
    const seals: string[] = []
    for (const page of pages) {
      vi.resetModules()
      const made: Fake[] = []
      Object.assign(document, { createElement: (tag: string) => (made.push(fake(tag)), made.at(-1)) })
      const book = await import('../src/look3d/grow-book')
      const c = fake('canvas')
      book.drawBook(c.getContext(), page)
      seals.push(seal([c, ...made].flatMap((m) => m.log)))
    }
    Object.assign(document, { createElement: fake })
    expect(seals).toEqual(FILM)
  })
  it('니케의 금은 깃을 따라 내려간다: 가로로 자르면 첫 토막이 발톱으로 보인다', () => {
    for (const i of [0, 1]) {
      const c = fake('canvas')
      drawShard(c.getContext(), 'nike', i, 0, 0, 1)
      const cut = c.log.slice(0, c.log.findIndex((l) => l.startsWith('clip'))).flatMap((l) => (/^(moveTo|lineTo)/.test(l) ? [l.match(/-?[\d.]+/g)!.map(Number)] : []))
      const feather = cut.filter(([x, y]) => x! > 0.25 && x! < 1.1 && y! > -1.5 && y! < 1.5).filter(([, y]) => (i ? y! > 0.4 : y! < 0)).sort((a, b) => a[0]! - b[0]!)
      expect(feather.length).toBeGreaterThan(2)
      for (const [k, p] of feather.slice(1).entries()) expect(p[1]!).toBeGreaterThanOrEqual(feather[k]![1]!)
    }
  })
  it('작은 문양은 휴대폰의 책에서 반지름 13픽셀이고, 어느 쪽에서도 서로 안 겹치고 책장을 안 벗어난다', () => {
    expect((SMALL * 164) / BOOK.w).toBeGreaterThanOrEqual(12.8)
    for (const of of IDS)
      for (const seats of [[0, 1, 2], [3, 4, 5]]) {
        const at = seats.map((n) => seatAt(of, n, true))
        for (const [i, a] of at.entries()) {
          expect(a[0]).toBeGreaterThan(9 + SMALL * 0.95)
          expect(a[0]).toBeLessThan(BOOK.w - 9 - SMALL * 0.95)
          expect(a[1]).toBeGreaterThan(8 + SMALL)
          expect(a[1]).toBeLessThan(BOOK.h - 14 - SMALL)
          for (const b of at.slice(i + 1)) expect(Math.hypot(a[0] - b[0], a[1] - b[1]), `${of} ${i}`).toBeGreaterThan(SMALL * 2)
        }
      }
  })
  it('약속의 책 열한 벌에서 칸마다 그려진 유물과 토막이 그 자리의 것이다', () => {
    for (const { held, seats, mate, god, why } of BOOKS) {
      const view: GrowView = { ...EMPTY, seats: seatsOf(held), mate: god ? held[seats.indexOf(3)]! : mate, god }
      const s = setup()
      s.step(view)
      const got = read(s.inside.still.log)
      const { left, right } = sidesOf(view)
      expect(got.length, why).toBe(held.length)
      for (const [i, id] of held.entries()) {
        const seat = seats[i]!
        const big = id === (seat < 3 ? left : right)
        // 큰 토막은 자르는 꼴의 한가운데로, 작은 것은 제 자리로 찾는다
        const near = got.filter((o) => o.id === id && o.big === big && (o.x < BOOK.w / 2) === seat < 3)
        if (big) {
          const order = near.map((o) => (id === 'megingjord' ? o.x : o.y)).sort((a, b) => a - b)
          const mine = held.map((h, k) => [h, seats[k]!] as const).filter(([h, n]) => h === id && n < 3 === seat < 3).map(([, n]) => n % 3).sort()
          expect(near.length, `${why} ${id}`).toBe(mine.length)
          expect(order.length).toBe(new Set(order).size)
          expect(new Set(near.map((o) => part(id, o))), `${why} ${id}`).toEqual(new Set(mine))
        } else {
          const [x, y] = seatAt(seat < 3 ? left : right, seat, true)
          expect(near.some((o) => Math.hypot(o.x - x, o.y - y) < SMALL * 0.6), `${why} ${id} ${seat}`).toBe(true)
        }
      }
    }
  })
})
/** 그 유물의 몇째 토막인가: 자르는 꼴의 한가운데가 가장 가까운 것 */
const cuts = new Map<ShardId, [number, number][]>()
function part(id: ShardId, o: { x: number; y: number }) {
  if (!cuts.has(id)) {
    const at = [0, 1, 2].map((i) => {
      const c = fake('canvas')
      drawShard(c.getContext(), id, i, BOOK.w / 2 - SLOT.x, SLOT.y, SLOT.size)
      const [one] = read(c.log)
      return [one!.x, one!.y] as [number, number]
    })
    cuts.set(id, at)
  }
  const x = o.x > BOOK.w / 2 ? o.x - SLOT.x * 2 : o.x
  const far = cuts.get(id)!.map(([a, b]) => Math.hypot(a - x, b - o.y))
  return far.indexOf(Math.min(...far))
}

describe('유물이 터질 때', () => {
  const lit = (s: ReturnType<typeof setup>) => [...new Set(read(s.inside.base.log.slice(s.inside.base.log.lastIndexOf('clearRect(0,0,' + s.inside.base.width + ',' + s.inside.base.height + ')'))).filter((o) => o.lit).map((o) => o.id))]
  it('「묠아신」에서 사건을 받은 그 장에 켜지고, 셋이 0.12초 사이로 이어 켜져 0.2초 뒤에 꺼진다', () => {
    const on = new Map<string, number[]>()
    play(named('묠아신'), 0.7, (t, s) => lit(s).forEach((id) => on.set(id, [...(on.get(id) ?? []), t])))
    expect([...on.keys()]).toEqual(['mjolnir', 'aegis', 'hermes'])
    for (const [i, id] of ['mjolnir', 'aegis', 'hermes'].entries()) {
      const at = on.get(id)!
      const due = 0.08 + i * 0.12
      expect(at[0]!).toBeGreaterThanOrEqual(due - 1e-6)
      expect(at[0]!).toBeLessThan(due + 1 / 60)
      expect(at.at(-1)! - at[0]!).toBeGreaterThan(0.2 - 2.5 / 60)
      expect(at.at(-1)! - at[0]!).toBeLessThan(0.2)
    }
  })
  it('그 유물의 그림이 모두 켜진다. 메긴교르드와 니케는 주먹이 나갈 때 켜지고, 책에 없으면 안 켜진다', () => {
    const s = setup()
    const view = standing(['mjolnir', 'megingjord', 'mjolnir', 'nike'])
    s.step(view)
    s.step(view, [{ type: 'swing' }])
    expect(lit(s).sort()).toEqual(['megingjord', 'nike'])
    const t = setup()
    t.step(standing(['mjolnir', 'mjolnir']))
    t.step(standing(['mjolnir', 'mjolnir']), [{ type: 'swing' }, { type: 'fistBurst', relic: 'mjolnir', ghost: false } as never])
    const hot = read(t.inside.base.log).filter((o) => o.lit)
    expect(hot.map((o) => [o.id, o.big])).toEqual([['mjolnir', true], ['mjolnir', true]])
  })
  it('메긴교르드도 니케도 없는 책은 주먹이 나가도 다시 칠하지 않는다', () => {
    const s = setup()
    const view = standing(['mjolnir', 'aegis'])
    s.step(view)
    const was = s.book.painted
    s.step(view, [{ type: 'swing' }])
    expect(s.book.painted).toBe(was)
  })
  it('미리 나가는 주먹(ghost)은 책을 밝히지 않는다', () => {
    const s = setup()
    const view = standing(['mjolnir'])
    s.step(view)
    const was = s.book.painted
    s.step(view, [{ type: 'fistBurst', relic: 'mjolnir', ghost: true } as never])
    expect(s.book.painted).toBe(was)
    const taken = 2.25
    play(named('첫 셋, 묠니르'), taken - 0.05, (_, p) => expect(lit(p)).toEqual([]))
  })
})

describe('꽂힌다', () => {
  const clip = named('첫 셋, 묠니르')
  const [taken, set] = [2.25, 2.25 + FIST_GUESS.fly]
  const fly = (s: ReturnType<typeof setup>) => s.inside.fly.style.cssText!.match(/opacity:([\d.]+)(?:;transform:translate\((-?[\d.]+)px,(-?[\d.]+)px\) scale\(([\d.]+)\))?/)!.slice(1).map(Number)
  it('땅의 그 자리에서 0.61초 동안 날아와 왼쪽 첫 칸에 꽂히고, 그 장에 테두리가 빈다. 오른쪽에 짝의 자국이 비친다', () => {
    const path: [number, number, number][] = []
    let [emptied, filled] = [0, 0]
    const s = play(clip, set + 0.05, (t, s) => {
      const [on, x, y] = fly(s)
      if (on) path.push([t, x!, y!])
      const rim = s.inside.base.log.lastIndexOf('strokeStyle=#ffd95e') > s.inside.base.log.lastIndexOf('drawImage(' + ['object', -40, -40, BOOK.w + 80, BOOK.h + 80] + ')')
      if (!rim && !emptied) emptied = t
      if (read(s.inside.still.log).some((o) => o.id === 'mjolnir') && !filled) filled = t
    })
    expect(path[0]![0]).toBeCloseTo(taken, 5)
    expect(path.at(-1)![0]).toBeLessThan(set)
    expect(path.at(-1)![0]).toBeGreaterThan(set - 1.5 / 60)
    expect(emptied).toBe(filled)
    expect(emptied - set).toBeLessThan(1 / 60)
    expect(emptied - set).toBeGreaterThanOrEqual(-1e-6)
    // 떠나는 데는 땅의 조각 셋째 자리, 닿는 데는 첫 칸이다
    const meter = innerWidth / 2 / eye.half.x
    expect(path[0]![1] + 18 - innerWidth / 2).toBeCloseTo((30.7 * METER + middle('mjolnir', 0)[0] * 0.72) * meter, -1)
    const goal = s.book.slot(0)
    expect(Math.hypot(path.at(-1)![1] + 18 - goal.x, path.at(-1)![2] + 636 - BOOK.h - goal.y)).toBeLessThan(12)
    expect(s.inside.still.log.some((l) => l.includes('mjolnir'))).toBe(false)
    expect(s.book.sounds).toContainEqual(['unlock', 1])
  })
  it('날아오는 동안 2.2배로 커졌다가 돌아온다. 짧은 변이 500 아래거나 가로 1000 · 세로 800에 둘 다 못 미치면 1.6배다. 꽂힌 뒤 1초를 커진 채 머문다', () => {
    for (const [w, h, most] of [[1280, 720, 2.2], [390, 844, 1.6], [844, 390, 1.6], [900, 700, 1.6], [999, 799, 1.6], [1000, 700, 2.2], [900, 800, 2.2]] as const) {
      Object.assign(globalThis, { innerWidth: w, innerHeight: h })
      const seen: number[] = []
      play(clip, 4.4, (_, s) => seen.push(scale(s)))
      expect(Math.max(...seen)).toBeCloseTo(most, 3)
      expect(seen[Math.round((taken - 0.05) * 60)]).toBe(1)
      expect(seen[Math.round(set * 60)]).toBeCloseTo(most, 3)
      expect(seen[Math.round((set + 0.95) * 60)]).toBeCloseTo(most, 3)
      expect(seen[Math.round((set + 1.15) * 60)]).toBeLessThan(most - 0.1)
      expect(seen.at(-1)).toBe(1)
    }
    Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720 })
  })
  it('집기 바로 앞 장의 문양과 집은 장의 조각 사이가 5픽셀, 크기는 5% 안이다', () => {
    const land = { at: eye.at, height: () => 0 }
    const meter = innerWidth / 2 / eye.half.x
    for (const [name, at] of [['첫 셋, 묠니르', taken], ['마지막 조각, 토르', 3.79]] as const) {
      const c = named(name)
      const ground = new ShardGround({ add: () => {} }, land)
      const s = setup()
      let before = { x: 0, y: 0, size: 0 }
      for (let i = 0; i <= Math.ceil(at * 60 - 1e-6); i++) {
        const t = i / 60
        const events = c.steps.filter((e) => e.t > t - 1 / 60 + 1e-6 && e.t <= t + 1e-6).flatMap((e) => e.events)
        const take = events.find((e) => e.type === 'shardTake') as { id: ShardId; part: number } | undefined
        const { view, hero } = clipAt(c, t + 1e-9)
        const was = ground.frame
        const mid = flat({ x: eye.cx, y: 0, z: eye.cz })
        if (take) {
          const o = was.risen.find((r) => r.id === take.id)!
          const [u, v] = middle(take.id, take.part)
          const p = flat(o.foot)
          before = { x: innerWidth / 2 + (p.u + u * o.size - mid.u) * meter, y: innerHeight / 2 - (p.v + o.high - v * o.size - mid.v) * meter, size: o.size * meter }
        }
        ground.update(events, view!, 1 / 60)
        ground.draw(eye, null, { x: hero[0] * METER, z: hero[1] * METER, y: 0, yaw: 0 })
        s.step(view!, events)
        if (!take) continue
        const [on, x, y, k] = fly(s)
        expect(on).toBe(1)
        expect(Math.hypot(x! + rect.left - before.x, y! + rect.bottom - BOOK.h - before.y), name).toBeLessThan(5)
        expect(Math.abs((k! * 80 * 0.62) / before.size - 1), name).toBeLessThan(0.05)
      }
      expect(before.size).toBeGreaterThan(0)
    }
  })
  it('꽂히는 장에 0.35, 신이 되는 장에 0.9로 울리고 그 밖의 장은 0이다', () => {
    for (const [name, most] of [['첫 셋, 묠니르', 0.35], ['섞은 책이 토르로', 0.9], ['신이 안 된 책', 0.35]] as const) {
      const all: number[] = []
      play(named(name), 6, (_, s) => all.push(s.book.quake))
      expect(all.filter(Boolean), name).toEqual([most])
    }
  })
  it('제 자국이 없는 유물은 작은 문양으로 앉는다: 아이기스가 오른쪽 뒤 칸에', () => {
    const s = play(named('둘째 셋, 아이기스'), 3.4)
    const got = read(s.inside.still.log.slice(s.inside.still.log.lastIndexOf('clearRect(0,0,' + s.inside.still.width + ',' + s.inside.still.height + ')')))
    expect(got.map((o) => [o.id, o.big]).sort()).toEqual([['aegis', false], ['mjolnir', true]])
    const [x, y] = seatAt('megingjord', 5, true)
    const owl = got.find((o) => o.id === 'aegis')!
    expect(Math.hypot(owl.x - x, owl.y - y)).toBeLessThan(SMALL * 0.6)
  })
})

describe('막 꽂힌 토막은 하얗게 달았다가 0.6초에 식는다 (#401)', () => {
  /** 그 조각이 꽂히는 장까지. held 의 마지막이 꽂히는 것이다 */
  const put = (held: readonly ShardId[], more: object = {}) => {
    const s = setup()
    const [seats, was] = [seatsOf(held), standing(held.slice(0, -1))]
    s.step(was)
    // 다섯이 찬 다음의 하나는 남은 칸에, 그 앞의 것은 제 차례의 칸에 앉는다
    const { id, part, seat } = seats.at(-1)!
    s.step(was, [{ type: 'shardTake', id, part, seat, x: 0, y: 0, fly: FIST_GUESS.fly } as { type: string }])
    for (let i = 1; i < Math.round(FIST_GUESS.fly * 60); i++) s.step(was)
    const view = { ...standing(held), ...more }
    const events: { type: string }[] = [{ type: 'shardSet', id, part, seat } as { type: string }]
    if ('god' in more) events.push({ type: 'bookGod', god: more.god } as { type: string })
    s.step(view, events)
    return { s, view, id, part, seat, on: () => css(s.inside.hot, 'opacity') }
  }
  const last = (c: Fake) => c.log.slice(c.log.lastIndexOf(`clearRect(0,0,${c.width},${c.height})`))
  /** 판에 담긴 것. k 는 책의 1점을 판의 몇 점으로 키웠나, own 은 문양의 반(판의 점). 자리는 판의 한가운데에서 책의 점으로 잰다 */
  const card = (c: Fake, big: boolean) => {
    const log = last(c)
    const n = log.findIndex((l) => l.startsWith('scale('))
    const k = +log[n]!.match(/[\d.]+/)![0]
    return { found: read(log.slice(n + 1)).map((o) => ({ ...o, x: o.x - 80 / k, y: o.y - 80 / k })), own: (big ? SLOT.size : SMALL) * k, k, log }
  }
  /** 책에 앉아 있는 그것이 칸의 자리에서 얼마나 비켜 있나 (책의 점) */
  const seated = (s: ReturnType<typeof setup>, id: ShardId, [x, y]: readonly [number, number]) =>
    read(last(s.inside.still)).filter((o) => o.id === id).map((o) => [o.x - x, o.y - y] as const).sort((a, b) => Math.hypot(...a) - Math.hypot(...b))[0]!
  // 큰 토막 셋(제 자국의 첫째 · 둘째, 짝의 자국)과 작은 문양 둘(왼쪽과 오른쪽의 뒤 칸)
  const BOOKS_OF: readonly (readonly [readonly ShardId[], boolean])[] = [[['mjolnir'], true], [['hermes', 'hermes'], true], [['mjolnir', 'megingjord'], true], [['mjolnir', 'aegis'], false], [['aegis', 'nike', 'hermes'], false]]
  // 하나를 더 꽂아 다 찼는데 아무 신도 안 되는 책: 마지막이 큰 토막인 것과 작은 문양인 것
  const SIXTH: typeof BOOKS_OF = [[['mjolnir', 'aegis', 'hermes', 'aegis', 'mjolnir', 'mjolnir'], true], [['mjolnir', 'aegis', 'hermes', 'hermes', 'aegis', 'aegis'], false]]
  it('꽂힌 장에 1, 책의 0.3초에 0.5, 0.6초에 0이다. 큰 토막도 작은 문양도 앉은 자리에 앉은 크기로 겹친다', () => {
    for (const [held, big] of BOOKS_OF) {
      const { s, view, id, on, seat } = put(held)
      expect(on(), `${held}`).toBe(1)
      const { found, own } = card(s.inside.hot, big)
      // 판에는 하얗게 단 것 하나가 있고, 판의 가운데에서 비킨 만큼이 책에 앉은 것이 칸에서 비킨 만큼과 같다: 판을 칸에 놓으면 앉은 것과 포개진다
      expect(found.map((o) => [o.id, o.big, o.lit]), `${held}`).toEqual([[id, big, true]])
      const { left, right } = sidesOf(view)
      const [x, y] = seated(s, id, seatAt(seat < 3 ? left : right, seat, !big))
      expect(Math.hypot(found[0]!.x - x, found[0]!.y - y), `${held}`).toBeLessThan(0.2)
      for (let i = 0; i < 36; i++) {
        const [at, goal] = [spotOf(s.inside.hot), s.book.slot(seat)]
        expect(Math.hypot(at.x - goal.x, at.y - goal.y), `${held} ${i}`).toBeLessThan(1)
        expect(Math.abs(+s.inside.hot.style.cssText!.match(/ scale\(([\d.]+)\)/)![1]! * own - goal.size), `${held} ${i}`).toBeLessThan(1)
        expect(on(), `${held} ${i}`).toBeCloseTo(1 - i / 36, 2)
        s.step(view)
      }
      expect(on(), `${held}`).toBe(0)
      s.step(view)
      expect(on(), `${held}`).toBe(0)
    }
  })
  it('시간은 책이 받는 것으로 센다: 첫 주먹이 느린 동안 함께 느려진다', () => {
    const { s, view, on } = put(['mjolnir'])
    for (let i = 0; i < 36; i++) s.step(view, [], 1 / 240)
    expect(on()).toBeCloseTo(0.75, 2)
  })
  it('책이 커졌다 돌아오는 동안에도 앉은 것과 함께 움직인다', () => {
    const { s, view, seat } = put(['mjolnir', 'aegis'])
    const { grown } = s.book as unknown as { grown: { t: number; until: number } }
    grown.until = grown.t
    const seen = new Set<number>()
    for (let i = 0; i < 30; i++) {
      s.step(view)
      const [at, goal] = [spotOf(s.inside.hot), s.book.slot(seat)]
      expect(Math.hypot(at.x - goal.x, at.y - goal.y), String(i)).toBeLessThan(1)
      seen.add(scale(s))
    }
    expect(seen.size).toBeGreaterThan(10)
  })
  it('식는 동안 책도 그 판도 다시 칠하지 않는다. 화면의 크기가 바뀌어 판이 비면 다시 그린다', () => {
    for (const [held, big] of BOOKS_OF) {
      const { s, view, id } = put(held)
      const now = () => [s.book.painted, s.inside.hot.log.length, s.inside.base.log.length]
      const was = now()
      for (let i = 0; i < 18; i++) s.step(view)
      expect(now(), `${held}`).toEqual(was)
      try {
        Object.assign(globalThis, { devicePixelRatio: 2 })
        s.book.resize()
        s.step(view)
        expect(s.inside.hot.width).toBe(320)
        expect(card(s.inside.hot, big).found.map((o) => o.id), `${held}`).toEqual([id])
        const again = now()
        for (let i = 0; i < 10; i++) s.step(view)
        expect(now(), `${held}`).toEqual(again)
      } finally {
        Object.assign(globalThis, { devicePixelRatio: 1 })
      }
    }
  })
  it('다 식은 다음까지도 책과 그 판을 다시 칠하지 않는다. 신이 안 된 책의 여섯째도 그렇다', () => {
    for (const [held, more] of [...BOOKS_OF.map(([held]) => [held, {}] as const), ...SIXTH.map(([held]) => [held, { god: null }] as const)]) {
      const { s, view, on } = put(held, more)
      const now = () => [s.book.painted, s.inside.hot.log.length, s.inside.base.log.length]
      const was = now()
      for (let i = 0; i < 40; i++) s.step(view)
      expect(on(), `${held}`).toBe(0)
      expect(now(), `${held}`).toEqual(was)
    }
  })
  it('신이 안 된 책의 여섯째는 온 책이 하얗게 번쩍이는 만큼 물러서 있다가 식는다: 하얀 책 위에 그 토막만 짙게 뜨지 않는다 (#408)', () => {
    for (const [held, big] of SIXTH) {
      const { s, view, id, on } = put(held, { god: null })
      expect(card(s.inside.hot, big).found.map((o) => [o.id, o.big]), `${held}`).toEqual([[id, big]])
      const seen: number[] = []
      for (let i = 0; i <= 36; i++) {
        const flash = css(s.inside.flash, 'opacity')
        // 0.01은 두 짙기를 적을 때의 반올림이다
        expect(on(), `${held} ${i}`).toBeLessThanOrEqual(1 - flash + 0.01)
        expect(on(), `${held} ${i}`).toBeCloseTo((1 - i / 36) * (1 - flash), 2)
        seen.push(on())
        s.step(view)
      }
      expect([seen[0], seen[18], seen[36]], `${held}`).toEqual([0.1, 0.5, 0])
    }
  })
  it('작은 문양은 번진 빛까지 160점의 판에 다 들어간다', () => {
    for (const id of IDS) {
      const { s } = put(id === 'mjolnir' ? ['aegis', 'mjolnir'] : id === 'megingjord' ? ['aegis', 'megingjord'] : ['mjolnir', id])
      const { log, k, found } = card(s.inside.hot, false)
      expect(found.map((o) => o.big), id).toEqual([false])
      const [x, y, w, h] = log.find((l) => l.startsWith('drawImage('))!.slice(10, -1).split(',').slice(-4).map((n) => +n * k) as [number, number, number, number]
      for (const v of [x, y, 160 - x - w, 160 - y - h]) expect(v, id).toBeGreaterThan(-0.5)
    }
  })
  it('신이 되는 여섯째에는 꽂힌 장부터 0.6초 내내 없다: 조각이 새 자리로 옮겨 간다. 신이 안 된 책의 여섯째에는 있다', () => {
    const full = ['mjolnir', 'mjolnir', 'mjolnir', 'megingjord', 'megingjord', 'megingjord'] as const
    const god = put(full, { god: 'thor' })
    for (let i = 0; i <= 40; i++) {
      expect(god.on(), String(i)).toBe(0)
      god.s.step(god.view)
    }
    const none = put(['mjolnir', 'aegis', 'hermes', 'nike', 'mjolnir', 'aegis'], { god: null })
    expect(none.on()).toBe(0.1)
    for (let i = 0; i < 18; i++) none.s.step(none.view)
    expect(none.on()).toBeCloseTo(0.5, 2)
  })
  it('편에서도 그렇다: 「섞은 책이 토르로」의 마지막에는 한 장도 없고, 「신이 안 된 책」의 마지막에는 있다', () => {
    const seen = (name: string) => {
      let most = 0
      play(named(name), 5.4, (t, s) => t > 3.79 + FIST_GUESS.fly - 0.02 && (most = Math.max(most, css(s.inside.hot, 'opacity'))))
      return most
    }
    expect(seen('섞은 책이 토르로')).toBe(0)
    // 온 책이 번쩍이는 만큼 물러서 있다가 식는다: 가장 짙을 때가 0.52다
    expect(seen('신이 안 된 책')).toBeCloseTo(0.52, 2)
  })
  it('0.3초에 비우면 다음 장에 없고, 미리 그려 볼 때는 켜진다', () => {
    const { s, view, on } = put(['mjolnir'])
    for (let i = 0; i < 18; i++) s.step(view)
    expect(on()).toBeCloseTo(0.5, 2)
    s.book.clear()
    s.step(view)
    expect(on()).toBe(0)
    s.book.rehearse(true)
    s.book.draw(eye)
    expect(on()).toBe(1)
    s.book.rehearse(false)
    s.book.draw(eye)
    expect(on()).toBe(0)
  })
})

describe('#381 의 리뷰가 넘긴 것', () => {
  it('꽂힌 빛살은 꽂힌 칸에서 튄다', () => {
    for (const [held, seat, of] of [[['mjolnir', 'megingjord'], 3, 'megingjord'], [['mjolnir', 'aegis'], 5, 'megingjord']] as const) {
      const s = setup()
      s.step(standing(held.slice(0, 1)))
      s.step(standing(held), [{ type: 'shardSet', id: held[1], part: 0, seat } as never])
      const [x, y] = seatAt(of, seat, held[1] !== of)
      const k = scale(s)
      const at = spotOf(s.inside.spark)
      expect(Math.hypot(at.x - rect.left - x * k, at.y - rect.bottom + (BOOK.h - y) * k)).toBeLessThan(0.2)
      expect(s.book.slot(seat)).toMatchObject({ size: (held[1] === of ? SLOT.size : SMALL) * k })
    }
  })
  it('짝을 부르는 자국은 오른쪽 쪽에 켜진다', () => {
    const s = setup()
    s.step(standing(['mjolnir', 'mjolnir', 'mjolnir']))
    const [, x, , wide] = s.inside.base.log.filter((l) => l.startsWith('drawImage('))[1]!.slice(10, -1).split(',').map(Number)
    expect(x! + wide! / 2).toBeCloseTo(BOOK.w / 2 + SLOT.x, 3)
  })
  it('미리 그려 두면 싸움 중에 처음 굽는 빛이 없고, 다 치우면 숨긴 책은 안 보인다', () => {
    const s = setup()
    const { glows } = s.book as unknown as { glows: Map<string, unknown> }
    s.book.rehearse(true)
    s.book.draw(eye)
    s.book.rehearse(false)
    const n = glows.size
    for (const name of ['둘째 셋, 아이기스', '마지막 조각, 토르', '섞은 책이 토르로']) {
      const c = named(name)
      for (let i = 0; i < c.long * 30; i++) s.step(clipAt(c, i / 30).view!, (i % 9 ? [] : [{ type: 'swing' }, { type: 'fistBurst', relic: 'aegis', ghost: false }, { type: 'fistBurst', relic: 'mjolnir', ghost: false }]) as { type: string }[])
    }
    expect(glows.size).toBe(n)
    s.book.show(0)
    expect((s.book.root as unknown as Fake).style.visibility).toBe('hidden')
  })
  it('모이는 앞의 반은 옛 꼴, 뒤의 반은 새 꼴로 그린다', () => {
    const c = named('섞은 책이 토르로')
    const set = 3.79 + FIST_GUESS.fly
    // 묠니르 셋: 앞에서는 작은 문양이라 자르는 꼴(clip)이 토막의 것만큼 없다
    const clips = (t: number) => {
      const s = setup()
      s.step(clipAt(c, set - 0.01).view!)
      s.step(clipAt(c, set + 0.001).view!, c.steps.filter((e) => Math.abs(e.t - set) < 1e-6).flatMap((e) => e.events))
      const was = s.inside.base.log.length
      s.step(clipAt(c, set + 0.001).view!, [], t)
      return s.inside.base.log.slice(was).filter((l) => l.startsWith('clip(')).length
    }
    expect(clips(0.06)).toBeLessThan(clips(0.24))
  })
  it('끝의 쪽이 넘어가는 동안 왼쪽은 앞의 쪽, 오른쪽은 새 쪽이다', () => {
    const pages = new LastPages(fake('div') as unknown as Element)
    pages.open(['thor'])
    const { canvas, books } = pages as unknown as { canvas: Fake; books: unknown[] }
    // 적는 가짜는 그림의 이름을 모른다: 부른 것을 바로 본다
    const pen = canvas.getContext() as unknown as Record<string, unknown>
    let used: number[] = []
    pen.drawImage = (from: unknown) => void used.push(books.indexOf(from))
    const seen = (dt: number) => ((used = []), pages.update(dt), used)
    // 첫 쪽(0.1초에 시작)의 앞 반과 뒤 반. -1은 책 밑에 먼저 놓이는 금빛이다
    expect(seen(0.2)).toEqual([-1, 0, 1, 0])
    expect(seen(0.35)).toEqual([-1, 0, 1, 1])
    expect(seen(0.35)).toEqual([-1, 1, 2, 1])
  })
})

describe('깜빡이는 자국', () => {
  const look = (name: string, t: number) => clipAt(named(name), t + 1e-9).view!
  it('셋이 솟으면 그 셋이 앉을 큰 자국만: 아이기스는 제 자국이 없어 안 깜빡인다. 빈 책과 집은 뒤에는 없다', () => {
    expect(winks(look('둘째 셋, 아이기스', 1))).toEqual([1, 3])
    expect(winks(look('첫 셋, 묠니르', 1))).toEqual([])
    expect(winks(look('둘째 셋, 아이기스', 2.4))).toEqual([])
    // 오른쪽 쪽이 다 차면 다음 메긴교르드는 왼쪽에 작은 문양으로 앉는다: 큰 자국은 깜빡이지 않는다
    const full = standing(['mjolnir', 'megingjord', 'megingjord', 'aegis'])
    expect(winks({ ...full, phase: 'up', spots: look('둘째 셋, 아이기스', 1).spots })).toEqual([1])
  })
  it('다섯이 차면 남은 한 칸이다. 자리의 셈(seatsOf)으로 구한 끝 칸이 아니다', () => {
    for (const { held, seats } of BOOKS.filter((b) => b.held.length === 5)) expect(winks({ ...EMPTY, seats: seatsOf(held), mate: 'megingjord' })).toEqual([[0, 1, 2, 3, 4, 5].find((n) => !seats.includes(n))])
    expect(winks(look('섞은 책이 토르로', 1))).toEqual([1])
    expect(seatsOf(['hermes', 'mjolnir', 'mjolnir', 'mjolnir', 'aegis', 'megingjord']).at(-1)!.seat).not.toBe(1)
    expect(lastSeat(seatsOf(['mjolnir', 'aegis', 'aegis', 'mjolnir', 'hermes']))).toBe(2)
  })
  it('빛나는 것은 그 칸의 자국이다: 마지막 허리띠 칸이면 허리띠의 셋째 토막이 그 유물의 빛깔로', () => {
    const made: Fake[] = []
    Object.assign(document, { createElement: (tag: string) => (made.push(fake(tag)), made.at(-1)) })
    setup().step(standing(['mjolnir', 'mjolnir', 'mjolnir', 'megingjord', 'megingjord']))
    Object.assign(document, { createElement: fake })
    const want = fake('canvas')
    const half = SLOT.size * 1.3 + 16
    glowing(want.getContext(), 'megingjord', 2, half, half, SLOT.size, 1)
    expect(made.some((m) => m.log.slice(1).join() === want.log.join())).toBe(true)
  })
  it('남은 한 칸은 가슴의 조각과 같은 박자(beat)로 빛난다', () => {
    let best = { t: 0, k: 0 }
    play(named('마지막 조각, 토르'), 1.9, (t, s) => {
      const k = css(s.inside.wink, 'opacity')
      expect(k).toBeCloseTo(beat(clipAt(named('마지막 조각, 토르'), t + 1e-9).view!.t), 2)
      if (k > best.k) best = { t, k }
    })
    expect(best.k).toBeGreaterThan(0.99)
  })
  it('첫 유물이 셋이면 짝의 자국이 또렷하다. 짝이 하나라도 꽂히면 아니다', () => {
    expect(calls(standing(['mjolnir', 'mjolnir', 'mjolnir']))).toBe(true)
    expect(calls(standing(['mjolnir', 'mjolnir']))).toBe(false)
    expect(calls(standing(['mjolnir', 'mjolnir', 'mjolnir', 'megingjord']))).toBe(false)
    expect(calls(standing([]))).toBe(false)
    // 짝이 솟아 깜빡이는 동안에는 밝은 채로 있던 것이 물러난다
    const three = standing(['mjolnir', 'mjolnir', 'mjolnir'])
    const spot = { x: 0, y: 0, hold: 0, near: false }
    const marks = (view: GrowView) => {
      const s = setup()
      s.step(view)
      return [s.inside.base.log.filter((l) => l.startsWith('drawImage')).length, winks(view)]
    }
    expect(marks(three)).toEqual([2, []])
    expect(marks({ ...three, phase: 'up', spots: [{ ...spot, id: 'aegis', part: 0 }] })).toEqual([2, []])
    expect(marks({ ...three, phase: 'up', spots: [{ ...spot, id: 'megingjord', part: 0 }] })).toEqual([1, [3]])
    expect(calls(standing(['mjolnir', 'aegis', 'aegis', 'mjolnir', 'hermes', 'mjolnir']))).toBe(false)
  })
})

describe('책이 찬다', () => {
  const set = 3.79 + FIST_GUESS.fly
  const last = (f: Fake) => f.log.slice(f.log.lastIndexOf(`clearRect(0,0,${f.width},${f.height})`))
  it('「섞은 책이 토르로」: 먼저 남은 한 칸으로 날아가고, 신이 되는 순간 0.3초 동안 두 쪽으로 모여 금빛이 된다', () => {
    const c = named('섞은 책이 토르로')
    const before = play(c, set - 1 / 60)
    const goal = before.book.slot(1)
    const at = before.inside.fly.style.cssText!.match(/translate\((-?[\d.]+)px,(-?[\d.]+)px/)!.slice(1).map(Number)
    expect(Math.hypot(at[0]! + 18 - goal.x, at[1]! + 636 - BOOK.h - goal.y)).toBeLessThan(12)
    // 모이는 첫 장에는 옛 자리에 가깝고, 끝나면 새 자리다
    const first = play(c, Math.ceil(set * 60) / 60)
    const from = read(last(first.inside.base)).filter((o) => o.id === 'hermes')
    expect(from[0]!.x).toBeLessThan(BOOK.w / 2)
    const mid = play(c, set + 0.32)
    expect(last(mid.inside.still).some((l) => l.includes('#ffe9a8'))).toBe(true)
    const got = read(last(mid.inside.still))
    expect(got.filter((o) => o.id === 'mjolnir').map((o) => [o.big, o.x < BOOK.w / 2])).toEqual([[true, true], [true, true], [true, true]])
    expect(got.filter((o) => o.id === 'megingjord').map((o) => [o.big, o.x > BOOK.w / 2])).toEqual([[true, true]])
    expect(got.filter((o) => !o.big).map((o) => o.id).sort()).toEqual(['aegis', 'hermes'])
  })
  it('신이 된 책에만 금빛 둘레가 있고, 책 밖 40픽셀 안에서 다 옅어진다', () => {
    const blurs = (god: GrowView['god']) => {
      const s = setup()
      s.step({ ...standing(['mjolnir', 'mjolnir', 'mjolnir', 'megingjord', 'megingjord', 'megingjord']), god })
      const dots = s.inside.still.width / (BOOK.w + 80)
      return [s.inside.base, s.inside.still].flatMap((e) => e.log).filter((l) => l.startsWith('shadowBlur=')).map((l) => +l.slice(11) / dots)
    }
    expect(Math.max(...blurs('thor'))).toBeGreaterThan(20)
    expect(Math.max(...blurs('thor'))).toBeLessThan(32)
    expect(Math.max(0, ...blurs(null))).toBeLessThan(20)
  })

  // 신이 되는 순간에 볼 책은 등에서 펼쳐지는 것이다 (#396)
  it('신이 되면 커진 책이 0.3초에 제 크기로 돌아오고, 신이 안 된 책은 1초를 커진 채 머문다', () => {
    for (const [w, h, most] of [[1280, 720, 2.2], [390, 844, 1.6]] as const) {
      Object.assign(globalThis, { innerWidth: w, innerHeight: h })
      for (const god of ['thor', null] as const) {
        const s = setup()
        const view = standing(['mjolnir', 'mjolnir', 'mjolnir', 'megingjord', 'megingjord'])
        s.step(view, [{ type: 'shardTake', id: 'megingjord', part: 2, seat: 5, x: 0, y: 0, fly: FIST_GUESS.fly } as { type: string }])
        for (let i = 1; i < Math.round(FIST_GUESS.fly * 60); i++) s.step(view)
        expect(scale(s)).toBeCloseTo(most, 3)
        const full = { ...standing(['mjolnir', 'mjolnir', 'mjolnir', 'megingjord', 'megingjord', 'megingjord']), god }
        s.step(full, [{ type: 'shardSet', id: 'megingjord', part: 2, seat: 5 } as { type: string }, { type: 'bookGod', god } as { type: string }])
        const seen = [scale(s)]
        for (let i = 1; i <= 90; i++) (s.step(full), seen.push(scale(s)))
        if (god) expect(seen.slice(20), `${w}`).toEqual(seen.slice(20).map(() => 1))
        else expect(seen[57], `${w}`).toBeCloseTo(most, 3)
        expect(seen.at(-1)).toBe(1)
      }
    }
    Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720 })
  })

  it('「신이 안 된 책」은 번쩍이기만 한다: 자리가 그대로고 금빛이 되지 않는다', () => {
    const c = named('신이 안 된 책')
    const flash: number[] = []
    const s = play(c, set + 0.5, (t, p) => {
      flash.push(css(p.inside.flash, 'opacity'))
      // 조각이 달아오른 채 옮겨 다니지 않는다
      if (t > set) expect(read(last(p.inside.base)).filter((o) => o.lit)).toEqual([])
    })
    expect(Math.max(...flash)).toBeGreaterThan(0.6)
    expect(flash.at(-1)).toBe(0)
    expect(s.inside.still.log.some((l) => l.includes('#ffe9a8'))).toBe(false)
    const five = read(last(play(c, 1).inside.still)).map((o) => `${o.id} ${o.x.toFixed(1)} ${o.y.toFixed(1)}`)
    expect(read(last(s.inside.still)).map((o) => `${o.id} ${o.x.toFixed(1)} ${o.y.toFixed(1)}`)).toEqual(expect.arrayContaining(five))
  })
})

describe('테두리', () => {
  const flying = (s: ReturnType<typeof setup>) => s.inside.motes.filter((m) => css(m, 'opacity')).length
  it('쓰러질 때마다 빛 여섯이 0.075초 사이로 잇달아 날아가고, 닿은 만큼 찬다. 다 차면 소리가 난다', () => {
    const c = named('빛이 테두리로')
    const s = setup()
    s.step(EMPTY)
    const seen: number[] = []
    const gold: number[] = []
    for (let i = 0; i <= 60; i++) {
      s.step({ ...EMPTY, rim: 0.4 }, i ? [] : [{ type: 'rimGain', x: 40, y: 0, rim: 0.4 } as { type: string }], 1 / 120)
      seen.push(flying(s))
      gold.push(s.inside.base.log.lastIndexOf('strokeStyle=#ffd95e'))
    }
    // 0.075초마다 하나씩 뜬다
    for (let n = 0; n < 6; n++) expect([seen[Math.round(n * 9) - 1] ?? 0, seen[n * 9 + 1]], String(n)).toEqual([n, n + 1])
    expect(gold.at(-1)).toBe(-1)
    // 첫 빛이 0.55초에 닿아 여섯째 몫이 차고, 마지막이 0.925초에 닿아 다 찬다
    const rims = () => +s.inside.base.log.filter((l) => l.startsWith('lineTo')).length
    const was = rims()
    for (let i = 0; i < 8; i++) s.step({ ...EMPTY, rim: 0.4 }, [], 1 / 120)
    expect(rims()).toBeGreaterThan(was)
    for (let i = 0; i < 60; i++) s.step({ ...EMPTY, rim: 0.4 }, [], 1 / 120)
    expect([s.inside.lights.length, flying(s)]).toEqual([0, 0])
    const end = play(c, 3.9)
    expect(end.inside.lights.length).toBe(0)
    expect(end.book.sounds).toEqual([['levelUp', 1]])
    expect(edge(0)).toEqual([0, BOOK.h])
    expect(edge(1)).toEqual([0, BOOK.h])
    expect(edge(BOOK.h / 2 / (BOOK.w + BOOK.h))).toEqual([0, 0])
  })
  const gain = (x: number, rim: number) => ({ type: 'rimGain', x, y: 0, rim }) as { type: string }
  const lights = (s: ReturnType<typeof setup>) => s.inside.lights as { x: number; gain: number }[]
  const sum = (s: ReturnType<typeof setup>) => lights(s).reduce((n, l) => n + l.gain, 0)
  /** 책에 그려진 테두리의 몫 */
  const rim = (s: ReturnType<typeof setup>) => parseFloat((s.book as unknown as { keys: { base: string } }).keys.base)
  it('한꺼번에 스물넷이 쓰러지면 빛을 하나씩 나눠 갖고, 그래도 넘치면 먼저 난 것부터 걷는다. 다 닿으면 규칙이 준 몫이다', () => {
    const s = setup()
    s.step(EMPTY)
    s.step({ ...EMPTY, rim: 0.96 }, Array.from({ length: 24 }, (_, i) => gain(i, (i + 1) * 0.04)))
    expect(lights(s).map((l) => l.x)).toEqual(Array.from({ length: 24 }, (_, i) => i))
    expect(sum(s)).toBeCloseTo(0.96, 9)
    s.step({ ...EMPTY, rim: 0.98 }, [gain(24, 0.97), gain(25, 0.98)])
    expect(lights(s).map((l) => l.x)).toEqual(Array.from({ length: 24 }, (_, i) => i + 2))
    for (let i = 0; i < 60; i++) s.step({ ...EMPTY, rim: 0.98 })
    expect([s.inside.lights.length, rim(s)]).toEqual([0, 0.98])
  })
  it('빛은 남은 자리를 나눠 갖는다: 하나에 여섯까지. 몇을 내든 몫의 합은 찬 만큼이다', () => {
    for (const [before, now, each] of [[0, 1, 6], [0, 4, 6], [0, 5, 4], [2, 2, 6], [2, 3, 4], [3, 7, 1]] as const) {
      const s = setup()
      s.step(EMPTY)
      s.step({ ...EMPTY, rim: 0.3 }, Array.from({ length: before }, (_, i) => gain(-1 - i, (0.3 * (i + 1)) / before)))
      s.step({ ...EMPTY, rim: 0.6 }, Array.from({ length: now }, (_, i) => gain(i, (before ? 0.3 : 0) + (0.3 * (i + 1)) / now)))
      expect(lights(s).filter((l) => l.x >= 0).length, `${before} ${now}`).toBe(now * each)
      expect(lights(s).filter((l) => l.x >= 0).reduce((n, l) => n + l.gain, 0)).toBeCloseTo(0.3, 9)
    }
  })
  /** 1초에 60장 · 30장 · 들쭉날쭉 */
  const PACE = [[1 / 60], [1 / 30], [1 / 60, 1 / 25, 1 / 144, 1 / 40]]
  it('빛이 규칙보다 다섯 걸음 늦게 와도 몫의 합이 찬 만큼이고, 테두리가 빛보다 먼저 차지 않는다', () => {
    for (const pace of PACE) {
      const s = setup()
      s.step({ ...EMPTY, rim: 0.2 })
      const seen: number[] = []
      for (let i = 0; i < 160; i++) {
        s.step({ ...EMPTY, rim: 0.4 }, i === 5 ? [gain(9, 0.4)] : [], pace[i % pace.length])
        if (i === 5) expect(sum(s)).toBeCloseTo(0.2, 9)
        expect(rim(s)).toBeCloseTo((i < 5 ? 0.2 : 0.4) - sum(s), 3)
        seen.push(rim(s))
      }
      expect(seen[5]).toBe(0.2)
      expect(seen.at(-1)).toBe(0.4)
      expect(seen.filter((v, i) => i && v < seen[i - 1]!)).toEqual([])
    }
  })
  it('나중에 쓰러진 놈의 빛이 먼저 와도 테두리가 뒤로 가지 않고, 몫의 합이 맞는다', () => {
    const s = setup()
    s.step({ ...EMPTY, rim: 0.16 })
    s.step({ ...EMPTY, rim: 0.28 }, [gain(1, 0.28), gain(2, 0.2), gain(3, 0.24)])
    expect(sum(s)).toBeCloseTo(0.12, 9)
    const seen = [rim(s)]
    for (let i = 0; i < 70; i++) (s.step({ ...EMPTY, rim: 0.28 }), seen.push(rim(s)))
    expect([seen[0], seen.at(-1)]).toEqual([0.16, 0.28])
    expect(seen.filter((v, i) => i && v < seen[i - 1]!)).toEqual([])
    // 그다음 놈의 몫은 여기서부터 센다
    s.step({ ...EMPTY, rim: 0.32 }, [gain(4, 0.32)])
    expect(sum(s)).toBeCloseTo(0.04, 9)
  })
  it('빛 없이 온 rimFull 에도 테두리가 찬다. 꽂히면 그때의 규칙에 맞춘다', () => {
    const s = setup()
    s.step({ ...EMPTY, rim: 0.3 })
    s.step({ ...EMPTY, phase: 'rise', rim: 1 })
    expect(rim(s)).toBe(0.3)
    s.step({ ...EMPTY, phase: 'rise', rim: 1 }, [{ type: 'rimFull' }])
    expect(rim(s)).toBe(1)
    s.step({ ...standing(['mjolnir']), phase: 'sink', t: 0.61, rim: 0.05 }, [{ type: 'shardSet', id: 'mjolnir', part: 0, seat: 0 } as never])
    expect(rim(s)).toBe(0.05)
  })
  it('비운 다음 걸음의 테두리는 그때의 규칙이다: 미리 그리기에 쓴 1도, 가던 빛도 안 남는다', () => {
    const s = setup()
    s.book.rehearse(true)
    s.book.draw(eye)
    expect(rim(s)).toBe(1)
    s.book.clear()
    s.step({ ...EMPTY, rim: 0.2 })
    expect(rim(s)).toBe(0.2)
    // 비우면 미리 그리기도 꺼진다
    expect(s.inside.motes.map((m) => css(m, 'opacity'))).toEqual(s.inside.motes.map(() => 0))
    s.step({ ...EMPTY, rim: 0.5 }, [gain(1, 0.5)])
    s.book.clear()
    s.step({ ...EMPTY, rim: 0.1 })
    expect([rim(s), s.inside.lights.length]).toEqual([0.1, 0])
  })
  // ----- #381 의 리뷰가 넘긴 것 -----
  it('셋이 솟은 동안에는 가던 빛이 있어도 테두리가 다 차 있다', () => {
    const s = setup()
    s.step({ ...EMPTY, rim: 0.9 })
    s.step({ ...EMPTY, phase: 'rise', rim: 1 }, [gain(9, 1)])
    expect(rim(s)).toBe(1)
  })
  it('꽂힌 뒤 가라앉는 0.34초 동안 잡은 놈의 빛에도 테두리가 뒤로 가지 않는다', () => {
    const s = setup()
    const one = standing(['mjolnir'])
    s.step({ ...one, phase: 'sink', t: 0.7 })
    const seen: number[] = []
    s.step({ ...one, phase: 'sink', t: 0.72, rim: 0.1 }, [gain(9, 0.1)])
    for (let i = 0; i < 80; i++) (seen.push(rim(s)), s.step({ ...one, phase: i < 12 ? 'sink' : 'away', t: 0, rim: 0.1 }))
    expect(seen.filter((v, i) => i && v < seen[i - 1]! - 1e-6)).toEqual([])
    expect([seen[0], seen.at(-1)]).toEqual([0, 0.1])
  })
  it('꽂히기 앞에 가라앉는 동안에는 가던 빛이 있어도 다 차 있다', () => {
    const s = setup()
    s.step({ ...EMPTY, rim: 0.9 })
    s.step({ ...EMPTY, phase: 'rise', rim: 1 }, [gain(9, 1), { type: 'rimFull', level: 2 } as never])
    s.step({ ...EMPTY, phase: 'sink', t: 0.1, rim: 1 })
    expect([rim(s), s.inside.lights.length > 0]).toEqual([1, true])
  })
  it('그 0.34초 안에 다음 테두리까지 다 채워도, 빛이 닿기 앞에 다 찼다가 비지 않는다', () => {
    const s = setup()
    const one = standing(['mjolnir'])
    const seen: number[] = []
    const go = (...x: Parameters<typeof s.step>) => (s.step(...x), seen.push(rim(s)))
    go({ ...one, phase: 'up', rim: 1 })
    go({ ...one, phase: 'sink', t: 0.6, rim: 1 })
    // 꽂히기 앞의 가라앉기에서는 다 차 있다
    expect(seen).toEqual([1, 1])
    seen.length = 0
    go({ ...one, phase: 'sink', t: 0.61, rim: 0.9 }, [{ type: 'shardSet', id: 'mjolnir', part: 0, seat: 0 } as never])
    go({ ...one, phase: 'sink', t: 0.62, rim: 1 }, [gain(9, 1)])
    for (let i = 0; i < 80; i++) go({ ...one, phase: i < 12 ? 'sink' : 'away', t: 0, rim: 1 })
    expect(seen.filter((v, i) => i && v < seen[i - 1]! - 1e-6)).toEqual([])
    expect([seen[0], seen[1], seen.at(-1)]).toEqual([0.9, 0.9, 1])
  })
  it('테두리로 가는 빛은 쓰러진 놈의 자리에서 떠나 테두리가 찬 끝에 닿고, 꼬리가 뒤에 있다', () => {
    const s = setup()
    s.step(EMPTY)
    s.step({ ...EMPTY, rim: 0.4 }, [{ type: 'rimGain', x: 90, y: -40, rim: 0.4 } as { type: string }])
    const meter = innerWidth / 2 / eye.half.x
    const [p, mid] = [flat({ ...eye.at(90, -40), y: 0.7 }), flat({ x: 0, y: 0, z: eye.cz })]
    const a = spotOf(s.inside.motes[0]!)
    expect(Math.hypot(a.x - (innerWidth / 2 + (p.u - mid.u) * meter), a.y - (innerHeight / 2 - (p.v - mid.v) * meter))).toBeLessThan(1)
    s.step({ ...EMPTY, rim: 0.4 }, [], 0.3)
    // 책은 왼쪽 아래다: 왼쪽으로 가는 빛의 머리는 왼쪽을 본다
    expect(Math.cos(+s.inside.motes[0]!.style.cssText!.match(/rotate\((-?[\d.]+)rad/)![1]!)).toBeLessThan(0)
    s.step({ ...EMPTY, rim: 0.4 }, [], 0.249)
    const b = spotOf(s.inside.motes[0]!)
    const [x, y] = edge(0.4)
    expect(Math.hypot(b.x - (rect.left + x), b.y - (rect.bottom - BOOK.h + y))).toBeLessThan(2)
  })
})

describe('테두리로 가는 빛의 꼴 (#401)', () => {
  /** 빛 여섯이 떠난 뒤 첫 빛의 나이가 t 인 장 */
  const at = (t: number, [x, y]: readonly [number, number] = [90, -40]) => {
    const s = setup()
    s.step(EMPTY)
    s.step({ ...EMPTY, rim: 0.4 }, [{ type: 'rimGain', x, y, rim: 0.4 } as { type: string }])
    if (t) s.step({ ...EMPTY, rim: 0.4 }, [], t)
    return s
  }
  /** 적힌 누름: 가로와 세로 */
  const pressed = (e: Fake) => {
    const [a, b = a] = e.style.cssText!.match(/ scale\(([\d.,]+)\)/)![1]!.split(',').map(Number)
    return [a!, b!] as const
  }
  /** 꼬리 토막의 앞 끝과 뒤 끝 (화면의 점). 자리는 앞 끝이고, 거기서 뒤로 뻗는다 */
  const ends = (e: Fake) => {
    const [a, front] = [+e.style.cssText!.match(/rotate\((-?[\d.]+)rad/)![1]!, spotOf(e)]
    const long = BEAD.long * pressed(e)[0]
    return [front, { x: front.x - Math.cos(a) * long, y: front.y - Math.sin(a) * long }] as const
  }
  type Spot = ReturnType<typeof spotOf>
  const far = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y)

  it('책의 뒤로 지나간다: 책 앞에 있는 것은 빛살 · 식는 토막 · 날아오는 조각뿐이고, 빛의 요소는 모두 일흔둘이다', () => {
    const { inside, book } = setup()
    const { kids, style } = book.root as unknown as Fake
    const n = kids.indexOf(inside.pages)
    expect(kids.slice(n + 1).map((k) => k.className)).toEqual(['spark', 'hot', 'fly'])
    expect(kids.slice(n + 1).every((k, i) => k === [inside.spark, inside.hot, inside.fly][i])).toBe(true)
    // 빛마다 머리 다음에 제 꼬리 토막 둘이다: 꼬리가 제 머리의 번짐을 덮고, 뒤에 떠난 빛이 앞선 빛의 위에 있다
    expect([n, inside.motes.length, inside.tails.length]).toEqual([72, 24, 48])
    expect(inside.motes.every((e, i) => [e, inside.tails[2 * i], inside.tails[2 * i + 1]].every((x, j) => x === kids[3 * i + j]))).toBe(true)
    // 제 크기는 스타일이 받아 쓴다
    expect(style.cssText).toBe(`--bead:${BEAD.wide}px;--tail:${BEAD.long}px`)
  })
  it('스타일: 빛은 쌓는 차례를 따로 안 정하고, 꼬리는 머리 쪽 끝을 두고 돌고, 뒤 토막은 그림의 뒤 반이다. 식는 토막의 판은 빛살 · 날아오는 조각과 같은 160점이다 (#408)', () => {
    const rules = [...String(readFileSync(new URL('../src/look3d/shard-book.css', import.meta.url))).replace(/\/\*.*?\*\//gs, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    /** 그 이름을 고르는 줄들이 그 값을 무엇이라 적었나 */
    const said = (name: RegExp, key: string) => rules.filter((r) => name.test(r[1]!)).flatMap((r) => r[2]!.split(';').map((l) => l.trim())).filter((l) => l.startsWith(`${key}:`)).map((l) => l.slice(key.length + 1).trim())
    // 있으면 빛이 책 앞으로 나와 유물과 빈칸을 덮는다: 앞뒤는 만든 차례가 정한다
    expect(said(/\.(mote|tail)\b/, 'z-index')).toEqual([])
    // 자리로 적는 것이 앞 끝이다
    expect(said(/\.tail\b/, 'transform-origin')).toEqual(['100% 50%'])
    // 두 배로 늘인 그림 하나를 앞 토막은 오른쪽 반, 뒤 토막은 왼쪽 반만 보인다
    expect(said(/\.tail::before/, 'background')[0]).toMatch(/^100% 0 \/ 200% 100% url\(/)
    expect(said(/\.tail\.far::before/, 'background-position')).toEqual(['0 0'])
    const { tails, hot } = at(0).inside
    expect(tails.map((e) => e.className)).toEqual(tails.map((_, i) => (i % 2 ? 'tail far' : 'tail')))
    for (const name of ['spark', 'hot', 'fly']) expect(['left', 'top', 'width', 'height', 'margin'].map((key) => said(new RegExp(`\\.${name}\\b`), key)), name).toEqual([['0'], ['0'], ['160px'], ['160px'], ['-80px']])
    expect(hot.width).toBe(160)
  })
  it('떠나는 장에는 요소마다 가로도 세로도 4픽셀 아래고, 0.1초 뒤 머리의 굵기가 8에서 10픽셀이다', () => {
    const { motes, tails } = at(0).inside
    for (const [e, long] of [[motes[0]!, BEAD.wide], [tails[0]!, BEAD.long], [tails[1]!, BEAD.long]] as const) {
      const [a, b] = pressed(e)
      expect(css(e, 'opacity')).toBe(1)
      expect(Math.max(a * long, b * BEAD.wide)).toBeLessThan(4)
    }
    for (const t of [0.1, 0.2, 0.54]) {
      const [a, b] = pressed(at(t).inside.motes[0]!)
      for (const v of [a, b]) expect([v * BEAD.wide >= 8, v * BEAD.wide <= 10], String(t)).toEqual([true, true])
    }
    // 자라는 동안 줄지 않는다
    const grow = [0, 0.02, 0.05, 0.08, 0.1, 0.15].map((t) => pressed(at(t).inside.motes[0]!)[0])
    expect([...grow].sort((a, b) => a - b)).toEqual(grow)
  })
  it('꼬리는 지나온 길을 따라 휜다: 토막의 이음매와 끝이 저마다 제 때의 머리 자리에서 2픽셀 안이다', () => {
    // 왼쪽 아래의 책으로 오른쪽 위 · 왼쪽 위 · 오른쪽 아래에서 간다
    for (const from of [[90, -40], [-120, -60], [150, 70]] as const) {
      const [now, half, end] = [0, 0.11, 0.22].map((k) => spotOf(at(0.3 - 0.55 * k, from).inside.motes[0]!)) as [Spot, Spot, Spot]
      const s = at(0.3, from)
      const [near, tip] = [ends(s.inside.tails[0]!), ends(s.inside.tails[1]!)]
      expect(far(near[0], now), `${from} 머리`).toBeLessThan(2)
      expect(far(near[1], half), `${from} 이음매`).toBeLessThan(2)
      expect(far(tip[0], half), `${from} 이음매`).toBeLessThan(2)
      expect(far(tip[1], end), `${from} 끝`).toBeLessThan(2)
      expect(far(now, end), `${from} 길이`).toBeGreaterThan(60)
      // 이음매는 조금 겹친다: 맞대기만 하면 실금이 보인다
      const lap = far(near[0], near[1]) - far(near[0], tip[0])
      expect([lap > 0.1, lap < 1], `${from} 겹침 ${lap}`).toEqual([true, true])
    }
  })
  it('갓 떠난 빛의 꼬리는 떠난 자리까지고, 그때도 토막 둘이 나눠 가져 끝이 가는 토막으로 끝난다', () => {
    const [from, half] = [0, 0.03].map((t) => spotOf(at(t).inside.motes[0]!)) as [Spot, Spot]
    const { motes, tails } = at(0.06).inside
    const [near, tip] = [ends(tails[0]!), ends(tails[1]!)]
    expect(far(near[0], spotOf(motes[0]!))).toBeLessThan(0.2)
    expect(far(near[1], half)).toBeLessThan(2)
    expect(far(tip[0], half)).toBeLessThan(2)
    expect(far(tip[1], from)).toBeLessThan(2)
    expect(far(tip[0], tip[1])).toBeGreaterThan(1)
  })
  it('안 떠난 빛과 다 간 빛은 꼬리도 없고, 비우면 꼬리도 꺼지고, 미리 그려 볼 때는 꼬리도 켜진다', () => {
    const on = (s: ReturnType<typeof setup>) => [s.inside.motes, s.inside.tails].map((l) => l.filter((e) => css(e, 'opacity')).length)
    const s = at(0.16)
    expect(on(s)).toEqual([3, 6])
    s.book.clear()
    s.step(EMPTY)
    expect(on(s)).toEqual([0, 0])
    s.book.rehearse(true)
    s.book.draw(eye)
    expect(on(s)).toEqual([24, 48])
    s.book.rehearse(false)
    s.book.draw(eye)
    expect(on(s)).toEqual([0, 0])
    const done = at(0.3)
    for (let i = 0; i < 60; i++) done.step({ ...EMPTY, rim: 0.4 })
    expect(on(done)).toEqual([0, 0])
  })
})

describe('가만히 있기와 사건 없이 바뀌기', () => {
  it('바뀐 것이 없으면 칠하지 않는다. 깜빡이는 동안에도 다시 칠하지 않는다', () => {
    for (const view of [EMPTY, standing(['mjolnir', 'aegis']), standing(['mjolnir', 'mjolnir', 'mjolnir']), standing(['mjolnir', 'mjolnir', 'mjolnir', 'megingjord', 'megingjord']), { ...standing(['mjolnir']), rim: 0.5 }]) {
      const s = setup()
      s.step(view)
      const was = s.book.painted
      const lines = [s.inside.base, s.inside.wink, s.inside.still].map((c) => c.log.length)
      for (let i = 1; i <= 60; i++) s.step({ ...view, t: i / 60 })
      expect(s.book.painted).toBe(was)
      expect([s.inside.base, s.inside.wink, s.inside.still].map((c) => c.log.length)).toEqual(lines)
    }
  })
  it('사건 없이 모습만 바뀌어도 그 모습 그대로다', () => {
    const last = (f: Fake) => seal(f.log.slice(f.log.lastIndexOf(`clearRect(0,0,${f.width},${f.height})`)))
    const views = [standing(['mjolnir', 'aegis', 'nike']), { ...standing(['hermes']), rim: 0.3 }, EMPTY, standing(['mjolnir', 'mjolnir', 'mjolnir', 'megingjord', 'megingjord'])]
    const s = setup()
    s.book.rehearse(true)
    s.step(EMPTY)
    s.book.rehearse(false)
    for (const v of views) {
      // 사건 없이 바뀌는 것은 다시 일어설 때와 「처음부터」뿐이고, 그때는 비운다
      s.book.clear()
      s.step(v)
      const own = setup()
      own.step(v)
      expect(last(s.inside.base)).toBe(last(own.inside.base))
      expect(last(s.inside.still)).toBe(last(own.inside.still))
    }
  })
  it('clear() 다음 장에 날아가는 것 · 켜진 것 · 커진 것이 없다', () => {
    for (const [name, t] of [['첫 셋, 묠니르', 2.5], ['첫 셋, 묠니르', 2.95], ['묠아신', 0.25], ['빛이 테두리로', 1], ['섞은 책이 토르로', 4.5]] as const) {
      const s = play(named(name), t)
      s.book.clear()
      s.step(EMPTY)
      expect(scale(s)).toBe(1)
      for (const e of [s.inside.fly, s.inside.hot, s.inside.spark, s.inside.flash, s.inside.wink, ...s.inside.motes, ...s.inside.tails]) expect(css(e, 'opacity')).toBe(0)
      expect(s.book.sounds).toEqual([])
      expect(read(s.inside.base.log.slice(s.inside.base.log.lastIndexOf(`clearRect(0,0,${s.inside.base.width},${s.inside.base.height})`)))).toEqual([])
    }
  })
  it('날아오다 끊기면(꽂히는 사건이 안 오면) 조각이 사라지고 책이 돌아온다', () => {
    const s = setup()
    s.step(EMPTY)
    s.step(EMPTY, [{ type: 'shardTake', id: 'mjolnir', part: 0, seat: 0, x: 30, y: 30, fly: 0.61 } as never])
    for (let i = 0; i < 90; i++) s.step(EMPTY)
    expect(scale(s)).toBe(1)
    expect(css(s.inside.fly, 'opacity')).toBe(0)
  })
})

describe('끝의 세 쪽', () => {
  const open = (gods: readonly (typeof GODS)[number][]) => {
    const pages = new LastPages(fake('div') as unknown as Element)
    pages.open(gods)
    return { pages, ...(pages as unknown as { canvas: Fake; books: Fake[]; glow: Fake }) }
  }
  /** 네 책: 된 신이 없음, 하나, 이웃한 둘, 셋 다 */
  const FOUR = [[], ['thor'], ['athena', 'hermes'], [...GODS]] as const
  /** 다음 장에 놓이는 것을 놓인 차례로 준다: 무엇을(책은 번호), 어디에, 어떤 세기로, 몇 겹으로 자른 채 놓았나. 새로 그리지 않은 장은 null 이다 */
  function watch({ pages, canvas, books, glow }: ReturnType<typeof open>) {
    const pen = canvas.getContext() as unknown as Record<string, unknown>
    let put: { what: unknown; at: number[]; alpha: unknown; cuts: number }[] = []
    let cuts = 0
    const kept: [alpha: unknown, cuts: number][] = []
    Object.assign(pen, {
      globalAlpha: 1,
      save: () => void kept.push([pen.globalAlpha, cuts]),
      restore: () => void ([pen.globalAlpha, cuts] = kept.pop()!),
      clip: () => void cuts++,
      drawImage: (from: Fake, ...at: number[]) => void put.push({ what: from === glow ? '금빛' : books.indexOf(from), at, alpha: pen.globalAlpha, cuts }),
    })
    return (dt: number) => {
      const was = pages.painted
      put = []
      pages.update(dt)
      if (pages.painted === was) expect(put).toEqual([])
      return pages.painted === was ? null : put
    }
  }
  /** 칠한 것을 칠한 차례로 준다: 번짐의 크기, 겹치는 법, 꼴 */
  function fills(log: readonly string[]) {
    const found: { blur: number; op: string; path: string }[] = []
    let now = { blur: 0, op: 'source-over', path: '' }
    const kept: (typeof now)[] = []
    for (const line of log) {
      const [, name, value] = line.match(/^(\w+)=(.*)$/) ?? []
      if (name === 'shadowBlur') now = { ...now, blur: +value! }
      else if (name === 'globalCompositeOperation') now = { ...now, op: value! }
      else if (line === 'save()') kept.push(now)
      else if (line === 'restore()') now = { ...kept.pop()!, path: now.path }
      else if (line === 'beginPath()') now = { ...now, path: '' }
      else if (line === 'fill()') found.push(now)
      else if (line.startsWith('roundRect(')) now = { ...now, path: now.path + line }
    }
    return found
  }
  it('편이 적어 둔 때(0.1 · 0.8 · 1.5초)에 그 신의 쪽으로 넘어가기 시작하고, 다 넘기면 끝난다', () => {
    const told = named('끝의 세 쪽').steps.flatMap((s) => s.events.map((e) => ({ t: s.t, e })))
    expect(told.length).toBe(3)
    for (const [i, { t, e }] of told.entries()) {
      expect(pageAt(t - 0.01).n).toBe(i)
      expect(pageAt(t).n).toBe(i + 1)
      expect(e).toMatchObject({ type: 'bookPage', god: GODS[i], lit: GODS[i] === 'thor' })
    }
    for (const fps of [30, 60, 120]) {
      const { pages } = open(['thor'])
      let t = 0
      while (!pages.done && t < 5) (pages.update(1 / fps), (t += 1 / fps))
      expect(t).toBeCloseTo(PAGES.first + 3 * PAGES.each, 1)
    }
  })
  it('된 신의 쪽만 금빛이고 두 유물이 다 차 있다. 아닌 쪽은 빈 자국이다', () => {
    for (const gods of FOUR) {
      const { books } = open(gods)
      for (const [i, god] of GODS.entries()) {
        const lit = (gods as readonly string[]).includes(god)
        const log = books[i + 1]!.log
        expect(log.some((l) => l.includes('#ffe9a8'))).toBe(lit)
        expect(read(log).length).toBe(lit ? 6 : 0)
        if (lit) expect([...new Set(read(log).map((o) => o.id))]).toEqual({ thor: ['mjolnir', 'megingjord'], athena: ['aegis', 'nike'], hermes: ['hermes', 'nike'] }[god])
      }
    }
  })
  // 책과 함께 구워 반씩 자르면 금빛이 책의 반쪽에만 서고 책등에서 곧게 끊긴다 (#408)
  it('금빛은 책 밑에 자르지 않고 한 번 놓이고, 금빛 쪽이 넘어온 만큼 차오르고 떠난 만큼 스러진다. 책은 늘 온전히 놓인다', () => {
    const whole = [-40, -40, 284, 204]
    for (const gods of FOUR) {
      const lit = [0, ...GODS.map((god) => ((gods as readonly string[]).includes(god) ? 1 : 0))]
      const now = open(gods)
      // 여는 장에는 빈 책 하나뿐이다
      expect(now.canvas.log.filter((l) => l.startsWith('drawImage(')).length).toBe(1)
      const next = watch(now)
      let [t, drawn, most] = [0, 0, 0]
      while (t < 2.5) {
        const put = next(1 / 60)
        t += 1 / 60
        if (!put) continue
        drawn++
        const { n, k } = pageAt(t)
        const want = n ? lit[n - 1]! * (1 - k) + lit[n]! * k : 0
        const [glow, books] = [put.filter((p) => p.what === '금빛'), put.filter((p) => p.what !== '금빛')]
        expect(glow.length, `${gods} ${t}`).toBe(want > 0 ? 1 : 0)
        if (glow.length) {
          expect(put[0]).toMatchObject({ what: '금빛', at: whole, cuts: 0 })
          expect(put[0]!.alpha).toBeCloseTo(want, 9)
          most = Math.max(most, want)
        }
        expect(books.length).toBe(k < 1 ? 3 : 1)
        for (const b of books) expect(b).toMatchObject({ at: whole, alpha: 1, cuts: k < 1 ? 1 : 0 })
      }
      expect(drawn).toBeGreaterThan(100)
      expect(most).toBe(gods.length ? 1 : 0)
    }
    // 손으로 짚어 본 값이다. 토르는 1.45초에 다 떠나 있고, 아테나에서 헤르메스로는 금빛에서 금빛으로 넘어간다
    const at = (gods: Parameters<typeof open>[0], t: number) => +((watch(open(gods))(t)!.find((p) => p.what === '금빛')?.alpha as number) ?? 0).toFixed(6)
    expect([0.4, 0.75, 1.1, 1.45].map((t) => at(['thor'], t))).toEqual([0.5, 1, 0.5, 0])
    expect([0.75, 1.1, 1.45, 1.8, 2.2].map((t) => at(['athena', 'hermes'], t))).toEqual([0, 0.5, 1, 1, 1])
  })
  it('금빛은 된 신이 몇이든 한 번 굽고 하나도 없으면 안 굽는다. 책이 덮는 안쪽은 책과 같은 꼴로 지우고, 책의 그림에는 번짐이 없다', () => {
    for (const gods of FOUR) {
      const { books, glow } = open(gods)
      const done = fills(glow.log)
      expect(done.filter((f) => f.blur > 0 && f.op === 'source-over').length).toBe(gods.length ? 3 : 0)
      expect(done.slice(3)).toEqual(gods.length ? [{ blur: 0, op: 'destination-out', path: 'roundRect(0,0,204,124,10)' }] : [])
      expect(books.flatMap((b) => fills(b.log)).filter((f) => f.blur > 0)).toEqual([])
    }
  })
  // 다 넘어오기 0.0025초 안에 그린 장이 있으면 그 장도 넷째 자리까지 1.0000이다. 그래서 다 넘어온 장을 건너뛰면 반씩 잘라 놓은 장이 끝까지 선다 (#408)
  it('거의 다 넘어온 장을 그린 바로 뒤에도 다 넘어온 쪽을 새로 그린다', () => {
    const next = watch(open(['hermes']))
    expect(next(2.098)!.length).toBe(4)
    expect(next(0.017)).toEqual([
      { what: '금빛', at: [-40, -40, 284, 204], alpha: 1, cuts: 0 },
      { what: 3, at: [-40, -40, 284, 204], alpha: 1, cuts: 0 },
    ])
    for (let i = 0; i < 30; i++) expect(next(1 / 60)).toBeNull()
  })
  it('크기는 담는 칸의 너비를 따른다', () => {
    const was = rect
    const wide = (w: number) => {
      rect = { ...was, width: w }
      const { pages } = open([])
      return (pages as unknown as { canvas: Fake }).canvas.width
    }
    // 금빛 둘레도 그 너비에 맞춰 번진다: 책 밖 40픽셀 안에서 다 옅어져야 네모나게 안 잘린다
    for (const w of [77, 192, 449]) {
      rect = { ...was, width: w }
      const blurs = fills(open(['thor']).glow.log).map((f) => f.blur)
      expect(Math.max(...blurs) / (w / BOOK.w)).toBeGreaterThan(20)
      expect(Math.max(...blurs) / (w / BOOK.w)).toBeLessThan(32)
    }
    expect([wide(192), wide(77), wide(449)]).toEqual([192, 77, 449].map((w) => Math.round((284 * w) / 204)))
    rect = was
  })
  it('다시 열면 그림판을 모두 비우고 새로 굽는다: 크기를 다시 적어야 비워진다', () => {
    const { pages, canvas, books, glow } = open(['thor'])
    const [w, h] = [canvas.width, canvas.height]
    for (const c of [canvas, glow, ...books]) Object.assign(c, { width: 0, height: 0 })
    pages.open(['athena'])
    expect([canvas, glow, ...books].map((c) => [c.width, c.height])).toEqual(Array(6).fill([w, h]))
  })
  it('부르기 앞과 닫은 뒤에는 보이지 않고, 다 넘긴 뒤에는 다시 칠하지 않는다', () => {
    const { pages } = open(['thor'])
    const root = pages.root as unknown as Fake
    expect(root.style.visibility).toBe('')
    for (let i = 0; i < 180; i++) pages.update(1 / 60)
    const was = pages.painted
    for (let i = 0; i < 60; i++) pages.update(1 / 60)
    expect(pages.painted).toBe(was)
    pages.close()
    expect(root.style.visibility).toBe('hidden')
    expect(pages.done).toBe(false)
  })
})
