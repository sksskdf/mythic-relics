import { FIST_RULE } from '../data/fist'
import type { FistBurst, FistEvent, FistSides, Spot as Place } from '../game/fist-cue'
import { HERO_NEAR, type Painter } from './draw'
import { Arm, blade, DRAWN, REACHED, SWUNG, TILT, type Swung } from './feel'
import { Storm, type Ground, type Sheets } from './gods'
import { METER } from './land'
import { BODY, CURL, DEEP, Marks, MOON, RISE, SHAPE, sickle, span, type Hue, type Mark, type Spot } from './marks'
import { smoothstep } from './models/clay'
import { LIGHT, type FistPicture, type FistRun, type Stand } from './shard-light'

/**
 * 주먹에서 이어 터지는 유물의 빛 (#304, #364): 묠니르의 벼락, 아이기스의 고리, 신발의 긴 호. 주먹을 바꾸는 니케의 옆 날과 돌아온 체력, 조각을 고르는 동안 미리 나가는 주먹도 여기서 그린다 (#376).
 * 첫 조각의 벼락과 반 고리는 사용자가 본 짧은 영상(story/short.ts)의 것, 둘째부터의 벼락은 확정한 7 · 8번 그림(grow.ts bolts)의 것, 긴 호는 #355의 한 장에서 고른 ②다. 첫 조각의 신발은 그 초승달을 세운 것이다 (#382).
 * fistBurst 는 규칙이 센 때에 오므로 받은 그 걸음에 그린다. 주먹과 함께 오는 것(fistSides · fistHeal · fistPeek)만 팔이 지나는 때까지 늦춘다. 터진 빛은 그 자리에 남고, 날은 걷는 몸을 따라간다.
 * 미리 나가는 주먹(ghost · fistPeek)은 같은 빛을 반쯤 비치게 그린 것이다.
 * 빛깔은 LIGHT 에서 읽는다. 벼락의 금빛만 Storm 에 박혀 있어(marks.ts GOLD), 시험이 LIGHT.mjolnir 와 같은지 본다.
 *
 * 끼우는 법 (night.ts)
 *   const fist = new FistLight(painter, land)   // painter.warm() 보다 먼저
 *   fist.high = troupe.high                     // 벼락이 나는 몸에서 터진다. feel.high 도 같은 것을 끼운다
 *   fist.update(run, feel.shown, dt)            // gods.update 와 같은 데서
 *   fist.draw(run, body)                        // gods.draw 와 같은 데서
 */

type Flash = ReturnType<Storm['add']>
/** 자리가 모자랄 때 걷는 차례: 미리 보이는 것, 되부른 것, 건너간 벼락, 그 주먹의 둘째부터의 유물. 처음 터진 유물(0)은 끝까지 남는다 */
const SPARE = { ghost: 4, echo: 3, hop: 2, later: 1 }
/** 한꺼번에 그리는 터짐 하나: 벼락이 떨어진 자리, 고리, 호. spare 가 클수록 먼저 걷는다 */
interface Blast {
  bag: Bag
  left: number
  spare: number
  bits: Flash[]
}

/** 맞은 몸에서 사방으로 튀는 잔줄기 넷 (미터) */
const TWIGS = [[-0.75, 0.6], [0.7, 0.75], [0.95, -0.1], [-0.6, -0.4]] as const
/** 벼락이 닿는 몸의 높이 (미터) */
const UP = 0.8
/** 잔줄기의 길이에 곱하는 값 · 굵기 · 시간과 빛살의 크기. 첫 조각의 빛살은 베기가 지나는 데보다 바깥(clear 미터)에서 튄다: 맞는 순간의 흰 번쩍임에 묻히지 않는다.
 * 첫 조각은 건너가는 줄이 없어 잔줄기가 굵다: 맞은 몸 밖으로 나와야 번개로 읽힌다 */
const SPARK = { long: 0.98, wide: 0.14, life: 0.4, burst: 0.77, clear: 1.5 }
const STORM = { long: 1, wide: 0.055, life: 0.3, burst: 0.5, clear: 0 }
/** 옆으로 건너가는 줄: 조각 둘은 굵은 한 줄, 셋은 가는 세 줄이다. 한 줄마다 beat 초씩 늦는다 */
const HOP = { wide: { 1: 0, 2: 0.17, 3: 0.1 }, life: 0.34, beat: 0.02 }
/** 고리의 굵기와 시간, 처음 나서는 크기의 몫: 내 둘레의 고리는 주먹의 날 바깥에서 나선다 */
const RING = { wide: 0.36, life: 0.55, mine: 0.62, foe: 0.15 }
/** 지워진 탄이 부서지는 알갱이의 수 · 시간 · 튀는 거리, 불이 날던 높이와 규칙의 자리보다 아래로 그려지던 거리 (danger.ts) */
const CRUMB = { n: 7, life: 0.36, far: 0.55, up: 0.55, down: 4 }
/** 둘째 조각부터의 긴 호 (미터): 나에게서 from 만큼 떨어져 시작하고, 가운데의 두께가 fat 이다. 뻗는 데 0.11초, 다 사라지는 데 life 초 */
const ARC = { from: 0.55, fat: 0.58, life: 0.26, near: 2 }
/**
 * 위로 뻗은 긴 호는 가까운 반이 나의 몸 뒤에 든다. 곧장 위에서는 통째로 aside 만큼 옆으로 비키고, 벗어날수록 덜 비켜 none 부터는 그대로다 (미터와 라디안).
 * 굽은 등이 왼쪽이라 곧장 위는 왼쪽으로, right 넘게 오른쪽이면 오른쪽으로 비켜야 덜 가린다
 */
const RAISED = { aside: 0.4435, none: 0.8, right: 0.1 }
/**
 * 첫 조각의 날 (미터): 땅에 눕히면 짧아서 떼의 발치에 묻힌다. 그래서 같은 초승달을 세워 맞은 놈에게로 날린다: fly 초에 닿아 그 몸 앞에 선다.
 * half 는 두 끝 사이의 반이고 fat 은 가운데의 두께다. 맞은 놈이 밀리는 쪽으로 past 만큼 더 가고, 코앞이어도 least 만큼은 간다.
 * 가운데는 땅에서 up 만큼 떠 있다. 위쪽을 치면 rise 만큼 높여 나의 머리 위로, 아래쪽을 치면 fall 만큼 낮춰 발밑으로 내놓는다: 그대로면 나의 몸 뒤에 든다.
 * 등은 나가는 쪽을 본다. 화면의 가로줄에서는 lean 만 따라 기울고 most 를 넘지 않는다: 더 누우면 규칙이 맞히는 넓이의 옆으로 0.6m 넘게 나간다.
 * 가운데가 나의 발에서 화면의 옆이나 아래로 clear 넘게 비켜나면 나의 몸과 겹치지 않는다
 */
const STAND = { half: 1.1, fat: 0.46, past: 0.15, least: 0.62, up: 0.85, rise: 0.95, fall: 0.6, lean: 0.5, most: 0.4, clear: 0.9, fly: 0.11 }
/** 쓰러진 놈이 서 있던 자리를 기억하는 시간 (초): 주먹에서 이어진 마지막 유물이 터지는 때보다 길다 */
const RECALL = 1

/** 니케의 옆 날. 제 빛깔 그대로면 날의 흰 테보다 밝아 번진다 */
const WING = LIGHT.nike.map((c) => c * 0.6) as unknown as Hue
/**
 * 돌아온 체력: 쓰러진 몸(up 미터)에서 알갱이 n 개가 하나씩 떠올라, 나의 머리를 양옆으로 돌아 가슴(to 미터)으로 든다. 주먹이 나간 뒤 until 초에 다 닿는다.
 * late 는 마지막 것이 늦게 뜨는 몫, arch · side 는 길이 위와 옆으로 굽은 거리다 (side 는 [적어도, 저마다 더하는 것]). front 만큼 오면 몸의 앞으로 나온다: 뒤로 들면 누가 받았는지 안 보인다.
 * 둥근 알갱이(size 미터)가 가는 꼬리(그 tail 배)를 끈다: 뾰족하면 깨진 유리로 보인다. 다 오기 앞 soak 만큼은 옅어진다: 또렷한 채로 가슴에 닿으면 내가 맞은 것처럼 보인다
 */
const HEAL = { until: 0.5, n: 6, up: 0.6, to: 0.95, late: 0.35, arch: 0.3, side: [0.5, 0.4], size: 0.36, tail: 0.12, front: 0.55, soak: 0.25 } as const

/** 켠 빛을 터짐마다 모아 두는 번개: 넘칠 때 그 터짐만 걷는다 */
class Bag extends Storm {
  private bits: Flash[] | null = null
  constructor(land: Ground, private readonly lift = { y: 0 }) {
    super({ at: (x, y) => land.at(x, y), height: (x, z) => land.height(x, z) + lift.y })
  }
  /** 켜는 동안에만 모은다: 계속 쥐고 있으면 뒤에 켠 옆 날과 돌아온 체력까지 그 터짐에 딸려 걷힌다 */
  gather(make: (storm: Bag) => void): Flash[] {
    const bits: Flash[] = (this.bits = [])
    make(this)
    this.bits = null
    return bits
  }
  /** 땅에서 up 만큼 뜬 데서 튀는 빛살. burst 는 땅의 높이를 스스로 읽으므로 부르는 동안만 땅을 올린다 */
  spark(x: number, z: number, r: number, wait: number, up: number) {
    this.lift.y = up
    this.burst(x, z, r, wait)
    this.lift.y = 0
  }
  override add(life: number, draw: Flash['draw'], wait = 0): Flash {
    // 1초를 몇 장으로 나눠도 같은 때에 다시 꺾이고 같은 때에 꺼진다: 더한 시간의 끝자리가 조금씩 달라, 그대로 두면 딱 맞는 때의 한 장이 갈린다
    const flash = super.add(life, (to, k) => k < 1 - 1e-9 && draw(to, k + 1e-9), wait)
    this.bits?.push(flash)
    return flash
  }
}

/** 주먹의 빛을 담는 판. 예고와 베기의 판(4 · 5)보다 먼저 그려 주먹의 날 밑으로 가고, 주인공의 몸 둘레에서 옅어진다 (gods.ts 의 ground · air 와 같다). half 는 오른쪽 반만 있는 판이다 */
export type FistSheets = Sheets & { half: Marks }
const bind = ([ground, air, half]: readonly [Marks, Marks, Marks]): FistSheets => ({ ground, air, half, body: air, skin: air, dial: ground, tell: air })
const newSheets = (): FistSheets => {
  const three = [new Marks(true, 448, 2.2, 0.6), new Marks(false, 448, 2.6, 0.6), new Marks(true, 64, 2.2, 0.6)] as const
  // 판의 왼쪽 반을 접는다: 같은 고리가 주먹이 나간 쪽 반만 남는다
  const plane = three[2].mesh.geometry.getAttribute('position')
  for (let i = 0; i < plane.count; i++) plane.setX(i, Math.max(0, plane.getX(i)))
  return bind(three)
}

export class FistLight implements FistPicture {
  /** 그놈이 지금 떠 있는 높이 (미터). 몸을 그리는 쪽(foes.ts 의 high)을 끼운다 */
  high: (id: number) => number = () => 0
  /** 미리 나가는 주먹이 비치는 정도. 점검할 때만 바꾼다 */
  veil = 0.5
  private real: Bag
  private ghost: Bag
  /** 미리 나가는 주먹의 덧판: 받은 표시를 옅게 해서 있는 판에 넘긴다 */
  private readonly thin: FistSheets
  private blasts: Blast[] = []
  private home = { x: 0, z: 0 }
  /** 그려진 몸이 선 자리: 날과 돌아온 체력이 따라간다 */
  private body: Spot = { x: 0, y: 0, z: 0 }
  private arm = new Arm()
  /** 놈마다 마지막으로 서 있던 규칙의 자리와, 그 뒤로 흐른 시간. 쓰러지면 바로 run.foes 에서 빠진다 */
  private stood = new Map<number, { at: Place; ago: number }>()

  constructor(
    painter: Pick<Painter, 'add'>,
    private readonly land: Ground,
    private readonly sheets = newSheets(),
  ) {
    const three = [sheets.ground, sheets.air, sheets.half] as const
    for (const s of three) painter.add(s.mesh)
    const veiled = (s: Marks) => ({ add: (m: Mark) => s.add({ ...m, alpha: (m.alpha ?? 1) * this.veil }) }) as Marks
    this.thin = bind([veiled(three[0]), veiled(three[1]), veiled(three[2])])
    this.real = new Bag(land)
    this.ghost = new Bag(land)
  }

  update(run: FistRun, shown: readonly { type: string }[], dt: number) {
    this.home = this.land.at(run.hero.x, run.hero.y)
    for (const [id, was] of this.stood) {
      was.ago += dt
      if (was.ago > RECALL) this.stood.delete(id)
    }
    for (const f of run.foes) this.stood.set(f.id, { at: [f.x, f.y], ago: 0 })
    this.arm.step(dt)
    for (const bag of [this.real, this.ghost]) bag.update(dt, this.home)
    for (const b of this.blasts) b.left -= dt
    this.blasts = this.blasts.filter((b) => b.left > 0)
    for (const e of shown as readonly (FistEvent | { type: 'swing' })[])
      if (e.type === 'swing') this.arm.swing()
      else if (e.type === 'fistBurst') this[e.relic](e)
      else if (e.type === 'fistSides') this.nike(e)
      else if (e.type === 'fistHeal') this.heal(e)
      else if (e.type === 'fistPeek') this.peek(e)
  }

  draw(run: FistRun, body?: Stand) {
    const { real, ghost, sheets } = this
    const { x, z } = this.land.at(run.hero.x, run.hero.y)
    const here = (this.body = body ?? real.on(x, z))
    Marks.hero.value.set(here.x, here.y + BODY.up, here.z)
    for (const bag of [real, ghost]) bag.stand(here)
    real.draw(sheets)
    ghost.draw(this.thin)
    for (const s of [sheets.ground, sheets.air, sheets.half]) s.send()
  }

  /** 모두 치운다. 번개의 난수와 팔의 차례도 처음으로 돌아가, 같은 주먹을 다시 틀면 같은 그림이 나온다 */
  clear() {
    this.real = new Bag(this.land)
    this.ghost = new Bag(this.land)
    this.arm = new Arm()
    this.blasts = []
    this.stood.clear()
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
    this.hermes({ ...e, pieces: 1 })
    // 늦추면 이 장에 안 그려진다
    this.nike({ type: 'fistSides', punch: 0, pieces: 1, x: 0, y: 0, r: FIST_RULE.reach, sides: [1], again: false, hits: [], ghost: false }, 0)
    this.heal({ type: 'fistHeal', x: 0, y: 0, amt: 0 }, 0)
    this.peek({ type: 'fistPeek', id: 'nike', x: 0, y: 0, a: 0, r: FIST_RULE.reach }, 0)
  }

  /** 맞은 몸에서 짧은 벼락이 사방으로 튀고, 옆 몬스터로 차례대로 건너간다. 떠 있는 몸이면 그 높이에서다 */
  private mjolnir(e: FistBurst) {
    const { land, home } = this
    const { long, wide, life, burst, clear } = e.pieces === 1 ? SPARK : STORM
    /** 맞은 차례대로, 터진 이 장에 떠 있던 높이 */
    const ups = [e.from, ...e.hops.map((h) => h.id)].map((id) => (id === null ? 0 : this.high(id)))
    this.light(e, (storm) => {
      const { x, z } = land.at(e.x, e.y)
      const here = storm.on(x, z, UP + ups[0]!)
      const d = Math.hypot(x - home.x, z - home.z) || 1
      const out = 1 + Math.max(0, clear - d) / d
      storm.spark(home.x + (x - home.x) * out, home.z + (z - home.z) * out, burst, 0, ups[0]!)
      for (const [dx, dy] of TWIGS) storm.leap(here, { x: here.x + dx * long, y: here.y + dy * long, z: here.z }, wide, life, 0, 1.4)
    })
    e.hops.forEach(({ from, to }, i) =>
      this.light(e, (storm) => {
        const [a, b] = [land.at(...from), land.at(...to)]
        const wait = (i + 1) * HOP.beat
        storm.spark(b.x, b.z, burst, wait, ups[i + 1]!)
        storm.leap(storm.on(a.x, a.z, UP + ups[i]!), storm.on(b.x, b.z, UP + ups[i + 1]!), HOP.wide[e.pieces], HOP.life, wait, 1.2)
      }, SPARE.hop),
    )
  }

  /** 단숨에 퍼지며 미는 파란 고리: 첫 조각은 주먹이 나간 쪽 반만이다. 고리 안의 탄은 알갱이로 부서진다 */
  private aegis(e: FistBurst) {
    const { land } = this
    this.light(e, (storm) => {
      const { x, z } = land.at(e.x, e.y)
      const [r, from] = [e.r * METER, e.from === null ? RING.mine : RING.foe]
      if (e.half) this.half(storm, x, z, r, e.a, from)
      else storm.shock(x, z, r, RING.wide, RING.life, LIGHT.aegis, 0, from)
      for (const w of e.wiped) this.crumble(storm, land.at(w[0], w[1] + CRUMB.down))
    })
  }
  /** storm.shock 과 같은 고리를 a 쪽 반만 */
  private half(storm: Bag, x: number, z: number, r: number, a: number, from: number) {
    const at = storm.on(x, z, 0.06)
    storm.add(RING.life, (to, k) => {
      const { half } = to as FistSheets
      const now = r * (1 - (1 - from) * Math.max(0, 1 - k / 0.4) ** 2)
      const base = { ...at, turn: a, w: now + RING.wide, h: now + RING.wide, hue: LIGHT.aegis, near: 0.45 }
      half.add({ ...base, shape: [SHAPE.shock, now, RING.wide * (1 - k * 0.5), k] })
      half.add({ ...base, y: at.y + 0.26, shape: [SHAPE.ring, now, RING.wide * 0.3 * (1 - k * 0.8), 0], alpha: 0.7 * (1 - k * k) })
    })
  }
  /** 날던 불이 파란 알갱이로 흩어진다 */
  private crumble(storm: Bag, { x, z }: { x: number; z: number }) {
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

  /** 첫 조각은 맞은 놈에게로 날아가 선다. 둘째부터는 겨눈 쪽으로 길게 뻗고, 셋째는 등 뒤로도 하나 더다 */
  private hermes(e: FistBurst) {
    if (e.pieces === 1) return this.cleave(e)
    const { x, z } = this.land.at(e.x, e.y)
    for (const { a, r } of e.arcs)
      this.light(e, (storm) => {
        // 곧장 위에서 벗어난 각: 화면의 오른쪽이 0보다 크다
        const off = Math.atan2(Math.cos(a), -Math.sin(a))
        const aside = RAISED.aside * (1 - smoothstep(0, RAISED.none, Math.abs(off))) * (off > RAISED.right ? 1 : -1)
        const at = storm.on(x - Math.sin(a) * aside, z + Math.cos(a) * aside, 0.08)
        storm.add(ARC.life, (to, k) => to.ground.add({ ...sickle(at, a, ARC.from, r * METER, ARC.fat, k), hue: LIGHT.hermes, near: ARC.near }))
      })
  }
  /** 세운 초승달 하나가 나에게서 날아가 맞은 몸 앞에 선다. 멈춘 놈이 없으면 처음 겨눈 놈이 쓰러진 데까지다: 그 너머에는 맞을 놈이 없었다 */
  private cleave(e: FistBurst) {
    const [{ a, r, stop }] = e.arcs as [FistBurst['arcs'][number]]
    const { half, fat, past, least, up, rise, fall, lean, most, clear, fly } = STAND
    const hit = e.hits.find((h) => h.id === stop)
    const seen = hit ? ([hit.x, hit.y] as const) : stop === null && e.from !== null ? this.stood.get(e.from)?.at : undefined
    // 그놈을 못 봤으면 겨눈 줄에서, 호가 멈춘 데나 주먹이 닿는 끝이다
    const far = stop === null ? FIST_RULE.reach : r
    const [from, foe] = [this.land.at(e.x, e.y), this.land.at(...(seen ?? ([e.x + Math.cos(a) * far, e.y + Math.sin(a) * far] as const)))]
    const [dx, dz] = [foe.x - from.x, foe.z - from.z]
    const d = Math.hypot(dx, dz)
    const [ux, uz] = d > 0 ? [dx / d, dz / d] : [Math.cos(a), Math.sin(a)]
    const until = Math.max(least, d + past)
    const high = up + uz * uz * (uz < 0 ? rise : -fall) + (stop === null ? 0 : this.high(stop))
    const tilt = Math.max(-most, Math.min(most, Math.atan2(-uz * DEEP, Math.abs(ux)) * lean))
    // 초승달의 등은 판의 아래쪽이다
    const turn = (ux < 0 ? Math.PI - tilt : tilt) + Math.PI / 2
    const bow = half * Math.tan(CURL / 2)
    this.light(e, (storm) =>
      storm.add(ARC.life, (to, k) => {
        const go = 1 - Math.max(0, 1 - (k * ARC.life) / fly) ** 2
        const out = ARC.from + (until - ARC.from) * go
        const p = storm.on(from.x + ux * out, from.z + uz * out, up + (high - up) * go)
        const { x, y, z } = this.body
        // 나의 몸과 겹치는 동안은 그 뒤에 둔다. 비켜난 다음에는 놈의 몸 앞까지 당긴다
        const over = Math.abs(p.x - x) < clear && (p.z - z) * DEEP - (p.y - y) * RISE < clear
        to.air.add({ ...p, turn, w: half + 0.2, h: Math.max(bow / 2, fat - bow / 2) + 0.25, shape: [SHAPE.sickle, half / Math.sin(CURL), fat, k], hue: LIGHT.hermes, near: over ? storm.under(p, ARC.near) : ARC.near })
      }),
    )
  }

  /** 니케의 옆 주먹: 주먹의 날과 함께 좁은 날이 양옆에서 돈다. 뒤에서 앞으로다: 날은 앞끝이 굵고 늦게까지 남아, 뒤로 돌면 안 맞은 등 뒤의 놈을 덮는다. 양옆이 비었으면 앞의 놈을 한 번 더 친다: 주먹의 것과 같은 넓은 날이 엇갈려 기운다. 좁은 날은 맞아 하얘진 몸에 묻혀 안 보인다 */
  private nike(e: FistSides, wait?: number) {
    const [front] = e.hits
    const cross = -this.arm.now
    const ways = e.again && front ? [{ a: Math.atan2(front.y - e.y, front.x - e.x), tilt: cross * TILT, back: cross < 0 }] : e.sides.map((a, i) => ({ a, tilt: 0, back: i === 0 }))
    for (const way of ways) this.swing(e.ghost ? this.ghost : this.real, { ...way, r: e.r }, e.again ? SHAPE.cut : SHAPE.flank, WING, wait)
  }
  /** 미리 나가는 주먹의 날. 메긴교르드가 넓힌 만큼 넓다 */
  private peek({ a, r }: Extract<FistEvent, { type: 'fistPeek' }>, wait?: number) {
    this.swing(this.ghost, { a, r, tilt: 0, back: false }, SHAPE.cut, MOON, wait)
  }
  /** 주먹의 날과 같은 때 · 같은 높이에서 걷는 몸을 따라가는 날 하나 (feel.ts) */
  private swing(bag: Bag, how: Swung, shape: number, hue: Hue, wait = DRAWN) {
    const life = SWUNG - DRAWN
    bag.add(life, (to, k) => {
      const { x, z } = this.body
      to.air.add(blade({ x, y: this.land.height(x, z), z }, how, DRAWN + k * life, shape, hue))
    }, wait)
  }
  /** 옆 주먹에 쓰러뜨려 돌아온 체력: 쓰러진 놈에게서 떠올라, 걷는 나의 머리를 양옆으로 돌아 가슴으로 든다 */
  private heal({ x, y }: Extract<FistEvent, { type: 'fistHeal' }>, wait = REACHED) {
    const { real } = this
    const at = this.land.at(x, y)
    const from = real.on(at.x, at.z, HEAL.up)
    real.add(HEAL.until - REACHED, (to, k) => {
      const end = { ...this.body, y: this.body.y + HEAL.to }
      const [dx, dz] = [end.x - from.x, end.z - from.z]
      const far = Math.hypot(dx, dz) || 1
      /** i 째 알갱이가 c 만큼 (0~1) 온 자리. 천천히 떠서 빨려 든다 */
      const spot = (i: number, c: number): Spot => {
        const [go, bow, side] = [c ** 1.8, Math.sin(Math.PI * c), (i % 2 ? 1 : -1) * (HEAL.side[0] + HEAL.side[1] * ((i * 0.618) % 1))]
        return { x: from.x + dx * go - (dz / far) * side * bow, y: from.y + (end.y - from.y) * go + HEAL.arch * bow, z: from.z + dz * go + (dx / far) * side * bow }
      }
      for (let i = 0; i < HEAL.n; i++) {
        const c = (k - (i / (HEAL.n - 1)) * HEAL.late) / (1 - HEAL.late)
        if (c <= 0 || c >= 1) continue
        const [p, was] = [spot(i, c), spot(i, Math.max(0, c - 0.14))]
        const { half, ...tail } = span(was, p)
        const near = c < HEAL.front ? real.under(p, 2) : HERO_NEAR + 0.4 + (end.z - p.z) * RISE + (end.y - p.y) * DEEP
        const [size, alpha] = [HEAL.size * (1 - 0.45 * c * c), Math.min(1, (1 - c) / HEAL.soak)]
        to.air.add({ ...p, w: size, h: size, shape: [SHAPE.orb, size, 0, 0], hue: LIGHT.nike, alpha, near, mine: true })
        if (half > 0.02) to.air.add({ ...tail, w: half, h: size, shape: [SHAPE.streak, half, size * HEAL.tail, 0], hue: LIGHT.nike, alpha: 0.6 * alpha, near, mine: true })
      }
    }, wait)
  }

  /** 터짐 하나를 켠다. 한꺼번에 켤 수를 넘으면 SPARE 의 차례로, 같은 것끼리는 먼저 켠 것부터 걷는다: 먼저 켠 것은 거의 꺼져 있다 */
  private light(e: FistBurst, make: (storm: Bag) => void, spare = e.turn ? SPARE.later : 0) {
    const bag = e.ghost ? this.ghost : this.real
    const bits = bag.gather(make)
    this.blasts.push({ bag, spare: e.ghost ? SPARE.ghost : e.echo ? SPARE.echo : spare, bits, left: Math.max(...bits.map((f) => f.life - f.t)) })
    while (this.blasts.length > FIST_RULE.live) {
      const worst = this.blasts.reduce((a, b) => (b.spare > a.spare ? b : a))
      for (const f of worst.bits) worst.bag.clear(f)
      this.blasts.splice(this.blasts.indexOf(worst), 1)
    }
  }
}
