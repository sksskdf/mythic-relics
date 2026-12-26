import { describe, expect, it, onTestFinished, vi } from 'vitest'

import type { RelicId } from '../src/data/relics'
import { botMove, botPick } from '../src/dev/bot'
import { MAP_H, regionX0 } from '../src/game/map'
import { Run, type RunEvent } from '../src/game/run'
import { HERO_NEAR } from '../src/look3d/draw'
import drawSource from '../src/look3d/draw.ts?raw'
import { emblem, EMBLEM_COLOR, EMBLEM_IDS, TALL, type EmblemId } from '../src/look3d/emblem'
import { Gods, type Sheets } from '../src/look3d/gods'
import godsSource from '../src/look3d/gods.ts?raw'
import { METER, viewOf } from '../src/look3d/land'
import { DEEP, GOLD, Marks, RISE, SHAPE, SIGNS, SKY, type Hue, type Mark } from '../src/look3d/marks'
import { PRINTS, SHINE } from '../src/look3d/powers'
import { Relics } from '../src/look3d/relics'
import { CARVE, DEMO_RELICS, Night, nightMeta, REGION } from '../src/look3d/start'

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
type Seen = Mark & { on: keyof Sheets }
/** 그리는 대신, 그리라고 시킨 것을 어느 판의 것인지와 함께 적어 둔다 */
function paper() {
  const seen: Seen[] = []
  const sheet = (on: keyof Sheets) => ({ add: (m: Mark) => void seen.push({ ...m, on }), send() {} }) as unknown as Marks
  const gods = new Gods({ add() {} }, land, { ground: sheet('ground'), air: sheet('air'), body: sheet('body'), skin: sheet('skin'), dial: sheet('dial'), tell: sheet('tell') })
  return { gods, seen, draw: (run: Run) => ((seen.length = 0), gods.draw(run), seen) }
}
const DT = 1 / 60
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)
const sign = (m: Mark) => (m.shape[0] === SHAPE.emblem ? SIGNS[m.shape[1]] : undefined)

/** 적도 구슬도 없는 판에 유물만 쥐여 준다. 걸음마다 사건을 넣고, 주인공을 옮기고, 그린 것을 모은다 */
function bare(relics: Partial<Record<RelicId, number>>) {
  const run = new Run(nightMeta(), seeded(1))
  run.foes.length = run.gems.length = 0
  for (const id of Object.keys(run.relics) as RelicId[]) delete run.relics[id]
  Object.assign(run.relics, relics)
  const p = paper()
  return {
    run,
    /** steps 걸음 동안 그린 것. 사건은 첫 걸음에 나고, go 는 한 걸음에 나아가는 [x, y] 다 */
    after(events: RunEvent[], steps: number, go?: readonly [number, number]) {
      const all: (Seen & { step: number })[] = []
      for (let i = 0; i < steps; i++) {
        run.hero.moving = !!go
        run.hero.x += go?.[0] ?? 0
        run.hero.y += go?.[1] ?? 0
        p.gods.update(run, i ? [] : events, DT)
        for (const m of p.draw(run)) all.push({ ...m, step: i })
      }
      return all
    },
  }
}
const same = (a: Hue, b: Hue) => a.every((c, i) => Math.abs(c - b[i]!) < 1e-9)
/** 문양 판(gods.ts signPlate)이 그림을 칸의 반에 견줘 얼마나 줄여 담나: 유물의 문양, 힘의 자취 */
const [plate, print] = (() => {
  const [, r] = /side \* ([\d.]+)\]/.exec(godsSource)!
  const [, k] = /g\.scale\(r \* ([\d.]+), r \* [\d.]+\)/.exec(godsSource)!
  return [Number(r) * 2, Number(r) * 2 * Number(k)]
})()
/** 얻은 문양: 짙은 판과 둥근 테와 그림이 높이 tall 위에 주인공보다 크게 떠서 1초 넘게 머물다가, 작아지며 가슴으로 스며든다 */
function medal(run: Run, all: (Seen & { step: number })[], id: EmblemId, tall: number) {
  const me = land.at(run.hero.x, run.hero.y)
  const ground = land.height(me.x, me.z)
  const signs = all.filter((m) => sign(m) === id)
  expect(new Set(all.map((m) => m.shape[0]))).toEqual(new Set([SHAPE.shade, SHAPE.ring, SHAPE.emblem]))
  let read = 0
  for (const m of signs) {
    // 문양은 짙은 판의 앞에 그려진다 (같은 판에서는 나중에 담은 것이 위다)
    const [dark, ring] = all.filter((o) => o.step === m.step)
    expect([dark!.shape[0], ring!.shape[0]]).toEqual([SHAPE.shade, SHAPE.ring])
    expect(dark!.w).toBeGreaterThan(m.w)
    // 읽는 동안은 짙다. 싸움은 이미 이어지고 있으므로 그 뒤로는 판 뒤의 적이 비친다
    if (m.step < 42) expect(dark!.alpha!).toBeGreaterThan(0.8)
    else if (m.step > 62) expect(dark!.alpha!).toBeLessThan(0.45)
    expect([m.x, m.z]).toEqual([me.x, me.z])
    // 판은 화면을 보고 서므로 아래 끝의 높이는 화면에서 잰다
    if (ring!.shape[1] * 2 > 1.56 * RISE * 1.8 && (m.y - ground) * RISE - ring!.shape[1] > tall * RISE) read++
  }
  expect(read / 60, id).toBeGreaterThan(1)
  const last = signs.at(-1)!
  expect(last.w).toBeLessThan(signs[60]!.w * 0.4)
  expect(last.y - ground).toBeGreaterThan(0.6)
  expect(last.y - ground).toBeLessThan(1.6)
  expect(Math.max(...all.map((m) => m.step))).toBe(last.step)
}

describe('유물의 힘이 나오는 빛', () => {
  it('화면에 나오는 빛깔이 문양의 빛깔 그대로다', () => {
    // 마지막 셈(draw.ts 의 tone)을 그 글에서 읽어 그대로 셈한다: 그쪽의 숫자가 바뀌면 빛깔도 어긋난다
    const [, a, b, c, d, e] = /vec3 tone\(vec3 x\)\{ vec3 a = \(x \* \(([\d.]+) \* x \+ ([\d.]+)\)\) \/ \(x \* \(([\d.]+) \* x \+ ([\d.]+)\) \+ ([\d.]+)\)/.exec(drawSource)!.map(Number) as [number, number, number, number, number, number]
    const [, light] = /c = tone\(c \* ([\d.]+)\)/.exec(drawSource)!.map(Number) as [number, number]
    const shown = (v: number) => {
      const x = v * light
      const y = (x * (a * x + b)) / (x * (c * x + d) + e)
      return 255 * (y <= 0.0031308 ? y * 12.92 : 1.055 * y ** (1 / 2.4) - 0.055)
    }
    for (const id of EMBLEM_IDS) {
      if (SHINE[id] === GOLD || id === 'megingjord') continue
      const want = [1, 3, 5].map((i) => parseInt(EMBLEM_COLOR[id].slice(i, i + 2), 16))
      // 가장 밝은 데는 화면이 낼 수 있는 데까지만 셈한다. 빨강은 번져서 옷 빛깔이 되지 않게 조금 더 낮춘다
      SHINE[id].forEach((v, i) => expect(Math.abs(shown(v) - Math.min(want[i]!, i ? 247 : 239)), `${id} ${i}`).toBeLessThan(2))
    }
    expect(EMBLEM_IDS.filter((id) => SHINE[id] === GOLD).sort()).toEqual(['chariot', 'gloves', 'hook', 'mjolnir'])
    // 허리띠의 주황만 빛으로 켤 때 노란 쪽으로 옮긴다: 번지면 주인공의 옷처럼 붉어진다. 파랑이 가장 어둡고 빨강이 가장 밝은 것은 같다
    const [red, green, blue] = SHINE.megingjord.map(shown) as [number, number, number]
    const ink = [1, 3, 5].map((i) => parseInt(EMBLEM_COLOR.megingjord.slice(i, i + 2), 16))
    expect(red > green && green > blue).toBe(true)
    expect(green - ink[1]!).toBeGreaterThan(15)
    expect(green - ink[1]!).toBeLessThan(40)
  })

  it('빨강은 주인공의 옷에만 있고 청록은 적의 불에만 있다: 어느 문양의 빛도, 번져서 옅어진 빛도 그 빛깔이 아니다', () => {
    const turn = ([r, g, b]: readonly number[]) => {
      const [hi, lo] = [Math.max(r!, g!, b!), Math.min(r!, g!, b!)]
      const h = hi === r ? ((g! - b!) / (hi - lo)) % 6 : hi === g ? (b! - r!) / (hi - lo) + 2 : (r! - g!) / (hi - lo) + 4
      return { hue: (h * 60 + 360) % 360, vivid: (hi - lo) / hi }
    }
    const paint = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)
    for (const id of EMBLEM_IDS) {
      const ink = [1, 3, 5].map((i) => parseInt(EMBLEM_COLOR[id].slice(i, i + 2), 16))
      // 번진 빛은 세기의 비율 그대로 옅어진다
      const top = Math.max(...SHINE[id])
      for (const seen of [ink, SHINE[id].map((c) => paint((c / top) * 0.5))]) {
        const { hue, vivid } = turn(seen)
        if (vivid < 0.3) continue
        // 옷의 빨강은 0도에서 8도 사이다. 주황이 15도 아래로 내려오면 옷과 섞인다
        expect(hue > 16 && hue < 340, `${id} 빨강 ${hue.toFixed()}`).toBe(true)
        expect(hue < 160 || hue > 195, `${id} 청록 ${hue.toFixed()}`).toBe(true)
      }
    }
  })

  it('아이기스의 충격파는 규칙이 미는 데까지 파랗게 밀고 나간다. 올빼미는 방금 벤 쪽을 비켜 켜지고, 토르가 되면 켜지지 않는다', () => {
    const { run, after } = bare({ aegis: 5 })
    const { x, y } = run.hero
    const me = land.at(x, y)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      const all = after([{ type: 'swing', x, y, a, r: 24, crit: false } as RunEvent, { type: 'ring', x, y, r: 50 }], 50)
      const waves = all.filter((m) => m.shape[0] === SHAPE.shock)
      expect(Math.max(...waves.map((m) => m.shape[1]))).toBeCloseTo(50 * METER, 6)
      // 베기가 지나는 안쪽을 가르지 않고, 방패로 두른 데부터 나선다
      expect(Math.min(...waves.map((m) => m.shape[1]))).toBeGreaterThan(24 * METER)
      expect(waves.every((m) => flat(m, me) < 1e-9 && same(m.hue, SHINE.aegis))).toBe(true)
      const owls = all.filter((m) => sign(m) === 'aegis')
      expect(owls.length).toBeGreaterThan(30)
      const at = { x: owls[0]!.x - me.x, z: owls[0]!.z - me.z }
      expect((at.x * Math.cos(a) + at.z * Math.sin(a)) / Math.hypot(at.x, at.z), `${i}`).toBeLessThan(0.13)
      // 그 넓이 안에 켜지고, 주인공의 몸에 가리지 않는다
      expect(Math.hypot(at.x, at.z)).toBeLessThan(50 * METER)
      expect(Math.abs(at.x) > 1.2 || at.z > 1).toBe(true)
    }
    const thor = bare({ aegis: 5 })
    const { run: god } = thor
    god.pickFrom = 'fuse'
    for (const id of ['mjolnir', 'megingjord'] as const) while ((god.relics[id] ?? 0) < 5) god.addRelic(id, true)
    god.choose({ id: 'fuse', cls: 'thor', level: 0, synergy: null })
    expect(god.hasClass('thor')).toBe(true)
    god.events.length = 0
    const lit = thor.after([{ type: 'ring', x: god.hero.x, y: god.hero.y, r: 50 }], 30)
    expect(lit.some((m) => m.shape[0] === SHAPE.shock)).toBe(true)
    expect(lit.some((m) => sign(m) === 'aegis')).toBe(false)
  })

  it('아르테미스의 달빛은 규칙이 친 자리마다 하늘에서 땅까지 서고, 땅의 보름달은 규칙이 친 넓이다', () => {
    const { run, after } = bare({ artemis: 2 })
    const { x, y } = run.hero
    const spots = [[60, -30], [-50, 40], [20, 70]] as const
    const all = after(spots.map(([dx, dy]) => ({ type: 'moon', x: x + dx, y: y + dy, r: 22 })), 90)
    const beams = all.filter((m) => m.shape[0] === SHAPE.beam)
    const moons = all.filter((m) => sign(m) === 'artemis')
    // 문양의 첫 획이 보름달이다: 그 가운데와 가로 · 세로의 반을 그림에서 읽는다
    const disc = emblem('artemis')[0]!.path
    const [across, along] = ([0, 1] as const).map((i) => {
      const at = disc.map((p) => p[i])
      return { mid: (Math.max(...at) + Math.min(...at)) / 2, half: (Math.max(...at) - Math.min(...at)) / 2 }
    }) as [{ mid: number; half: number }, { mid: number; half: number }]
    expect([...beams, ...moons].every((m) => m.hue === SHINE.artemis)).toBe(true)
    let last = -1
    for (const [dx, dy] of spots) {
      const at = land.at(x + dx, y + dy)
      const here = beams.filter((m) => Math.abs(m.x - at.x) < 1e-9)
      // 화면의 꼭대기(발에서 SKY)까지 닿는다
      expect(Math.max(...here.map((m) => (m.y - land.height(at.x, at.z)) * RISE - (m.z - at.z) * DEEP + m.h))).toBeGreaterThan(SKY)
      const moon = moons.filter((m) => flat(m, at) < 0.5)
      expect(moon.length).toBeGreaterThan(40)
      // 땅에 그려진 달의 가운데와 둥근 테가 규칙이 친 자리와 넓이다 (판의 위쪽이 땅의 뒤쪽 -z 다)
      for (const m of moon) {
        expect(Math.hypot(m.x + across.mid * plate * m.w - at.x, m.z - along.mid * TALL * plate * m.h - at.z)).toBeLessThan(0.01)
        for (const half of [across.half * plate * m.w, along.half * TALL * plate * m.h]) expect(Math.abs(half - 22 * METER)).toBeLessThan(0.06)
      }
      // 한꺼번에 떨어져도 차례로 꽂힌다
      expect(here[0]!.step).toBeGreaterThan(last)
      last = here[0]!.step
    }
  })

  it('이둔의 별은 치명타에만, 맞은 적의 등 쪽에서 주인공의 반대쪽으로 길게 터진다. 떼를 베어도 한 걸음에 여섯까지다', () => {
    const { run, after } = bare({ idun: 5 })
    const { x, y } = run.hero
    const me = land.at(x, y)
    const hit = (dx: number, dy: number, crit = true): RunEvent => ({ type: 'hit', x: x + dx, y: y + dy - 6, amt: 10, crit, color: '', big: false, src: 'slash', boss: false })
    expect(after([hit(20, 0, false)], 20)).toEqual([])
    for (const [dx, dy] of [[20, 0], [-20, 0], [0, 20], [0, -20], [14, 14]] as const) {
      const all = after([hit(dx, dy)], 60)
      const rays = all.filter((m) => m.shape[0] === SHAPE.streak)
      expect(rays.length).toBeGreaterThan(40)
      expect(rays.every((m) => m.hue === SHINE.idun)).toBe(true)
      expect(all.some((m) => sign(m) === 'apple')).toBe(true)
      // 화면에서 잰 자리 (발치가 0, 위가 +)
      const seen = (m: { x: number; y: number; z: number }) => [m.x - me.x, (m.y - land.height(me.x, me.z)) * RISE - (m.z - me.z) * DEEP] as const
      const way = [dx * METER, -dy * METER * DEEP] as const
      const long = Math.hypot(...way)
      const along = (m: Mark, end: number) => {
        const [u, v] = seen(m)
        return ((u + Math.cos(m.turn!) * m.w * end) * way[0] + (v + Math.sin(m.turn!) * m.w * end) * way[1]) / long
      }
      const ends = rays.flatMap((m) => [along(m, -1), along(m, 1)])
      const [near, far] = [Math.min(...ends), Math.max(...ends)]
      // 별의 가운데(가시의 뿌리)는 맞은 적보다 멀고, 먼 쪽의 가시가 더 길다
      const mid = all.find((m) => m.shape[0] === SHAPE.glow)!
      const [u, v] = seen(mid)
      const root = (u * way[0] + v * way[1]) / long
      expect(root, `${dx} ${dy}`).toBeGreaterThan(long)
      expect(far - root).toBeGreaterThan((root - near) * 1.4)
    }
    // 같은 걸음에 여럿이 치명타를 맞으면 여섯까지, 사과는 둘까지
    const many = after(Array.from({ length: 12 }, (_, i) => hit(10 + i, 5)), 5)
    const one = many.filter((m) => m.step === 1)
    expect(one.filter((m) => m.shape[0] === SHAPE.streak)).toHaveLength(6 * 4)
    expect(many.filter((m) => m.step === 4 && sign(m) === 'apple')).toHaveLength(2)
  })

  it('헤르메스의 바람은 휘두를 때 베기의 바깥으로 돌고, 달리면 몸의 뒤로 갈라진다. 서 있으면 멎는다', () => {
    const { run, after } = bare({ hermes: 3 })
    const { x, y } = run.hero
    const swing = (r: number) => ({ type: 'swing', x, y, a: 0.7, r, crit: false }) as RunEvent
    expect(bare({ aegis: 1 }).after([swing(24)], 20)).toEqual([])
    // 바람의 그림에서 가장 바깥 줄기까지의 거리
    let rim = 0
    const to = (x: number, y: number) => void (rim = Math.max(rim, Math.hypot(x, y)))
    PRINTS.wind({ beginPath() {}, moveTo: to, lineTo: to, fill() {} } as unknown as Parameters<typeof PRINTS.wind>[0])
    expect(rim).toBeGreaterThan(0.9)
    for (const r of [24, 40]) {
      const gust = after([swing(r)], 40)
      expect(gust.length).toBeGreaterThan(15)
      // 가장 바깥 줄기는 때린 손맛을 고친 날(#296)의 바깥 테(닿는 거리에서 0.3 밖)를 조금 벗어나 돈다. 멀리 닿는 베기에서도 화면을 채우지 않는다
      for (const m of gust) {
        expect([sign(m), m.on]).toEqual(['wind', 'ground'])
        const out = m.w * rim * print - (r * METER + 0.3)
        expect(out).toBeGreaterThan(0.1)
        expect(out).toBeLessThan(0.75)
      }
    }
    const go = [0.9, 0.5] as const
    const run1 = after([], 50, go)
    const late = run1.filter((m) => m.step === 49)
    const at = land.at(run.hero.x, run.hero.y)
    const tails = late.filter((m) => m.shape[0] === SHAPE.streak)
    expect(tails).toHaveLength(9)
    for (const m of tails) expect((m.x - at.x) * go[0] + (m.z - at.z) * go[1]).toBeLessThan(0)
    expect(run1.some((m) => sign(m) === 'feather')).toBe(true)
    // 발밑의 바람은 베기의 안쪽에 머문다
    const feet = late.filter((m) => sign(m) === 'wind')
    expect(feet).toHaveLength(2)
    expect(feet.every((m) => m.w < 0.8 && flat(m, at) < 1e-9)).toBe(true)
    expect(after([], 90).filter((m) => m.step === 89)).toEqual([])
  })

  it('슬레이프니르는 지나온 길에 말굽을 남기고, 쉬지 않고 달리면 말의 넋이 곁을 앞질러 간다. 끌려오는 구슬은 꼬리를 끈다', () => {
    const { run, after } = bare({ sleipnir: 2 })
    const from = land.at(run.hero.x, run.hero.y)
    const go = [1.6, 0] as const
    const all = after([], 40, go)
    const hoofs = all.filter((m) => m.step === 39 && sign(m) === 'hoof')
    const at = land.at(run.hero.x, run.hero.y)
    const way = flat(at, from)
    expect(hoofs.length).toBeGreaterThan(8)
    expect(hoofs.length).toBeLessThanOrEqual(2 * Math.ceil(way / 0.55) + 4)
    // 길을 따라 한 줄로, 주인공의 앞에는 없다
    for (const m of hoofs) {
      expect(m.x).toBeLessThan(at.x)
      expect(Math.abs(m.z - at.z)).toBeLessThan(0.3)
    }
    // 말의 넋: 여느 걸음으로 달리는 주인공의 곁을 뒤에서부터 앞질러 간다
    const race = bare({ sleipnir: 2 })
    const start = land.at(race.run.hero.x, race.run.hero.y)
    const horse = race.after([], 110, [1.2, 0]).filter((m) => sign(m) === 'sleipnir')
    expect(horse.length).toBeGreaterThan(100)
    // 머리가 달리는 쪽을 보고, 화면에서 주인공의 위쪽을 지난다
    expect(horse.every((m) => m.w > 0 && m.z < start.z)).toBe(true)
    const ahead = horse.filter((m) => m.hue !== SHINE.sleipnir).map((m) => m.x - (start.x + (m.step + 1) * 1.2 * METER))
    expect(ahead[0]).toBeLessThan(0)
    expect(ahead.at(-1)).toBeGreaterThan(1.5)
    const back = bare({ sleipnir: 2 }).after([], 60, [-1.6, 0]).filter((m) => sign(m) === 'sleipnir')
    expect(back.length).toBeGreaterThan(30)
    expect(back.every((m) => m.w < 0)).toBe(true)
    // 잠깐 움직이다 서면 나오지 않는다
    const short = bare({ sleipnir: 2 })
    expect(short.after([], 12, go).some((m) => sign(m) === 'sleipnir')).toBe(false)
    expect(short.after([], 60).filter((m) => m.step === 59)).toEqual([])

    const { run: still, after: wait } = bare({ sleipnir: 2 })
    still.gems.push({ x: still.hero.x + 40, y: still.hero.y, xp: 1 } as unknown as Run['gems'][number])
    const [tail] = wait([], 1).filter((m) => m.shape[0] === SHAPE.streak)
    const gem = land.at(still.hero.x + 40, still.hero.y)
    // 구슬에서 주인공의 반대쪽으로
    expect(tail!.x - tail!.w).toBeCloseTo(gem.x, 6)
    // 규칙은 장비가 얹어 준 단계까지 쳐서 더 멀리서 끌어온다: 거기 있는 구슬도 꼬리를 끈다
    still.gems[0]!.x = still.hero.x + 95
    const tails = () => wait([], 1).filter((m) => m.shape[0] === SHAPE.streak).length
    expect(tails()).toBe(0)
    still.gear.relic.sleipnir = 1
    still.refreshPower()
    expect(tails()).toBe(1)
  })

  it('쓰러지거나 일어나거나 떠나면 달리며 남긴 말굽 자국과 깃털도 함께 걷힌다', () => {
    for (const type of ['down', 'revive', 'travel'] as const) {
      const { after } = bare({ sleipnir: 2, hermes: 3 })
      const left = after([], 40, [1.6, 0]).filter((m) => m.step === 39).map(sign)
      expect(left).toEqual(expect.arrayContaining(['hoof', 'feather']))
      expect(after([{ type } as unknown as RunEvent], 3), type).toEqual([])
    }
  })

  it('땅에 떨어진 유물에는 멀리서도 보이는 금빛 기둥이 하늘까지 선다. 여느 구슬에는 서지 않는다', () => {
    const { run, after } = bare({})
    const { x, y } = run.hero
    run.gems.push({ x: x + 60, y: y - 30, v: 1, relic: 'elite' }, { x: x - 60, y, v: 1 })
    const at = land.at(x + 60, y - 30)
    const beams = after([], 30).filter((m) => m.shape[0] === SHAPE.beam)
    expect(new Set(beams.map((m) => m.step)).size).toBe(30)
    for (const m of beams) {
      // 판은 카메라를 보고 누워 선다: 가운데에서 되짚어 내려온 발치와, 거기서 꼭대기까지
      const up = m.shape[2]!
      expect([m.x, m.hue]).toEqual([at.x, GOLD])
      expect(m.z + up * DEEP).toBeCloseTo(at.z, 6)
      expect(up + m.h).toBeCloseTo(SKY, 6)
    }
  })

  it('유물을 고르면 그 유물의 빛이 하늘에서 내리고 머리 위에 문양이 크게 뜬다. 메긴교르드는 토르가 되는 장면이 맡고, 쓰러지거나 떠나면 모두 꺼진다', () => {
    for (const id of DEMO_RELICS) {
      const { run, after } = bare({ [id]: 1 })
      const me = land.at(run.hero.x, run.hero.y)
      const all = after([{ type: 'relic', id, level: 1 } as RunEvent], 120)
      if (id === 'megingjord') {
        expect(all).toEqual([])
        continue
      }
      expect([...new Set(all.map(sign).filter(Boolean))]).toEqual([id])
      const beams = all.filter((m) => m.shape[0] === SHAPE.beam)
      expect(beams.length).toBeGreaterThan(40)
      expect(beams.every((m) => Math.abs(m.x - me.x) < 1e-9 && same(m.hue, SHINE[id as EmblemId]))).toBe(true)
      medal(run, all.filter((m) => m.on === 'tell'), id as EmblemId, 1.56)
      // 단련은 한 걸음에 두 단계를 올린다: 장면은 하나다
      const twice = bare({ [id]: 1 }).after([1, 2].map((level) => ({ type: 'relic', id, level }) as RunEvent), 120)
      expect(twice).toHaveLength(all.length)
      for (const type of ['down', 'travel'] as const) {
        after([{ type: 'relic', id, level: 2 } as RunEvent], 5)
        expect(after([{ type } as unknown as RunEvent], 3)).toEqual([])
      }
    }
  })

  it('첫 무리를 이겨 유물이 0.35초마다 하나씩 새겨지는 동안, 머리 위의 문양은 방금 새겨진 것 하나뿐이다. 빛기둥은 저마다 끝까지 선다', () => {
    const ids: EmblemId[] = ['mjolnir', 'aegis', 'idun']
    const { run, after } = bare({ mjolnir: 5, aegis: 5, idun: 5 })
    const gain = (id: EmblemId) => ({ type: 'relic', id, level: 5 }) as RunEvent
    const steps = Math.round(CARVE * 60)
    for (const [i, id] of ids.entries()) {
      const all = after([gain(id)], i < 2 ? steps : 120)
      // 얻은 바로 그 걸음부터 앞의 것은 없다
      const signs = all.filter((m) => m.on === 'tell' && sign(m))
      expect([...new Set(signs.map(sign))]).toEqual([id])
      expect(signs.filter((m) => m.step === 0)).toHaveLength(1)
      const beams = new Set(all.filter((m) => m.shape[0] === SHAPE.beam && m.step === 2).map((m) => ids.find((o) => same(m.hue, SHINE[o]))))
      expect([...beams].sort()).toEqual(ids.slice(0, i + 1).sort())
      // 마지막 것은 읽을 만큼 머문다
      if (i === 2) medal(run, all.filter((m) => m.on === 'tell'), id, 1.56)
    }
  })

  it('주운 순간의 빛은 고르는 창이 뜰 때까지 하늘에서 땅까지 서 있다. 반지름이 0인 충격파는 셈이 깨져 까만 네모가 되므로 첫 장부터 크기가 있다', () => {
    // 지닌 유물의 칸은 문서에 놓인다: 무엇을 시켜도 받아 주는 빈 문서를 준다
    const blank: unknown = new Proxy(() => {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : blank), set: () => true, apply: () => blank })
    vi.stubGlobal('document', { createElement: () => blank })
    vi.stubGlobal('devicePixelRatio', 1)
    onTestFinished(() => void vi.unstubAllGlobals())
    const { run } = bare({})
    const relics = new Relics(land as unknown as ConstructorParameters<typeof Relics>[0], blank as HTMLElement)
    const { x, y } = run.hero
    const me = land.at(x, y)
    const seen: Mark[] = []
    const sheet = { add: (m: Mark) => void seen.push(m) } as unknown as Marks
    const frames: Mark[][] = []
    for (let i = 0; i < 72; i++) {
      // 주운 때와 같은 걸음에 그리는 첫 장부터 본다
      relics.update(run, i ? [] : [{ type: 'relicFound', x, y } as unknown as RunEvent], i ? DT : 0)
      seen.length = 0
      relics.draw({ shade: sheet, ground: sheet, air: sheet })
      frames.push([...seen])
    }
    for (const [i, all] of frames.entries()) {
      const waves = all.filter((m) => m.shape[0] === SHAPE.shock)
      expect(waves.length, `${i}`).toBe(1)
      expect(waves[0]!.shape[1]).toBeGreaterThan(0.3)
      // 규칙이 멈춘 1.1초 동안 기둥이 하늘까지 닿아 있다
      const beams = all.filter((m) => m.shape[0] === SHAPE.beam && Math.abs(m.x - me.x) < 1e-9)
      expect(Math.max(...beams.map((m) => (m.y - land.height(me.x, me.z)) * RISE - (m.z - me.z) * DEEP + m.h))).toBeGreaterThan(SKY)
    }
  })

  it('토르의 유물을 고르면 머리 위로 치켜든 책보다도 위에 그 문양이 뜬다', () => {
    for (const relic of ['gloves', 'chariot', 'hook'] as const) {
      const { run, after } = bare({ mjolnir: 5 })
      const { x, y } = run.hero
      medal(run, after([{ type: 'thorRelic', relic, x, y } as unknown as RunEvent], 115).filter((m) => m.on === 'tell'), relic, 2.7)
    }
  })

  it('토르가 되는 순간에는 허리띠와 묠니르의 문양이 양옆에 떴다가 한 몸으로 모여들고, 주황빛 허리띠가 주인공에게 조여든다', () => {
    const { run, after } = bare({ mjolnir: 5 })
    const { x, y } = run.hero
    const seen = after([{ type: 'fuse', cls: 'thor', x, y, first: true, patron: false }], 66)
    const me = land.at(x, y)
    const pair = (step: number) => ['megingjord', 'mjolnir'].map((id) => seen.find((m) => m.step === step && m.on === 'tell' && sign(m) === id))
    // 읽을 만큼(0.6초) 떨어져 서서 주인공도 서로도 가리지 않는다
    for (let step = 6; step < 42; step++) {
      const [belt, hammer] = pair(step)
      expect(belt!.x - me.x).toBeLessThan(-belt!.w / 1.14 - 0.4)
      expect(hammer!.x - me.x).toBeGreaterThan(hammer!.w / 1.14 + 0.4)
      expect(belt!.w).toBeGreaterThan(1)
    }
    const [belt, hammer] = pair(62)
    expect(Math.max(me.x - belt!.x, hammer!.x - me.x)).toBeLessThan(0.3)
    expect(pair(65)).toEqual([undefined, undefined])
    const all = seen.filter((m) => m.hue === SHINE.megingjord && m.on === 'ground')
    const [first, last] = [2, 30].map((step) => all.filter((m) => m.step === step && m.alpha! > 0).map((m) => m.shape[1]))
    expect(Math.max(...first!)).toBeGreaterThan(3)
    expect(Math.max(...last!)).toBeLessThan(0.8)
    expect(all.every((m) => flat(m, land.at(x, y)) < 1e-9)).toBe(true)
  })
})

describe('떼 속에서', { timeout: 120_000 }, () => {
  it('유물 여섯을 다 지닌 싸움에서도 판마다 담을 수 있는 수를 넘지 않고, 큰 빛은 늘 주인공의 뒤에 있고, 규칙은 그대로다', () => {
    // 담을 수를 넘긴 빛은 말없이 버려진다(Marks.add). 진짜 판의 크기를 그대로 묻는다
    const room = new Map<string, number>()
    const real = new Gods({ add() {} }, land)
    for (const [on, m] of Object.entries((real as unknown as { sheets: Sheets }).sheets)) room.set(on, m.mesh.geometry.getAttribute('hue').count)
    const SIX = ['mjolnir', 'aegis', 'idun', 'artemis', 'sleipnir', 'hermes'] as const
    const most = new Map<string, number>()
    /** 유물마다 제 빛깔로 그린 빛의 수: 하나라도 나오지 않으면 붐비는 판이 아니다 */
    const lit = new Map<string, number>()
    let front = 0
    let beams = 0
    for (const [seed, thor] of [[3, false], [5, true]] as const) {
      const make = () => {
        const run = new Run(nightMeta(), seeded(seed), undefined, thor ? { thor: { kills: 40 } } : {})
        run.spawnRadius = viewOf(1280, 720).spawn
        for (const id of SIX) while ((run.relics[id] ?? 0) < 5) run.addRelic(id, true)
        if (thor) {
          run.thor!.again()
          run.thor!.take('gloves')
        }
        const step = () => {
          while (run.picking) run.choose(botPick(run.picking, run))
          run.move = botMove(run)
          run.step(DT)
          return run.events.splice(0)
        }
        return { run, step }
      }
      const [seen, plain] = [make(), make()]
      const p = paper()
      for (let i = 0; i < 40 * 60; i++) {
        p.gods.update(seen.run, seen.step(), DT)
        plain.step()
        if (seen.run.down > 0) continue
        const count = new Map<string, number>()
        const { x, z } = land.at(seen.run.hero.x, seen.run.hero.y)
        const y = land.height(x, z)
        for (const m of p.draw(seen.run)) {
          count.set(m.on, (count.get(m.on) ?? 0) + 1)
          for (const id of SIX) if (m.hue === SHINE[id]) lit.set(id, (lit.get(id) ?? 0) + 1)
          if (m.shape[0] !== SHAPE.beam) continue
          // 화면에서 몸과 겹치는 빛기둥은 주인공의 짙은 테보다 뒤에 있다
          const [mid, feet] = [m.y * RISE - m.z * DEEP, y * RISE - z * DEEP]
          if (Math.abs(m.x - x) > m.w + 0.5 || mid + m.h < feet + 0.05 || mid - m.h > feet + 1.6 * RISE) continue
          beams++
          if (m.near! - HERO_NEAR + 0.4 > (z - m.z) * RISE + (y - m.y) * DEEP + 1e-9) front++
        }
        for (const [on, n] of count) most.set(on, Math.max(most.get(on) ?? 0, n))
      }
      const state = (run: Run) => structuredClone({ t: run.t, hero: run.hero, foes: run.foes, kills: run.lifeKills })
      expect(state(seen.run)).toEqual(state(plain.run))
    }
    expect(beams).toBeGreaterThan(50)
    expect(front).toBe(0)
    for (const id of SIX) expect(lit.get(id) ?? 0, id).toBeGreaterThan(200)
    for (const [on, n] of most) expect(n, `${on} ${n}/${room.get(on)}`).toBeLessThan(room.get(on)!)
    // 붐비는 판에 넉넉히 남아 있나
    expect(most.get('ground')!).toBeLessThan(room.get('ground')! * 0.75)
    expect(most.get('air')!).toBeLessThan(room.get('air')! * 0.75)
  })

  it('데모를 봇이 노는 동안, 싸우는 아무 3초에나 주인공의 키보다 큰 유물이나 신의 빛이 한 번은 선다', () => {
    /** 화면에서 잰 넓이가 주인공의 키를 한 변으로 한 네모보다 큰가. 옅은 것은 치지 않는다 */
    const big = (m: Seen) => {
      if ((m.alpha ?? 1) < 0.3) return false
      const [kind, a, b, c] = m.shape
      const tall = 1.56 * RISE
      if (kind === SHAPE.beam) return c < 0.8 && 2 * a * 2 * m.h > tall ** 2
      if (kind === SHAPE.shock) return c < 0.7 && Math.PI * a * a * DEEP > tall ** 2
      if (kind === SHAPE.emblem) return c > 0.4 && (2 * m.w) * (2 * Math.abs(m.h)) * (m.on === 'ground' ? DEEP : 1) * 0.5 > tall ** 2
      if (kind === SHAPE.scar) return c < 0.5 && Math.PI * a * a * DEEP * 0.5 > tall ** 2
      return kind === SHAPE.bolt && b > 0.07 && 2 * m.w > tall
    }
    for (const thor of [false, true]) {
      let [fought, dark, longest] = [0, 0, 0]
      for (const seed of [2, 9]) {
        const night = new Night(seeded(seed), { thor })
        const { run } = night
        run.spawnRadius = viewOf(390, 844).spawn
        night.half = { x: viewOf(390, 844).half.x / METER, y: viewOf(390, 844).half.z / METER }
        const p = paper()
        dark = 0
        for (let i = 0; i < 60 * 60 && !night.over; i++) {
          if (night.asking) night.pick(night.botPick())
          p.gods.update(run, night.step(DT, night.botMove()), DT)
          // 싸우는 동안만 센다: 알아챈 적이 주인공의 곁에 있다
          const near = run.down <= 0 && !night.still && run.foes.some((f) => f.hp > 0 && f.aggro && Math.hypot(f.x - run.hero.x, f.y - run.hero.y) < 60)
          if (!near) continue
          fought += DT
          dark = p.draw(run).some(big) ? 0 : dark + DT
          longest = Math.max(longest, dark)
        }
      }
      expect(fought, `${thor}`).toBeGreaterThan(30)
      expect(longest, `${thor}`).toBeLessThan(3)
    }
  })
})
