import type { GrowCue } from '../game/fist-cue'
import type { ShardGod } from '../game/shards'
import type { Painter } from './draw'
import { Bag, signPlate, type Ground, type Sheets } from './gods'
import { METER, viewOf } from './land'
import { CURL, DEEP, FADED, GOLD, Marks, RISE, SHAPE, SIGNS, SKY, type Hue, type Spot } from './marks'
import { smoothstep } from './models/clay'
import { GALE } from './powers'
import { GOD_LIGHT, type FistPicture, type FistRun, type Stand } from './shard-light'

/**
 * 책이 신이 된 뒤의 빛 (#304, #389): 신이 되는 순간의 금빛 고리와 웅덩이, 그 뒤 첫 주먹에 온 화면에 한 번 내리는 신의 힘, 5초마다 터지는 신의 힘.
 * 고리와 웅덩이는 확정한 13번(story/scenes.ts 의 open), 토르의 온 화면은 14번(story/film.ts 의 wrath)의 것이다.
 * 온 화면의 한 번은 그 신의 첫 유물이 온 화면에 한꺼번에 터지는 것이다. 토르의 벼락과 아테나의 빛기둥은 하늘에서 차례로 내리고, 헤르메스의 날은 나에게서 사방으로 한꺼번에 날아간다. 치는 자리는 셋이 같다.
 * 어둠은 ShardGround 가, 화면의 책과 그 소리는 ShardBook 이, 등의 책과 몸의 오라는 hero.ts 와 gods.ts 가 맡는다.
 * 주먹의 빛(FistLight)이 하나 품고 clear · rehearse · update · draw 를 넘긴다: 화면에 따로 달지 않는다.
 */

type GodCue = Extract<GrowCue, { type: 'fistGod' }>
type Heard = GodCue | Extract<GrowCue, { type: 'bookGod' }> | { type: 'swing'; a: number }

/** 신이 되는 순간 (초와 미터). 웅덩이는 등의 책이 펼쳐지는 동안 밝아지고, 세상이 다시 갈 때 걷힌다 */
const CROWN = { r: 5.2, wide: 0.3, life: 0.9, pool: 2.6, bright: 0.45, on: [0.34, 1.04], off: [1.6, 1.9] } as const
/** 온 화면의 한 번: 나에게서 퍼지는 고리 · 빈 데를 치는 수 · 옆으로 퍼지는 데 (좁은 화면에서는 끝에서 edge 만큼 안쪽까지다) */
const WRATH = { r: 5.4, wide: 0.22, life: 0.5, idle: 12, from: 2.6, to: 8.2, edge: 0.5 }
/** 온 화면의 것이 놈을 안 치는 데 (미터): 뻗은 주먹의 앞은 날이 읽히게, 나의 앞뒤는 몸이 안 가리게 비운다 */
const BARE = { far: 4, cos: 0.3 }
/** 놈의 것끼리는 화면에서 이보다 가까이 안 선다 (미터): 뭉친 떼에서 줄기가 겹쳐 흰 덩어리가 된다. 땅에서 재면 앞뒤로만 떨어진 줄기가 화면에서 엉킨다 */
const APART = 0.9
const OVER = { side: 1.5, up: 5.5, down: 0.6 }
/** 하나가 서 있는 시간과 발치에 비치는 빛의 크기 */
const FALL = { life: 0.36, glow: 1 }
/** 아테나의 것: 가는 빛기둥이 내려서고, late 초 뒤 그 발치에서 아이기스의 고리가 퍼진다 */
const GUARD = { pillar: 0.2, stand: 0.44, late: 0.05, r: 1.58, wide: 0.36, life: 0.55 }
/**
 * 헤르메스의 것: 신발의 세운 초승달이 나에게서 from 만큼 떨어진 데서 나서, 먼 놈에게도 fly 초에 닿아 그 몸 앞에 선다. 가운데는 땅에서 up 만큼 떠 있다.
 * 벌써 다 뻗은 얇은 꼴로 나선다 (thin 은 sickle 의 지난 정도): 자라는 동안의 통통한 꼴이 여럿이면 풀잎으로 보인다. 지나온 자리에는 옅은 날 둘이 늦게 따라온다 [늦는 시간, 짙기].
 * 서서 가늘어지다가 토르의 벼락이 그칠 때쯤 사라진다: 더 짧으면 셋 가운데 약해 보인다
 */
const DART = { half: 1.5, fat: 0.54, up: 0.9, from: 0.55, past: 0.15, fly: 0.14, life: 0.46, thin: 0.6, glow: 1.3, near: 2, clear: 0.9, ghosts: [[0.055, 0.28], [0.028, 0.5]] } as const
/** 날아가는 날의 빛깔: 풀빛을 띤 흰빛이다. 번개와 빛기둥의 속처럼 뜨거워야 풀잎이 아니라 빛으로 보인다 (marks.ts 의 blaze 와 같은 셈) */
const KEEN = GOD_LIGHT.hermes.map((c, _, all) => (c / Math.max(...all)) ** 0.33 * Math.max(...all) * 1.3) as unknown as Hue

/** 5초마다의 신의 힘: 고리의 굵기와 시간은 지금 천둥의 것이다 (gods.ts thunder). 올빼미는 앞뒤로 1.3배 늘어나므로 고리 안에 들어가는 크기다. 바람은 문양 둘을 마주 놓아 한 바퀴를 채우고, 안쪽에 작은 것이 더 빨리 돈다 [크기의 몫, 도는 각, 처음 각, 짙기] */
const POWER = { wide: 0.42, life: 0.6, cracks: 7, owl: { size: 2.5, life: 1.1 }, gale: { life: 0.6, up: 0.86, near: 1.4, rounds: [[1, 2, 0, 1], [0.62, 3, 1.2, 0.8]] } } as const

/** 굵은 벼락이 치는 자리의 것은 다른 신에게서도 그만큼 크다 */
const grown = (wide: number) => 1 + (wide - 0.055) * 4
/** 보이는 반 너비 (미터) */
const sight = () => (typeof innerWidth === 'undefined' ? viewOf(1280, 720) : viewOf(innerWidth, innerHeight)).half.x

const newSheets = (): Sheets => {
  const [ground, air] = [new Marks(true, 448, 2.2, 0.6), new Marks(false, 640, 2.6, 0.6)]
  return { ground, air, body: air, skin: air, dial: ground, tell: air }
}

export class GodLight implements FistPicture {
  private bag: Bag
  /** 마지막 주먹이 나간 쪽. 온 화면의 것은 그 주먹에서 나온다 */
  private aim = 0
  /** 이번 장에 그려진 몸이 선 자리 */
  private body: Spot = { x: 0, y: 0, z: 0 }

  constructor(
    painter: Pick<Painter, 'add'>,
    private readonly land: Ground,
    /** 그놈이 지금 떠 있는 높이 (미터) */
    private readonly high: (id: number) => number = () => 0,
    private readonly sheets = newSheets(),
  ) {
    for (const s of [sheets.ground, sheets.air]) painter.add(s.mesh)
    this.bag = new Bag(land)
    if (typeof document !== 'undefined') Marks.emblems.value ??= signPlate()
  }

  update(run: FistRun, shown: readonly { type: string }[], dt: number) {
    this.bag.update(dt, this.land.at(run.hero.x, run.hero.y))
    for (const e of shown as readonly Heard[])
      if (e.type === 'swing') this.aim = e.a
      else if (e.type === 'bookGod') this.crown(e)
      else if (e.type === 'fistGod') e.whole ? this.wrath(e) : this.burst(e)
  }

  draw(run: FistRun, body?: Stand) {
    const { bag, sheets } = this
    const { x, z } = this.land.at(run.hero.x, run.hero.y)
    bag.stand((this.body = body ?? bag.on(x, z)))
    bag.draw(sheets)
    for (const s of [sheets.ground, sheets.air]) s.send()
  }

  /** 모두 치운다. 번개의 난수도 처음으로 돌아간다 */
  clear() {
    this.bag = new Bag(this.land)
    this.aim = 0
  }
  /** 쓰는 모양을 하나씩 켜 둔다. 끄면 치운다 */
  rehearse(on: boolean) {
    this.clear()
    if (!on) return
    for (const god of ['thor', 'athena', 'hermes'] as const) this.burst({ type: 'fistGod', punch: 0, god, x: 0, y: 0, r: 40, whole: false, hits: [] })
    this.fall('thor', { x: 0, z: 0 }, 0.05, 0, 0)
    this.fall('athena', { x: 0, z: 0 }, 0.05, 0, 0)
    this.dart({ x: 0, z: 0 }, { x: 1, z: 0 }, 0.05, 0)
  }

  /** 신이 되는 순간: 금빛 고리가 퍼지고, 발밑에 금빛이 고였다가 걷힌다. 신이 못 된 책이면 고리뿐이다. 세 신이 같다 */
  private crown({ god, x, y }: Extract<Heard, { type: 'bookGod' }>) {
    const { bag } = this
    const at = this.land.at(x, y)
    bag.wave(at.x, at.z, CROWN.r, CROWN.wide, CROWN.life)
    if (!god) return
    const { pool, bright, on, off } = CROWN
    const foot = bag.on(at.x, at.z, 0.22)
    bag.add(off[1], (to, k) => {
      const t = k * off[1]
      const lit = smoothstep(...on, t) * (1 - smoothstep(...off, t))
      if (lit > 0) to.ground.add({ ...foot, w: pool, h: pool, shape: [SHAPE.glow, 1.4, pool, 0], hue: GOLD, alpha: bright * lit, near: 0.1 })
    })
  }

  /** 온 화면의 한 번. 치는 자리와 차례는 14번의 것이다. 나에게서 날아가는 것에는 차례가 없다. 벌써 선 놈의 것에 붙은 놈은 발치만 밝힌다 */
  private wrath({ god, x, y, hits }: GodCue) {
    const home = this.land.at(x, y)
    const to = Math.min(WRATH.to, sight() - WRATH.edge)
    const strike = (at: { x: number; z: number }, wide: number, wait: number, up: number) => (god === 'hermes' ? this.dart(home, at, wide, up) : this.fall(god, at, wide, wait, up))
    const stood: { x: number; z: number }[] = []
    this.bag.wave(home.x, home.z, WRATH.r, WRATH.wide, WRATH.life, GOD_LIGHT[god])
    for (let i = 0; i < WRATH.idle; i++) {
      const [out, deep] = [WRATH.from + ((i * 0.618) % 1) * (to - WRATH.from), -3.2 + ((i * 0.381) % 1) * 6]
      strike({ x: home.x + (i % 2 ? out : -out), z: home.z + deep }, i % 4 ? 0.05 : 0.12, 0.02 + i * 0.012, 0)
    }
    hits.forEach((h, n) => {
      const at = this.land.at(h.x, h.y)
      const [dx, dz] = [at.x - home.x, at.z - home.z]
      const bare = Math.hypot(dx, dz) < BARE.far && Math.cos(Math.atan2(dz, dx) - this.aim) > BARE.cos
      const over = Math.abs(dx) < OVER.side && dz > -OVER.up && dz < OVER.down
      if (bare || over) return
      const [wait, up] = [n * 0.004, this.high(h.id)]
      if (stood.some((o) => Math.hypot(o.x - at.x, (o.z - at.z) * DEEP) < APART)) return this.bag.lifted(up, () => this.lit(god, at, wait))
      stood.push(at)
      strike(at, n % 3 ? 0.055 : 0.1, wait, up)
    })
  }
  /** 하늘에서 하나가 내린다. wide 는 벼락의 굵기고, 아테나의 것은 그만큼 크다. up 은 맞는 몸이 떠 있는 높이다 */
  private fall(god: 'thor' | 'athena', { x, z }: { x: number; z: number }, wide: number, wait: number, up: number) {
    const { bag } = this
    bag.lifted(up, () => {
      const hue = GOD_LIGHT[god]
      const foot = bag.on(x, z)
      if (god === 'thor') bag.leap({ x: x + (bag.aside(x, z) || (((x * 7.3 + z * 3.1) % 1) - 0.5) * 3), y: foot.y + SKY * RISE, z: z - SKY * DEEP }, foot, wide, FALL.life, wait, 0.12)
      else {
        const big = grown(wide)
        bag.pillar(x, z, GUARD.pillar * big, GUARD.stand, hue, wait)
        bag.shock(x, z, GUARD.r * big, GUARD.wide, GUARD.life, hue, wait + GUARD.late)
      }
      this.lit(god, { x, z }, wait)
      if (god === 'thor') bag.burst(x, z, 0.55, wait)
    })
  }
  /** 신발의 날 하나가 home 에 선 나에게서 (x, z)로 날아가 그 몸 앞에 선다. 굽은 등이 나가는 쪽이다 */
  private dart(home: { x: number; z: number }, { x, z }: { x: number; z: number }, wide: number, up: number) {
    const { bag } = this
    const { half, fat, from, past, fly, life, thin, near, clear } = DART
    const [d, big] = [Math.hypot(x - home.x, z - home.z), grown(wide)]
    const [ux, uz] = [(x - home.x) / d, (z - home.z) / d]
    const path = d + past - from
    // 초승달의 등은 판의 아래쪽이다: 화면에서 본 나가는 쪽으로 돌린다
    const turn = Math.atan2(-uz * DEEP, ux) + Math.PI / 2
    const gone = (t: number) => 1 - Math.max(0, 1 - Math.max(0, t) / fly) ** 2
    bag.add(life, (to, k) => {
      const t = k * life
      const wane = Math.max(0, (t - fly) / (life - fly))
      const size = big * (0.5 + 0.5 * Math.min(1, t / fly))
      const [long, deep, bow] = [half * size, fat * size, half * size * Math.tan(CURL / 2)]
      const blade = (go: number, hue: Hue, alpha: number) => {
        const p = bag.on(home.x + ux * (from + path * go), home.z + uz * (from + path * go), DART.up + up * go)
        // 나의 몸과 겹치는 동안은 그 뒤에 둔다
        const over = Math.abs(p.x - this.body.x) < clear && (p.z - this.body.z) * DEEP - (p.y - this.body.y) * RISE < clear
        to.air.add({ ...p, turn, w: long + 0.2, h: Math.max(bow / 2, deep - bow / 2) + 0.25, shape: [SHAPE.sickle, long / Math.sin(CURL), deep, thin + (1 - thin) * wane], hue, alpha, near: over ? bag.under(p, near) : near })
      }
      for (const [lag, alpha] of DART.ghosts) if ((gone(t) - gone(t - lag)) * path > 0.1) blade(gone(t - lag), GOD_LIGHT.hermes, alpha * (1 - wane))
      blade(gone(t), KEEN, 1)
    })
    bag.lifted(up, () => this.lit('hermes', { x, z }))
  }
  /** 그 신의 것이 친 놈의 발치. 헤르메스의 것은 날이 거의 다 왔을 때 켜진다 */
  private lit(god: ShardGod, { x, z }: { x: number; z: number }, wait = 0) {
    if (god === 'hermes') this.foot(x, z, DART.glow, GOD_LIGHT.hermes, DART.fly * 0.6)
    else this.foot(x, z, FALL.glow, GOD_LIGHT[god], wait)
  }
  /** 맞은 자리의 땅에 비치는 빛 */
  private foot(x: number, z: number, r: number, hue: Hue, wait: number) {
    const at = this.bag.on(x, z, 0.05)
    this.bag.add(FALL.life, (to, k) => to.ground.add({ ...at, w: r, h: r, shape: [SHAPE.glow, 1.6, r, 0], hue, alpha: 0.8 * (1 - k), near: 0.3 }), wait)
  }

  /** 5초마다의 신의 힘: 가운데와 반지름은 규칙의 것 그대로고 셋이 같다 */
  private burst({ god, x: px, y: py, r }: GodCue) {
    const { bag, aim } = this
    const { x, z } = this.land.at(px, py)
    const [far, hue, { wide, life, cracks, owl, gale }] = [r * METER, GOD_LIGHT[god], POWER]
    if (god === 'hermes') {
      const [at, size] = [bag.on(x, z, gale.up), far / GALE]
      return void bag.add(gale.life, (to, k) => {
        for (const [part, spin, first, lit] of gale.rounds)
          for (const half of [0, Math.PI]) {
            const [turn, wide] = [aim - 0.5 + first + half + spin * (1 - (1 - k) ** 2), size * part]
            to.ground.add({ ...at, turn, w: wide, h: wide, shape: [SHAPE.emblem, SIGNS.indexOf('wind') + FADED, wide, 1 - k * 0.5], hue, alpha: lit * (1 - k ** 3), near: gale.near })
          }
      })
    }
    bag.shock(x, z, far, wide, life, hue)
    if (god === 'athena') return bag.sign('aegis', x, z, owl.size, owl.life, hue, 0, 0)
    bag.scar(x, z, far)
    bag.crack(x, z, far, cracks, 0.07, 0.5)
  }
}
