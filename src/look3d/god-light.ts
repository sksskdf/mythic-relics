import type { GrowCue } from '../game/fist-cue'
import type { ShardGod } from '../game/shards'
import type { Painter } from './draw'
import { Bag, signPlate, type Ground, type Sheets } from './gods'
import { METER, viewOf } from './land'
import { CURL, DEEP, GOLD, Marks, RISE, SHAPE, SIGNS, SKY } from './marks'
import { smoothstep } from './models/clay'
import { GALE } from './powers'
import { GOD_LIGHT, type FistPicture, type FistRun, type Stand } from './shard-light'

/**
 * 책이 신이 된 뒤의 빛 (#304, #389): 신이 되는 순간의 금빛 고리와 웅덩이, 그 뒤 첫 주먹에 온 화면에 한 번 내리는 신의 힘, 5초마다 터지는 신의 힘.
 * 고리와 웅덩이는 확정한 13번(story/scenes.ts 의 open), 토르의 온 화면은 14번(story/film.ts 의 wrath)의 것이다. 아테나와 헤르메스는 같은 자리에 같은 차례로 떨어지는 것만 다르다.
 * 어둠은 ShardGround 가, 화면의 책과 그 소리는 ShardBook 이, 등의 책과 몸의 오라는 hero.ts 와 gods.ts 가 맡는다.
 * 주먹의 빛(FistLight)이 하나 품고 clear · rehearse · update · draw 를 넘긴다: 화면에 따로 달지 않는다.
 */

type GodCue = Extract<GrowCue, { type: 'fistGod' }>
type Heard = GodCue | Extract<GrowCue, { type: 'bookGod' }> | { type: 'swing'; a: number }

/** 신이 되는 순간 (초와 미터). 웅덩이는 등의 책이 펼쳐지는 동안 밝아지고, 세상이 다시 갈 때 걷힌다 */
const CROWN = { r: 5.2, wide: 0.3, life: 0.9, pool: 2.6, bright: 0.45, on: [0.34, 1.04], off: [1.4, 1.7] } as const
/** 온 화면의 한 번: 나에게서 퍼지는 고리 · 빈 데에 내리는 수 · 옆으로 퍼지는 데 (좁은 화면에서는 끝에서 edge 만큼 안쪽까지다) */
const WRATH = { r: 5.4, wide: 0.22, life: 0.5, idle: 12, from: 2.6, to: 8.2, edge: 0.5 }
/** 온 화면의 것이 놈에게 안 내리는 데 (미터): 뻗은 주먹의 앞은 날이 읽히게, 나의 앞뒤는 몸이 안 가리게 비운다 */
const BARE = { far: 4, cos: 0.3 }
const OVER = { side: 1.5, up: 5.5, down: 0.6 }
/** 하나가 서 있는 시간과 발치에 비치는 빛의 크기 */
const FALL = { life: 0.36, glow: 1 }
/** 아테나의 것: 발치에서 퍼지는 고리 */
const RIPPLE = { r: 0.9, wide: 0.3, life: 0.5 }
/** 헤르메스의 것: 세운 초승달이 위에서 내려와 선다. drop 만큼 위에서 fly 초에 온다. 가운데는 땅에서 up 만큼 떠 있다 */
const BLADE = { half: 1.1, fat: 0.46, up: 0.95, drop: 3.4, fly: 0.11, near: 2 }

/** 5초마다의 신의 힘: 고리의 굵기와 시간은 지금 천둥의 것이다 (gods.ts thunder). 올빼미는 앞뒤로 1.3배 늘어나므로 고리 안에 들어가는 크기고, 바람은 단숨에 돌다 멎는다 */
const POWER = { wide: 0.42, life: 0.6, cracks: 7, owl: { size: 2.5, life: 1.1 }, gale: { life: 0.42, up: 0.86, spin: 1.1, near: 1.4 } }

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
    bag.stand(body ?? bag.on(x, z))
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
    for (const god of ['thor', 'athena', 'hermes'] as const) {
      this.burst({ type: 'fistGod', punch: 0, god, x: 0, y: 0, r: 40, whole: false, hits: [] })
      this.fall(god, { x: 0, z: 0 }, 0.05, 0, 0, 1)
    }
    this.crown({ type: 'bookGod', god: null, seats: [], x: 0, y: 0 })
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

  /** 온 화면의 한 번. 자리와 차례는 14번의 것이다 */
  private wrath({ god, x, y, hits }: GodCue) {
    const home = this.land.at(x, y)
    const to = Math.min(WRATH.to, sight() - WRATH.edge)
    this.bag.wave(home.x, home.z, WRATH.r, WRATH.wide, WRATH.life, GOD_LIGHT[god])
    for (let i = 0; i < WRATH.idle; i++) {
      const [out, deep] = [WRATH.from + ((i * 0.618) % 1) * (to - WRATH.from), -3.2 + ((i * 0.381) % 1) * 6]
      this.fall(god, { x: home.x + (i % 2 ? out : -out), z: home.z + deep }, i % 4 ? 0.05 : 0.12, 0.02 + i * 0.012, 0, i % 2 ? 1 : -1)
    }
    hits.forEach((h, n) => {
      const at = this.land.at(h.x, h.y)
      const [dx, dz] = [at.x - home.x, at.z - home.z]
      const bare = Math.hypot(dx, dz) < BARE.far && Math.cos(Math.atan2(dz, dx) - this.aim) > BARE.cos
      const over = Math.abs(dx) < OVER.side && dz > -OVER.up && dz < OVER.down
      if (!bare && !over) this.fall(god, at, n % 3 ? 0.055 : 0.1, n * 0.004, this.high(h.id), dx < 0 ? -1 : 1)
    })
  }
  /** 하늘에서 하나가 내린다. wide 는 벼락의 굵기고, 다른 신의 것은 그만큼 크다. up 은 맞는 몸이 떠 있는 높이, side 는 나에게서 본 쪽이다 */
  private fall(god: ShardGod, { x, z }: { x: number; z: number }, wide: number, wait: number, up: number, side: number) {
    const { bag } = this
    bag.lifted(up, () => {
      const hue = GOD_LIGHT[god]
      const foot = bag.on(x, z)
      const big = 1 + (wide - 0.055) * 4
      if (god === 'thor') bag.leap({ x: x + (((x * 7.3 + z * 3.1) % 1) - 0.5) * 3, y: foot.y + SKY * RISE, z: z - SKY * DEEP }, foot, wide, FALL.life, wait, 0.12)
      else if (god === 'athena') bag.shock(x, z, RIPPLE.r * big, RIPPLE.wide, RIPPLE.life, hue, wait)
      else {
        const { half, fat, drop, fly, near } = BLADE
        const [long, bow, deep] = [half * big, half * big * Math.tan(CURL / 2), fat * big]
        bag.add(FALL.life, (to, k) => {
          const left = Math.max(0, 1 - (k * FALL.life) / fly) ** 2
          to.air.add({ ...foot, y: foot.y + BLADE.up * big + drop * left, turn: (side * Math.PI) / 2, w: long + 0.2, h: Math.max(bow / 2, deep - bow / 2) + 0.25, shape: [SHAPE.sickle, long / Math.sin(CURL), deep, k], hue, near })
        }, wait)
      }
      const at = bag.on(x, z, 0.05)
      bag.add(FALL.life, (to, k) => to.ground.add({ ...at, w: FALL.glow, h: FALL.glow, shape: [SHAPE.glow, 1.6, FALL.glow, 0], hue, alpha: 0.8 * (1 - k), near: 0.3 }), wait)
      if (god === 'thor') bag.burst(x, z, 0.55, wait)
    })
  }

  /** 5초마다의 신의 힘: 가운데와 반지름은 규칙의 것 그대로고 셋이 같다 */
  private burst({ god, x: px, y: py, r }: GodCue) {
    const { bag, aim } = this
    const { x, z } = this.land.at(px, py)
    const [far, hue, { wide, life, cracks, owl, gale }] = [r * METER, GOD_LIGHT[god], POWER]
    if (god === 'hermes') {
      const [at, size] = [bag.on(x, z, gale.up), far / GALE]
      return void bag.add(gale.life, (to, k) => to.ground.add({ ...at, turn: aim - 0.5 + gale.spin * (1 - (1 - k) ** 2), w: size, h: size, shape: [SHAPE.emblem, SIGNS.indexOf('wind'), size, 1 - k * 0.7], hue, alpha: 1 - k ** 3, near: gale.near }))
    }
    bag.shock(x, z, far, wide, life, hue)
    if (god === 'athena') return bag.sign('aegis', x, z, owl.size, owl.life, hue, 0)
    bag.scar(x, z, far)
    bag.crack(x, z, far, cracks, 0.07, 0.5)
  }
}
