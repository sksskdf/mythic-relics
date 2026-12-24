import * as THREE from 'three'

import type { Cue } from '../../audio/audio'
import type { Run } from '../../game/run'
import { SIZE } from '../hero'
import type { Land } from '../land'
import { GOLD, SHAPE, type Lights } from '../marks'
import { clamp, lerp, smoothstep, type V3 } from '../models/clay'
import { SEAT } from '../pack'
import { euler, times, type M3 } from '../rig'
import { during, type Acting } from './acting'
import type { Dirt } from './dirt'
import type { Cast } from './film'
import { FALL, WEAR, type Found } from './found'
import { FACING, LYING, SMALL } from './loose'
import type { View } from './screen'
import { onScreen, TILT_SIN, type Eye } from './script'

/** 곰이 떨어뜨린 책을 그린다: 짚 속에서 튀어 올라 놓이고, 다가가면 손앞에 떠올랐다가 등에 붙는다. 앞의 함수들은 스토리보드(film.ts)도 쓴다 */

// ===== 책의 길 =====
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
const mixed = (a: M3, b: M3, k: number) => a.map((v, i) => lerp(v, b[i]!, k)) as M3
const between = (a: V3, b: V3, k: number) => a.map((v, i) => lerp(v, b[i]!, k)) as V3

/** 놓인 책의 가운데는 땅에서 이만큼 떠 있다 (미터) */
export const REST = 0.26
/** 흩어지는 짚 속(from)에서 튀어 올라 포물선을 그리며 down 에 떨어진다. 겉장을 이쪽에 보인 채 빙글 돌다가 눕는다. k 는 온 정도 (0~1) */
export function flight(from: V3, down: V3, k: number): { at: V3; turn: M3 } {
  const at = between(from, down, k)
  at[1] += 9 * k * (1 - k) * 0.95
  return { at, turn: k < 1 ? times(euler([0, 0, (1 - k) ** 1.5 * 9]), ortho(mixed(FACING, LYING, smoothstep(0.45, 1, k)))) : LYING }
}
/** 놓인 자리에서 손앞(to)으로 떠올라 표지를 보인다 */
export function lifted(down: V3, to: V3, k: number): { at: V3; turn: M3; size: number } {
  return { at: between(down, to, k), turn: k > 0.98 ? FACING : ortho(mixed(LYING, FACING, k)), size: lerp(SMALL, 0.52, k) }
}
/** 손앞: 몸이 선 자리에서 yaw 쪽 */
export const inHand = (x: number, y: number, z: number, yaw: number): V3 => [x + Math.sin(yaw) * 0.66, y + 1.42, z + Math.cos(yaw) * 0.66]

// ===== 책의 빛 =====
/** 땅에 닿았다 */
export function landed(dirt: Dirt, x: number, z: number) {
  dirt.shake(0.5)
  dirt.rings.push({ x, z, t: 0, life: 0.6, r: 1.1, wide: 0.09, hue: GOLD })
  dirt.puff(x, z, 10, GOLD, 1.5, 0.12, 1.6)
}
/** 등에 붙었다: 빛기둥이 몸 둘레의 고리로 퍼진다 */
export function seated(dirt: Dirt, x: number, z: number) {
  dirt.shake(0.5)
  dirt.puff(x, z, 12, GOLD, 1.4, 0.1, 2)
  dirt.rings.push({ x, z, t: 0, life: 0.8, r: 1.9, wide: 0.12, hue: GOLD })
}
/** 놓인 책에서 금빛 티끌이 오른다. 1초에 열두 번 부른다 */
export function mote(dirt: Dirt, x: number, y: number, z: number) {
  const a = dirt.rand() * 6.28
  dirt.dust.push({ x: x + Math.cos(a) * 0.28, y: y + 0.2, z: z + Math.sin(a) * 0.22, vx: 0, vy: 0.9 + dirt.rand(), vz: 0, t: 0, life: 1, size: 0.05, hue: GOLD, float: true })
}
/** 떨어진 책: 하늘까지 선 빛기둥과 바닥의 빛. k 는 켜진 정도, high 는 기둥의 반 (미터) */
export function pillar(lights: Lights, land: Pick<Land, 'height'>, x: number, z: number, k: number, t: number, high = 7) {
  if (k <= 0) return
  const y = land.height(x, z)
  const beat = 1 + 0.06 * Math.sin(t * 5)
  lights.ground.add({ x, y: y + 0.05, z, w: 1.25, h: 1.25, shape: [SHAPE.glow, 1.5, 1.25, 0], hue: GOLD, alpha: 0.6 * k * beat, near: 0.1 })
  lights.ground.add({ x, y: y + 0.06, z, w: 0.8, h: 0.8, shape: [SHAPE.ring, 0.58, 0.035, 0], hue: GOLD, alpha: 0.8 * k, near: 0.1 })
  const tall = high * k
  for (const [wide, alpha] of [[0.22, 0.2], [0.12, 0.3], [0.045, 0.7]] as const) lights.air.add({ x, y: y + tall * 1.12, z: z - 0.15, turn: Math.PI / 2, w: tall, h: wide * 1.6, shape: [SHAPE.streak, tall, wide * beat, 0], hue: GOLD, alpha: alpha * k, near: 0 })
}
/** 떠 있는 책의 둘레 */
export function halo(lights: Lights, p: V3, k: number) {
  if (k > 0) lights.shade.add({ x: p[0], y: p[1], z: p[2] - 0.2, w: 1.1, h: 1.1, shape: [SHAPE.glow, 1.7, 1.1, 0], hue: GOLD, alpha: 0.5 * k, near: 0.2 })
}

// ===== 규칙의 책 =====
/** 보이는 넓이의 반 (미터): 책이 놓였을 때, 끼는 동안. 앞이 컴퓨터, 뒤가 세로로 든 휴대폰 */
const NEAR = [6.2, 3.7] as const
const CLOSE = [4.6, 3.1] as const
/** 책을 낀 뒤 평소의 카메라로 돌아가는 시간 (초) */
const BACK = 0.9
/** 화면 밖의 책을 가리키는 화살표가 화면 끝에서 떨어지는 거리 (픽셀): 옆, 위, 아래 */
const EDGE = { side: 36, top: 64, low: 132 }

export class Gift {
  /** 책 메뉴가 떠오른 정도 */
  menu = 0
  /** 카메라까지 평소로 돌아왔다 */
  free = false
  /** 이번에 낼 소리와 그 높이. 꺼내 간 쪽이 비운다 */
  readonly sounds: [Cue, number][] = []
  /** 곰이 무너지고 책 메뉴가 뜨기까지: 음악이 없다 */
  quiet = false
  /** 평소의 카메라로 돌아간 정도 (0~1) */
  back = 0
  /** 지금 장면의 이름 (?fps) */
  at = ''
  private from: V3 | undefined
  private down: V3 | undefined
  /** 책을 든 쪽 (그림의 각) */
  private hold = 0.95
  private held: Eye | undefined
  private t = 0
  private since = 0
  private loose = true

  constructor(
    private readonly cast: Pick<Cast, 'bear' | 'book' | 'hero' | 'land'>,
    private readonly acting: Acting,
    private readonly dirt: Dirt,
  ) {}

  /** 규칙이 dt 초 나아간 뒤, 곰의 차례(Bout) 다음에 부른다 */
  step(run: Run, found: Found, dt: number) {
    if (found.phase === 'none') return
    const { cast, dirt, acting } = this
    const { bear, book, land } = cast
    const { root } = cast.hero.mover
    const body: V3 = [root.x * SIZE, root.y * SIZE, root.z * SIZE]
    const [was, before] = [this.t, this.since]
    const [t, since] = [(this.t = found.t), (this.since = found.since)]
    const at = (when: number) => was < when && t >= when
    const then = (when: number) => before < when && since >= when
    if (!was) this.quiet = true
    this.at = found.phase === 'wears' ? '끼기' : t > FALL.land + 1 ? '놓인 책' : t > FALL.out ? '책이 떨어짐' : ''
    if (found.spot && !this.down) {
      const { x, z } = land.at(found.spot.x, found.spot.y)
      this.down = [x, land.height(x, z) + REST, z]
      this.from = [bear.x + 0.2 * Math.sign(x - bear.x), land.height(bear.x, bear.z) + 1.5, bear.z + 0.3]
      this.sounds.push(['throw', 0.7])
    }
    const { from, down } = this
    if (!from || !down) return
    if (book.mine) {
      book.shown = true
      if (found.phase === 'wears') {
        if (!before) {
          // 이쪽을 보고 받는다: 책이 등 뒤에서 와도 얼굴과 표지가 함께 보인다
          const { x, z } = land.at(run.hero.x, run.hero.y)
          this.hold = down[0] < x ? -0.95 : 0.95
          this.sounds.push(['gem', 0.7])
          if (Math.abs(down[0] - x) < 0.1 && down[2] < z) this.hold = 0.95
        }
        Object.assign(book, lifted(down, inHand(...body, this.hold), smoothstep(0, WEAR.hand, since)))
      } else {
        const k = clamp((t - FALL.out) / (FALL.land - FALL.out))
        Object.assign(book, flight(from, down, k), { size: SMALL })
        if (k >= 1) book.at[1] += 0.045 * Math.sin((t - FALL.land) * 2.2)
      }
    }
    if (at(FALL.land)) {
      landed(dirt, down[0], down[2])
      this.sounds.push(['hit', 0.55], ['unlock', 1.2])
    }
    if (t > FALL.land && since < WEAR.fly && Math.floor(was * 12) !== Math.floor(t * 12)) mote(dirt, down[0], down[1] - REST, down[2])
    if (then(WEAR.fly)) book.wear()
    book.strap = !book.mine && since > WEAR.fly + 0.3
    if (then(WEAR.home)) {
      seated(dirt, body[0], body[2])
      this.sounds.push(['slam', 1.5], ['relic', 1])
    }
    if (then(WEAR.menu)) this.quiet = false
    this.menu = smoothstep(WEAR.menu, WEAR.done, since)

    // ===== 주인공의 연기 =====
    if (found.phase === 'wears') {
      acting.face = since < WEAR.fly - 0.1 ? this.hold : Math.sign(this.hold) * 2.6
      acting.set({ reach: during(since, 0, 0.25, WEAR.fly, 0.3), reel: during(since, WEAR.home - 0.05, 0.17, WEAR.home + 0.2, 0.55) })
    }
    // 서 있으면 떨어지는 책을 돌아본다
    else if (found.phase !== 'worn' && Math.hypot(run.move.x, run.move.y) < 0.1) acting.face = Math.atan2(down[0] - body[0], down[2] - body[2])
    if (found.phase !== 'worn') return
    this.back = Math.min(1, this.back + dt / BACK)
    if (this.back >= 1) this.free = true
    if (this.loose && book.home) {
      // 여기부터는 데모의 주인공 그대로다
      this.loose = false
      book.release()
      acting.release()
    }
  }

  /** 이번 장에 볼 자리. was 는 지난 장에 본 자리, base 는 평소의 카메라 */
  look(run: Run, found: Found, was: Eye, base: Eye, aspect: number, dt: number): Eye {
    if (found.phase === 'worn') {
      this.held ??= was
      const k = smoothstep(0, 1, this.back)
      return { x: lerp(this.held.x, base.x, k), z: lerp(this.held.z, base.z, k), wide: lerp(this.held.wide, base.wide, k) }
    }
    const tall = 1 - smoothstep(0.7, 1.2, aspect)
    const hero = this.cast.land.at(run.hero.x, run.hero.y)
    const size = ([wide, slim]: readonly [number, number]) => lerp(wide, slim, tall)
    let goal: Eye
    if (found.phase === 'wears' || !this.down) goal = { x: hero.x, z: hero.z - 1.3, wide: size(this.down ? CLOSE : NEAR) }
    else {
      // 주인공과 책의 한가운데. 멀어지면 평소의 넓이까지만 물러나고, 그보다 멀면 주인공을 따라간다
      const [dx, dz] = [(this.down[0] - hero.x) / 2, (this.down[2] - hero.z) / 2]
      const wide = Math.min(base.wide, Math.max(size(NEAR), Math.abs(dx) + 1.6, (Math.abs(dz) * TILT_SIN + 1.8) * aspect * 1.3))
      const [mx, mz] = [wide * 0.55, (wide / aspect / TILT_SIN) * 0.45]
      goal = { x: hero.x + clamp(dx, -mx, mx), z: hero.z - 1.3 + clamp(dz, -mz, mz), wide }
    }
    const k = 1 - Math.exp(-dt * 3.4)
    return { x: lerp(was.x, goal.x, k), z: lerp(was.z, goal.z, k), wide: lerp(was.wide, goal.wide, k) }
  }

  draw(lights: Lights, eye: Eye, aspect: number) {
    const { t, since, down } = this
    const { book, land, hero } = this.cast
    if (!down) return
    const k = smoothstep(FALL.land - 0.05, FALL.land + 0.25, t) * (1 - smoothstep(0.1, 0.6, since))
    // 기둥은 어느 화면에서나 위쪽 끝을 넘는다
    pillar(lights, land, down[0], down[2], k, t, Math.max(7, (eye.wide / aspect) * 1.15))
    const flying = smoothstep(FALL.out, FALL.out + 0.15, t) * (1 - smoothstep(FALL.land, FALL.land + 0.2, t))
    const { root } = hero.mover
    halo(lights, book.mine ? book.at : [root.x * SIZE, (root.y + SEAT.at[1]) * SIZE, root.z * SIZE], Math.max(flying, smoothstep(0, 0.4, since) * (1 - smoothstep(WEAR.home + 0.35, WEAR.done, since))))
  }

  /** 이름표와, 책이 화면 밖일 때 가장자리에서 가리키는 화살표 */
  view(eye: Eye, w: number, h: number): Pick<View, 'label' | 'point'> {
    const { t, since, down } = this
    const k = smoothstep(FALL.name, FALL.named, t) * (1 - smoothstep(0, 0.25, since))
    if (!down || k <= 0) return { label: null, point: null }
    const at = onScreen(eye, w, h)
    const p = at(down[0], down[1], down[2])
    if (p.x > 0 && p.x < w && p.y > 0 && p.y < h) {
      // 이름표는 화면 끝에서 잘리지 않게 안으로 밀린다
      const [half, { x, y }] = [w < 700 ? 72 : 92, at(down[0], down[1] - REST + 1.1, down[2])]
      return { label: { x: clamp(x, half, w - half), y, k }, point: null }
    }
    const [dx, dy] = [p.x - w / 2, p.y - h / 2]
    const s = Math.min((w / 2 - EDGE.side) / Math.max(1, Math.abs(dx)), (h / 2 - (dy < 0 ? EDGE.top : EDGE.low)) / Math.max(1, Math.abs(dy)))
    return { label: null, point: { x: w / 2 + dx * s, y: h / 2 + dy * s, turn: Math.atan2(dy, dx), k } }
  }
}
