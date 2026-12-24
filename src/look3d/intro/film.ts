import * as THREE from 'three'

import type { Foe, Run, RunEvent } from '../../game/run'
import { HERO_NEAR, type Painter } from '../draw'
import { DRAWN } from '../feel'
import type { Troupe } from '../foes'
import { SIZE, type Hero } from '../hero'
import { METER, type Land } from '../land'
import { FLAT, GOLD, laid, Marks, MOON, PALE, SHAPE, TEAL, type Lights } from '../marks'
import { BONE } from '../models/bear'
import { clamp, lerp, smoothstep, type V3 } from '../models/clay'
import { SEAT } from '../pack'
import { add, euler, times, type M3 } from '../rig'
import { Acting, during } from './acting'
import type { Bear, BearPose } from './bear'
import { Beast } from './beast'
import { Chips } from './chips'
import { Dirt, EARTH, STRAW } from './dirt'
import { RIM, SIN, zoom } from './inside'
import { FACING, LYING, SMALL, type Loose } from './loose'
import type { View } from './screen'

/** 인트로의 대본: 시각마다 누가 어디서 무엇을 하는지. 숲도 주인공도 스스로 만들지 않고, 받은 것(Cast)을 움직인다. 규칙(Run)은 돌리지 않는다 */

/** 대본이 움직이는 것들: 데모의 것을 그대로 받는다 */
export interface Cast {
  painter: Painter
  land: Land
  forest: ReturnType<Land['build']>
  hero: Hero
  /** 등에서 떨어져 있는 책 */
  book: Loose
  bear: Bear
  troupe: Troupe
  lights: Lights
}

// ===== 대본 (초) =====
export const T = {
  light: 0.7, wake: 3.3, stood: 5.9, look: 6.1, thud: [8.1, 8.9], bang: 9.05, meet: 10.0, roar: 11.0, walk: 12.3, hud: 15.2, near: 16.3,
  touch: 16.6, rear: 18.0, dodge: 18.75, slam: 19.45, punch: 19.95, rear2: 21.9, fall: 23.1, drop: 23.7, land: 24.45, go: 25.5, pick: 26.4, wear: 27.35, home: 27.95, foes: 28.9, end: 32.5,
}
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
  [T.rear2 + 0.3, 17.4, -2.2, 9.6], [T.fall + 0.4, 17.3, -2.1, 9], [T.land, 16.4, -1.2, 6.6], [T.go, 15.9, -1.0, 5.8], [T.pick, 15.6, -1.0, 4.9], [T.home + 0.8, 15.3, -1.1, 4.5], [T.foes + 0.9, 17.6, -1.0, 8.2], [T.end, 18.6, -0.9, 9],
]
/** 책이 떨어진 자리 */
const BOOK = { x: 15.6, z: 0.5 }
/** 주인공이 걷는 길 */
const HERO: Key[] = [
  [0, BED.x, BED.z], [T.near - 0.35, BED.x, BED.z], [T.touch, 17.1, 0.65], [T.touch + 1.15, 15.4, 0.95], [T.dodge, 15.5, 0.95], [T.dodge + 0.6, 14.7, 2.6], [T.slam + 0.1, 14.7, 2.6], [T.punch, 15.35, 1.95],
  [T.rear2 + 0.15, 15.5, 1.95], [T.rear2 + 0.65, 16.9, 1.2], [T.fall, 17, 1.15], [T.fall + 0.25, 16.7, 1.1], [T.fall + 0.8, 14, 0.7], [T.go, 14, 0.7], [T.pick - 0.1, BOOK.x - 0.72, BOOK.z + 0.1], [T.foes + 0.35, BOOK.x - 0.72, BOOK.z + 0.1], [T.foes + 1.5, 17.3, 0.6], [T.end, 18, 0.55],
]
/** 주먹: [때, 빼는 체력]. 두 번째로 일어서기 전과 뒤 */
const PUNCHES = [0, 0.42, 0.84, 1.26, 1.68, 2.1, 2.52, 2.94].map((d) => T.punch + 0.05 + d)
/** 첫 무리에게 휘두르는 주먹 */
const BRAWL = [0, 0.42, 0.84, 1.26, 1.68, 2.1].map((d) => T.foes + 1.35 + d)
const SPAN = 1.7
/** 내려칠 때 곰이 보는 쪽 */
const AIM = -0.95

export class Film {
  /** 대본의 시각 */
  t = 0
  /** 카메라를 손으로 잡는다 (곰만 볼 때) */
  hold: { x: number; z: number; half: number } | null = null
  bearAt: { pose: BearPose; yaw: number; gone?: number } | null = null
  readonly view: View = { black: 1, hud: 0, boss: 0, life: 1, lag: 1, menu: 0, keys: null, bang: null, label: null }
  /** 보이는 자리: 가운데(미터)와 넓이의 반 */
  private eye = { x: 0, z: 0, wide: 12.5 }
  private hop = 0
  private swings: { x: number; z: number; a: number; t: number }[] = []
  private readonly foes: Foe[] = []
  private readonly killed: RunEvent[] = []
  private readonly acting: Acting
  readonly dirt: Dirt
  readonly beast: Beast
  private readonly chips: Chips
  private readonly origin: { x: number; y: number }

  constructor(private readonly cast: Cast) {
    this.acting = new Acting(cast.hero.mover)
    this.dirt = new Dirt(cast.land)
    this.beast = new Beast(cast.bear, this.dirt)
    this.chips = new Chips(cast.painter, cast.land)
    const at = cast.land.at(0, 0)
    this.origin = { x: at.x, y: at.z }
  }
  get bear() {
    return this.cast.bear
  }
  /** 대본이 물러난다: 주인공의 몸짓에 덧입힌 것을 걷는다. 흙먼지와 곰의 걸음은 이어서 쓴다 */
  release() {
    this.acting.release()
  }

  /** dt 초 나아간다 */
  step(dt: number) {
    const was = this.t
    const t = (this.t += dt)
    const at = (when: number) => was < when && t >= when
    const { view, bear, dirt } = this
    const { hero } = this.cast
    dirt.fade(dt)

    // ===== 곰 =====
    this.bearStep(was, t, dt)
    for (const d of T.thud) if (at(d)) dirt.shake(d === T.thud[0] ? 0.55 : 0.8)

    // ===== 주인공 =====
    const [x, z] = track(HERO, t, false) as [number, number]
    const punch = PUNCHES.find((p) => at(p))
    const brawl = BRAWL.some((p) => at(p))
    let slash: number | undefined
    if (punch !== undefined) {
      // 박힌 앞발 사이로 내려온 머리를, 일어선 뒤에는 배를 때린다
      const to = t < T.rear2 ? { x: 16.75, z: 1.45 } : { x: bear.x - 0.5, z: bear.z + 0.4 }
      const a = Math.atan2(to.z - z, to.x - x)
      slash = Math.PI / 2 - a
      this.swings.push({ x, z, a, t: 0 })
      this.beast.hit()
      view.life = Math.max(0, 1 - (PUNCHES.indexOf(punch) + 1) / PUNCHES.length)
      dirt.puff(x + Math.cos(a) * 1.1, z + Math.sin(a) * 1.1, 12, STRAW, 2.4, 0.15, 2.2)
    }
    if (brawl) slash = this.brawl(x, z)
    view.lag += (view.life - view.lag) * (1 - Math.exp(-dt * 4))
    // 정신을 차리는 몸은 천천히 일어난다
    const slow = t > T.wake && t < T.stood ? 0.47 : 1
    if (was === 0) hero.mover.face(BED.yaw)
    this.play(t)
    this.acting.face =
      t > T.stood - 0.2 && t < T.bang - 0.05 ? 0.15
      : t >= T.bang - 0.05 && t < T.near - 0.35 ? (t < T.meet ? 0.85 : 1.35)
      : t > T.touch - 0.1 && t < T.dodge ? 1.5
      : t > T.slam && t < T.fall + 0.8 ? 1.7
      : t >= T.fall + 0.8 && t < T.go ? 1.5
      : t > T.pick - 0.1 && t < T.foes + 0.3 ? (t < T.wear - 0.1 ? HOLD : 2.6)
      : null
    hero.update({ x, z, down: t < T.wake, slash, relics: [] }, dt * slow)
    // 놀라는 순간 곰이 있는 쪽에서 흙먼지와 나무껍질이 밀려온다. 밀릴 때는 발밑에서 인다
    if (at(T.thud[1]!))
      for (let i = 0; i < 70; i++) {
        const [px, py, pz, vx, vy, life] = [18.6 + dirt.rand() * 2.4, 0.1 + dirt.rand() ** 2 * 0.9, -1.8 + dirt.rand() * 3, -7 - dirt.rand() * 4, 0.9 + dirt.rand(), 0.8 + dirt.rand() * 0.6]
        if (i % 3) dirt.dust.push({ x: px, y: py, z: pz, vx, vy, vz: 0, t: 0, life, size: 0.36, hue: EARTH, float: false, dim: 0.4 })
        else this.chips.toss(px, py + 0.2, pz, vx, vy + 0.6, 0, life + 1.4)
      }
    if (t > T.touch && t < T.touch + 1.1 && Math.floor(was * 14) !== Math.floor(t * 14)) dirt.puff(x - 0.2, z + 0.1, 3, EARTH, 1.3, 0.24, 0.9)

    // ===== 책 =====
    this.bookStep(was, t)

    // ===== 뒤따라 몰려오는 것들 =====
    this.packStep(t, dt, x, z)

    // ===== 화면 =====
    view.black = 1 - smoothstep(T.light, T.light + 2.2, t) + smoothstep(T.end - 0.7, T.end - 0.1, t)
    view.hud = smoothstep(T.hud, T.hud + 0.9, t)
    view.boss = smoothstep(T.hud + 0.25, T.hud + 1.35, t) * (1 - smoothstep(T.fall + 0.6, T.fall + 1.2, t))
    view.menu = smoothstep(T.home + 0.1, T.home + 0.7, t)

    this.hop = t > T.bang && t < T.bang + 0.42 ? 0.42 * Math.sin((Math.PI * (t - T.bang)) / 0.42) : 0
    dirt.step(dt)
    this.chips.step(dt)
    for (const s of this.swings) s.t += dt
    this.swings = this.swings.filter((s) => s.t < DRAWN + 0.19)
  }

  /** 주인공의 연기 */
  private play(t: number) {
    // 둘레를 살핀다: 왼쪽, 오른쪽, 그리고 소리가 난 쪽
    const look = track([[T.look, 0, 0], [T.look + 0.45, 0.95, 0.05], [T.look + 0.95, 0.95, 0], [T.look + 1.45, -0.95, 0.05], [T.look + 1.95, -0.95, 0], [T.thud[0]! + 0.25, 0, -0.1], [T.bang, 0.2, 0]], t) as [number, number]
    this.acting.set({
      wary: during(t, T.look, 0.35, T.thud[0]!, 0.3),
      look: t > T.look && t < T.bang + 0.1 ? look : null,
      start: during(t, T.bang, 0.1, T.bang + 0.95, 0.55),
      // 곰이 다가오는 동안 몸을 낮추고 주먹을 든다
      guard: during(t, T.walk, 0.6, T.near, 0.3),
      brace: during(t, T.touch - 0.12, 0.17, T.touch + 1.1, 0.25),
      reel: during(t, T.home - 0.05, 0.17, T.home + 0.2, 0.55),
      reach: during(t, T.pick, 0.25, T.wear, 0.3),
    })
  }

  private bearStep(was: number, t: number, dt: number) {
    const { bear, beast, dirt } = this
    if (this.bearAt) {
      Object.assign(bear, { pose: this.bearAt.pose, yaw: this.bearAt.yaw, gone: this.bearAt.gone ?? 0, shown: true })
      return
    }
    // 어둠 속에서 걸어 나와 멈췄다가, 으르렁대고, 터벅터벅 다가온다
    const from = T.meet - 1.4
    const [bx, bz] = track([[from, LAIR.x, LAIR.z], [T.roar - 0.3, MEET.x, MEET.z], [T.walk, MEET.x, MEET.z], [T.touch, FIGHT.x + 1.6, FIGHT.z], [T.touch + 1.1, FIGHT.x, FIGHT.z]], t, false) as [number, number]
    bear.shown = t > from && bear.gone < 6.7
    bear.lit = smoothstep(from, T.roar - 0.3, t) * 0.75 + 0.25
    beast.move(bx, bz, track([[T.walk, -1.32], [T.touch, -1.22], [T.rear, -1.22], [T.rear + 0.6, AIM], [T.fall, AIM]], t)[0]!, dt, t > from + dt * 2)
    if (was < T.roar && t >= T.roar) dirt.shake(0.75)
    // 크게 일어섰다가 내리치고, 다시 일어서다 무너진다
    const again = t >= T.rear2
    const up = again ? T.rear2 : T.rear
    beast.act(
      {
        roar: during(t, T.roar - 0.15, 0.25, T.walk - 0.35, 0.35),
        shove: during(t, T.touch - 0.2, 0.3, T.touch + 1, 0.3),
        rear: smoothstep(up, up + 0.75, t) * (again ? 1 : 1 - smoothstep(T.slam, T.slam + 0.5, t)),
        shiver: smoothstep(up + 0.8, up + 1.3, t),
        slam: during(t, T.slam - 0.13, 0.13, T.slam + 2, 0.5),
      },
      t,
    )
    if (was < T.slam && t >= T.slam) {
      const hit = this.zoneAt()
      beast.struck(hit.x, hit.z)
    }
    if (was < T.fall && t >= T.fall) {
      dirt.shake(1.1)
      dirt.puff(bear.x, bear.z, 34, EARTH, 3.6, 0.4, 1.6)
      dirt.rings.push({ x: bear.x, z: bear.z, t: 0, life: 0.7, r: 4.2, wide: 0.2, hue: PALE })
    }
    bear.gone = Math.max(0, t - T.fall)
  }
  /** 내려치는 자리: 곰의 앞 */
  private zoneAt() {
    const { bear } = this
    return { x: bear.x + Math.sin(AIM) * 2.5, z: bear.z + Math.cos(AIM) * 2.5 }
  }

  private bookStep(was: number, t: number) {
    const { bear, dirt } = this
    const { book, land, hero } = this.cast
    const { root } = hero.mover
    const ground = land.height(BOOK.x, BOOK.z)
    book.shown = t > T.drop - 0.25
    book.strap = !book.mine && t > T.wear + 0.3
    const down: V3 = [BOOK.x, ground + 0.26, BOOK.z]
    if (t < T.pick) {
      // 흩어지는 짚 속에서 튀어 올라, 포물선을 그리며 떨어진다
      const k = clamp((t - T.drop) / (T.land - T.drop))
      book.at = [lerp(bear.x - 0.2, down[0], k), lerp(ground + 1.5, down[1], k) + 9 * k * (1 - k) * 0.95, lerp(bear.z + 0.3, down[2], k)]
      // 겉장을 이쪽에 보인 채 빙글 돌며 떨어져 눕는다
      const laid = ortho(FACING.map((v, i) => lerp(v, LYING[i]!, smoothstep(0.45, 1, k))) as M3)
      book.turn = k < 1 ? times(euler([0, 0, (1 - k) ** 1.5 * 9]), laid) : LYING
      book.size = SMALL
      if (k >= 1) book.at[1] += 0.045 * Math.sin((t - T.land) * 2.2)
    } else {
      // 손앞으로 떠올라 표지를 보였다가, 등으로 돌아간다
      const k = smoothstep(T.pick, T.pick + 0.6, t)
      const to: V3 = [root.x * SIZE + Math.sin(HOLD) * 0.66, root.y * SIZE + 1.42, root.z * SIZE + Math.cos(HOLD) * 0.66]
      book.at = [0, 1, 2].map((i) => lerp(down[i]!, to[i]!, k)) as V3
      const swing = LYING.map((v, i) => lerp(v, FACING[i]!, k)) as M3
      book.turn = k > 0.98 ? FACING : ortho(swing)
      book.size = lerp(SMALL, 0.52, k)
    }
    if (was < T.land && t >= T.land) {
      dirt.shake(0.5)
      dirt.rings.push({ x: BOOK.x, z: BOOK.z, t: 0, life: 0.6, r: 1.1, wide: 0.09, hue: GOLD })
      dirt.puff(BOOK.x, BOOK.z, 10, GOLD, 1.5, 0.12, 1.6)
    }
    if (was < T.wear && t >= T.wear) book.wear()
    if (was < T.home && t >= T.home) {
      dirt.shake(0.5)
      dirt.puff(root.x * SIZE, root.z * SIZE, 12, GOLD, 1.4, 0.1, 2)
      dirt.rings.push({ x: root.x * SIZE, z: root.z * SIZE, t: 0, life: 0.8, r: 1.9, wide: 0.12, hue: GOLD })
    }
    // 놓인 책에서 금빛 티끌이 오른다
    if (t > T.land && t < T.wear && Math.floor(was * 12) !== Math.floor(t * 12)) {
      const a = dirt.rand() * 6.28
      dirt.dust.push({ x: BOOK.x + Math.cos(a) * 0.28, y: ground + 0.2, z: BOOK.z + Math.sin(a) * 0.22, vx: 0, vy: 0.9 + dirt.rand(), vz: 0, t: 0, life: 1, size: 0.05, hue: GOLD, float: true })
    }
  }

  /** 가까운 몬스터 쪽으로 주먹을 휘두른다. 두 번 맞으면 흩어진다. 돌려주는 것은 휘두른 쪽 */
  private brawl(x: number, z: number): number | undefined {
    const near = this.foes
      .map((f) => {
        const p = this.cast.land.at(f.x, f.y)
        return { f, dx: p.x - x, dz: p.z - z, d: Math.hypot(p.x - x, p.z - z) }
      })
      .sort((a, b) => a.d - b.d)
    if (!near[0]) return
    const a = Math.atan2(near[0].dz, near[0].dx)
    this.swings.push({ x, z, a, t: 0 })
    for (const { f, dx, dz, d } of near) {
      if (d > 2 || Math.cos(Math.atan2(dz, dx) - a) < 0.3) continue
      f.hp -= 5
      f.flash = 0.14
      this.dirt.puff(x + dx * 0.8, z + dz * 0.8, 6, STRAW, 1.8, 0.11, 1.8)
      if (f.hp > 0) continue
      this.foes.splice(this.foes.indexOf(f), 1)
      this.killed.push({ type: 'kill', x: f.x, y: f.y, kind: f.kind, id: f.id, region: 0 })
    }
    return Math.PI / 2 - a
  }

  private packStep(t: number, dt: number, x: number, z: number) {
    const { foes } = this
    const start = T.foes - 0.2
    const events = this.killed.splice(0)
    if (t > start && !foes.length) {
      const spots: readonly (readonly [string, number, number])[] = [['runner', 23.2, -0.9], ['grunt', 24.0, 1.4], ['grunt', 24.4, 0.2], ['runner', 24.8, 2.2], ['grunt', 25.8, -1.4], ['shooter', 26.4, 1.4], ['grunt', 27, 0.2], ['runner', 28.2, -0.9], ['grunt', 29, 2.0], ['grunt', 30, -1.2]]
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
    this.cast.troupe.update({ hero, down: 0, foes } as unknown as Run, events, dt)
  }

  // ===== 그리기 =====
  /** 받은 화면에 그린다. aspect 는 가로 나누기 세로 */
  draw(aspect: number) {
    const { painter, forest, lights, hero, book, bear, troupe } = this.cast
    const { t, dirt } = this
    const [cx, cz, wide] = this.hold ? [this.hold.x, this.hold.z, this.hold.half] : (track(CAMERA, t) as [number, number, number])
    this.eye = { x: cx, z: cz, wide }
    const half = zoom(painter, wide, aspect)
    // 가까이 당기면 선도 함께 굵어지므로 화면에서 고르게 보이는 만큼 가늘게 한다
    const pen = 1.25 * (wide / 12.5) ** 0.72
    painter.pen = pen
    Marks.pen.value = Math.max(0.6, pen)
    RIM.value = 0.082 * pen
    forest.look(cx, cz, half)

    book.draw()
    hero.draw()
    // 놀라면 온몸이 튀어 오른다
    for (const b of hero.parts) b.mesh.instanceMatrix.array[13]! += this.hop
    bear.draw()
    this.chips.draw()
    troupe.draw(lights, cx, cz, half)

    this.glow()
    for (const m of Object.values(lights)) m.send()
    const shift = dirt.shift(t, wide)
    painter.draw(cx + shift.x, cz + shift.z)
  }

  /** 그림 위에 얹을 화면 표시: 세계의 자리를 w×h 화면의 픽셀로 옮긴다 */
  overlay(w: number, h: number): View {
    const { view, t, hop } = this
    const { hero, land } = this.cast
    const { x: cx, z: cz, wide } = this.eye
    const at = (x: number, y: number, z: number) => ({ x: ((x - cx) / wide) * (w / 2) + w / 2, y: h / 2 - (((y * Math.cos((35 * Math.PI) / 180) - (z - cz) * SIN) / wide) * w) / 2 })
    const root = hero.mover.root
    const since = t - T.bang
    view.bang = since > 0 && since < 1.25 ? { ...at(root.x * SIZE, root.y * SIZE + 2.15 + hop, root.z * SIZE), t: since } : null
    const shown = during(t, T.land + 0.1, 0.3, T.go + 0.2, 0.25)
    view.label = shown > 0 ? { ...at(BOOK.x, land.height(BOOK.x, BOOK.z) + 1.1, BOOK.z), k: shown } : null
    const keys = during(t, T.hud + 0.2, 0.5, T.near - 0.15, 0.25)
    view.keys = keys > 0 ? { ...at(BED.x, 0, BED.z + 1.35), k: keys } : null
    return view
  }

  private glow() {
    const { bear, t } = this
    const { lights, land, hero } = this.cast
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
      lights.ground.add({ ...mark, shape: [SHAPE.capsule, 0, SPAN, 0], near: 0.35 })
      // 가운데부터 둘레까지 차오르면 떨어진다
      const full = SPAN * Math.sqrt(fill)
      lights.ground.add({ ...mark, w: full, h: full, shape: [SHAPE.glow, 0.35, full, 0], alpha: 0.42, near: 0.36 })
      lights.ground.add({ ...mark, shape: [SHAPE.capsule, 0, SPAN, -1], near: HERO_NEAR - 1 })
    }
    tell(T.rear, T.slam)
    // 밀린 발이 흙에 남긴 두 줄
    const drag = smoothstep(T.touch, T.touch + 0.1, t) * (1 - smoothstep(T.touch + 1.1, T.rear + 0.2, t))
    if (drag > 0) {
      const long = Math.max(0.05, (17.1 - track(HERO, Math.min(t, T.touch + 1.15), false)[0]!) / 2)
      const turn = Math.atan2(0.3, -1.7)
      for (const s of [-0.17, 0.17]) lights.ground.add({ x: 17.1 - long, y: y(16.3, 0.8) + 0.05, z: 0.68 + long * 0.18 + s, turn, w: long, h: 0.14, shape: [SHAPE.streak, long, 0.08, 0], hue: [0.42, 0.44, 0.46], alpha: 0.8 * drag, near: 0.1 })
    }
    // 데모의 베기와 같은 빛 (feel.ts)
    for (const s of this.swings)
      if (s.t >= DRAWN) lights.air.add({ x: s.x, y: y(s.x, s.z) + 0.86, z: s.z, turn: 0.34, w: 1.92, h: 1.92 * FLAT, shape: [SHAPE.cut, 1.76, laid(s.a, 0.34), (s.t - DRAWN) / 0.2], hue: MOON, near: HERO_NEAR - 0.6 })
    this.dirt.draw(lights)
    this.pillar()
  }

  /** 떨어진 책: 하늘까지 선 빛기둥과 바닥의 빛 */
  private pillar() {
    const { t } = this
    const { lights, land, hero, book } = this.cast
    const k = smoothstep(T.land - 0.05, T.land + 0.25, t) * (1 - smoothstep(T.pick + 0.1, T.pick + 0.6, t))
    const { x, z } = BOOK
    const y = land.height(x, z)
    if (k > 0) {
      const beat = 1 + 0.06 * Math.sin(t * 5)
      lights.ground.add({ x, y: y + 0.05, z, w: 1.25, h: 1.25, shape: [SHAPE.glow, 1.5, 1.25, 0], hue: GOLD, alpha: 0.6 * k * beat, near: 0.1 })
      lights.ground.add({ x, y: y + 0.06, z, w: 0.8, h: 0.8, shape: [SHAPE.ring, 0.58, 0.035, 0], hue: GOLD, alpha: 0.8 * k, near: 0.1 })
      const tall = 7 * k
      for (const [wide, alpha] of [[0.22, 0.2], [0.12, 0.3], [0.045, 0.7]] as const) lights.air.add({ x, y: y + tall * 1.12, z: z - 0.15, turn: Math.PI / 2, w: tall, h: wide * 1.6, shape: [SHAPE.streak, tall, wide * beat, 0], hue: GOLD, alpha: alpha * k, near: 0 })
    }
    // 손앞의 책과 등에 앉은 책도 빛난다
    const flying = smoothstep(T.drop, T.drop + 0.15, t) * (1 - smoothstep(T.land, T.land + 0.2, t))
    const held = Math.max(flying, smoothstep(T.pick, T.pick + 0.4, t) * (1 - smoothstep(T.home + 0.7, T.home + 1.3, t)))
    if (held > 0) {
      const root = hero.mover.root
      const p = book.mine ? book.at : add([root.x * SIZE, root.y * SIZE, root.z * SIZE], [0, SEAT.at[1] * SIZE, 0])
      lights.shade.add({ x: p[0], y: p[1], z: p[2] - 0.2, w: 1.1, h: 1.1, shape: [SHAPE.glow, 1.7, 1.1, 0], hue: GOLD, alpha: 0.5 * held, near: 0.2 })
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
