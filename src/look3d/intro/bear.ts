import * as THREE from 'three'

import { Batch, Painter } from '../draw'
import type { Land } from '../land'
import { BONE, BONES, PIVOT, type BakedBear } from '../models/bear'
import { clamp, lerp, smoothstep, type V3 } from '../models/clay'
import { add, apply, child, cross, euler, flip, spin, times, unit, type M3, type Rigid } from '../rig'
import { inside, rim, rimOf } from './inside'

/** 곰의 몸: 자세를 뼈로 바꾸고, 뼈로 그린다. 쓰러지면 다발마다 풀려 흩어진다 */

// ===== 자세 =====
/** 발 하나: 발목이 놓일 자리(선 자리에서 잰다)와 발바닥이 들린 각. hold 가 1이면 가슴에서 잰 자리다 */
export interface Paw {
  at: V3
  pitch: number
  hold: number
}
export interface BearPose {
  shift: V3
  hip: V3
  chest: V3
  head: V3
  jaw: number
  /** 왼 앞발, 오른 앞발, 왼 뒷발, 오른 뒷발 */
  paws: [Paw, Paw, Paw, Paw]
}
const SIDE = [1, -1, 1, -1] as const
const home = (i: number): V3 => (i < 2 ? PIVOT.paw(SIDE[i]!) : PIVOT.foot(SIDE[i]!))
const paw = (at: V3, pitch = 0, hold = 0): Paw => ({ at, pitch, hold })
const four = (f: (i: number, s: number) => Paw) => [0, 1, 2, 3].map((i) => f(i, SIDE[i]!)) as BearPose['paws']
export const STAND: BearPose = { shift: [0, 0, 0], hip: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0], jaw: 0, paws: four((i) => paw(home(i))) }

/** 버티고 선 뒷발 */
const brace = (i: number, s: number) => paw([s * 0.86, 0.3, -1.2 + (i - 2.5) * 0.3])
/** 두 발로 서서 앞발을 치켜든다 */
export const REAR: BearPose = {
  shift: [0, 0.3, -0.12], hip: [-1.12, 0, 0], chest: [-0.12, 0, 0], head: [0.95, 0, 0], jaw: 0.5,
  // 오른 앞발은 머리 위로 끝까지, 왼 앞발은 가슴 앞에: 얼굴이 가리지 않는다
  paws: four((i, s) => (i === 1 ? paw([-1.5, 1.7, 3.1], -0.6, 1) : i === 0 ? paw([1.75, 0.55, 1.5], -0.3, 1) : brace(i, s))),
}
/** 내려친 순간: 온몸이 앞으로 쏠려 앞발이 땅에 박힌다 */
export const SLAM: BearPose = {
  shift: [0, 0.06, 0.35], hip: [0.2, 0, 0], chest: [0.24, 0, 0], head: [-0.25, 0, 0], jaw: 0.3,
  paws: four((i, s) => (i < 2 ? paw([s * 0.62, 0.3, 1.95]) : brace(i, s))),
}
/** 목을 빼고 으르렁댄다 */
export const ROAR: BearPose = { ...STAND, shift: [0, -0.08, 0.1], hip: [0.05, 0, 0], chest: [-0.12, 0, 0], head: [-0.22, 0, 0], jaw: 0.62, paws: four((i, s) => (i < 2 ? paw([s * 1.02, 0.34, 1.2]) : paw(home(i)))) }

const near = <T extends number[]>(a: T, b: T, k: number) => a.map((v, i) => lerp(v, b[i]!, k)) as T
export const mixBear = (a: BearPose, b: BearPose, k: number): BearPose => ({
  shift: near(a.shift, b.shift, k), hip: near(a.hip, b.hip, k), chest: near(a.chest, b.chest, k), head: near(a.head, b.head, k), jaw: lerp(a.jaw, b.jaw, k),
  paws: a.paws.map((p, i) => ({ at: near(p.at, b.paws[i]!.at, k), pitch: lerp(p.pitch, b.paws[i]!.pitch, k), hold: lerp(p.hold, b.paws[i]!.hold, k) })) as BearPose['paws'],
})

/** 한 걸음(네 발이 한 번씩)에 나아가는 거리와, 발이 땅에 붙어 있는 몫, 발마다 딛는 때. 대각선의 두 발이 거의 함께 닿아 한 번에 쿵 하고 울린다 */
export const STRIDE = 2.3
const DUTY = 0.66
export const FALLS = [0.06, 0.56, 0.5, 0] as const
/** dist 미터를 걸어온 순간의 걸음 (k 걷는 정도) */
export function walk(dist: number, k: number): BearPose {
  const phase = dist / STRIDE
  const paws = four((i) => {
    const u = (((phase - FALLS[i]!) % 1) + 1) % 1
    const [x, y, z] = home(i)
    const far = (STRIDE * DUTY) / 2
    if (u < DUTY) return paw([x, y, z + k * lerp(far, -far, u / DUTY)], 0.25 * k * smoothstep(0.75, 1, u / DUTY))
    const f = (u - DUTY) / (1 - DUTY)
    return paw([x * (1 + 0.06 * Math.sin(Math.PI * f)), y + k * 0.42 * Math.sin(Math.PI * f) ** 0.8, z + k * lerp(-far, far, smoothstep(0, 1, f))], k * lerp(0.7, -0.35, f))
  })
  // 앞발이 닿을 때마다 어깨가 꺼졌다 솟고, 몸은 딛는 쪽으로 기운다
  const beat = Math.cos((phase - FALLS[0] - 0.08) * Math.PI * 4)
  const sway = Math.cos((phase - FALLS[0] - 0.2) * Math.PI * 2)
  return { shift: [0.09 * sway * k, -0.06 - 0.06 * beat * k, 0], hip: [0.02, 0.07 * sway * k, 0.05 * sway * k], chest: [0.05 * beat * k, -0.1 * sway * k, 0.07 * sway * k], head: [0.12 - 0.07 * beat * k, 0.05 * sway * k, -0.1 * sway * k], jaw: 0.06, paws }
}

// ===== 뼈 =====
const hinge = (m: M3, from: V3, to: V3): Rigid => ({ m, t: add(to, spin(m, from), -1) })
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const frame = (axis: V3, pole: V3): M3 => {
  const a = unit(axis)
  const b = unit(add(pole, a, -dot(pole, a)))
  const c = cross(a, b)
  return [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]]
}
/** 두 마디 다리를 굽혀 발목을 to 에 댄다 */
function reach(up: Rigid, s: V3, e: V3, w: V3, to: V3, pole: V3): [Rigid, Rigid] {
  const [a, b] = [Math.hypot(...add(e, s, -1)), Math.hypot(...add(w, e, -1))]
  const from = apply(up, s)
  const gap = add(to, from, -1)
  const far = clamp(Math.hypot(...gap), Math.abs(a - b) + 0.05, (a + b) * 0.995)
  const dir = unit(gap)
  const along = (a * a - b * b + far * far) / (2 * far)
  const side = unit(add(pole, dir, -dot(pole, dir)))
  const mid = add(add(from, dir, along), side, Math.sqrt(Math.max(0, a * a - along * along)))
  const end = add(from, dir, far)
  const rd = unit(add(w, s, -1))
  const off = add(e, s, -1)
  const rp = unit(add(off, rd, -dot(off, rd)))
  return [hinge(times(frame(add(mid, from, -1), side), flip(frame(off, rp))), s, from), hinge(times(frame(add(end, mid, -1), side), flip(frame(add(w, e, -1), rp))), e, mid)]
}
const LIMBS = [[BONE.armL, BONE.foreL, BONE.pawL], [BONE.armR, BONE.foreR, BONE.pawR], [BONE.legL, BONE.shinL, BONE.footL], [BONE.legR, BONE.shinR, BONE.footR]] as const
export function bonesOf(p: BearPose): Rigid[] {
  const out: Rigid[] = []
  const hip = hinge(euler(p.hip), PIVOT.hip, add(PIVOT.hip, p.shift))
  const chest = child(hip, PIVOT.chest, p.chest)
  const head = child(chest, PIVOT.head, p.head)
  out[BONE.hip] = hip
  out[BONE.chest] = chest
  out[BONE.head] = head
  out[BONE.jaw] = child(head, PIVOT.jaw, [p.jaw, 0, 0])
  p.paws.forEach((q, i) => {
    const s = SIDE[i]!
    const front = i < 2
    const [a, b, c] = front ? [PIVOT.arm(s), PIVOT.fore(s), PIVOT.paw(s)] : [PIVOT.leg(s), PIVOT.shin(s), PIVOT.foot(s)]
    const to = near(q.at, apply(chest, q.at), q.hold)
    const pole: V3 = front ? near([s * 0.25, 0, -1], spin(chest.m, [s * 0.9, -0.6, -0.5]), q.hold) : [s * 0.2, 0, 1]
    const [upper, lower] = reach(front ? chest : hip, a, b, c, to, pole)
    const [ia, ib, ic] = LIMBS[i]!
    out[ia] = upper
    out[ib] = lower
    // 땅을 디딘 발바닥은 평평하고, 치켜든 앞발은 아래 마디를 따라간다
    const turn = euler([q.pitch, 0, 0])
    out[ic] = hinge(q.hold > 0.5 ? times(lower.m, turn) : turn, c, apply(lower, c))
  })
  return out
}

// ===== 그리기 =====
const MAIN = 'void main(){'
const REST = 'vec3 p = position, n = normal;'
/**
 * 뼈를 따라 옮긴 뒤, 쓰러진 지 uGone 초가 지났으면 다발마다 풀려 떨어진다.
 * 바깥으로 튀어 구르다 땅에 눕고, 한참 뒤 사그라든다. 얼굴은 제자리 가까이에 떨어진다
 */
const MOVE = /* glsl */ `
  ${REST}
  mat4 bone = uBones[int(skin.x)] * skin.z + uBones[int(skin.y)] * skin.w;
  p = (bone * vec4(p, 1.)).xyz; n = mat3(bone) * n;
  if (uGone > 0.) {
    vec3 at0 = (bone * vec4(piece.xyz, 1.)).xyz;
    if (piece.w < 0.) p = mix(p, vec3(at0.x * .6, .1, at0.z * .6), smoothstep(0., .34, uGone)) - vec3(0., step(.5, uGone) * 60., 0.);
    else {
      float a = fract(piece.w * .618), b = fract(piece.w * .377), c = fract(piece.w * .839), t = max(0., uGone - .10 * a);
      bool face = mat.w > .5;
      vec2 way = normalize(at0.xz + vec2(a - .5, b - .5) * 1.4);
      float drag = 1. - exp(-2.4 * t); vec3 at = at0;
      at.xz += way * drag * (face ? .5 : .5 + 2.1 * a * a);
      float fly = face ? 1.2 : 1. + 3.8 * b, down = at0.y + fly * t - 6.2 * t * t, low = face ? .42 : .07 + .22 * c * exp(-.6 * length(at.xz));
      at.y = max(low, down);
      float landed = smoothstep(.35, 1.1, t);
      mat3 R = turn(normalize(vec3(way.y, (b - .5) * .8, -way.x)), (1. - exp(-2.2 * t)) * (face ? 1.1 : 1.6 + 3. * a));
      vec3 q = R * (p - at0); q.y *= mix(1., face ? .85 : .35, landed);
      float bye = face ? 1.15 : uLeave + 1.1 * c, left = 1. - smoothstep(bye, bye + .5, uGone);
      p = at + q * left; n = R * n; if (left < .02) p = vec3(0., -60., 0.);
    }
  }`

export class Bear {
  readonly batch: Batch
  x = 0
  z = 0
  yaw = 0
  size = 1
  pose: BearPose = STAND
  /** 쓰러진 뒤 흐른 시간. 0이면 살아 있다 */
  gone = 0
  /** 맞아 번쩍이는 정도 */
  flash = 0
  /** 어둠에서 드러난 정도 */
  lit = 1
  shown = true
  private readonly bones = new Float32Array(BONES * 16)
  private readonly u = { uBones: { value: this.bones }, uGone: { value: 0 }, uLeave: { value: 5 } }
  rigid: Rigid[] = bonesOf(STAND)

  constructor(
    painter: Painter,
    private readonly land: Pick<Land, 'height'>,
    baked: BakedBear,
  ) {
    const p = inside(painter)
    const dress = (m: THREE.ShaderMaterial) => m.vertexShader.replace(MAIN, `attribute vec4 skin, piece; uniform mat4 uBones[${BONES}]; uniform float uGone, uLeave;\n${MAIN}`).replace(REST, MOVE).replace('vData = dat;', 'vData = dat; vData.z *= 1. - smoothstep(.2, .7, uGone);')
    const [paint, depth] = [p.mats.foe!, p.depths.foe!].map((m) => {
      const defines = { ...(m.defines as Record<string, number>) }
      delete defines.FOE
      return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: dress(m), fragmentShader: m.fragmentShader, defines, uniforms: { ...m.uniforms, uLift: { value: 0.32 }, ...this.u } })
    }) as [THREE.ShaderMaterial, THREE.ShaderMaterial]
    p.mats.bear = paint
    p.depths.bear = depth
    const geo = Painter.geometry(baked)
    geo.setAttribute('skin', new THREE.BufferAttribute(baked.skin, 4))
    this.batch = new Batch(geo, paint, 1, false)
    p.put(this.batch.mesh, 'bear', true)
    rim(painter, this.batch, rimOf(dress(p.mats.foe!), {}, this.u, 0.4))
  }

  /** 몸에 붙은 점이 세계에서 놓인 자리 */
  world(bone: number, at: V3): V3 {
    const p = apply(this.rigid[bone]!, at)
    const [s, c] = [Math.sin(this.yaw) * this.size, Math.cos(this.yaw) * this.size]
    return [this.x + c * p[0] + s * p[2], this.land.height(this.x, this.z) + p[1] * this.size, this.z - s * p[0] + c * p[2]]
  }

  /** 그 자세에서 땅부터 가장 높은 점까지 (미터) */
  height(pose: BearPose): number {
    const bones = bonesOf(pose)
    const g = this.batch.mesh.geometry
    const [at, skin] = [g.getAttribute('position'), g.getAttribute('skin')]
    let top = 0
    for (let i = 0; i < at.count; i++) {
      const v: V3 = [at.getX(i), at.getY(i), at.getZ(i)]
      top = Math.max(top, apply(bones[skin.getX(i)]!, v)[1] * skin.getZ(i) + apply(bones[skin.getY(i)]!, v)[1] * skin.getW(i))
    }
    return top * this.size
  }

  draw() {
    // 사라진 뒤에는 뼈를 셈하지 않는다
    if (!this.shown && !this.batch.count) return
    this.rigid = bonesOf(this.pose)
    this.rigid.forEach(({ m, t }, i) => this.bones.set([m[0], m[3], m[6], 0, m[1], m[4], m[7], 0, m[2], m[5], m[8], 0, t[0], t[1], t[2], 1], i * 16))
    this.u.uGone.value = this.gone
    const [s, c, k] = [Math.sin(this.yaw) * this.size, Math.cos(this.yaw) * this.size, this.size]
    this.batch.mesh.instanceMatrix.array.set([c, 0, -s, 0, 0, k, 0, 0, s, 0, c, 0, this.x, this.land.height(this.x, this.z), this.z, 1])
    const b = this.lit * (1 + this.flash * 1.1) * (this.gone > 0 ? 0.8 : 1)
    this.batch.tint.array.set([0.9 * b, 0.92 * b, 0.96 * b, 0.3])
    this.batch.count = this.shown ? 1 : 0
    this.batch.send()
  }
}
