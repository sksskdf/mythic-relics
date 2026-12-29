import { describe, expect, it, vi } from 'vitest'

import { FIST_GUESS, FIST_RULE } from '../src/data/fist'
import { clipAt, PUNCHES, where, type Clip } from '../src/dev/fist-clips'
import { GROWS } from '../src/dev/grow-clips'
import type { FistBurst, FistEvent } from '../src/game/fist-cue'
import { HERO_NEAR } from '../src/look3d/draw'
import { FistLight, type FistSheets } from '../src/look3d/fist-light'
import { Gods, Storm, type Ground, type Sheets } from '../src/look3d/gods'
import { FISTS, Grow } from '../src/look3d/grow'
import { METER, type Land } from '../src/look3d/land'
import { CURL, DEEP, FLANK, GOLD, laid, Marks, MOON, RISE, SHAPE, type Mark } from '../src/look3d/marks'
import { LIGHT, type FistRun } from '../src/look3d/shard-light'

/** 주먹에서 이어 터지는 빛 (#364). 규칙이 없어도 되게, 정해진 편(dev/fist-clips.ts)의 사건을 먹여 그려진 표시의 목록을 본다 */

/** 평평한 땅. 주인공이 선 (0, 0)이 땅의 (0, 0)이다 */
const land: Ground = { at: (x: number, y: number) => ({ x: x * METER, z: y * METER }), height: () => 0 }
const named = (name: string) => [...PUNCHES, ...GROWS].find((c) => c.name === name)!
type Drawn = Mark & { on: 'ground' | 'air' | 'half' }
/** 판마다 받은 표시를 한 줄로 모은다 */
const paper = () => {
  const list: Drawn[] = []
  const sheet = (on: Drawn['on']) => ({ add: (m: Mark) => void list.push({ on, ...m }), send() {} }) as unknown as Marks
  const [ground, air, half] = [sheet('ground'), sheet('air'), sheet('half')]
  const sheets: FistSheets = { ground, air, half, body: air, skin: air, dial: ground, tell: air }
  return { list, sheets }
}
const runAt = (clip: Clip, t: number): FistRun => {
  const { hero, foes } = clipAt(clip, t)
  return { hero: { x: hero[0], y: hero[1] }, foes, fist: null }
}
const newLight = (sheets: FistSheets) => new FistLight({ add() {} }, land, sheets)
/** 편을 1초에 fps 장으로 틀어 장마다 본다. every 를 주면 그 초마다 같은 주먹을 겹쳐 튼다 */
function play(clip: Clip, look: (marks: Drawn[], t: number, light: FistLight) => void, { fps = 60, every = Infinity, laps = 1 } = {}) {
  const { list, sheets } = paper()
  const light = newLight(sheets)
  for (let i = 0; i / fps < (laps - 1) * (laps > 1 ? every : 0) + clip.long; i++) {
    const [was, now] = [(i - 1) / fps, i / fps]
    const told = Array.from({ length: laps }, (_, n) => (n ? n * every : 0)).flatMap((from) => clip.steps.filter((s) => from + s.t > was + 1e-9 && from + s.t <= now + 1e-9).flatMap((s) => s.events))
    light.update(runAt(clip, now), told, i ? 1 / fps : 0)
    list.length = 0
    light.draw(runAt(clip, now))
    look([...list], now, light)
  }
}
const bursts = (clip: Clip) => clip.steps.flatMap(({ t, events }) => events.flatMap((e) => (e.type === 'fistBurst' ? [{ t, e }] : [])))
/** 그림이 받는 것 모두: 터짐과 옆 주먹, 돌아온 체력, 미리 나가는 주먹 */
const cues = (clip: Clip) => clip.steps.flatMap(({ events }) => events.filter((e): e is FistEvent => ['fistBurst', 'fistSides', 'fistHeal', 'fistPeek'].includes(e.type)))
/** 하나만 켜고, 그 뒤 t 초에 그려진 것 */
function after(e: FistEvent, t: number, fps = 60) {
  const { list, sheets } = paper()
  const light = newLight(sheets)
  const run = { hero: { x: 0, y: 0 }, foes: [], fist: null }
  light.update(run, [e], 1 / fps)
  for (let i = 0; i < Math.round(t * fps); i++) light.update(run, [], 1 / fps)
  light.draw(run)
  return list
}
/** 두 목록에서 가장 크게 다른 숫자의 차이. 수나 차례나 적힌 칸이 다르면 끝이 없다. 더한 시간의 끝자리만 다른 것은 0에 가깝다 */
const gap = (a: readonly Mark[], b: readonly Mark[]) => {
  const flat = (m: Mark) => Object.entries(m).sort(([p], [q]) => (p < q ? -1 : 1)).flatMap(([k, v]) => [k, ...(Array.isArray(v) ? v : [v])])
  const [p, q] = [a.flatMap(flat), b.flatMap(flat)]
  return p.length !== q.length ? Infinity : p.reduce<number>((most, v, i) => Math.max(most, v === q[i] ? 0 : typeof v === 'number' && typeof q[i] === 'number' ? Math.abs(v - (q[i] as number)) : Infinity), 0)
}
/** 선 판에 그은 줄의 두 끝: 화면의 가로와 세로 (미터) */
const ends = (m: Mark) => {
  const [u, v] = [m.x, m.y * RISE - m.z * DEEP]
  const [c, s] = [Math.cos(m.turn ?? 0) * m.w, Math.sin(m.turn ?? 0) * m.w]
  return [[u - c, v - s], [u + c, v + s]] as const
}
const flat = ([x, y]: readonly [number, number], up = 0.8) => [x * METER, up * RISE - y * METER * DEEP] as const
const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!)

/** 첫 조각의 벼락은 크기만 영상의 1.4배다: 영상의 크기로는 진짜 떼 속에서 번개로 안 읽혔다. 때와 자리는 영상의 것이다 (#382) */
const BIG = 1.4
/** 짧은 영상(story/short.ts)의 벼락과 고리를 옮겨 온 것. 그 파일이 견줄 증거라 숫자까지 그대로 적는다. 때는 터진 뒤 흐른 시간으로 센다 */
class Short {
  private readonly storm = new Storm(land)
  private rings: { x: number; z: number; r: number; a: number; from: number; t: number }[] = []
  constructor(private readonly half: Marks) {}
  bolt(x: number, z: number) {
    const { storm } = this
    const here = storm.on(x, z, 0.8)
    const d = Math.hypot(x, z) || 1
    const out = 1 + Math.max(0, 1.5 - d) / d
    storm.burst(x * out, z * out, 0.55 * BIG)
    for (const [dx, dy] of [[-0.75, 0.6], [0.7, 0.75], [0.95, -0.1], [-0.6, -0.4]] as const) storm.leap(here, { x: here.x + dx * 0.7 * BIG, y: here.y + dy * 0.7 * BIG, z: here.z }, 0.1 * BIG, 0.4, 0, 1.4)
  }
  ring(x: number, z: number, r: number, a: number, from: number) {
    this.rings.push({ x, z, r, a, from, t: 0 })
  }
  step(dt: number) {
    this.storm.update(dt, { x: 0, z: 0 })
    for (const r of this.rings) r.t += dt
    this.rings = this.rings.filter((r) => r.t < 0.55)
  }
  draw(sheets: Sheets) {
    this.storm.stand({ x: 0, y: 0, z: 0 })
    this.storm.draw(sheets)
    for (const { x, z, r, a, from, t } of this.rings) {
      const [k, wide] = [t / 0.55, 0.36]
      const now = r * (1 - (1 - from) * Math.max(0, 1 - k / 0.4) ** 2)
      const base = { x, y: 0.06, z, turn: a, w: now + wide, h: now + wide, hue: LIGHT.aegis, near: 0.45 }
      this.half.add({ ...base, shape: [SHAPE.shock, now, wide * (1 - k * 0.5), k] })
      this.half.add({ ...base, y: base.y + 0.26, shape: [SHAPE.ring, now, wide * 0.3 * (1 - k * 0.8), 0], alpha: 0.7 * (1 - k * k) })
    }
  }
}

describe('사용자가 본 짧은 영상과 같은 빛', () => {
  it.each([['묠아', { bolt: 1, ring: 1, r: 39, from: 0.15 }], ['아묠', { bolt: 4, ring: null, r: 56, from: 0.62 }]] as const)('「%s」: 터진 뒤 흐른 시간이 같으면 고리는 영상의 것과 똑같고, 벼락은 크기만 1.4배다', (name, want) => {
    const clip = named(name)
    const old = paper()
    const short = new Short(old.sheets.half)
    const when = Object.fromEntries(bursts(clip).map(({ t, e }) => [e.relic, t]))
    let seen = 0
    play(clip, (marks, now) => {
      const was = now - 1 / 60
      if (now > 0) short.step(1 / 60)
      const at = (id: number | null, t: number) => (id === null ? [0, 0] : where(clip, id, t)).map((v) => v * METER) as [number, number]
      const due = (t: number) => t > was + 1e-9 && t <= now + 1e-9
      if (due(when.mjolnir!)) short.bolt(...at(want.bolt, when.mjolnir!))
      if (due(when.aegis!)) short.ring(...at(want.ring, when.aegis!), want.r * METER, 0, want.from)
      old.list.length = 0
      short.draw(old.sheets)
      // 판마다 그린 차례까지 같다. 다 옅어져 안 보이는 것은 뺀다: 꺼지는 때에 딱 맞은 장에 영상의 것은 옅기 0으로 한 장 더 남는다
      for (const on of ['ground', 'air', 'half'] as const) expect(gap(...[marks, old.list].map((l) => l.filter((m) => m.on === on && (m.alpha ?? 1) > 1e-6)) as [Drawn[], Drawn[]]), `${now.toFixed(3)}초 ${on}`).toBeLessThan(1e-6)
      seen += marks.length
    })
    expect(seen).toBeGreaterThan(300)
  })

  it('코앞에서 맞은 놈의 벼락도 영상의 1.4배다: 빛살은 베기가 지나는 데보다 바깥에서 튄다', () => {
    const { e } = bursts(named('묠 1'))[0]!
    for (const [x, y] of [[15, 0], [-9, 12]] as const) {
      const old = paper()
      const short = new Short(old.sheets.half)
      short.bolt(x * METER, y * METER)
      for (let i = 0; i < 6; i++) short.step(1 / 60)
      short.draw(old.sheets)
      const now = after({ ...e, x, y }, 0.1)
      expect(now.length).toBeGreaterThan(5)
      expect(gap(now, old.list), `${x}, ${y}`).toBeLessThan(1e-6)
    }
  })

  it.each([['묠 2', 2], ['묠 3', 3]] as const)('「%s」의 벼락은 확정한 7 · 8번 그림을 그린 코드(grow.ts bolts)가 그리는 것과 똑같다', (name, hops) => {
    const { e } = bursts(named(name))[0]!
    const [now, old] = [paper(), paper()]
    const [light, grow] = [newLight(now.sheets), new Grow({ add() {} }, land as Land)]
    Object.assign(grow, { sheets: old.sheets })
    const [run, home] = [{ hero: { x: 0, y: 0 }, foes: [], fist: null }, { x: 0, z: 0 }]
    let seen = 0
    // 번개가 다시 꺾이는 때에 딱 맞은 장은 반올림에 갈린다: 그런 장이 없는 걸음으로 튼다
    const dt = 0.0161
    for (let i = 0; i < 30; i++) {
      light.update(run, i ? [] : [e], dt)
      grow.update(dt, home)
      if (!i) grow.bolts([[e.x, e.y] as const, ...e.hops.map((h) => h.to)].map(([x, y]) => ({ x, y, hp: 1 })), FISTS[hops]!)
      now.list.length = old.list.length = 0
      light.draw(run)
      grow.draw()
      expect(gap(...[now.list, old.list].map((l) => l.filter((m) => (m.alpha ?? 1) > 1e-6)) as [Drawn[], Drawn[]]), `${i}째 장`).toBeLessThan(1e-6)
      seen += now.list.length
    }
    expect(seen).toBeGreaterThan(200)
  })

  it('벼락에 박힌 금빛이 LIGHT 의 것과 같다', () => expect(LIGHT.mjolnir).toEqual(GOLD))
})

describe('조각마다의 빛', () => {
  it('묠니르: 옆으로 건너가는 줄이 0 · 1 · 3개고, 줄마다 앞 줄의 끝에서 시작한다. 둘째는 굵은 한 줄이다', () => {
    for (const [name, wide] of [['묠 1', []], ['묠 2', [0.17]], ['묠 3', [0.1, 0.1, 0.1]]] as const) {
      const { e } = bursts(named(name))[0]!
      const bolts = after(e, 0.1).filter((m) => m.shape[0] === SHAPE.bolt)
      // 맞은 몸에서 튀는 잔줄기 넷 다음에 건너가는 줄이 온다
      const lines = bolts.slice(4)
      expect(bolts.slice(0, 4).every((m) => m.w < 0.55 && ends(m).some((p) => apart(p, flat([e.x, e.y])) < 1e-6)), name).toBe(true)
      expect(lines, name).toHaveLength(wide.length)
      let from = flat([e.x, e.y])
      lines.forEach((m, i) => {
        const [a, b] = ends(m)
        expect(apart(a, from), `${name}: ${i + 1}째 줄의 시작`).toBeLessThan(1e-6)
        expect(apart(b, flat(e.hops[i]!.to)), `${name}: ${i + 1}째 줄의 끝`).toBeLessThan(1e-6)
        // 가늘어지기 앞의 굵기
        const k = (0.1 - (i + 1) * 0.02) / 0.34
        expect(m.shape[2] / (1 - k * 0.7), name).toBeCloseTo(wide[i]!, 6)
        from = b
      })
    }
  })

  it('아이기스: 첫 조각은 주먹이 나간 쪽 반에만, 둘째부터는 온 둘레에 있다. 가운데는 5m를 넘지 않는다', () => {
    const ring = (name: string) => {
      const { e } = bursts(named(name)).find(({ e }) => e.relic === 'aegis')!
      return { e, list: after(e, 0.25).filter((m) => m.shape[0] === SHAPE.shock) }
    }
    for (const [name, on] of [['아 1', 'half'], ['아 2', 'ground'], ['아 3', 'ground'], ['5m 한도', 'half']] as const) {
      const { e, list } = ring(name)
      expect(list, name).toHaveLength(1)
      const [m] = list as [Drawn]
      expect([m.on, m.turn ?? e.a], name).toEqual([on, e.a])
      expect(m.shape[1], name).toBeCloseTo(e.r * METER, 5)
      expect(Math.hypot(m.x, m.z), name).toBeLessThanOrEqual(5)
      expect(Math.hypot(m.x, m.z) + m.shape[1], name).toBeLessThanOrEqual(FIST_RULE.edge * METER + 1e-6)
    }
    // 반만 있는 판은 왼쪽 반이 접혀 있다: 겨눈 쪽(+x)만 남는다. 뒤의 둘은 신의 빛(god-light.ts)의 것이라 통째다
    const made: { geometry: { getAttribute(name: string): { count: number; getX(i: number): number } } }[] = []
    new FistLight({ add: (m) => void made.push(m as never) }, land)
    const reach = made.map(({ geometry }) => { const p = geometry.getAttribute('position'); return Array.from({ length: p.count }, (_, i) => p.getX(i)) })
    expect(reach.map((xs) => [Math.min(...xs), Math.max(...xs)])).toEqual([[-1, 1], [-1, 1], [0, 1], [-1, 1], [-1, 1]])
  })

  it('아이기스: 반 고리는 주먹이 나간 쪽으로 돌아 있다. 반이든 온 것이든 굵기가 같고, 내 둘레의 것은 크게, 놈 둘레의 것은 그놈에게서 작게 나선다', () => {
    const rings = PUNCHES.flatMap((clip) => bursts(clip).flatMap(({ e }) => (e.relic === 'aegis' ? [{ who: clip.name, e }] : [])))
    // 편은 거의 모두 오른쪽을 친다. 다른 쪽을 보는 것은 「니 3」의 되부른 고리다
    expect(rings.some(({ e }) => e.half && Math.abs(e.a) > 1)).toBe(true)
    expect(new Set(rings.map(({ e }) => `${e.half} ${e.from === null}`)).size).toBe(4)
    for (const { who, e } of rings) {
      const [m] = after(e, 0).filter((m) => m.shape[0] === SHAPE.shock) as [Drawn]
      expect([m.on, m.turn], who).toEqual(e.half ? ['half', e.a] : ['ground', undefined])
      expect(m.shape[1] / (e.r * METER), who).toBeCloseTo(e.from === null ? 0.62 : 0.15, 6)
      expect(m.shape[2], who).toBeCloseTo(0.36, 6)
    }
  })

  it('아이기스의 셋째: 고리 안의 지워진 탄에서만 파란 알갱이가 튄다', () => {
    const clip = named('아 3')
    const { e } = bursts(clip)[0]!
    const crumbs = after(e, 0.15).filter((m) => m.shape[0] === SHAPE.orb)
    expect(e.wiped).toHaveLength(2)
    expect(crumbs.length).toBeGreaterThan(8)
    // 탄은 규칙의 자리보다 4만큼 아래에 그려진다 (danger.ts)
    const near = (m: Mark, [x, y]: readonly [number, number]) => Math.hypot(m.x - x * METER, m.z - (y + 4) * METER)
    for (const m of crumbs) {
      expect(Math.min(...e.wiped.map((w) => near(m, w)))).toBeLessThan(0.6)
      expect(m.hue).toEqual(LIGHT.aegis)
    }
    for (const w of e.wiped) expect(crumbs.some((m) => near(m, w) < 0.6)).toBe(true)
    const left = clip.shots.filter(([x, y]) => !e.wiped.some((w) => w[0] === x && w[1] === y))
    expect(left).toHaveLength(1)
    expect(Math.min(...crumbs.map((m) => near(m, left[0]!)))).toBeGreaterThan(1)
  })

  it('알갱이는 탄이 그려져 있던 바로 그 자리에서 튀기 시작한다', () => {
    const { e } = bursts(named('아 3'))[0]!
    const crumbs = after(e, 0).filter((m) => m.shape[0] === SHAPE.orb)
    expect(crumbs.length).toBeGreaterThan(8)
    // 탄은 규칙의 자리보다 4만큼 아래에, 땅에서 0.55m 떠서 그려진다 (danger.ts)
    for (const m of crumbs) expect(Math.min(...e.wiped.map(([x, y]) => Math.hypot(m.x - x * METER, m.y - 0.55, m.z - (y + 4) * METER)))).toBeLessThan(1e-6)
  })

  /** 초승달의 점들: 판의 가운데에서 잰 (가로, 세로)와 그 자리의 두께. 자라는 동안에는 자란 데까지만이다 (marks.ts sickle) */
  const crescent = (m: Mark) => {
    const [[, R, fat, c], turn] = [m.shape, m.turn!]
    const head = Math.min(0.3 + c * 1.7, 1)
    const out: [u: number, v: number, thick: number][] = []
    for (let i = 0; i <= 80; i++) {
      const w = ((i / 40) * head - 1) * CURL
      const thick = 0.05 + fat * head * Math.sin((Math.PI * i) / 80)
      for (let j = 0; j <= 12; j++) {
        const r = R - (thick * j) / 12
        const [u, v] = [r * Math.sin(w), (R * (1 + Math.cos(CURL))) / 2 - r * Math.cos(w)]
        out.push([u * Math.cos(turn) - v * Math.sin(turn), u * Math.sin(turn) + v * Math.cos(turn), thick])
      }
    }
    return out
  }
  /** 날이 땅에서 차지하는 자리들 (미터): 누운 날은 덮은 데이고, 선 날은 선 자리에서 좌우로 뻗은 만큼이다 */
  const cover = (m: Drawn) => crescent(m).map(([u, v]) => [m.x + u, m.z + (m.on === 'ground' ? v : 0)] as const)
  /** 날이 화면에서 차지하는 자리들: 나의 발에서 오른쪽과 위로 잰 미터, 그 자리의 두께 */
  const seen = (m: Drawn) => crescent(m).map(([u, v, thick]) => [m.x + u, m.on === 'ground' ? m.y * RISE - (m.z + v) * DEEP : m.y * RISE - m.z * DEEP + v, thick] as const)
  /** 구운 몸과 그 테가 화면에서 덮는 넓이 (미터): 발치에서 이 높이까지는 좌우로 이만큼이다 */
  const SELF = [[0.3, 0.39], [0.7, 0.44], [1.1, 0.49], [1.3, 0.42], [1.66, 0.28]] as const
  const hidden = (x: number, up: number) => up >= -0.06 && Math.abs(x) <= (SELF.find(([top]) => up < top)?.[1] ?? 0)
  /** 몸 밖으로 보이는 몫 */
  const shown = (m: Drawn) => {
    const all = seen(m)
    return all.reduce((n, [x, up, thick]) => n + (hidden(x, up) ? 0 : thick), 0) / all.reduce((n, [, , thick]) => n + thick, 0)
  }
  /** 땅의 점에서 규칙이 맞히는 넓이(나에게서 a 쪽으로 r 미터, 양쪽으로 arcHalf)까지의 거리 */
  const beyond = ([x, z]: readonly [number, number], a: number, r: number) => {
    const [d, turn] = [Math.hypot(x, z), Math.atan2(z, x) - a]
    const off = Math.max(0, Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) - FIST_GUESS.arcHalf)
    const along = d * Math.cos(off)
    return Math.hypot(along - Math.min(r, Math.max(0, along)), d * Math.sin(off))
  }
  const ALL = Array.from({ length: 36 }, (_, i) => ((i * 10 - 180) * Math.PI) / 180)
  const blades = (name: string) => {
    const { t, e } = bursts(named(name)).find(({ e }) => e.relic === 'hermes')!
    // 0.11초에 다 뻗는다
    return { t, e, list: after(e, 0.12).filter((m) => m.shape[0] === SHAPE.sickle) }
  }
  /** 첫 조각의 신발이 a 쪽으로 r (규칙의 길이) 떨어진 놈을 친 것. 놈은 겨눈 줄에서 off 만큼 벗어나 있다 */
  const one = (a: number, r: number, off = 0): FistBurst => ({ ...blades('신 1').e, a, arcs: [{ a, r, stop: 1 }], hits: [{ id: 1, x: Math.cos(a + off) * r, y: Math.sin(a + off) * r, dead: false }] })
  const blade = (e: FistEvent, t: number) => {
    const list = after(e, t, 100)
    expect(list).toHaveLength(1)
    return list[0]!
  }
  it('신발: 첫 조각의 날은 맞은 놈에게 하나 서고, 둘째는 4.7m까지 누워 뻗고, 셋째는 등 뒤로도 뻗는다', () => {
    const [stood, ...rest] = blades('신 1').list as [Drawn, ...Drawn[]]
    expect([stood.on, rest.length, stood.hue]).toEqual(['air', 0, LIGHT.hermes])
    for (const [name, ways] of [['신 2', [0]], ['신 3', [0, Math.PI]]] as const) {
      const { list } = blades(name)
      expect(list.map((m) => m.turn), name).toEqual(ways)
      for (const m of list) {
        const along = cover(m).map(([x, z]) => x * Math.cos(m.turn!) + z * Math.sin(m.turn!))
        expect([Math.min(...along), Math.max(...along)].map((v) => +v.toFixed(2)), name).toEqual([0.55, +(90 * METER).toFixed(2)])
        expect([m.on, m.hue]).toEqual(['ground', LIGHT.hermes])
      }
    }
  })

  it('고른 그림(②)의 치수 그대로다: 두께 0.58m, 굽은 정도 0.8, 반지름 2.89m, 두 끝은 한쪽으로 0.3m, 가운데는 반대쪽으로 0에서 0.58m', () => {
    const m = blades('신 2').list[0]!
    expect([CURL, m.shape[2]]).toEqual([0.8, 0.58])
    // 규칙의 90은 4.68m라 그림(4.7m)보다 1cm 작다
    expect(Math.abs(m.shape[1] - 2.89)).toBeLessThan(0.015)
    const all = cover(m)
    const across = (from: number, to: number) => all.filter(([x]) => x >= from && x <= to).map(([, z]) => z)
    expect(Math.max(...across(0, 0.6))).toBeCloseTo(0.3, 1)
    expect(Math.max(...across(4.6, 5))).toBeCloseTo(0.3, 1)
    const middle = across(2.55, 2.65)
    // 선의 굵기 0.05가 두께에 더해진다
    expect(Math.max(...middle)).toBeCloseTo(0.05, 1)
    expect(Math.min(...middle)).toBeCloseTo(-0.58, 1)
  })

  // 땅에 누운 짧은 날은 떼의 발치에 묻혔다: 이어진 스물네 번에서 보인 넓이의 가운데 값이 217픽셀이었다 (#382)
  it('첫 조각의 날은 나에게서 날아가 0.11초에 맞은 놈에게 닿고, 거기 선다. 놈이 겨눈 줄에서 벗어나 있으면 놈이 선 데로 간다', () => {
    for (const a of ALL)
      for (const [r, off] of [[10, 0], [20, 0.2], [45, -0.25], [88, 0.25]] as const) {
        const e = one(a, r, off)
        const foe = [Math.cos(a + off) * r * METER, Math.sin(a + off) * r * METER] as const
        const away = [0, 0.03, 0.06, 0.09, 0.11, 0.2].map((t) => (({ x, z }) => Math.hypot(x - foe[0], z - foe[1]))(blade(e, t)))
        if (r > 20) for (const i of [1, 2, 3]) expect(away[i]!, `${a} ${r}`).toBeLessThan(away[i - 1]! - 0.01)
        expect(away[4], `${a} ${r}`).toBeLessThan(0.26)
        expect(away[5], `${a} ${r}`).toBeCloseTo(away[4]!, 6)
        // 막 나온 때는 내 곁이다
        expect((({ x, z }) => Math.hypot(x, z))(blade(e, 0)), `${a} ${r}`).toBeCloseTo(0.55, 6)
      }
  })

  it('땅에서 재면 첫 조각의 날은 언제나 규칙이 맞히는 넓이에서 0.6m 안에 있다. 등은 나가는 쪽을 보고, 안쪽은 오목하다', () => {
    for (const a of ALL)
      for (const r of [8, 10, 14, 20, 30, 50, 90])
        for (const t of [0.02, 0.06, 0.12, 0.2]) {
          const m = blade(one(a, r), t)
          expect(Math.max(...cover(m).map((p) => beyond(p, a, r * METER))), `${a} ${r} ${t}초`).toBeLessThan(0.6)
          // 판의 아래쪽이 등이다: 곧장 위아래가 아니면 가로로 나가는 쪽을 본다
          if (Math.abs(Math.cos(a)) > 0.01) expect(Math.sin(m.turn!) * Math.sign(Math.cos(a)), `${a}`).toBeGreaterThan(0.9)
          const [, R, fat] = m.shape
          expect(fat).toBeLessThan(R * (1 - Math.cos(CURL)))
        }
  })

  it('첫 조각의 날은 어느 쪽을 쳐도 반 넘게 나의 몸 밖으로 보인다. 겹친 데는 나의 짙은 테 뒤이고, 비켜나면 맞은 몸의 앞이다', () => {
    for (const a of ALL)
      for (const r of [8, 10, 14, 20, 30, 45, 70]) {
        const m = blade(one(a, r), 0.12)
        const who = `${Math.round((a * 180) / Math.PI)}도 ${r}`
        expect(shown(m), who).toBeGreaterThan(0.5)
        // 테는 몸보다 0.4m 뒤에 그려지고, 몸은 앞뒤로 0.25m 두껍다
        const deep = m.z * RISE + m.y * DEEP + m.near!
        const over = seen(m).reduce((n, [x, up, thick]) => n + (hidden(x, up) && deep > HERO_NEAR - 0.65 + Math.max(0, up / RISE) * DEEP ? thick : 0), 0) / seen(m).reduce((n, [, , thick]) => n + thick, 0)
        expect(over, who).toBeLessThan(0.05)
        const far = Math.abs(m.x) > 0.9 || m.z * DEEP - m.y * RISE > 0.9
        // 키가 2m 남짓인 몸이 카메라 쪽으로 나오는 만큼보다 앞이다
        if (far) expect(m.near, who).toBeGreaterThan(2.3 * DEEP)
      }
  })

  it('멈춘 놈이 없으면 첫 조각의 날은 처음 겨눈 놈이 쓰러진 데로 간다. 4.7m를 다 가지 않는다. 치우면 그 자리를 잊고, 모르면 주먹이 닿는 데까지다', () => {
    const none = (a: number): FistBurst => ({ ...blades('신 1').e, a, from: 7, hits: [], arcs: [{ a, r: FIST_RULE.arc, stop: null }] })
    /** (x, y)에 서 있던 7이 쓰러진 뒤 wait 초에 터진 날이 닿은 자리 */
    const land7 = (a: number, x: number, y: number, wait: number, clear = false) => {
      const { list, sheets } = paper()
      const light = newLight(sheets)
      const run = (foes: FistRun['foes']): FistRun => ({ hero: { x: 0, y: 0 }, foes, fist: null })
      // 쓰러지기 앞에 걸어온다: 마지막으로 선 데가 맞는 자리다
      for (const k of [3, 2, 1]) light.update(run([{ id: 7, x: x * k, y: y * k, hp: 1 }, { id: 8, x: -x, y: 9, hp: 1 }]), [], 1 / 60)
      for (let i = 0; i < Math.round(wait * 60); i++) light.update(run([]), [], 1 / 60)
      if (clear) light.clear()
      light.update(run([]), [none(a)], 1 / 60)
      for (let i = 0; i < 7; i++) light.update(run([]), [], 1 / 60)
      light.draw(run([]))
      expect(list).toHaveLength(1)
      return list[0]!
    }
    for (const a of ALL)
      for (const d of [10, 20, 40]) {
        const m = land7(a, Math.cos(a) * d, Math.sin(a) * d, 0.35)
        expect(Math.hypot(m.x - Math.cos(a) * d * METER, m.z - Math.sin(a) * d * METER), `${a} ${d}`).toBeLessThan(0.26)
        // 그놈이 있던 데에서 0.6m 더 간 데까지만이다
        expect(Math.max(...cover(m).map((p) => beyond(p, a, d * METER))), `${a} ${d}`).toBeLessThan(0.6)
      }
    for (const m of [land7(0, 20, 0, 0.35, true), blade(none(0), 0.12)]) expect([m.x, m.z].map((v) => +v.toFixed(2))).toEqual([+(FIST_RULE.reach * METER + 0.15).toFixed(2), 0])
  })

  it('겨눈 놈이 규칙이 맞히는 끝보다 멀리 서 있으면 진짜 주먹의 날은 그 끝에서 멎고, 미리 나가는 주먹의 날은 그놈까지 간다', () => {
    const far = (a: number, d: number, ghost: boolean) => {
      const { list, sheets } = paper()
      const light = newLight(sheets)
      const foe = { id: 7, x: Math.cos(a) * d, y: Math.sin(a) * d, hp: 1 }
      const run: FistRun = { hero: { x: 0, y: 0 }, foes: [foe], fist: null }
      const e: FistBurst = { ...blades('신 1').e, a, from: 7, hits: [], arcs: [{ a, r: FIST_RULE.arc, stop: null }], ghost }
      light.update(run, [e], 1 / 60)
      for (let i = 0; i < 7; i++) light.update(run, [], 1 / 60)
      light.draw(run)
      expect(list).toHaveLength(1)
      return { out: Math.hypot(list[0]!.x, list[0]!.z), away: Math.hypot(list[0]!.x - foe.x * METER, list[0]!.z - foe.y * METER) }
    }
    for (const a of ALL)
      for (const d of [91, 94, FIST_RULE.edge]) {
        const [real, ghost] = [far(a, d, false), far(a, d, true)]
        expect(real.out, `${a} ${d}`).toBeLessThan(4.69)
        expect(real.out, `${a} ${d}`).toBeGreaterThan(4.6)
        expect(ghost.away, `${a} ${d}`).toBeLessThan(0.26)
      }
  })

  it('쓰러져 나는 몸에게 터진 첫 조각의 날은 서 있던 자리가 아니라 그 몸의 자리와 높이로 간다', () => {
    for (const a of ALL) {
      const { list, sheets } = paper()
      const light = newLight(sheets)
      light.high = (id) => (id === 7 ? 0.9 : 0)
      const at = (d: number) => ({ id: 7, x: Math.cos(a) * d, y: Math.sin(a) * d, hp: 0 })
      const run = (foes: FistRun['foes'], air: FistRun['foes']): FistRun => ({ hero: { x: 0, y: 0 }, foes, fist: { book: ['hermes'], god: null, air } })
      light.update(run([at(20)], []), [], 1 / 60)
      // 20에 서 있다가 맞고 날아 60에 가 있다
      for (const d of [30, 45, 60]) light.update(run([], [at(d)]), [], 1 / 60)
      const e: FistBurst = { ...blades('신 1').e, a, from: 7, hits: [], arcs: [{ a, r: FIST_RULE.arc, stop: null }] }
      light.update(run([], [at(60)]), [e], 1 / 60)
      for (let i = 0; i < 7; i++) light.update(run([], []), [], 1 / 60)
      light.draw(run([], []))
      const [m] = list
      expect(Math.hypot(m!.x - at(60).x * METER, m!.z - at(60).y * METER), `${a}`).toBeLessThan(0.26)
      // 땅에서 같은 쪽을 친 것보다 그만큼 높다
      expect(m!.y - blade(one(a, 60), 0.12).y, `${a}`).toBeCloseTo(0.9, 6)
    }
  })

  it('첫 조각의 신발이 떠 있는 놈을 치면 그 높이에서다', () => {
    const at = (high: number) => {
      const { list, sheets } = paper()
      const light = newLight(sheets)
      light.high = (id) => (id === 1 ? high : 9)
      const run = { hero: { x: 0, y: 0 }, foes: [], fist: null }
      light.update(run, [one(0, 30)], 1 / 60)
      for (let i = 0; i < 7; i++) light.update(run, [], 1 / 60)
      light.draw(run)
      return list[0]!.y
    }
    expect(at(1.4) - at(0)).toBeCloseTo(1.4, 6)
  })

  it('신발의 날은 네모난 판에 다 담기고, 0.26초에 꺼진다', () => {
    const long = blades('신 2').e
    for (const a of ALL)
      for (const e of [one(a, 20), { ...long, a, arcs: [{ a, r: FIST_RULE.arc, stop: null }] }]) {
        const m = blade(e, 0.1)
        // 판이 좁거나 낮으면 날의 끝이나 등이 곧게 잘린다. 0.1m 는 짙은 테의 몫이다
        const [c, s] = [Math.cos(m.turn!), Math.sin(m.turn!)]
        for (const [u, v] of crescent(m)) {
          expect(Math.abs(u * c + v * s) + 0.1).toBeLessThan(m.w)
          expect(Math.abs(v * c - u * s) + 0.1).toBeLessThan(m.h)
        }
        expect([0.25, 0.27].map((t) => after(e, t, 100).length)).toEqual([1, 0])
      }
  })

  // 긴 호도 곧장 위로 치면 가까운 반이 나의 몸 뒤에 든다 (#382)
  it('위로 뻗은 긴 호는 막 나온 때도 뻗은 때도 반 넘게 몸 밖이고, 규칙이 맞히는 넓이에서 옆으로 0.6m 넘게 벌어지지 않는다. 위쪽이 아니면 겨눈 줄에 그대로 있고, 맞은 몸의 앞 · 나의 몸의 뒤에 있다', () => {
    const { e } = blades('신 2')
    const arc = (a: number, t: number) => blade({ ...e, a, arcs: [{ a, r: FIST_RULE.arc, stop: null }] }, t)
    for (let deg = -45; deg <= 45; deg += 5)
      for (const t of [0.04, 0.12]) {
        const a = ((deg - 90) * Math.PI) / 180
        const m = arc(a, t)
        expect(shown(m), `${deg}도 ${t}초`).toBeGreaterThan(0.5)
        expect(Math.max(...cover(m).map((p) => beyond(p, a, FIST_RULE.arc * METER))), `${deg}도 ${t}초`).toBeLessThan(0.6)
      }
    const plain = arc(0, 0.1)
    for (const deg of [-136, -44, 0, 90, 180]) {
      const a = (deg * Math.PI) / 180
      const m = arc(a, 0.1)
      const [along, aside] = [m.x * Math.cos(a) + m.z * Math.sin(a), m.z * Math.cos(a) - m.x * Math.sin(a)]
      expect([along, aside].map((v) => +v.toFixed(9)), `${deg}도`).toEqual([plain.x, plain.z].map((v) => +v.toFixed(9)))
      expect(m.near).toBeGreaterThan(2.3 * DEEP)
      expect(m.near).toBeLessThan(HERO_NEAR)
    }
  })

  it('신발에 맞은 놈의 몸 가운데는 모두 다 뻗은 날에서 0.6m 안에 있다', () => {
    const far: { who: string; gap: number }[] = []
    for (const clip of PUNCHES)
      for (const { e } of bursts(clip).filter(({ e }) => e.relic === 'hermes' && !e.ghost)) {
        const all = after(e, 0.12).filter((m) => m.shape[0] === SHAPE.sickle).flatMap(cover)
        for (const h of e.hits) far.push({ who: `${clip.name}의 ${h.id}`, gap: Math.min(...all.map(([x, z]) => Math.hypot(x - h.x * METER, z - h.y * METER))) })
      }
    far.sort((a, b) => b.gap - a.gap)
    expect(far.length).toBeGreaterThan(20)
    expect(far[0]!.gap).toBeLessThan(0.6)
  })
})

describe('니케의 옆 주먹', () => {
  const sides = (clip: Clip) => clip.steps.flatMap((s) => s.events).find((e) => e.type === 'fistSides')!
  it('「니 1」: 좁은 날 둘이 규칙이 겨눈 두 쪽에 있고, 맞은 13과 14를 덮고 등 뒤의 12는 안 덮는다. 뒤에서 앞으로 돈다', () => {
    const clip = named('니 1')
    const e = sides(clip)
    let seen = 0
    play(clip, (marks, t) => {
      const blades = marks.filter((m) => m.shape[0] === SHAPE.flank)
      if (!blades.length) return
      expect(blades.map((m) => m.shape[2] % 2)).toEqual(e.sides.map((a) => laid(a, 0) % 2))
      /** 그놈이 선 쪽을 날의 가운데에서 잰 각 */
      const off = (id: number, m: Mark) => {
        const [x, y] = where(clip, id, 0)
        const d = laid(Math.atan2(y, x), 0) - m.shape[2]
        return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)))
      }
      const [one, two] = blades as [Drawn, Drawn]
      const [p, q] = e.sides[0]! > 0 ? [13, 14] : [14, 13]
      expect([off(p, one) < FLANK, off(q, two) < FLANK, off(12, one) < FLANK, off(12, two) < FLANK], `${t.toFixed(3)}초`).toEqual([true, true, false, false])
      // 뒤에서 앞으로: 왼쪽 날은 각이 작아지는 쪽, 오른쪽 날은 커지는 쪽으로 돈다. 굵은 앞끝이 뒤에 남으면 안 맞은 등 뒤의 놈을 덮는다
      expect([one.shape[3] > 1.5, two.shape[3] < 1.5]).toEqual([true, true])
      seen++
    })
    expect(seen).toBeGreaterThan(8)
  })
  it('한 번 더 친 날은 맞은 놈이 선 쪽으로 난다', () => {
    const again = cues(named('혼자 온 덩치')).find((e) => e.type === 'fistSides')!
    for (const [x, y] of [[20, 0], [10, -25], [-15, 18]] as const) {
      const blades = after({ ...again, hits: [{ ...again.hits[0]!, x, y }] }, 0.1)
      expect(blades).toHaveLength(1)
      expect(blades[0]!.shape[2], `${x}, ${y}`).toBeCloseTo(laid(Math.atan2(y, x), blades[0]!.turn!), 6)
    }
  })
  it('날은 걷는 몸을 따라간다', () => {
    const { list, sheets } = paper()
    const light = newLight(sheets)
    const run = { hero: { x: 0, y: 0 }, foes: [], fist: null }
    light.update(run, [sides(named('니 1'))], 1 / 60)
    for (let i = 1; i < 9; i++) {
      light.update(run, [], 1 / 60)
      list.length = 0
      light.draw(run, { x: i * 0.1, y: 0, z: i * -0.05, yaw: 0 })
      for (const m of list) expect([m.x, m.z]).toEqual([i * 0.1, i * -0.05])
    }
    expect(list).toHaveLength(2)
  })
  it('「니 2」: 돌아온 체력은 주먹이 닿은 뒤에 쓰러진 14에게서 떠올라, 0.5초까지 나의 가슴으로 다 든다. 걸어가면 따라오고, 가슴에 닿기 앞에 옅어진다. 깨진 조각이 아니라 가는 꼬리를 끄는 둥근 알갱이다', () => {
    const clip = named('니 2')
    for (const walk of [0, 1.2]) {
      const { list, sheets } = paper()
      const light = newLight(sheets)
      const from = where(clip, 14, 0).map((v) => v * METER) as [number, number]
      const seen: { t: number; to14: number; toMe: number; over: number; alpha: number }[] = []
      let tailed = 0
      for (let i = 0; i < 60; i++) {
        const [was, t] = [(i - 1) / 60, i / 60]
        light.update(runAt(clip, t), clip.steps.filter((s) => s.t > was + 1e-9 && s.t <= t + 1e-9).flatMap((s) => s.events), 1 / 60)
        list.length = 0
        const me = { x: walk * t, y: 0, z: 0, yaw: 0 }
        light.draw(runAt(clip, t), me)
        const [orbs, tails] = [SHAPE.orb, SHAPE.streak].map((s) => list.filter((m) => m.shape[0] === s && m.hue === LIGHT.nike)) as [Drawn[], Drawn[]]
        // 꼬리는 저마다 바로 앞의 알갱이 것이다
        for (const m of tails) {
          const orb = list[list.indexOf(m) - 1]!
          expect([orbs.includes(orb), orb.shape[1]! > 0.19, m.shape[2]! < orb.shape[1]! / 5, m.shape[3], m.alpha! < orb.alpha!]).toEqual([true, true, true, 0, true])
          expect(m.w).toBeGreaterThan(0.02)
          tailed++
        }
        for (const m of orbs) seen.push({ t, alpha: m.alpha!, to14: Math.hypot(m.x - from[0], m.z - from[1]), toMe: Math.hypot(m.x - me.x, m.y - 0.95, m.z), over: m.z * RISE + m.y * DEEP + m.near! - 0.95 * DEEP - HERO_NEAR })
      }
      const [first, last] = [seen[0]!, seen.at(-1)!]
      expect(first.t).toBeGreaterThan(0.08)
      expect(first.t).toBeLessThan(0.12)
      expect(first.to14).toBeLessThan(0.3)
      expect(last.t).toBeGreaterThan(0.45)
      expect(last.t).toBeLessThan(0.5)
      expect(last.toMe).toBeLessThan(0.3)
      // 다 와서는 당겨 그린 몸의 앞에 있다: 뒤로 들면 누가 받았는지 안 보인다
      expect(seen.slice(-3).every((s) => s.over > 0.3)).toBe(true)
      expect(seen.length).toBeGreaterThan(60)
      expect(tailed).toBeGreaterThan(40)
      // 또렷한 채로 가슴에 닿으면 내가 맞은 것처럼 보인다
      const close = seen.filter((s) => s.toMe < 0.25)
      expect(close.length).toBeGreaterThan(5)
      expect(Math.max(...close.map((s) => s.alpha))).toBeLessThan(0.6)
      expect(Math.max(...seen.map((s) => s.alpha))).toBe(1)
    }
  })
})

describe('미리 나가는 주먹', () => {
  const early = PUNCHES.filter((c) => c.name.startsWith('미리'))
  const drawn = (clip: Clip) => {
    const out: Drawn[][] = []
    play(clip, (marks) => out.push(marks))
    return out
  }
  it('다섯 모두 진짜와 같은 표시이고, 비치는 정도만 절반이다', () => {
    expect(early.flatMap(bursts).map(({ e }) => [e.relic, e.ghost])).toEqual([['mjolnir', true], ['aegis', true], ['hermes', true], ['mjolnir', true], ['aegis', true]])
    for (const clip of early) {
      const real = { ...clip, steps: clip.steps.map((s) => ({ ...s, events: s.events.map((e) => ('ghost' in e ? { ...e, ghost: false } : e)) })) } as Clip
      const [pale, solid] = [clip, real].map((c) => drawn(c).map((marks) => marks.filter((m) => m.shape[0] !== SHAPE.cut))) as [Drawn[][], Drawn[][]]
      expect(pale.flat().length, clip.name).toBeGreaterThan(10)
      pale.forEach((marks, i) => {
        expect(gap(marks, solid[i]!.map((m) => ({ ...m, alpha: (m.alpha ?? 1) / 2 }))), `${clip.name} ${i}장`).toBeLessThan(1e-9)
      })
    }
  })
  it('주먹의 날이 하나씩 비친다. 메긴교르드를 고르는 동안에는 3.7m로 넓고, 나머지는 2.4m다', () => {
    const far = early.map((clip) => {
      const blades = drawn(clip).map((marks) => marks.filter((m) => m.shape[0] === SHAPE.cut))
      expect(Math.max(...blades.map((l) => l.length)), clip.name).toBe(1)
      expect(blades.flat().length, clip.name).toBeGreaterThan(8)
      // 진짜 주먹의 날처럼 0.045초 뒤의 첫 장부터 보인다
      const wait = blades.findIndex((l) => l.length) / 60 - clip.steps.find((s) => s.events.some((e) => e.type === 'fistPeek'))!.t
      expect([wait > 0.045 - 1e-6, wait < 0.045 + 1 / 60], `${clip.name} ${wait.toFixed(3)}초`).toEqual([true, true])
      for (const m of blades.flat()) expect([m.alpha, m.hue]).toEqual([0.5, MOON])
      return +blades.flat()[0]!.shape[1].toFixed(2)
    })
    expect(Object.fromEntries(early.map((c, i) => [c.name, far[i]]))).toEqual({ '미리 묠니르': 2.38, '미리 아이기스': 2.38, '미리 신발': 2.38, '미리 메긴교르드': 3.73, '미리 니케': 2.38 })
  })
})

it('빛깔은 유물 넷의 것과 옅은 니케, 비치는 주먹의 달빛뿐이고, 주인공의 옷인 붉은색도 적의 불인 청록도 아니다. 번져서 옅어진 빛도 그렇다', () => {
  const used = new Set<string>()
  for (const clip of PUNCHES) play(clip, (marks) => marks.forEach((m) => used.add(String(m.hue))))
  expect([...used].sort()).toEqual([LIGHT.mjolnir, LIGHT.aegis, LIGHT.hermes, LIGHT.nike, LIGHT.nike.map((c) => c * 0.6), MOON].map(String).sort())
  for (const [id, light] of Object.entries(LIGHT)) {
    // 번진 빛은 세기의 비율 그대로 옅어진다
    for (const top of [1, 0.5]) {
      const [r, g, b] = light.map((c) => ((v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))((c / Math.max(...light)) * top)) as [number, number, number]
      const [hi, lo] = [Math.max(r, g, b), Math.min(r, g, b)]
      if ((hi - lo) / hi < 0.3) continue
      const hue = (60 * (hi === r ? (g - b) / (hi - lo) : hi === g ? (b - r) / (hi - lo) + 2 : (r - g) / (hi - lo) + 4) + 360) % 360
      expect(hue > 16 && hue < 340, `${id} 빨강 ${hue.toFixed()}`).toBe(true)
      expect(hue < 160 || hue > 195, `${id} 청록 ${hue.toFixed()}`).toBe(true)
    }
  }
})

describe('한꺼번에 켜는 수와 때', () => {
  /** 「한도 열넷」을 every 초마다 여덟 번 겹쳐 튼다. 한 장에 켜진 터짐의 가장 많은 수와, 주먹마다 처음 터진 유물의 잔줄기가 모자란 장의 수 */
  const heap = (every: number) => {
    const clip = named('한도 열넷')
    const [{ t: at, e: first }] = bursts(clip) as [{ t: number; e: FistBurst }]
    let [most, short] = [0, 0]
    play(clip, (marks, t, light) => {
      most = Math.max(most, (light as unknown as { blasts: unknown[] }).blasts.length)
      const twigs = marks.filter((m) => m.shape[0] === SHAPE.bolt && m.w < 0.55 && ends(m).some((p) => apart(p, flat([first.x, first.y])) < 1e-6)).length
      // 잔줄기 넷은 0.3초 산다. 켜지고 꺼지는 언저리의 한 장은 빼고 센다
      const alive = Array.from({ length: 8 }, (_, i) => t - i * every - at).filter((age) => age > 1 / 60 && age < 0.3 - 1 / 60).length
      if (twigs < alive * 4) short++
    }, { every, laps: 8 })
    return { most, short }
  }
  it.each([0.39, 0.2])('「한도 열넷」을 %f초마다 겹쳐 틀어도 열넷을 넘지 않고, 그 주먹에서 처음 터진 유물은 빠지지 않는다', (every) => {
    const { most, short } = heap(every)
    expect(most).toBeGreaterThan(8)
    expect(most).toBeLessThanOrEqual(FIST_RULE.live)
    expect(short).toBe(0)
  })
  it('한도를 끄면 0.2초마다 겹친 것은 열넷을 넘는다: 위의 확인이 헛돌지 않는다', () => {
    const rule = FIST_RULE as { live: number }
    const was = rule.live
    rule.live = Infinity
    try {
      expect(heap(0.2).most).toBeGreaterThan(was)
    } finally {
      rule.live = was
    }
  })

  it('넘치면 비치는 주먹의 것부터 뺀다. 옆 날과 돌아온 체력과 비치는 날은 세지 않는다', () => {
    const light = newLight(paper().sheets)
    const run = { hero: { x: 0, y: 0 }, foes: [], fist: null }
    const lit = () => (light as unknown as { blasts: { spare: number }[] }).blasts
    const { e } = bursts(named('묠 1'))[0]!
    light.update(run, cues(named('니 2')).filter((c) => c.type !== 'fistBurst').concat(cues(named('미리 묠니르')).filter((c) => c.type === 'fistPeek')), 1 / 60)
    expect(lit()).toHaveLength(0)
    const live = FIST_RULE.live
    light.update(run, [...Array<FistBurst>(3).fill({ ...e, ghost: true }), ...Array<FistBurst>(live - 1).fill(e)], 1 / 60)
    const most = Math.max(...lit().map((b) => b.spare))
    expect([lit().length, lit().filter((b) => b.spare === most).length]).toEqual([live, 1])
    light.update(run, [e, e], 1 / 60)
    expect([lit().length, new Set(lit().map((b) => b.spare)).size]).toEqual([live, 1])
  })

  /** 서로 다른 터짐 열에 처음 터진 유물을 more 개 더 켜고, 빛이 남은 것의 이름을 준다. 100(5.2m)씩 떨어진 데에 켜서 누구의 빛인지 자리로 안다. full 이면 먼저 가득 채웠다가 치우고 켠다 */
  const kept = (more: number, full = false) => {
    const { list, sheets } = paper()
    const light = newLight(sheets)
    const run = { hero: { x: 0, y: 0 }, foes: [], fist: null }
    const [ring, bolt] = [bursts(named('아 2'))[0]!.e, bursts(named('묠 3'))[0]!.e]
    const names: string[] = []
    const at = (name: string) => names.push(name) * 100
    const put = (name: string, how: Partial<FistBurst> = {}): FistBurst => ({ ...ring, x: at(name), y: 0, turn: 0, ...how })
    const hop = (name: string) => {
      const x = at(name)
      return { id: 1, from: [x - 20, 0] as const, to: [x, 0] as const }
    }
    if (full) {
      light.update(run, Array<FistBurst>(FIST_RULE.live).fill({ ...ring, turn: 0 }), 0)
      light.clear()
    }
    // 켠 차례와 걷는 차례가 다르게 섞는다
    const book = [put('처음 1'), put('둘째 1', { turn: 1 }), put('되부른 1', { echo: true }), put('비친 1', { ghost: true })]
    book.push({ ...bolt, x: at('처음 2'), y: 0, turn: 0, hops: [hop('줄 1'), hop('줄 2')] })
    book.push(put('비친 2', { ghost: true, turn: 1 }), put('되부른 2', { echo: true, turn: 1 }), put('둘째 2', { turn: 2 }))
    light.update(run, [...book, ...Array.from({ length: more }, (_, i) => put(`더 ${i}`))], 0)
    light.update(run, [], 0.06)
    light.draw(run)
    return { names, lit: names.filter((_, i) => list.some((m) => Math.abs(m.x - (i + 1) * 100 * METER) < 2)) }
  }
  it('넘치면 걷는 차례: 비치는 것, 되부른 것, 건너간 벼락, 그 주먹의 둘째부터의 유물, 처음 터진 유물. 같은 것끼리는 먼저 켠 것부터다', () => {
    const order = ['비친 1', '비친 2', '되부른 1', '되부른 2', '줄 1', '줄 2', '둘째 1', '둘째 2', '처음 1', '처음 2']
    const room = FIST_RULE.live - order.length
    for (let over = 0; over <= order.length; over++) {
      const { names, lit } = kept(room + over)
      expect(names.filter((n) => !lit.includes(n)).sort(), `${over}개 넘침`).toEqual(order.slice(0, over).sort())
    }
  })
  // 넘친 터짐을 걷을 때 그 뒤에 켠 것까지 함께 사라졌다: 켜고 난 뒤에도 그 터짐의 목록에 담고 있었다 (#382)
  it('넘친 터짐을 걷어도, 그 뒤에 나간 주먹의 옆 날과 돌아온 체력과 비치는 날은 남는다', () => {
    const [{ e: hop }, { e: ring }] = [bursts(named('묠 2'))[0]!, bursts(named('아 2'))[0]!]
    const later = [...cues(named('니 2')), ...cues(named('미리 묠니르'))].filter((c) => c.type !== 'fistBurst')
    expect(later.map((c) => c.type)).toEqual(['fistSides', 'fistHeal', 'fistPeek'])
    const shapes: number[] = [SHAPE.flank, SHAPE.orb, SHAPE.cut]
    /** 0.015초마다 일곱 장, 장마다 그려진 것 가운데 터짐의 것이 아닌 것. late 째 장에 넘친다: 0이면 모두 같은 걸음이다 */
    const left = (first: readonly FistEvent[], more: readonly FistEvent[], late = 0) => {
      const { list, sheets } = paper()
      const light = newLight(sheets)
      const run = { hero: { x: 0, y: 0 }, foes: [], fist: null }
      return Array.from({ length: 7 }, (_, i) => {
        light.update(run, [...(i ? [] : [...first, ...later]), ...(i === late ? more : [])], i ? 0.015 : 0)
        list.length = 0
        light.draw(run)
        return list.map((m) => m.shape[0]).filter((shape) => shapes.includes(shape))
      })
    }
    // 0.09초면 비치는 날도 돌아온 체력도 나와 있다. 넷째 장에는 옆 날이 벌써 보인다
    const alone = left([], [])
    expect(new Set(alone.at(-1))).toEqual(new Set(shapes))
    expect(alone[3]).toContain(SHAPE.flank)
    // 진짜와 비치는 것이 저마다 앞서 켠 터짐을 갖는다
    const first = [hop, { ...hop, ghost: true }]
    for (const late of [0, 4]) expect(left(first, Array<FistBurst>(FIST_RULE.live).fill(ring), late), `${late}째 장에 넘친다`).toEqual(alone)
  })
  it('니케만 든 책으로 1분을 쳐도 쥐고 있는 빛이 쌓이지 않는다', () => {
    const light = newLight(paper().sheets)
    const run = { hero: { x: 0, y: 0 }, foes: [], fist: null }
    const punch = cues(named('니 2')).filter((c) => c.type !== 'fistBurst')
    /** 번개 하나가 쥔 목록들의 길이 */
    const held = () => Object.values((light as unknown as { real: object }).real).reduce<number>((n, v) => n + (Array.isArray(v) ? v.length : 0), 0)
    let most = 0
    for (let i = 0; i < 60 * 60; i++) {
      light.update(run, i % 24 ? [] : punch, 1 / 60)
      most = Math.max(most, held())
    }
    expect(most).toBeGreaterThan(0)
    expect(most).toBeLessThan(20)
  })
  it('가득 찬 채로 치우면 세던 수도 비운다: 다음에 켠 것이 밀려나지 않는다', () => {
    const { names, lit } = kept(4, true)
    expect(names).toHaveLength(FIST_RULE.live)
    expect(lit).toEqual(names)
  })
  it('신의 빛과 같은 차례에 그려져 예고와 주먹의 날의 밑으로 가고, 나의 몸 둘레에서 옅어진다', () => {
    const made = (put: (painter: ConstructorParameters<typeof FistLight>[0]) => unknown) => {
      const list: [number, number][] = []
      put({ add: (o) => void list.push([o.renderOrder, (o as Marks['mesh'] & { material: { uniforms: { uCalm: { value: number } } } }).material.uniforms.uCalm.value]) })
      return list
    }
    const [ground, air] = made((painter) => new Gods(painter, land)) as [[number, number], [number, number]]
    // 주먹의 빛 셋과, 품고 있는 신의 빛(god-light.ts) 둘
    expect(made((painter) => new FistLight(painter, land))).toEqual([ground, air, ground, ground, air])
    // 예고의 판은 4, 주먹의 날의 판은 5다 (night.ts)
    expect(Math.max(ground[0], air[0])).toBeLessThan(4)
    expect(Math.min(ground[1], air[1])).toBeGreaterThan(0)
  })

  it('신이 되는 편이 아니면 품고 있는 신의 빛은 한 장도 켜지지 않는다', () => {
    const GODLY = ['토르', '아테나', '헤르메스', '마지막 조각, 토르', '섞은 책이 토르로', '신이 안 된 책']
    let [own, gods] = [0, 0]
    let mine: readonly Marks[] = []
    const add = vi.spyOn(Marks.prototype, 'add').mockImplementation(function (this: Marks) {
      if (mine.includes(this)) gods++
      else own++
    })
    const send = vi.spyOn(Marks.prototype, 'send').mockImplementation(() => {})
    const lit = [...PUNCHES, ...GROWS].map((clip) => {
      const light = new FistLight({ add() {} }, land)
      const { ground, air } = light['god']['sheets']
      mine = [ground, air]
      gods = 0
      for (let i = 0; i / 60 < clip.long; i++) {
        light.update(runAt(clip, i / 60), clip.steps.filter((s) => s.t > (i - 1) / 60 + 1e-9 && s.t <= i / 60 + 1e-9).flatMap((s) => s.events), 1 / 60)
        light.draw(runAt(clip, i / 60))
      }
      return [clip.name, gods > 0] as const
    })
    add.mockRestore()
    send.mockRestore()
    expect(own).toBeGreaterThan(1000)
    expect(lit.filter(([, on]) => on).map(([name]) => name)).toEqual(GODLY)
  })

  it('어느 편에서도 판이 차서 버려지는 표시가 없다', () => {
    const lost = vi.spyOn(Marks.prototype, 'add').mockImplementation(function (this: Marks) {
      const me = this as unknown as { n: number; cap: number }
      if (me.n >= me.cap) over++
      me.n++
    })
    const send = vi.spyOn(Marks.prototype, 'send').mockImplementation(function (this: Marks) {
      const me = this as unknown as { n: number }
      most = Math.max(most, me.n)
      me.n = 0
    })
    let [over, most] = [0, 0]
    for (const clip of [...PUNCHES, ...GROWS]) {
      const light = new FistLight({ add() {} }, land)
      const laps = 6
      for (let i = 0; i < 60 * (laps * 0.39 + clip.long); i++) {
        const [was, now] = [(i - 1) / 60, i / 60]
        const told = Array.from({ length: laps }, (_, n) => n * 0.39).flatMap((from) => clip.steps.filter((s) => from + s.t > was + 1e-9 && from + s.t <= now + 1e-9).flatMap((s) => s.events))
        light.update(runAt(clip, Math.min(now, clip.long)), told, 1 / 60)
        light.draw(runAt(clip, Math.min(now, clip.long)))
      }
    }
    lost.mockRestore()
    send.mockRestore()
    expect(most).toBeGreaterThan(40)
    expect(over).toBe(0)
  })

  it('1초에 30장 · 60장 · 120장으로 틀어도, 터진 뒤 흐른 시간이 같으면 같은 목록이다', () => {
    let seen = 0
    for (const clip of PUNCHES)
      for (const e of cues(clip))
        for (let i = 0; i <= 20; i++) {
          const [slow, ...rest] = [30, 60, 120].map((fps) => after(e, i / 30, fps))
          for (const list of rest) expect(gap(list, slow!), `${clip.name} ${e.type} ${(i / 30).toFixed(3)}초`).toBeLessThan(1e-6)
          seen += slow!.length
        }
    expect(seen).toBeGreaterThan(4000)
  })

  it('치우면 다음 장에 남은 빛이 없고, 다시 틀면 똑같이 나온다. 미리 그려 보는 것은 쓰는 모양을 모두 켜고, 끄면 치운다', () => {
    const { list, sheets } = paper()
    const light = newLight(sheets)
    const run = { hero: { x: 0, y: 0 }, foes: [], fist: null }
    const shapes = () => {
      list.length = 0
      light.draw(run)
      return new Set(list.map((m) => m.shape[0]))
    }
    // 치운 뒤에 같은 주먹을 다시 틀면 번개도 날이 기운 쪽도 똑같다: 점검 페이지에서 한 장 뒤로 가도 보던 그 장이 나온다
    for (const name of ['묠아신', '니 2', '혼자 온 덩치', '미리 묠니르', '미리 아이기스', '미리 신발', '미리 메긴교르드', '미리 니케']) {
      const lit = () => {
        const out: Drawn[] = []
        for (const { events } of named(name).steps) {
          light.update(run, events, 1 / 60)
          for (let i = 0; i < 6; i++) {
            light.update(run, [], 1 / 60)
            shapes()
            out.push(...list)
          }
        }
        expect(list.length, name).toBeGreaterThan(0)
        return out
      }
      const first = lit()
      light.clear()
      expect(shapes().size, name).toBe(0)
      expect(gap(lit(), first), name).toBe(0)
      light.clear()
      expect(shapes().size, name).toBe(0)
    }
    // 모든 편이 쓰는 모양과 그 판: 신발의 초승달은 둘째 조각부터 땅에 눕고, 첫 조각은 선다
    const kinds = (marks: Drawn[]) => marks.map((m) => `${m.on} ${m.shape[0]}`)
    const used = new Set<string>()
    for (const clip of PUNCHES) play(clip, (marks) => kinds(marks).forEach((k) => used.add(k)))
    // 책이 신이 되고 처음 온 화면에 내리는 것은 주먹의 편에 없다
    for (const god of ['thor', 'athena', 'hermes'] as const)
      for (const t of [0, 0.1, 0.3]) kinds(after({ type: 'fistGod', punch: 1, god, x: 0, y: 0, r: 0, whole: true, hits: [] }, t)).forEach((k) => used.add(k))
    light.rehearse(true)
    shapes()
    expect([...new Set(kinds(list))].sort()).toEqual([...used].sort())
    light.rehearse(false)
    expect(shapes().size).toBe(0)
  })
})
