import { drawGhost, drawShard } from '../grow-book'
import { GOLD, SHAPE } from '../marks'
import { smoothstep } from '../models/clay'
import { EARTH, STAGE, type Film, type Offer, type Scene } from './film'

/** 성장 스토리보드의 대본 (이슈 #304의 장면 표). 자리는 무대 한가운데에서 잰 미터, 때는 장면마다 0초부터다 */

const T = { left: 'mjolnir', right: 'megingjord' } as const
/** 노는 화면에 가까운 넓은 그림과, 주먹을 보는 당긴 그림 */
const WIDE = [0.9, -0.5, 8.4] as const
/** 주먹을 견주는 장면들은 주인공도 몬스터도 같은 자리에 선다 */
const RING: Scene['foes'] = [
  ['grunt', 1.5, 0.45], ['runner', 2.9, -0.75], ['grunt', 3.0, 1.75], ['grunt', 4.6, 0.55], ['runner', 5.4, -1.5], ['grunt', 5.8, 2.0], ['grunt', 6.9, 0.2],
  ['grunt', -2.4, 1.3], ['runner', -2.9, -1.0], ['grunt', -4.6, 0.4], ['grunt', 0.4, -2.7], ['grunt', 0.2, 3.1],
]
const tough = (n: number): Scene['foes'] => RING.map(([kind, x, z]) => [kind, x, z, n])

export const FIRST: readonly Offer[] = [
  { id: 'mjolnir', i: 0, x: 3.1, z: 1.0 },
  { id: 'aegis', i: 0, x: -2.7, z: -0.9 },
  { id: 'sleipnir', i: 0, x: 1.0, z: -3.6 },
]
/** 가슴에 박힌 조각과 땅에 뜬 조각을 화면에 얹는다 */
const stuck = (f: Film, x: number, up: number, z: number, size: number, beat: number, ghost = 0) => {
  f.after = (g) => {
    const p = f.on(x, up, z)
    const s = size * f.view.px
    g.save()
    if (ghost) drawGhost(g, 'megingjord', p.x, p.y, s, ghost)
    g.shadowColor = '#ff9433'
    g.shadowBlur = s * (0.3 + 0.5 * beat)
    const at = ghost ? p.x : p.x - 0.72 * s
    drawShard(g, 'megingjord', 2, at, p.y - (ghost ? 0 : 0.1 * s), s, 2)
    drawShard(g, 'megingjord', 2, at, p.y - (ghost ? 0 : 0.1 * s), s, 2)
    g.restore()
  }
}

export const SCENES: readonly Scene[] = [
  {
    // 빈손: 하나를 쓰러뜨리면 빛이 책의 테로 날아간다
    name: 'bare', long: 4.2, still: [[1, 2.05]], cam: [[0, 0.9, -0.5, 8.8], [4.2, ...WIDE]], hero: [[0, -0.7, -0.1], [0.45, 0, 0]],
    got: 0, level: 1, hp: 1, light: 0.4, foes: [['grunt', 2.2, 0.6, 5], ['runner', 3.9, -0.7, 5], ['grunt', 4.2, 1.5, 10], ['grunt', 5.6, 0.2, 10], ['runner', 6.8, -1.2, 10], ['grunt', 7.3, 1.5, 10], ['grunt', 8.6, 0.1, 10]], swings: [0.85, 1.4, 1.95, 2.5, 3.05, 3.6],
    on(f, at) {
      // 앞선 주먹에 쓰러진 것들이 낸 빛
      for (const [when, light] of [[1.41, 0.2], [2.51, 0.2], [3.06, 0.22]] as const)
        if (at(when)) {
          const near = [...f.foes].filter((o) => o.hp > 0).sort((a, b) => Math.hypot(a.mx - f.hero.x, a.mz - f.hero.z) - Math.hypot(b.mx - f.hero.x, b.mz - f.hero.z))[0]
          if (near) f.kill(near, light)
        }
      if (at(3.0)) f.view.hp = 0.92
    },
  },
  {
    // 첫 고르기: 셋이 솟고, 걸어가고, 꽂힌다
    name: 'pick', long: 5.4, still: [[2, 1.35], [3, 2.5], [4, 3.42]],
    cam: [[0, ...WIDE], [1.5, 0.4, -0.7, 8.4], [2.35, 0.75, -1.2, 5.9], [2.75, 0.8, -1.2, 5.8], [3.1, 0.2, -0.5, 7.4], [4.5, 0.2, -0.5, 7.4]],
    hero: [[0, 0, 0], [1.5, 0, 0], [2.7, 2.15, 0.75], [5.4, 2.15, 0.75]],
    got: 0, level: 1, hp: 0.92, light: 1, foes: [['grunt', 1.5, 0.6], ['runner', 1.6, -1.1], ['grunt', 2.7, 0.2], ['grunt', -1.5, 0.9], ['runner', -1.7, -0.9], ['grunt', 0.1, 1.7], ['grunt', 3.4, 1.7], ['grunt', -3.0, 0.2], ['grunt', 0.9, -2.2]], swings: [],
    rate: [[0, 1], [0.34, 1], [0.6, 0.12], [3.9, 0.12], [4.4, 1]], dark: [[0, 0], [0.15, 0], [0.55, 1], [3.9, 1], [4.4, 0]],
    offers: { t0: 0.5, list: FIRST, pick: 0, taken: 2.75 }, insert: { id: 'mjolnir', i: 0, t0: 2.75, t1: 3.36, hold: 4.4, from: { x: 3.1, z: 1.0 } },
    on(f, at, t) {
      if (at(0.05)) {
        f.view.level = 2
        f.grow.storm.wave(f.hero.x, f.hero.z, 5.6, 0.32, 0.8)
        f.grow.storm.wave(f.hero.x, f.hero.z, 3.6, 0.18, 0.7)
        f.shove(5.2, 15)
      }
      // 다가가면 빈 주먹에 작은 벼락이 미리 튄다
      if (t > 2.05 && t < 2.75 && Math.floor(t * 15) !== Math.floor((t - 1 / 60) * 15)) {
        const s = f.grow.storm
        const [x, z] = [f.hero.x + 0.42, f.hero.z + 0.2]
        const hand = s.on(x, z, 1.0)
        const tip = s.on(STAGE.x + 3.1, STAGE.z + 1.0, 1.0)
        const k = 0.35 + f.rand() * 0.5
        s.leap(hand, { x: hand.x + (tip.x - hand.x) * k, y: hand.y + (f.rand() - 0.5) * 0.7, z }, 0.075, 0.18, 0, 2.6)
        s.leap(hand, { x: hand.x + (f.rand() - 0.5) * 0.8, y: hand.y + (f.rand() - 0.3) * 0.8, z }, 0.06, 0.16, 0, 2.6)
      }
    },
  },
  {
    // 한 칸: 맞은 하나에게서 작은 벼락
    name: 'one', long: 1.7, still: [[5, 0.62]], cam: [[0, 0.75, -0.35, 4.6], [1.7, 0.8, -0.35, 4.9]], hero: [[0, 0, 0]],
    ...T, got: 1, level: 2, hp: 0.86, light: 0.25, foes: tough(14), swings: [0.55, 1.1],
  },
  {
    // 두 번째 고르기: 둘러싸이고 다친 때
    name: 'again', long: 2.5, still: [[6, 1.55]], cam: [[0, 0.2, -0.5, 8.4], [1.2, 0.2, -0.6, 8.2], [2.5, 0.2, -0.6, 7.8]], hero: [[0, -0.1, 0], [1.45, -0.1, 0], [2.5, -1.75, 0.6]],
    ...T, got: 1, level: 2, hp: 0.5, light: 1,
    foes: [['grunt', 1.5, 0.6], ['runner', 1.6, -1.1], ['grunt', 2.7, 0.2], ['grunt', -1.5, 0.9], ['runner', -1.7, -0.9], ['grunt', 0.1, 1.7], ['grunt', 3.4, 1.7], ['grunt', -3.0, 0.2], ['grunt', 0.9, -2.2], ['runner', -3.6, 1.8], ['grunt', -3.4, -1.9], ['grunt', 4.4, -0.8], ['grunt', -4.6, -0.6], ['grunt', 2.4, 2.9], ['runner', -1.2, 3.0], ['grunt', 5.0, 1.0], ['grunt', 2.9, -2.6]], swings: [],
    rate: [[0, 1], [0.34, 1], [0.6, 0.12], [2.5, 0.12]], dark: [[0, 0], [0.1, 0], [0.45, 1], [2.5, 1]],
    offers: { t0: 0.4, list: [{ id: 'mjolnir', i: 1, x: -3.0, z: 1.0 }, { id: 'megingjord', i: 0, x: 0.5, z: -3.4 }, { id: 'aegis', i: 0, x: 3.1, z: 0.9 }] },
    on(f, at, t) {
      if (at(0.05)) {
        f.view.level = 3
        f.grow.storm.wave(f.hero.x, f.hero.z, 5.6, 0.32, 0.7)
        f.shove(5.4, 14)
      }
      if (t > 0.9) f.view.book.wink = [f.beat(t * 6), f.beat(t * 6)]
    },
  },
  {
    // 두 칸: 굵은 벼락 한 줄이 옆으로 건너간다
    name: 'two', long: 2.3, still: [[7, 1.42]], cam: [[0, 0.8, -0.4, 6.4], [2.3, 0.9, -0.4, 6.4]], hero: [[0, 0, 0]],
    ...T, got: 1, level: 3, hp: 0.5, light: 0, foes: tough(18), swings: [1.35, 1.9], rate: [[0, 0.12], [0.55, 0.12], [0.8, 1]],
    dark: [[0, 0.8], [0.6, 0.8], [0.9, 0]], insert: { id: 'mjolnir', i: 1, t0: 0.05, t1: 0.55, hold: 0.95 },
  },
  {
    // 세 칸: 망치가 다 맞춰지고 벼락이 셋에게 튄다
    name: 'three', long: 2.7, still: [[8, 1.32]], cam: [[0, ...WIDE]], hero: [[0, 0, 0]],
    ...T, got: 2, level: 4, hp: 0.62, light: 0, foes: tough(18), swings: [1.25, 1.8, 2.35], rate: [[0, 0.12], [0.55, 0.12], [0.8, 1]],
    dark: [[0, 0.8], [0.6, 0.8], [0.9, 0]], insert: { id: 'mjolnir', i: 2, t0: 0.05, t1: 0.55, hold: 2.1 },
    on(f, _at, t) {
      if (t > 0.85) f.view.book.call = f.beat((t - 0.85) * 7 - 1.2)
    },
  },
  {
    // 네 칸: 벼락은 그대로, 호가 두 배
    name: 'four', long: 2.4, still: [[9, 1.36]], cam: [[0, ...WIDE]], hero: [[0, 0, 0]],
    ...T, got: 3, level: 5, hp: 0.6, light: 0, foes: tough(18), swings: [1.25, 1.8], rate: [[0, 0.12], [0.55, 0.12], [0.8, 1]],
    dark: [[0, 0.8], [0.6, 0.8], [0.9, 0]], insert: { id: 'megingjord', i: 0, t0: 0.05, t1: 0.55, hold: 1.7 },
  },
  {
    // 다섯 칸: 맞은 몬스터가 날아간다
    name: 'five', long: 2.9, still: [[10, 1.42]], cam: [[0, ...WIDE]], hero: [[0, 0, 0]],
    ...T, got: 4, level: 6, hp: 0.6, light: 0, foes: tough(18), swings: [1.25, 2.05], rate: [[0, 0.12], [0.55, 0.12], [0.8, 1]],
    dark: [[0, 0.8], [0.6, 0.8], [0.9, 0]], insert: { id: 'megingjord', i: 1, t0: 0.05, t1: 0.55, hold: 2.0 },
    on(f, _at, t) {
      if (t > 0.9) f.view.book.wink = [0, f.beat((t - 0.9) * 7)]
    },
  },
  {
    // 큰 몬스터가 마지막 조각을 가슴에 박은 채 온다
    name: 'giant', long: 3.2, still: [[11, 2.2]], cam: [[0, 1.6, -0.9, 7.6], [1.4, 2.3, -1.5, 6.2], [3.2, 1.9, -1.5, 5.8]], hero: [[0, -0.6, 0.3]], yaw: 1.45,
    ...T, got: 5, level: 6, hp: 0.6, light: 0, foes: [['elite', 8.4, -0.9, 999]], swings: [],
    on(f, at, t) {
      for (const s of [0.35, 0.95, 1.55, 2.15, 2.75])
        if (at(s)) {
          const m = f.foes[0]!
          f.quake = 0.85
          f.grow.storm.wave(m.mx - 0.5, m.mz + 0.5, 2.4, 0.13, 0.5, EARTH)
          f.puff(m.mx - 0.4, m.mz + 0.5, 16, EARTH, 3.4, 0.32)
        }
      const beat = f.beat(t * 7)
      f.view.book.wink = [0, beat]
      const m = f.foes[0]
      if (m) stuck(f, m.mx - 0.75, 1.75, m.mz + 0.5, 0.62, beat)
    },
  },
  {
    // 큰 몬스터가 무너지고 조각이 빛기둥 안에 뜬다
    name: 'fall', long: 3.2, still: [[12, 2.15]], cam: [[0, 1.2, -0.9, 6], [1.2, 1.4, -1.0, 5.6], [3.2, 1.3, -0.9, 5]], hero: [[0, -0.6, 0.3], [1.75, -0.6, 0.3], [2.95, 1.35, 0.35]], yaw: 1.45,
    ...T, got: 5, level: 6, hp: 0.5, light: 0, foes: [['elite', 2.0, -0.1, 999]], swings: [0.3, 0.8],
    on(f, at, t) {
      const beat = f.beat(t * 7)
      f.view.book.wink = [0, beat]
      if (at(0.82) && f.foes[0]) {
        f.quake = 1.1
        f.puff(f.foes[0].mx, f.foes[0].mz, 26, EARTH, 3.6, 0.4, 1.6)
        f.kill(f.foes[0])
      }
      const drop = smoothstep(0.85, 1.45, t)
      const [x, z] = [STAGE.x + 2.3, STAGE.z + 0.35]
      const m = f.foes[0]
      if (m) stuck(f, m.mx - 0.75, 1.75, m.mz + 0.5, 0.62, beat)
      else stuck(f, x, 1.1 + 2.6 * Math.sin(Math.PI * Math.min(1, drop)) * (1 - drop) + 0.05 * Math.sin(t * 3), z, 0.72, beat, 0.75 * smoothstep(1.3, 1.7, t))
      f.extra = () => f.pillar(x, z, smoothstep(1.3, 1.65, t))
    },
  },
  {
    // 여섯 칸: 책이 떠올라 펼쳐진다
    name: 'open', long: 3.6, still: [[13, 2.72]], cam: [[0, 0.9, -0.9, 5], [1.0, 0.3, -1.0, 4.7], [3.6, 0.2, -1.15, 4.4]], hero: [[0, 0, 0]], yaw: 0.5,
    ...T, got: 5, level: 6, hp: 0.5, light: 0, foes: [['grunt', 4.2, 0.9], ['grunt', -4.0, 0.4], ['runner', 3.6, -2.0], ['grunt', -3.0, 2.2]], swings: [], thor: 0.75, rate: [[0, 0.1], [3.6, 0.1]],
    dark: [[0, 0.4], [0.7, 0.9], [3.6, 0.9]], insert: { id: 'megingjord', i: 2, t0: 0.05, t1: 0.65, hold: 1.1, from: { x: 1.0, z: 0.1 } },
    on(f, at, t) {
      f.view.book.whole = smoothstep(0.65, 0.95, t)
      if (at(0.66)) {
        f.quake = 0.9
        f.grow.storm.wave(f.hero.x, f.hero.z, 5.2, 0.3, 0.9)
        f.shove(6, 9)
        f.puff(f.hero.x, f.hero.z, 16, GOLD, 2.2, 0.1, 2)
      }
      f.view.clear = [{ ...f.on(f.hero.x, 2.3, f.hero.z - 0.4), r: 2.6 * f.view.px }]
      f.extra = () => {
        const k = smoothstep(1.0, 1.7, t)
        const y = f.land.height(f.hero.x, f.hero.z)
        f.lights.ground.add({ x: f.hero.x, y: y + 0.22, z: f.hero.z, w: 2.6, h: 2.6, shape: [SHAPE.glow, 1.4, 2.6, 0], hue: GOLD, alpha: 0.45 * k, near: 0.1 })
      }
    },
  },
  {
    // 토르: 같은 엉성한 주먹에 온 화면의 벼락. 끝에 책장이 넘어간다
    name: 'thor', long: 5.0, still: [[14, 1.45]], cam: [[0, 0.5, -0.7, 8.6], [5, 0.5, -0.7, 9.2]], hero: [[0, 0, 0]],
    ...T, got: 6, level: 6, hp: 0.5, light: 0, foes: [...tough(9), ['grunt', -5.6, 1.9], ['runner', -5.2, -1.6], ['grunt', -7, 0.6], ['grunt', 7.6, -1.0], ['grunt', 8.2, 1.4], ['runner', 2.4, 3.6], ['grunt', -2.6, 3.4], ['grunt', 4.6, 3.3], ['grunt', -1.9, -2.9], ['grunt', 3.1, -2.7], ['grunt', 6.6, -2.6], ['grunt', -6.9, 2.6]], swings: [1.35, 1.95, 2.55, 3.15], thor: 0, stop: 2.3,
    on(f, at, t) {
      f.view.book.whole = 1 - smoothstep(3.9, 4.0, t)
      for (const [when, n] of [[1.75, 12], [2.35, 12]] as const)
        if (at(when)) for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + when
          f.foe(i % 3 ? 'grunt' : 'runner', Math.cos(a) * (5.4 + f.rand() * 2.5), Math.sin(a) * (3.6 + f.rand()), 9)
        }
      if (t > 3.7) f.view.zoom = smoothstep(3.7, 4.0, t) * 0.7
      f.view.turn = smoothstep(4.0, 4.6, t)
    },
  },
]

/** 두고 간 둘을 먼저 골랐다면: 따로 찍어 나란히 붙인다. 화면의 가운데 절반만 쓴다 */
export const OTHERS: readonly [Scene, Scene] = [
  {
    name: 'aegis', long: 3.6, still: [[15, 1.78]], cam: [[0, 0, -0.4, 8.4]], hero: [[0, 0, 0]], way: 'aegis',
    left: 'aegis', got: 3, level: 4, hp: 0.8, light: 0.4,
    foes: [['grunt', 1.4, 0.5, 99], ['runner', 1.3, -1.0, 99], ['grunt', -1.4, 0.7, 99], ['runner', -1.5, -0.8, 99], ['grunt', 0.1, 1.6, 99], ['grunt', 0.2, -1.9, 99], ['grunt', 2.6, 1.6, 99], ['grunt', -2.7, 1.7, 99], ['grunt', 2.8, -0.4, 99], ['grunt', -2.9, 0.2, 99]], swings: [0.55, 1.6, 2.65],
  },
  {
    name: 'sleipnir', long: 3.6, still: [[15, 1.32]], cam: [[0, 0, -0.4, 8.4]], hero: [[0, -3.2, 1.2], [2.0, 2.9, 0.9], [2.25, 2.9, 0.3], [3.6, -2.4, 1.2]], way: 'sleipnir', yaw: 1.5,
    left: 'sleipnir', got: 3, level: 4, hp: 0.8, light: 0.4,
    foes: [['grunt', -1.6, -0.9, 8], ['runner', -0.4, -1.6, 8], ['grunt', 0.5, -0.8, 8], ['grunt', 1.5, -1.5, 8], ['runner', 2.4, -0.8, 8], ['grunt', 3.1, -1.8, 8], ['grunt', -0.9, -2.7, 8], ['grunt', 1.0, -2.8, 8], ['grunt', 2.4, -2.9, 8]], swings: [0.7, 1.2, 1.7, 2.6, 3.05],
    on(f, _at, t) {
      f.extra = () => f.gallop(t)
    },
  },
]
