import type { Land } from '../land'
import { GOLD, SHAPE, type Hue, type Lights } from '../marks'

/** 땅이 울리는 것: 흙먼지, 퍼지는 고리, 화면의 흔들림. 곰의 걸음과 내리치기, 책이 떨어질 때 쓴다 */

export const EARTH: Hue = [0.32, 0.38, 0.46]
export const STRAW: Hue = [0.6, 0.46, 0.28]

export interface Dust { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; size: number; hue: Hue; float: boolean; dim?: number }
export interface Ring { x: number; z: number; t: number; life: number; r: number; wide: number; hue: Hue }

export class Dirt {
  /** 흔들림의 세기 */
  quake = 0
  dust: Dust[] = []
  rings: Ring[] = []
  private seed = 1

  constructor(private readonly land: Pick<Land, 'height'>) {}

  /** 늘 같은 차례의 난수: 같은 순간을 다시 찍으면 같은 그림이 나온다 */
  rand() {
    return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647
  }
  shake(hard: number) {
    this.quake = Math.max(this.quake, hard)
  }
  puff(x: number, z: number, n: number, hue: Hue, fast: number, size: number, up = 1) {
    const y = this.land.height(x, z)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.rand()
      const k = 0.5 + this.rand()
      this.dust.push({ x: x + Math.cos(a) * fast * 0.22, y: y + 0.1, z: z + Math.sin(a) * fast * 0.22, vx: Math.cos(a) * fast * k, vy: (1 + this.rand() * 1.6) * up, vz: Math.sin(a) * fast * k, t: 0, life: 0.5 + this.rand() * 0.5, size: size * (0.6 + this.rand() * 0.8), hue, float: false })
    }
  }
  /** 무거운 것이 땅을 디딘다 */
  thump(x: number, z: number, hard: number) {
    this.shake(hard)
    for (const k of [1, 0.6]) this.rings.push({ x, z, t: 0, life: 0.5 + hard * 0.25, r: k * (1.3 + 1.7 * hard), wide: k * (0.24 + 0.2 * hard), hue: EARTH })
    this.puff(x, z, Math.round(10 + hard * 8), EARTH, 2.4 + hard * 2.6, 0.32)
  }

  /** 흔들림은 먼저 잦아들게 하고(fade), 먼지는 이번 걸음의 것까지 넣은 뒤에 옮긴다(step) */
  fade(dt: number) {
    this.quake = Math.max(0, this.quake - dt * 2.6)
  }
  step(dt: number) {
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
    for (const r of this.rings) r.t += dt
    this.rings = this.rings.filter((r) => r.t < r.life)
  }

  /** 화면이 흔들린 자리 (미터). wide 는 보이는 넓이의 반 */
  shift(t: number, wide: number) {
    const k = this.quake * this.quake * 0.13 * Math.min(1, wide / 9)
    return { x: Math.sin(t * 91) * k, z: Math.cos(t * 73) * k }
  }
  draw(lights: Lights) {
    for (const r of this.rings) {
      const k = r.t / r.life
      const now = r.r * (1 - (1 - k) ** 3)
      lights.ground.add({ x: r.x, y: this.land.height(r.x, r.z) + 0.07, z: r.z, w: now + 0.3, h: now + 0.3, shape: [SHAPE.ring, now, r.wide * (1 - k), 0], hue: r.hue, alpha: (r.hue === EARTH ? 0.7 : 1) * (1 - k * k), near: 0.2 })
    }
    for (const d of this.dust) {
      const k = d.t / d.life
      if (d.hue === STRAW && d.size < 0.1) {
        // 구르며 날리는 지푸라기
        lights.air.add({ x: d.x, y: d.y, z: d.z, turn: d.life * 40 + d.t * 9, w: d.size * 2, h: d.size, shape: [SHAPE.streak, d.size * 2, d.size * 0.5, 0], hue: STRAW, alpha: 1 - k * k, near: 0.5 })
        continue
      }
      lights.air.add({ x: d.x, y: d.y, z: d.z, w: d.size * (1 + k), h: d.size * (1 + k), shape: d.hue === GOLD ? [SHAPE.orb, d.size, 0, 0] : [SHAPE.glow, 1.1, d.size * (1 + k), 0], hue: d.hue, alpha: (1 - k * k) * (d.hue === GOLD ? 1 : 0.5) * (d.dim ?? 1), near: 0.5 })
    }
  }
}
