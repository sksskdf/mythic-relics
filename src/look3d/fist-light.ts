import { FIST_RULE } from '../data/fist'
import type { FistBurst, Spot as Place } from '../game/fist-cue'
import type { Painter } from './draw'
import { Storm, type Ground, type Sheets } from './gods'
import { METER } from './land'
import { BODY, Marks, SHAPE, sickle, type Spot } from './marks'
import { LIGHT, type FistPicture, type FistRun, type Stand } from './shard-light'

/**
 * 주먹에서 이어 터지는 유물의 빛 (#304, #364): 묠니르의 벼락, 아이기스의 고리, 신발의 긴 호.
 * 첫 조각의 벼락과 반 고리는 사용자가 본 짧은 영상(story/short.ts)의 것, 둘째부터의 벼락은 확정한 7 · 8번 그림(grow.ts bolts)의 것, 긴 호는 #355의 한 장에서 고른 ②다.
 * 규칙이 센 때에 오는 fistBurst 만 읽고, 받은 그 걸음에 그린다. 빛은 터진 자리에 남는다.
 * 빛깔은 LIGHT 에서 읽는다. 벼락의 금빛만 Storm 에 박혀 있어(marks.ts GOLD), 시험이 LIGHT.mjolnir 와 같은지 본다.
 *
 * 끼우는 법 (night.ts)
 *   const fist = new FistLight(painter, land)   // painter.warm() 보다 먼저
 *   fist.update(run, feel.shown, dt)            // gods.update 와 같은 데서
 *   fist.draw(run, body)                        // gods.draw 와 같은 데서
 */

type Flash = ReturnType<Storm['add']>
/** 자리가 모자랄 때 걷는 차례: 되부른 것, 건너간 벼락, 그 주먹의 둘째부터의 유물. 처음 터진 유물(0)은 끝까지 남는다 */
const SPARE = { echo: 3, hop: 2, later: 1 }
/** 한꺼번에 그리는 터짐 하나: 벼락이 떨어진 자리, 고리, 호. spare 가 클수록 먼저 걷는다 */
interface Blast {
  left: number
  spare: number
  bits: Flash[]
}

/** 맞은 몸에서 사방으로 튀는 잔줄기 넷 (미터) */
const TWIGS = [[-0.75, 0.6], [0.7, 0.75], [0.95, -0.1], [-0.6, -0.4]] as const
/** 벼락이 닿는 몸의 높이 (미터) */
const UP = 0.8
/** 잔줄기의 길이에 곱하는 값 · 굵기 · 시간과 빛살의 크기. 첫 조각의 빛살은 베기가 지나는 데보다 바깥(clear 미터)에서 튄다: 맞는 순간의 흰 번쩍임에 묻히지 않는다 */
const SPARK = { long: 0.7, wide: 0.1, life: 0.4, burst: 0.55, clear: 1.5 }
const STORM = { long: 1, wide: 0.055, life: 0.3, burst: 0.5, clear: 0 }
/** 옆으로 건너가는 줄: 조각 둘은 굵은 한 줄, 셋은 가는 세 줄이다. 한 줄마다 beat 초씩 늦는다 */
const HOP = { wide: { 1: 0, 2: 0.17, 3: 0.1 }, life: 0.34, beat: 0.02 }
/** 고리의 굵기와 시간, 처음 나서는 크기의 몫: 내 둘레의 고리는 주먹의 날 바깥에서 나선다 */
const RING = { wide: 0.36, life: 0.55, mine: 0.62, foe: 0.15 }
/** 지워진 탄이 부서지는 알갱이의 수 · 시간 · 튀는 거리, 불이 날던 높이와 규칙의 자리보다 아래로 그려지던 거리 (danger.ts) */
const CRUMB = { n: 7, life: 0.36, far: 0.55, up: 0.55, down: 4 }
/** 신발의 호 (미터): 나에게서 from 만큼 떨어져 시작하고, 끝까지 뻗었을 때 가운데의 두께가 fat 이다. 짧아진 날은 두께도 같은 몫으로 준다: 0.58m 그대로면 초승달이 아니라 부채꼴로 보인다. 맞은 놈이 코앞이어도 least 만큼은 뻗는다: 더 짧으면 휴대폰에서 점이 되고, 더 길면 호에 맞지 않은 뒤의 놈까지 닿는다. 뻗는 데 0.11초, 다 사라지는 데 life 초 */
const ARC = { from: 0.55, least: 0.7, fat: 0.58, life: 0.26, near: 2 }
/** 멈춘 놈 없이 끝까지 뻗은 호의 길이 */
const LONG = FIST_RULE.arc * METER - ARC.from

const burst = (e: { type: string }): e is FistBurst => e.type === 'fistBurst'

/** 켠 빛을 터짐마다 모아 두는 번개: 넘칠 때 그 터짐만 걷는다 */
class Bag extends Storm {
  bits: Flash[] = []
  override add(life: number, draw: Flash['draw'], wait = 0): Flash {
    // 1초를 몇 장으로 나눠도 같은 때에 다시 꺾이고 같은 때에 꺼진다: 더한 시간의 끝자리가 조금씩 달라, 그대로 두면 딱 맞는 때의 한 장이 갈린다
    const flash = super.add(life, (to, k) => k < 1 - 1e-9 && draw(to, k + 1e-9), wait)
    this.bits.push(flash)
    return flash
  }
}

/** 주먹의 빛을 담는 판. 예고와 베기의 판(4 · 5)보다 먼저 그려 주먹의 날 밑으로 가고, 주인공의 몸 둘레에서 옅어진다 (gods.ts 의 ground · air 와 같다). half 는 오른쪽 반만 있는 판이다 */
export type FistSheets = Sheets & { half: Marks }
const newSheets = (): FistSheets => {
  const [ground, air, half] = [new Marks(true, 448, 2.2, 0.6), new Marks(false, 448, 2.6, 0.6), new Marks(true, 64, 2.2, 0.6)]
  // 판의 왼쪽 반을 접는다: 같은 고리가 주먹이 나간 쪽 반만 남는다
  const plane = half.mesh.geometry.getAttribute('position')
  for (let i = 0; i < plane.count; i++) plane.setX(i, Math.max(0, plane.getX(i)))
  return { ground, air, half, body: air, skin: air, dial: ground, tell: air }
}

export class FistLight implements FistPicture {
  private storm: Bag
  private blasts: Blast[] = []
  private home = { x: 0, z: 0 }

  constructor(
    painter: Pick<Painter, 'add'>,
    private readonly land: Ground,
    private readonly sheets = newSheets(),
  ) {
    for (const s of [sheets.ground, sheets.air, sheets.half]) painter.add(s.mesh)
    this.storm = new Bag(land)
  }

  update(run: FistRun, shown: readonly { type: string }[], dt: number) {
    this.home = this.land.at(run.hero.x, run.hero.y)
    this.storm.update(dt, this.home)
    for (const b of this.blasts) b.left -= dt
    this.blasts = this.blasts.filter((b) => b.left > 0)
    // 미리 나가는 주먹(ghost)은 일 8에서 그린다
    for (const e of shown) if (burst(e) && !e.ghost) this[e.relic](e)
  }

  draw(run: FistRun, body?: Stand) {
    const { storm, sheets } = this
    const { x, z } = this.land.at(run.hero.x, run.hero.y)
    const here = body ?? storm.on(x, z)
    Marks.hero.value.set(here.x, here.y + BODY.up, here.z)
    storm.stand(here)
    storm.draw(sheets)
    for (const s of [sheets.ground, sheets.air, sheets.half]) s.send()
  }

  /** 모두 치운다. 번개의 난수도 처음으로 돌아가, 같은 주먹을 다시 틀면 같은 번개가 친다 */
  clear() {
    this.storm = new Bag(this.land)
    this.blasts = []
  }
  /** 쓰는 모양을 하나씩 켜 둔다. 끄면 치운다 */
  rehearse(on: boolean) {
    this.clear()
    if (!on) return
    const at: Place = [0, 0]
    const e: FistBurst = { type: 'fistBurst', punch: 0, relic: 'mjolnir', pieces: 2, turn: 0, of: 1, x: 0, y: 0, a: 0, r: FIST_RULE.ring.mine, from: null, half: true, hits: [], hops: [{ id: 0, from: at, to: [FIST_RULE.reach, 0] }], arcs: [{ a: 0, r: FIST_RULE.arc, stop: null }], wiped: [at], echo: false, ghost: false }
    this.mjolnir(e)
    this.aegis(e)
    this.aegis({ ...e, half: false })
    this.hermes(e)
  }

  /** 맞은 몸에서 짧은 벼락이 사방으로 튀고, 옆 몬스터로 차례대로 건너간다 */
  private mjolnir(e: FistBurst) {
    const { land, storm, home } = this
    const { long, wide, life, burst, clear } = e.pieces === 1 ? SPARK : STORM
    this.light(e, () => {
      const { x, z } = land.at(e.x, e.y)
      const here = storm.on(x, z, UP)
      const d = Math.hypot(x - home.x, z - home.z) || 1
      const out = 1 + Math.max(0, clear - d) / d
      storm.burst(home.x + (x - home.x) * out, home.z + (z - home.z) * out, burst)
      for (const [dx, dy] of TWIGS) storm.leap(here, { x: here.x + dx * long, y: here.y + dy * long, z: here.z }, wide, life, 0, 1.4)
    })
    e.hops.forEach(({ from, to }, i) =>
      this.light(e, () => {
        const [a, b] = [land.at(...from), land.at(...to)]
        const wait = (i + 1) * HOP.beat
        storm.burst(b.x, b.z, burst, wait)
        storm.leap(storm.on(a.x, a.z, UP), storm.on(b.x, b.z, UP), HOP.wide[e.pieces], HOP.life, wait, 1.2)
      }, SPARE.hop),
    )
  }

  /** 단숨에 퍼지며 미는 파란 고리: 첫 조각은 주먹이 나간 쪽 반만이다. 고리 안의 탄은 알갱이로 부서진다 */
  private aegis(e: FistBurst) {
    const { land, storm } = this
    this.light(e, () => {
      const { x, z } = land.at(e.x, e.y)
      const [r, from] = [e.r * METER, e.from === null ? RING.mine : RING.foe]
      if (e.half) this.half(x, z, r, e.a, from)
      else storm.shock(x, z, r, RING.wide, RING.life, LIGHT.aegis, 0, from)
      for (const w of e.wiped) this.crumble(land.at(w[0], w[1] + CRUMB.down))
    })
  }
  /** storm.shock 과 같은 고리를 a 쪽 반만 */
  private half(x: number, z: number, r: number, a: number, from: number) {
    const at = this.storm.on(x, z, 0.06)
    this.storm.add(RING.life, (_, k) => {
      const now = r * (1 - (1 - from) * Math.max(0, 1 - k / 0.4) ** 2)
      const base = { ...at, turn: a, w: now + RING.wide, h: now + RING.wide, hue: LIGHT.aegis, near: 0.45 }
      this.sheets.half.add({ ...base, shape: [SHAPE.shock, now, RING.wide * (1 - k * 0.5), k] })
      this.sheets.half.add({ ...base, y: at.y + 0.26, shape: [SHAPE.ring, now, RING.wide * 0.3 * (1 - k * 0.8), 0], alpha: 0.7 * (1 - k * k) })
    })
  }
  /** 날던 불이 파란 알갱이로 흩어진다 */
  private crumble({ x, z }: { x: number; z: number }) {
    const { storm } = this
    const at = storm.on(x, z, CRUMB.up)
    storm.add(CRUMB.life, (to, k) => {
      const out = 1 - (1 - k) ** 2
      for (let i = 0; i < CRUMB.n; i++) {
        const [a, d, size] = [i * 2.4, CRUMB.far * (0.45 + 0.55 * ((i * 0.618) % 1)) * out, 0.05 + 0.04 * ((i * 0.377) % 1)]
        const p: Spot = { x: at.x + Math.cos(a) * d, y: at.y + (0.35 * out - 0.55 * k * k) * (0.5 + ((i * 0.618) % 1)), z: at.z + Math.sin(a) * d }
        to.air.add({ ...p, w: size * 2, h: size * 2, shape: [SHAPE.orb, size * 2, 0, 0], hue: LIGHT.aegis, alpha: 1 - k * k, near: storm.under(p, 1.6) })
      }
    })
  }

  /** 겨눈 쪽으로 길게 뻗는 날. 멈춘 놈이 있으면 그놈에서 끝난다. 셋째 조각은 등 뒤로도 하나 더다 */
  private hermes(e: FistBurst) {
    const { land, storm } = this
    const { x, z } = land.at(e.x, e.y)
    const at = storm.on(x, z, 0.08)
    for (const { a, r } of e.arcs)
      this.light(e, () => {
        const until = Math.max(ARC.from + ARC.least, r * METER)
        const fat = (ARC.fat * (until - ARC.from)) / LONG
        storm.add(ARC.life, (to, k) => to.ground.add({ ...sickle(at, a, ARC.from, until, fat, k), hue: LIGHT.hermes, near: ARC.near }))
      })
  }

  /** 터짐 하나를 켠다. 한꺼번에 켤 수를 넘으면 SPARE 의 차례로, 같은 것끼리는 먼저 켠 것부터 걷는다: 먼저 켠 것은 거의 꺼져 있다 */
  private light(e: FistBurst, make: () => void, spare = e.turn ? SPARE.later : 0) {
    this.storm.bits = []
    make()
    const bits = this.storm.bits
    this.blasts.push({ spare: e.echo ? SPARE.echo : spare, bits, left: Math.max(...bits.map((f) => f.life - f.t)) })
    while (this.blasts.length > FIST_RULE.live) {
      const worst = this.blasts.reduce((a, b) => (b.spare > a.spare ? b : a))
      for (const f of worst.bits) this.storm.clear(f)
      this.blasts.splice(this.blasts.indexOf(worst), 1)
    }
  }
}
