import * as THREE from 'three'

import type { Foe, Run, RunEvent } from '../../game/run'
import { HERO_NEAR, Painter } from '../draw'
import { SWEEP } from '../feel'
import { MASKS, Troupe, type Mask } from '../foes'
import { bakeHero, Hero, SIZE } from '../hero'
import { Kiln, PACK, WOODS } from '../kiln'
import { Land, METER } from '../land'
import { GOLD, Marks, MOON, PALE, SHAPE, TEAL, type Hue, type Lights } from '../marks'
import { bear as makeBear, BONE, LOOKS } from '../models/bear'
import { clamp, lerp, smoothstep, type V3 } from '../models/clay'
import type { Rigged } from '../models/doll'
import { PACKS, SEAT } from '../pack'
import { HIGH } from '../quality'
import { add, euler, EXTRAS, times, type M3, type Pose } from '../rig'
import { Night, REGION } from '../start'
import type { Tome } from '../tome'
import { Bear, FALLS, mixBear, REAR, ROAR, SLAM, STAND, STRIDE, walk, type BearPose } from './bear'
import { inside, RIM, rimFoe, SIN, zoom } from './inside'
import { paint, type View } from './screen'

/** 인트로의 스토리보드: 시각마다 누가 어디서 무엇을 하는지 적은 대본과, 그것을 데모의 숲에 세워 그리는 일. 규칙(Run)은 돌리지 않는다 */

// ===== 대본 (초) =====
export const T = {
  light: 0.7, wake: 3.3, stood: 5.9, look: 6.1, thud: [8.1, 8.9], bang: 9.05, meet: 10.0, roar: 11.0, walk: 12.3, hud: 15.2, near: 16.3,
  touch: 16.6, rear: 18.0, dodge: 18.75, slam: 19.45, punch: 19.95, rear2: 21.6, fall: 23.1, drop: 23.7, land: 24.45, go: 25.5, pick: 26.4, wear: 27.35, lamps: 27.95, foes: 28.9, end: 32.5,
}
/** 곰이 떨어뜨리는 유물 셋이 켜지는 차례 */
const RELICS = ['mjolnir', 'aegis', 'idun'] as const
const APART = 0.32
/** 책을 들고 선 쪽 */
const HOLD = 0.95

/** 길 위의 자리. 주인공은 왼쪽에 누워 있고 곰은 오른쪽 어둠에서 온다 */
const BED = { x: 15, z: -0.35, yaw: 1.05 }
const LAIR = { x: 28.4, z: -0.9 }
const MEET = { x: 24.2, z: -0.6 }
const FIGHT = { x: 18.9, z: -0.1 }

type Key = readonly [t: number, ...v: number[]]
/** 열쇠 사이를 부드럽게 잇는다 */
function track(keys: readonly Key[], t: number, soft = true): number[] {
  const i = keys.findIndex(([at]) => at > t)
  if (i < 0) return keys[keys.length - 1]!.slice(1)
  if (i === 0) return keys[0]!.slice(1)
  const [a, b] = [keys[i - 1]!, keys[i]!]
  const k = (t - a[0]) / (b[0] - a[0])
  return a.slice(1).map((v, j) => lerp(v, b[j + 1]!, soft ? smoothstep(0, 1, k) : k))
}

/** 카메라: 보는 자리와, 보이는 넓이의 반(가로 미터). 노는 화면은 12.5다 */
const CAMERA: Key[] = [
  [0, 15.6, -1.75, 4.5], [T.wake, 15.5, -1.8, 4.7], [T.stood, 15.1, -1.95, 4.5], [T.bang, 15.1, -1.95, 4.4], [T.bang + 0.35, 15.0, -1.9, 3.9], [T.meet - 0.1, 15.1, -1.9, 4.1],
  [T.roar - 0.15, 20.4, -1.9, 7.4], [T.walk, 20.3, -1.9, 7.2], [T.walk + 1.6, 19.2, -1.6, 8.2], [T.hud + 0.4, 18.3, -1.5, 10], [T.near + 0.5, 17.6, -1.7, 10], [T.rear + 0.4, 17.3, -2.2, 9.6], [T.slam + 0.5, 17.3, -1.9, 9.2],
  [T.rear2 + 0.3, 17.4, -2.2, 9.6], [T.fall + 0.4, 17.4, -2.1, 9.4], [T.land, 16.2, -0.6, 6.8], [T.go, 15.8, -0.4, 6], [T.pick, 15.5, -0.5, 4.9], [T.lamps + 0.7, 15.2, -0.6, 4.4], [T.foes + 0.6, 18.4, -0.8, 9.4], [T.end, 22.4, -0.7, 10.5],
]
/** 책이 떨어진 자리 */
const BOOK = { x: 15.6, z: 1.35 }
/** 주인공이 걷는 길 */
const HERO: Key[] = [
  [0, BED.x, BED.z], [T.hud + 0.2, BED.x, BED.z], [T.near + 0.1, 15.5, 0.6], [T.touch + 0.2, 15.5, 0.6], [T.touch + 0.7, 16.0, 0.95], [T.dodge, 16.0, 0.95], [T.dodge + 0.6, 14.9, 2.6], [T.slam + 0.1, 14.9, 2.6], [T.punch, 15.35, 1.15],
  [T.rear2 + 0.15, 15.45, 1.1], [T.rear2 + 0.65, 16.75, 0.95], [T.fall, 16.85, 0.95], [T.fall + 0.25, 16.6, 1.0], [T.fall + 0.75, 14.0, 1.6], [T.go, 14.0, 1.6], [T.pick - 0.1, BOOK.x - 0.85, BOOK.z + 0.12], [T.foes + 0.35, BOOK.x - 0.85, BOOK.z + 0.12], [T.foes + 1.2, 16.6, 0.9], [T.end, 21.6, 0.4],
]
/** 주먹: [때, 빼는 체력]. 두 번째로 일어서기 전과 뒤 */
const PUNCHES = [0, 0.42, 0.84, 1.26, 1.68, 2.1, 2.52, 2.94].map((d) => T.punch + 0.05 + d)
const SPAN = 1.7
/** 내려칠 때 곰이 보는 쪽 */
const AIM = -0.95

// ===== 자세를 덧입히기 =====
/** 놀라 튀어 오른다: 두 팔이 벌어지고 고개가 젖혀진다 */
const START: Partial<Pose> = {
  hip: [-0.1, 0, 0], chest: [-0.14, 0, 0], head: [0.02, 0, 0],
  hands: [
    { at: [0.56, 1.5, 0.3], elbow: [0.5, -0.9, -0.1], twist: -0.8, bend: 0.5, touch: [0, 0, 0], hold: 0 },
    { at: [-0.56, 1.5, 0.3], elbow: [-0.5, -0.9, -0.1], twist: 0.8, bend: 0.5, touch: [0, 0, 0], hold: 0 },
  ],
}
/** 손차양을 하고 살핀다 */
const PEER: Partial<Pose> = {
  hip: [0.04, 0, 0], chest: [0.08, 0, 0], head: [0, 0, 0],
  hands: [
    { at: [0.36, 0.98, 0.12], elbow: [0.5, -0.4, -0.7], twist: 0, bend: 0, touch: [0, 0, 0], hold: 0 },
    { at: [-0.17, 1.92, 0.24], elbow: [-1, -0.1, 0.25], twist: 1.4, bend: 0.2, touch: [0, 0, 0], hold: 0 },
  ],
}
/** 두 손을 책 쪽으로 뻗는다 */
const REACH: Partial<Pose> = {
  hip: [0.05, 0, 0], chest: [0.06, 0, 0], head: [-0.2, 0, 0],
  hands: [
    { at: [0.27, 1.42, 0.5], elbow: [0.5, -0.8, -0.2], twist: -1.1, bend: 0.2, touch: [0, 0, 0], hold: 0 },
    { at: [-0.27, 1.42, 0.5], elbow: [-0.5, -0.8, -0.2], twist: 1.1, bend: 0.2, touch: [0, 0, 0], hold: 0 },
  ],
}

interface Dust { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; size: number; hue: Hue; float: boolean }
interface Ring { x: number; z: number; t: number; life: number; r: number; wide: number; hue: Hue }
const EARTH: Hue = [0.32, 0.38, 0.46]
const STRAW: Hue = [0.6, 0.46, 0.28]

/** 책의 뼈만 따르는 면과, 어깨끈의 면을 가른다: 땅에 떨어진 책에는 끈이 없다 */
function split(pack: Rigged): [Rigged, Rigged] {
  const book: number[] = []
  const strap: number[] = []
  const own = (i: number) => (EXTRAS as readonly number[]).includes(pack.joint[i * 4]!)
  for (let i = 0; i < pack.idx.length; i += 3) (own(pack.idx[i]!) ? book : strap).push(pack.idx[i]!, pack.idx[i + 1]!, pack.idx[i + 2]!)
  return [{ ...pack, idx: new Uint32Array(book) }, { ...pack, idx: new Uint32Array(strap) }]
}

/** 덮은 채 앞표지를 하늘로 두고 누운 책, 조금 세워 이쪽에 표지를 보인다 */
const LYING: M3 = times(euler([0.55, 0, 0]), times(euler([0, 0.35, 0]), [0, 0, 1, -1, 0, 0, 0, -1, 0]))
/** 앞표지가 보는 이를 향해 선 책 */
const FACING: M3 = times(euler([-0.35, 0, 0]), euler([0, Math.PI / 2, 0]))

export class Film {
  /** 대본의 시각 */
  t = 0
  /** 카메라를 손으로 잡는다 (곰만 볼 때) */
  hold: { x: number; z: number; half: number } | null = null
  bearAt: { pose: BearPose; yaw: number; gone?: number } | null = null
  readonly view: View = { black: 1, hud: 0, boss: 0, life: 1, lag: 1, shelf: 0, cells: RELICS.map((id) => ({ id, on: 0, flash: 0 })), bang: null, label: null }
  private quake = 0
  private dust: Dust[] = []
  private rings: Ring[] = []
  private swings: { x: number; z: number; a: number; t: number }[] = []
  private bolts: { x: number; z: number; t: number; seed: number }[] = []
  private run = 0
  private seed = 1
  private bearWalk = 0
  private flash = 0
  private readonly foes: Foe[] = []
  private readonly book = { at: [0, 0, 0] as V3, turn: LYING, size: 0.9, mine: true, shown: false }

  private constructor(
    private readonly painter: Painter,
    private readonly land: Land,
    private readonly forest: ReturnType<Land['build']>,
    private readonly hero: Hero,
    private readonly bookRims: THREE.Object3D[],
    readonly bear: Bear,
    private readonly troupe: Troupe,
    private readonly lights: Lights,
    private readonly gl: HTMLCanvasElement,
    private readonly g: CanvasRenderingContext2D,
    private readonly origin: { x: number; y: number },
  ) {
    this.stage()
  }

  static async open(gl: HTMLCanvasElement, film: HTMLCanvasElement, look: keyof typeof LOOKS): Promise<Film> {
    const [w, h] = [film.width, film.height]
    let dice = 302
    const seeded = () => (dice = (dice * 16807) % 2147483647) / 2147483647
    const night = new Night(seeded)
    const land = new Land(night.run.map, REGION)
    const kiln = new Kiln(1, 3)
    const painter = new Painter(gl, { ...HIGH, pixels: 4_200_000 })
    painter.resize(w, h, w <= 1280 ? 1.5 : 1, { x: 12.5, z: 12.5 / (w / h) / SIN })
    const lights = { shade: new Marks(false, 64, 3), ground: new Marks(true, 512, 4), air: new Marks(false, 768, 5) }
    for (const m of Object.values(lights)) {
      // 뒤에 갈아 끼우지 않고 처음부터 모두 그리는 셈을 쓴다
      m.mesh.material = m.mesh.userData.full
      painter.add(m.mesh)
    }
    const troupe = new Troupe(painter, land)
    const [still, pack, parts] = await Promise.all([kiln.take(WOODS), kiln.take(PACK), bakeHero(PACKS.book)])
    const forest = land.build(painter, (model, cap, casts) => painter.batch(still.get(model)!, 'still', cap, casts))
    const edge = rimFoe(painter)
    for (const [name, b] of pack) {
      troupe.join(name as Mask, b)
      edge((troupe as unknown as { batches: Record<string, Parameters<typeof edge>[0]> }).batches[name]!)
    }
    const hero = new Hero(painter, land, [parts[0]!, parts[1]!, ...split(parts[2]!)], PACKS.book)
    const { scene } = inside(painter)
    const rims: THREE.Object3D[] = []
    hero.parts.forEach((b, i) => {
      painter.outline(b)
      if (i > 1) rims.push(scene.children[scene.children.length - 1]!)
    })
    const bear = new Bear(painter, land, makeBear(look))
    const at = land.at(0, 0)
    return new Film(painter, land, forest, hero, rims, bear, troupe, lights, gl, film.getContext('2d')!, { x: at.x, y: at.z })
  }

  /** 대본의 자세를 주인공의 몸짓에 끼운다 */
  private stage() {
    const mover = this.hero.mover as unknown as { stance: (dt: number) => Pose; yawTo: number; gift: number; tome: Tome & Record<string, unknown> }
    const stance = mover.stance.bind(this.hero.mover)
    mover.stance = (dt) => this.act(stance(dt))
    const { tome, book } = { tome: mover.tome as Tome & Record<string, unknown>, book: this.book }
    // 책은 처음부터 등에 없다: 대본이 자리를 정하다가, 낄 때 제 길로 등에 돌아간다
    Object.assign(tome, { home: false, started: true, up: false, way: 1 })
    const step = tome.step.bind(tome)
    tome.step = (seat, root, v, cue, dt) => {
      mover.gift = 9
      if (!book.mine) return step(seat, root, v, { ...cue, up: false, near: [] }, dt)
      const { spread } = tome as unknown as { spread: { x: number; v: number } }
      Object.assign(spread, { x: 0, v: 0 })
      Object.assign(tome, { at: [book.at[0] / SIZE - root.x, book.at[1] / SIZE - root.y, book.at[2] / SIZE - root.z], turn: book.turn, size: book.size, lift: 0 })
      return false
    }
  }
  private act(p: Pose): Pose {
    const { t } = this
    const mixin = (to: Partial<Pose>, k: number) => {
      if (k <= 0) return
      const go = (a: V3, b: V3) => a.map((v, i) => lerp(v, b[i]!, k)) as V3
      p.hip = go(p.hip, to.hip!)
      p.chest = go(p.chest, to.chest!)
      p.head = go(p.head, to.head!)
      p.hands = p.hands.map((h, i) => ({ ...h, at: go(h.at, to.hands![i]!.at), elbow: go(h.elbow, to.hands![i]!.elbow), twist: lerp(h.twist, to.hands![i]!.twist, k), bend: lerp(h.bend, to.hands![i]!.bend, k) })) as Pose['hands']
    }
    // 둘레를 살핀다: 왼쪽, 오른쪽, 그리고 소리가 난 쪽
    const [turn, tilt] = track([[T.look, 0, 0], [T.look + 0.45, 0.95, 0.05], [T.look + 0.95, 0.95, 0], [T.look + 1.45, -0.95, 0.05], [T.look + 1.95, -0.95, 0], [T.thud[0]! + 0.25, 0, -0.1], [T.bang, 0.2, 0]], t) as [number, number]
    mixin(PEER, smoothstep(T.look, T.look + 0.35, t) * (1 - smoothstep(T.thud[0]!, T.thud[0]! + 0.3, t)))
    if (t > T.look && t < T.bang + 0.1) {
      p.head[1] += turn * 0.85
      p.chest[1] += turn * 0.4
      p.head[0] += tilt
    }
    mixin(START, smoothstep(T.bang, T.bang + 0.1, t) * (1 - smoothstep(T.bang + 0.95, T.bang + 1.5, t)))
    // 곰이 다가오는 동안 몸을 낮추고 주먹을 든다
    const guard = smoothstep(T.walk, T.walk + 0.6, t) * (1 - smoothstep(T.near, T.near + 0.3, t))
    if (guard > 0) {
      p.shift[1] -= 0.08 * guard
      p.hands = p.hands.map((h, i) => ({ ...h, at: h.at.map((v, j) => lerp(v, [(i ? -1 : 1) * 0.24, 1.36, 0.36][j]!, guard)) as V3, elbow: h.elbow.map((v, j) => lerp(v, [(i ? -1 : 1) * 0.6, -0.9, 0][j]!, guard)) as V3 })) as Pose['hands']
    }
    mixin(REACH, smoothstep(T.pick, T.pick + 0.25, t) * (1 - smoothstep(T.wear, T.wear + 0.3, t)))
    return p
  }

  private rand() {
    return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647
  }
  private puff(x: number, z: number, n: number, hue: Hue, fast: number, size: number, up = 1) {
    const y = this.land.height(x, z)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.rand()
      const k = 0.5 + this.rand()
      this.dust.push({ x: x + Math.cos(a) * fast * 0.22, y: y + 0.1, z: z + Math.sin(a) * fast * 0.22, vx: Math.cos(a) * fast * k, vy: (1 + this.rand() * 1.6) * up, vz: Math.sin(a) * fast * k, t: 0, life: 0.5 + this.rand() * 0.5, size: size * (0.6 + this.rand() * 0.8), hue, float: false })
    }
  }
  private thump(x: number, z: number, hard: number) {
    this.quake = Math.max(this.quake, hard)
    for (const k of [1, 0.6]) this.rings.push({ x, z, t: 0, life: 0.5 + hard * 0.25, r: k * (1.6 + 2.2 * hard), wide: k * (0.24 + 0.2 * hard), hue: EARTH })
    this.puff(x, z, Math.round(10 + hard * 8), EARTH, 2.4 + hard * 2.6, 0.32)
  }

  /** dt 초 나아간다 */
  step(dt: number) {
    const was = this.t
    const t = (this.t += dt)
    const at = (when: number) => was < when && t >= when
    const { view, bear } = this
    this.quake = Math.max(0, this.quake - dt * 2.6)
    this.flash = Math.max(0, this.flash - dt * 7)

    // ===== 곰 =====
    this.bearStep(was, t, dt)
    for (const d of T.thud) if (at(d)) this.quake = Math.max(this.quake, d === T.thud[0] ? 0.55 : 0.8)

    // ===== 주인공 =====
    const [x, z] = track(HERO, t, false) as [number, number]
    const punch = PUNCHES.find((p) => at(p))
    if (punch !== undefined) {
      const a = Math.atan2(bear.z + 0.6 - z, bear.x - 1.6 - x)
      this.swings.push({ x, z, a, t: 0 })
      this.flash = 1
      view.life = Math.max(0, 1 - (PUNCHES.indexOf(punch) + 1) / PUNCHES.length)
      const hit = { x: x + Math.cos(a) * 1.1, z: z + Math.sin(a) * 1.1 }
      this.puff(hit.x, hit.z, 7, STRAW, 1.8, 0.13, 1.8)
    }
    view.lag += (view.life - view.lag) * (1 - Math.exp(-dt * 4))
    // 정신을 차리는 몸은 천천히 일어난다
    const slow = t > T.wake && t < T.stood ? 0.47 : 1
    const mover = this.hero.mover as unknown as { yawTo: number }
    if (was === 0) this.hero.mover.face(BED.yaw)
    if (t > T.look - 0.3 && t < T.bang) mover.yawTo = 0.5
    if (t > T.bang - 0.05 && t < T.hud) mover.yawTo = t < T.meet ? 0.85 : 1.3
    if (t > T.fall + 0.8 && t < T.go) mover.yawTo = 1.5
    if (t > T.pick - 0.1 && t < T.foes) mover.yawTo = t < T.wear - 0.1 ? HOLD : 2.6
    const lit = RELICS.filter((_, i) => t > T.lamps + i * APART)
    this.hero.update({ x, z, down: t < T.wake, slash: punch === undefined ? undefined : Math.atan2(bear.x - 1.6 - x, bear.z + 0.6 - z), relics: [...lit] }, dt * slow)

    // ===== 책 =====
    this.bookStep(was, t, dt)

    // ===== 뒤따라 몰려오는 것들 =====
    this.packStep(t, dt, x, z)

    // ===== 화면 =====
    view.black = 1 - smoothstep(T.light, T.light + 2.2, t) + smoothstep(T.end - 0.7, T.end - 0.1, t)
    view.hud = smoothstep(T.hud, T.hud + 0.9, t)
    view.boss = smoothstep(T.hud + 0.25, T.hud + 1.35, t) * (1 - smoothstep(T.fall + 0.6, T.fall + 1.2, t))
    view.shelf = smoothstep(T.lamps - 0.25, T.lamps + 0.3, t)
    view.cells = RELICS.map((id, i) => {
      const since = t - T.lamps - i * APART
      return { id, on: smoothstep(0, 0.12, since), flash: since > 0 ? Math.max(0, 0.9 - since * 2.6) : 0 }
    })

    for (const d of this.dust) {
      d.t += dt
      if (d.float) d.vy *= Math.exp(-dt * 0.8)
      else {
        d.vy -= 5 * dt
        d.vx *= Math.exp(-dt * 2)
        d.vz *= Math.exp(-dt * 2)
      }
      d.x += d.vx * dt
      d.y = Math.max(0.06, d.y + d.vy * dt)
      d.z += d.vz * dt
    }
    this.dust = this.dust.filter((d) => d.t < d.life)
    for (const l of [this.rings, this.swings, this.bolts]) for (const e of l) e.t += dt
    this.rings = this.rings.filter((r) => r.t < r.life)
    this.swings = this.swings.filter((s) => s.t < 0.172)
    this.bolts = this.bolts.filter((b) => b.t < 0.26)
  }

  private bearStep(was: number, t: number, dt: number) {
    const { bear } = this
    if (this.bearAt) {
      Object.assign(bear, { pose: this.bearAt.pose, yaw: this.bearAt.yaw, gone: this.bearAt.gone ?? 0, shown: true })
      return
    }
    // 어둠 속에서 걸어 나와 멈췄다가, 으르렁대고, 터벅터벅 다가온다
    const from = T.meet - 1.4
    const [bx, bz] = track([[from, LAIR.x, LAIR.z], [T.roar - 0.3, MEET.x, MEET.z], [T.walk, MEET.x, MEET.z], [T.touch, FIGHT.x, FIGHT.z]], t, false) as [number, number]
    const moved = Math.hypot(bx - bear.x, bz - bear.z)
    const going = moved > 1e-4 && t > from + dt * 2
    this.bearWalk += ((going ? 1 : 0) - this.bearWalk) * (1 - Math.exp(-dt * 7))
    const before = this.run
    if (going) this.run += moved
    bear.x = bx
    bear.z = bz
    bear.shown = t > from && bear.gone < 6.7
    bear.lit = smoothstep(from, T.roar - 0.3, t) * 0.75 + 0.25
    bear.yaw = track([[T.walk, -1.32], [T.touch, -1.22], [T.rear, -1.22], [T.rear + 0.6, AIM], [T.slam + 0.7, AIM], [T.punch + 0.5, -1.3], [T.rear2, -1.3], [T.rear2 + 0.6, -0.9], [T.fall, -0.9]], t)[0]!
    // 앞발이 닿는 때마다 땅이 울린다
    if (going)
      for (const i of [0, 1])
        if (Math.floor(before / STRIDE - FALLS[i]!) !== Math.floor(this.run / STRIDE - FALLS[i]!)) {
          const [fx, , fz] = bear.world(i ? BONE.pawR : BONE.pawL, [i ? -0.86 : 0.86, 0, 1])
          this.thump(fx, fz, 0.86)
        }
    let pose = walk(this.run, this.bearWalk)
    const breathe = 0.03 * Math.sin(t * 2.4)
    pose = mixBear({ ...STAND, shift: [0, breathe, 0], chest: [breathe * 0.6, 0, 0] }, pose, this.bearWalk)
    pose = mixBear(pose, ROAR, smoothstep(T.roar - 0.15, T.roar + 0.1, t) * (1 - smoothstep(T.walk - 0.35, T.walk, t)))
    if (was < T.roar && t >= T.roar) this.quake = 0.75
    // 크게 일어섰다가 내리친다
    const swing = (up: number, down: number | null) => {
      const rise = smoothstep(up, up + 0.75, t)
      if (rise <= 0) return
      const tremble = 0.03 * Math.sin(t * 40) * smoothstep(up + 0.8, up + 1.3, t)
      pose = mixBear(pose, { ...REAR, head: [REAR.head[0] + tremble, 0, tremble] }, rise * (down === null ? 1 : 1 - smoothstep(down, down + 0.5, t)))
      if (down === null) return
      pose = mixBear(pose, SLAM, smoothstep(down - 0.13, down, t) * (1 - smoothstep(down + 0.55, down + 1.15, t)))
      if (was < down && t >= down) {
        const hit = this.zoneAt()
        this.thump(hit.x, hit.z, 1.25)
        this.puff(hit.x, hit.z, 26, EARTH, 6, 0.42, 1.3)
      }
    }
    swing(T.rear, T.slam)
    swing(T.rear2, null)
    bear.pose = pose
    bear.flash = this.flash
    if (was < T.fall && t >= T.fall) {
      this.quake = 1.1
      this.puff(bear.x, bear.z, 34, EARTH, 3.6, 0.4, 1.6)
      this.rings.push({ x: bear.x, z: bear.z, t: 0, life: 0.7, r: 4.2, wide: 0.2, hue: PALE })
    }
    bear.gone = Math.max(0, t - T.fall)
  }
  /** 내려치는 자리: 곰의 앞 */
  private zoneAt() {
    const { bear } = this
    return { x: bear.x + Math.sin(AIM) * 2.5, z: bear.z + Math.cos(AIM) * 2.5 }
  }

  private bookStep(was: number, t: number, dt: number) {
    const { book, land, bear, view } = this
    const ground = land.height(BOOK.x, BOOK.z)
    book.shown = t > T.drop - 0.25
    const down: V3 = [BOOK.x, ground + 0.44, BOOK.z]
    if (t < T.pick) {
      // 흩어지는 짚 속에서 튀어 올라, 포물선을 그리며 떨어진다
      const k = clamp((t - T.drop) / (T.land - T.drop))
      book.at = [lerp(bear.x - 0.2, down[0], k), lerp(ground + 1.5, down[1], k) + 9 * k * (1 - k) * 0.95, lerp(bear.z + 0.3, down[2], k)]
      const spinning = 1 - smoothstep(0.2, 1, k)
      book.turn = k < 1 ? times(euler([spinning * 7, spinning * 2, 0]), LYING) : LYING
      if (k >= 1) book.at[1] += 0.045 * Math.sin((t - T.land) * 2.2)
    } else {
      // 손앞으로 떠올라 표지를 보였다가, 등으로 돌아간다
      const k = smoothstep(T.pick, T.pick + 0.6, t)
      const root = this.hero.mover.root
      const to: V3 = [root.x * SIZE + Math.sin(HOLD) * 0.66, root.y * SIZE + 1.42, root.z * SIZE + Math.cos(HOLD) * 0.66]
      book.at = [0, 1, 2].map((i) => lerp(down[i]!, to[i]!, k)) as V3
      const swing = LYING.map((v, i) => lerp(v, FACING[i]!, k)) as M3
      book.turn = k > 0.98 ? FACING : ortho(swing)
      book.size = lerp(0.9, 0.7, k)
    }
    if (was < T.land && t >= T.land) {
      this.quake = Math.max(this.quake, 0.5)
      this.rings.push({ x: BOOK.x, z: BOOK.z, t: 0, life: 0.6, r: 2, wide: 0.14, hue: GOLD })
      this.puff(BOOK.x, BOOK.z, 10, GOLD, 1.5, 0.12, 1.6)
    }
    if (was < T.wear && t >= T.wear) {
      const tome = this.hero.mover.tome as unknown as Record<string, unknown>
      book.mine = false
      tome.up = true
    }
    if (this.hero.mover.tome!.home && was < T.lamps && t >= T.lamps) this.puff(this.hero.mover.root.x * SIZE, this.hero.mover.root.z * SIZE, 12, GOLD, 1.4, 0.12, 2)
    // 놓인 책에서 금빛 티끌이 오른다
    if (t > T.land && t < T.wear && Math.floor(was * 12) !== Math.floor(t * 12)) {
      const a = this.rand() * 6.28
      this.dust.push({ x: BOOK.x + Math.cos(a) * 0.5, y: ground + 0.2, z: BOOK.z + Math.sin(a) * 0.4, vx: 0, vy: 1.1 + this.rand(), vz: 0, t: 0, life: 1.1, size: 0.09, hue: GOLD, float: true })
    }
    view.label = null
    void dt
  }

  private packStep(t: number, dt: number, x: number, z: number) {
    const { foes, land } = this
    const start = T.foes - 0.2
    const events: RunEvent[] = []
    if (t > start && !foes.length) {
      const spots: readonly (readonly [string, number, number])[] = [['runner', 26.2, -1.9], ['grunt', 27.0, 1.5], ['grunt', 28.0, -0.5], ['shooter', 28.8, 2.4], ['runner', 27.6, 3.0], ['grunt', 29.4, -2.2], ['grunt', 30, 0.9], ['runner', 31.2, -0.9], ['grunt', 32, 2.2], ['grunt', 33, -1.4], ['grunt', 34, 0.6]]
      spots.forEach(([kind, fx, fz], i) => foes.push({ id: 11 + i * 3, kind, x: (fx - this.origin.x) / METER, y: (fz - this.origin.y) / METER, vx: 0, vy: 0, hp: 9, r: 6, aggro: true, speed: 40, cd: 9, wind: 0, dashT: 0, flash: 0 } as unknown as Foe))
    }
    const hero = { x: (x - this.origin.x) / METER, y: (z - this.origin.y) / METER }
    foes.forEach((f, i) => {
      const [dx, dy] = [hero.x - f.x, hero.y - f.y]
      const d = Math.hypot(dx, dy) || 1
      f.flash = Math.max(0, f.flash - dt)
      if (d < 26) return
      const v = (i % 3 ? 2.1 : 2.7) / METER
      f.x += (dx / d) * v * dt
      f.y += (dy / d) * v * dt
    })
    if (t > T.foes + 1.2 && foes.length > 1) {
      const beat = Math.floor((t - T.foes) / 0.34)
      if (beat !== Math.floor((t - dt - T.foes) / 0.34)) {
        const f = [...foes].sort((a, b) => Math.hypot(a.x - hero.x, a.y - hero.y) - Math.hypot(b.x - hero.x, b.y - hero.y))[0]!
        const p = land.at(f.x, f.y)
        f.flash = 0.14
        f.hp -= 5
        if (f.hp <= 0) {
          foes.splice(foes.indexOf(f), 1)
          events.push({ type: 'kill', x: f.x, y: f.y, kind: f.kind, id: f.id, region: 0 })
        }
        this.bolts.push({ x: p.x, z: p.z, t: 0, seed: beat })
        this.quake = Math.max(this.quake, 0.35)
      }
    }
    this.troupe.update({ hero, down: 0, foes } as unknown as Run, events, dt)
  }

  // ===== 그리기 =====
  draw() {
    const { painter, land, lights, hero, bear, view, t, g, gl } = this
    const [w, h] = [g.canvas.width, g.canvas.height]
    const [cx, cz, wide] = this.hold ? [this.hold.x, this.hold.z, this.hold.half] : (track(CAMERA, t) as [number, number, number])
    const half = zoom(painter, wide, w / h)
    // 가까이 당기면 선도 함께 굵어지므로 화면에서 고르게 보이는 만큼 가늘게 한다
    const pen = 1.25 * (wide / 12.5) ** 0.72
    painter.pen = pen
    Marks.pen.value = Math.max(0.6, pen)
    RIM.value = 0.082 * pen
    this.forest.look(cx, cz, half)

    // 놀라면 온몸이 튀어 오른다
    const hop = t > T.bang && t < T.bang + 0.42 ? 0.42 * Math.sin((Math.PI * (t - T.bang)) / 0.42) : 0
    const worn = !this.book.mine
    hero.parts[2]!.count = this.book.shown ? 1 : 0
    hero.parts[3]!.count = worn && t > T.wear + 0.3 ? 1 : 0
    this.bookRims.forEach((m, i) => (m.visible = hero.parts[2 + i]!.count > 0))
    hero.draw()
    for (const b of hero.parts) b.mesh.instanceMatrix.array[13]! += hop
    bear.draw()
    this.troupe.draw(lights, cx, cz, half)

    this.glow()
    for (const m of Object.values(lights)) m.send()
    const k = this.quake * this.quake * 0.13 * Math.min(1, wide / 9)
    painter.draw(cx + Math.sin(t * 91) * k, cz + Math.cos(t * 73) * k)

    // 세계의 자리를 화면의 픽셀로
    const at = (x: number, y: number, z: number) => ({ x: ((x - cx) / wide) * (w / 2) + w / 2, y: h / 2 - (((y * Math.cos((35 * Math.PI) / 180) - (z - cz) * SIN) / wide) * w) / 2 })
    const root = hero.mover.root
    const since = t - T.bang
    view.bang = since > 0 && since < 1.25 ? { ...at(root.x * SIZE, root.y * SIZE + 2.15 + hop, root.z * SIZE), t: since } : null
    const shown = smoothstep(T.land + 0.1, T.land + 0.4, t) * (1 - smoothstep(T.pick, T.pick + 0.2, t))
    view.label = shown > 0 ? { ...at(BOOK.x, land.height(BOOK.x, BOOK.z) + 1.5, BOOK.z), k: shown } : null
    g.drawImage(gl, 0, 0, w, h)
    if (!this.hold) paint(g, w, h, view)
  }

  private glow() {
    const { lights, land, bear, t, hero } = this
    const y = (x: number, z: number) => land.height(x, z)
    // 큰 몸의 발밑 그늘
    if (bear.shown && bear.gone < 0.6) for (const [d, s] of [[0.7, 1.9], [-0.9, 1.7]] as const) {
      const [x, z] = [bear.x + Math.sin(bear.yaw) * d, bear.z + Math.cos(bear.yaw) * d]
      lights.ground.add({ x, y: y(x, z) + 0.03, z, w: s, h: s * 0.9, shape: [SHAPE.shade, 0, 0, 0], hue: [0, 0, 0], alpha: 0.62 * (1 - bear.gone / 0.6) })
    }
    // 어둠 속에서 눈이 먼저 켜진다
    if (bear.shown && bear.gone <= 0) for (const s of [1, -1]) {
      const [x, ey, z] = bear.world(BONE.head, [s * 0.3, 2.5, 2.5])
      lights.air.add({ x, y: ey, z, w: 0.42, h: 0.42, shape: [SHAPE.glow, 2.4, 0.42, 0], hue: TEAL, alpha: 0.55, near: 0.25 })
    }
    if (this.hold) return
    // 짙은 그늘을 주인공 바로 뒤에 세워 몸의 윤곽이 갈라진다 (feel.ts 와 같은 것)
    const root = hero.mover.root
    if (t > T.stood) lights.shade.add({ x: root.x * SIZE, y: root.y * SIZE + 1.05, z: root.z * SIZE, w: 1, h: 1.4, shape: [SHAPE.shade, 0, 0, 0], hue: [0, 0, 0], alpha: 0.5, near: HERO_NEAR - 0.75 })
    // 내려칠 자리: 차오르면 떨어진다
    const tell = (up: number, down: number) => {
      if (t < up + 0.15 || t > down) return
      const z = this.zoneAt()
      const fill = clamp((t - up - 0.15) / (down - up - 0.15))
      Marks.weld.n.value = 1
      Marks.weld.at.value.set([z.x, z.z, 0, 0], 0)
      Marks.weld.r.value[0] = SPAN
      const mark = { x: z.x, y: y(z.x, z.z) + 0.05, z: z.z, w: SPAN + 0.12, h: SPAN + 0.12, hue: TEAL }
      lights.ground.add({ ...mark, shape: [SHAPE.capsule, 0, SPAN, fill], near: 0.35 })
      lights.ground.add({ ...mark, shape: [SHAPE.capsule, 0, SPAN, -1], near: HERO_NEAR - 1 })
    }
    tell(T.rear, T.slam)
    for (const s of this.swings) lights.ground.add({ x: s.x, y: y(s.x, s.z) + 0.08, z: s.z, turn: s.a, w: 1.9, h: 1.9, shape: [SHAPE.sweep, 1.76, SWEEP, s.t / 0.2], hue: MOON, near: 2 })
    for (const r of this.rings) {
      const k = r.t / r.life
      const now = r.r * (1 - (1 - k) ** 3)
      lights.ground.add({ x: r.x, y: y(r.x, r.z) + 0.07, z: r.z, w: now + 0.3, h: now + 0.3, shape: [SHAPE.ring, now, r.wide * (1 - k), 0], hue: r.hue, alpha: (r.hue === EARTH ? 0.7 : 1) * (1 - k * k), near: 0.2 })
    }
    for (const d of this.dust) {
      const k = d.t / d.life
      lights.air.add({ x: d.x, y: d.y, z: d.z, w: d.size * (1 + k), h: d.size * (1 + k), shape: d.hue === GOLD ? [SHAPE.orb, d.size, 0, 0] : [SHAPE.glow, 1.1, d.size * (1 + k), 0], hue: d.hue, alpha: (1 - k * k) * (d.hue === GOLD ? 1 : 0.5), near: 0.5 })
    }
    for (const b of this.bolts) {
      const k = b.t / 0.26
      const tall = 4.2
      lights.air.add({ x: b.x, y: y(b.x, b.z) + tall, z: b.z, turn: -Math.PI / 2, w: tall * 0.82, h: 1.6, shape: [SHAPE.bolt, tall * 0.82, 0.07 * (1 - k * 0.6), b.seed * 7 + Math.floor(k * 3)], hue: GOLD, alpha: 1 - k * k, near: 2 })
      lights.ground.add({ x: b.x, y: y(b.x, b.z) + 0.05, z: b.z, w: 1.5, h: 1.5, shape: [SHAPE.glow, 1.6, 1.5, 0], hue: GOLD, alpha: 0.8 * (1 - k), near: 0.3 })
    }
    this.pillar()
  }

  /** 떨어진 책: 하늘까지 선 빛기둥과 바닥의 빛 */
  private pillar() {
    const { lights, land, t } = this
    const k = smoothstep(T.land - 0.05, T.land + 0.25, t) * (1 - smoothstep(T.pick + 0.1, T.pick + 0.6, t))
    const { x, z } = BOOK
    const y = land.height(x, z)
    if (k > 0) {
      const beat = 1 + 0.06 * Math.sin(t * 5)
      lights.ground.add({ x, y: y + 0.05, z, w: 2.6, h: 2.6, shape: [SHAPE.glow, 1.5, 2.6, 0], hue: GOLD, alpha: 0.62 * k * beat, near: 0.1 })
      lights.ground.add({ x, y: y + 0.06, z, w: 1.4, h: 1.4, shape: [SHAPE.ring, 1.05, 0.05, 0], hue: GOLD, alpha: 0.8 * k, near: 0.1 })
      const tall = 7 * k
      for (const [wide, alpha] of [[0.7, 0.16], [0.36, 0.26], [0.1, 0.6]] as const) lights.air.add({ x, y: y + tall * 1.12, z: z - 0.35, turn: Math.PI / 2, w: tall, h: wide * 1.6, shape: [SHAPE.streak, tall, wide * beat, 0], hue: GOLD, alpha: alpha * k, near: 0 })
    }
    // 손앞의 책과 등에 앉은 책도 빛난다
    const held = smoothstep(T.pick, T.pick + 0.4, t) * (1 - smoothstep(T.lamps + 1, T.lamps + 1.6, t))
    if (held > 0) {
      const root = this.hero.mover.root
      const p = this.book.mine ? this.book.at : add([root.x * SIZE, root.y * SIZE, root.z * SIZE], [0, SEAT.at[1] * SIZE, 0])
      lights.shade.add({ x: p[0], y: p[1], z: p[2] - 0.2, w: 1.5, h: 1.5, shape: [SHAPE.glow, 1.7, 1.5, 0], hue: GOLD, alpha: 0.5 * held, near: 0.2 })
    }
  }
}

/** 섞어 놓은 방향을 다시 곧게 세운다 */
function ortho(m: M3): M3 {
  const v = new THREE.Matrix4().set(m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1)
  const [x, y, z] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  v.extractBasis(x, y, z)
  z.normalize()
  x.addScaledVector(z, -x.dot(z)).normalize()
  y.crossVectors(z, x)
  return [x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z]
}
void MASKS
