import { beforeAll, describe, expect, it, vi } from 'vitest'

import { FIST_GUESS } from '../src/data/fist'
import { clipAt, PUNCHES, type Clip } from '../src/dev/fist-clips'
import { BOOKS, GROWS } from '../src/dev/grow-clips'
import type { GrowView } from '../src/game/fist-cue'
import { mateOf, seatsOf, type ShardId } from '../src/game/shards'
import { TINT } from '../src/look3d/grow-art'
import { BOOK, drawShard, glowing, middle, seatAt, SLOT, SMALL, type Page } from '../src/look3d/grow-book'
import { GODS, LastPages, pageAt, PAGES } from '../src/look3d/last-pages'
import { calls, edge, lastSeat, ShardBook, sidesOf, winks } from '../src/look3d/shard-book'
import { beat } from '../src/look3d/shard-ground'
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
    before: () => {},
    setAttribute: () => {},
    getBoundingClientRect: () => rect,
  }
  return e
}
beforeAll(() => {
  Object.assign(globalThis, { document: { createElement: fake }, innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1 })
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
  const inside = book as unknown as { base: Fake; wink: Fake; still: Fake; flash: Fake; spark: Fake; fly: Fake; pages: Fake; motes: Fake[]; lights: unknown[] }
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
  it('날아오는 동안 2.2배로 커졌다가 돌아온다. 짧은 변이 500 아래면 1.6배다', () => {
    for (const [w, h, most] of [[1280, 720, 2.2], [390, 844, 1.6], [844, 390, 1.6]] as const) {
      Object.assign(globalThis, { innerWidth: w, innerHeight: h })
      const seen: number[] = []
      play(clip, 4, (_, s) => seen.push(scale(s)))
      expect(Math.max(...seen)).toBeCloseTo(most, 3)
      expect(seen[Math.round((taken - 0.05) * 60)]).toBe(1)
      expect(seen[Math.round(set * 60)]).toBeCloseTo(most, 3)
      expect(seen.at(-1)).toBe(1)
    }
    Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720 })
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
  it('쓰러질 때마다 빛 하나가 날아가고, 닿은 만큼 찬다. 다 차면 소리가 난다', () => {
    const c = named('빛이 테두리로')
    const s = play(c, 0.4)
    expect(s.inside.lights.length).toBe(1)
    expect(s.inside.motes.filter((m) => css(m, 'opacity')).length).toBe(1)
    expect(s.inside.base.log.includes('strokeStyle=#ffd95e')).toBe(false)
    const end = play(c, 3.3)
    expect(end.inside.lights.length).toBe(0)
    expect(end.book.sounds).toEqual([['levelUp', 1]])
    expect(edge(0)).toEqual([0, BOOK.h])
    expect(edge(1)).toEqual([0, BOOK.h])
    expect(edge(BOOK.h / 2 / (BOOK.w + BOOK.h))).toEqual([0, 0])
  })
  it('한꺼번에 스물넷이 쓰러져도 빛은 열까지고, 다 닿으면 규칙이 준 몫이다', () => {
    const s = setup()
    s.step(EMPTY)
    s.step({ ...EMPTY, rim: 0.96 }, Array.from({ length: 24 }, (_, i) => ({ type: 'rimGain', x: i, y: 0, rim: (i + 1) * 0.04 })))
    expect(s.inside.lights.length).toBe(10)
    for (let i = 0; i < 60; i++) s.step({ ...EMPTY, rim: 0.96 })
    expect(s.inside.lights.length).toBe(0)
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
      for (const e of [s.inside.fly, s.inside.spark, s.inside.flash, s.inside.wink, ...s.inside.motes]) expect(css(e, 'opacity')).toBe(0)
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
    return { pages, books: (pages as unknown as { books: Fake[] }).books }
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
    for (const gods of [[], ['thor'], ['athena', 'hermes'], [...GODS]] as const) {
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
