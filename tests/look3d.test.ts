import { describe, expect, it } from 'vitest'

import { botMove } from '../src/dev/bot'
import { CELL, isWalk, MAP_H, MAP_W, regionX0 } from '../src/game/map'
import { worldMap } from '../src/game/run'
import { Land, METER, viewOf } from '../src/look3d/land'
import { MODELS } from '../src/look3d/models'
import { Governor, HIGH, LOW, Meter, pickQuality } from '../src/look3d/quality'
import { DEMO_RELICS, LAIR_STOP, Night, nightMeta, REGION, sift } from '../src/look3d/start'

function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

/** 시작 상태를 한눈에: 저장 전부와 이 목숨이 든 것 */
const state = ({ run }: Night) =>
  structuredClone({ meta: run.meta, relics: run.relics, classes: run.classes, embers: run.embers, level: run.level, xp: run.xp, need: run.need, hp: run.hero.hp, max: run.hero.max, rerolls: run.rerolls, x: run.hero.x, y: run.hero.y, queue: run.pickQueue })

describe('밤숲 데모의 시작 상태', { timeout: 120_000 }, () => {
  for (const seed of [31, 62]) {
    it(`봇이 토르의 힘을 얻고 한 번 자라며 터 앞까지 간다. 쓰러져도 시작 상태로 돌아온다 (씨앗 ${seed})`, () => {
      const night = new Night(seeded(seed))
      const { run } = night
      run.spawnRadius = 350
      const first = state(night)
      expect(first).toMatchObject({ meta: nightMeta(), relics: { mjolnir: 5, aegis: 5, idun: 5 }, classes: [], embers: 1, level: 24 })
      const seen = new Set<string>()
      let near = Infinity
      const walk = (until: () => boolean, seconds: number) => {
        for (const end = run.t + seconds; !until() && run.t < end; ) {
          for (const e of night.step(1 / 60, botMove(run))) seen.add('cls' in e ? `${e.type} ${e.cls}` : e.type)
          near = Math.min(near, Math.hypot(run.hero.x - night.lair.x, run.hero.y - night.lair.y))
        }
      }
      walk(() => seen.has('awake thor') && near < LAIR_STOP + 30, 420)
      expect(run.awakeOf('thor'), JSON.stringify({ relics: run.relics, classes: run.classes, t: run.t })).toBeGreaterThanOrEqual(2)
      expect(near).toBeLessThan(LAIR_STOP + 30)
      expect(near).toBeGreaterThanOrEqual(LAIR_STOP)
      expect(seen.has('boss')).toBe(false)
      expect(Object.keys(run.relics).every((id) => (DEMO_RELICS as string[]).includes(id))).toBe(true)

      run.hero.hp = -1e9
      walk(() => seen.has('revive'), 10)
      expect(seen.has('down')).toBe(true)
      expect(state(night)).toEqual(first)
    })
  }

  it('고르기 창의 다른 유물은 메긴교르드, 데모의 유물, 샘물 차례로 바뀐다', () => {
    const { run } = new Night(seeded(1))
    const other = (id: 'nike' | 'loki' | 'medusa') => ({ id, level: 1, up: 1, synergy: null })
    const list = sift([other('nike'), other('loki'), { id: 'later', level: 0, synergy: null }], run, () => 0)
    expect(list.map((o) => o.id)).toEqual(['megingjord', 'artemis', 'later'])
    expect(list[0]!.level).toBe(2)
    for (const id of DEMO_RELICS) run.relics[id] = 1
    expect(sift([other('medusa')], run, () => 0).map((o) => o.id)).toEqual(['heal'])
  })
})

describe('밤숲의 땅', () => {
  const map = worldMap()
  const land = new Land(map, REGION)
  const slope = 1 / Math.tan((35 * Math.PI) / 180)
  const VIEWS = [viewOf(1280, 720), viewOf(390, 844)]

  it('보이는 넓이와 적이 나타나는 거리가 두 크기에서 정한 값이다', () => {
    expect(VIEWS.map((v) => Math.round((v.half.x * 2) / METER))).toEqual([480, 195])
    expect(VIEWS.map((v) => v.spawn)).toEqual([350, 395])
  })

  it('나무가 뒤쪽 길을 가리지 않는다', () => {
    expect(land.trunks.length).toBeGreaterThan(500)
    const hiding = land.trunks.filter((t) => {
      for (let y = 0; y <= t.height; y += 0.4) if (land.open(t.x, t.z - y * slope) > 0.5) return true
      return false
    })
    expect(hiding).toEqual([])
  })

  it('흙길과 막힌 칸이 한 칸 넘게 어긋나지 않는다', () => {
    const x0 = regionX0(REGION)
    const around = (x: number, y: number, want: boolean) => [-CELL, 0, CELL].some((dx) => [-CELL, 0, CELL].some((dy) => isWalk(map, x + dx, y + dy) === want))
    for (let y = CELL; y < MAP_H - CELL; y += 5)
      for (let x = x0; x < Math.min(MAP_W, x0 + 1800); x += 5) {
        const p = land.at(x, y)
        expect(around(x, y, land.soil(p.x, p.z) > 0.5), `${x}, ${y}`).toBe(true)
      }
  })

  it('걷는 동안 화면에 걸친 나무가 빠지지 않는다', () => {
    const x0 = regionX0(REGION)
    for (const { half } of VIEWS)
      for (const [x, y] of map.route.filter(([x]) => x > x0 + 30 && x < x0 + 1370).filter((_, i) => i % 6 === 0)) {
        const eye = land.at(x, y)
        const drawn = new Set<string>()
        for (const p of land.near(eye.x, eye.z, half, true)) drawn.add(`${p.x},${p.z}`)
        const missing = land.trunks.filter((t) => {
          const inside = Math.abs(t.x - eye.x) < half.x + 2 && t.z > eye.z - half.z && t.z - t.height * slope < eye.z + half.z
          return inside && ![...drawn].some((k) => { const [px, pz] = k.split(',').map(Number) as [number, number]; return t.x >= px && t.x < px + 8 && t.z >= pz && t.z < pz + 8 })
        })
        expect(missing, `${x}, ${y}`).toEqual([])
      }
  })
})

describe('짚탈', () => {
  it('넷 모두 다발마다 따로 날아갈 수 있게 조각나 있고, 탈은 통째로 한 조각이다', () => {
    for (const name of ['goat', 'wolf', 'birch', 'troll']) {
      const { pos, mat, piece, idx } = MODELS[name]!.make().bake()
      expect(idx.length, name).toBeGreaterThan(3000)
      expect([...pos].every(Number.isFinite), name).toBe(true)
      const ids = (mask: boolean) => new Set(Array.from({ length: pos.length / 3 }, (_, i) => i).filter((i) => (mat[i * 4 + 3] === 1) === mask).map((i) => piece![i * 4 + 3]!))
      expect(ids(true).size, name).toBe(name === 'troll' ? 3 : 1)
      expect(ids(false).size, name).toBeGreaterThan(25)
    }
  })
})

describe('화질', () => {
  it('만지는 기기와 내장 그래픽은 낮음에서 시작하고, 주소로 고를 수 있다', () => {
    expect([pickQuality(null, true, ''), pickQuality(null, false, 'NVIDIA GeForce'), pickQuality('high', true, ''), pickQuality('low', false, '')]).toEqual([LOW, HIGH, HIGH, LOW])
    expect(pickQuality(null, false, 'ANGLE (Intel, Intel(R) UHD Graphics)')).toBe(LOW)
  })

  /** 크기에 따라 걸리는 시간을 주고 한참 그린 뒤의 해상도 */
  const settle = (cost: (scale: number) => number) => {
    const g = new Governor()
    for (let i = 0; i < 1500; i++) g.feed(cost(g.scale))
    return g.scale
  }
  it('느리면 해상도를 내리고, 넉넉해지면 멈춘다', () => {
    expect(settle(() => 16.7)).toBe(1)
    expect(settle((s) => 8 + 18 * s * s)).toBe(0.7)
    expect(settle((s) => 90 * s * s)).toBe(0.45)
  })
  it('내려도 빨라지지 않으면 되돌리고, 창을 가렸던 틈은 세지 않는다', () => {
    expect(settle(() => 40)).toBe(1)
    const g = new Governor()
    for (let i = 0; i < 900; i++) g.feed(i % 20 ? 16.7 : 900)
    expect(g.scale).toBe(1)
  })
  it('1초마다 장수를 세고, 30장 아래로 떨어진 1초를 찾는다', () => {
    const m = new Meter()
    let now = 0
    m.tick(now)
    for (const ms of [...Array(200).fill(20), ...Array(30).fill(40)]) m.tick((now += ms))
    const r = m.report()
    expect(m.seconds.slice(0, 4)).toEqual([50, 50, 50, 50])
    expect([r.worst, r.under, r.slow]).toEqual([25, 1, 40])
  })
})
