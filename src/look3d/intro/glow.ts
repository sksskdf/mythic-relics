import { HERO_NEAR, type Painter } from '../draw'
import { DRAWN } from '../feel'
import type { Land } from '../land'
import { FLAT, laid, Marks, MOON, SHAPE, TEAL, type Lights } from '../marks'
import { BONE } from '../models/bear'
import type { Bear } from './bear'
import { RIM, zoom } from './inside'
import type { Eye } from './script'

/** 대본의 장면과 규칙의 싸움이 함께 쓰는 빛과 렌즈 */

type Ground = Pick<Land, 'height'>

/** 그 넓이에서 테와 빛에 곱하는 굵기. 가까이 당기면 선도 함께 굵어지므로 화면에서 고르게 보이는 만큼 가늘게 한다 */
export function pensAt(wide: number) {
  const pen = 1.25 * (wide / 12.5) ** 0.72
  return { rim: pen, light: Math.max(0.6, pen) }
}
/** 카메라의 넓이와 굵기를 맞춘다 */
export function lens(painter: Painter, eye: Eye, aspect: number, reach = 0) {
  const half = zoom(painter, eye.wide, aspect, reach)
  const pen = pensAt(eye.wide)
  painter.pen = pen.rim
  Marks.pen.value = pen.light
  RIM.value = 0.082 * pen.rim
  return half
}

/** 곰의 발밑 그늘과, 어둠 속에서 먼저 켜지는 눈 */
export function bearGlow(lights: Lights, land: Ground, bear: Bear) {
  if (!bear.shown) return
  if (bear.gone < 0.6) for (const [d, s] of [[0.7, 1.9], [-0.9, 1.7]] as const) {
    const [x, z] = [bear.x + Math.sin(bear.yaw) * d, bear.z + Math.cos(bear.yaw) * d]
    lights.ground.add({ x, y: land.height(x, z) + 0.03, z, w: s, h: s * 0.9, shape: [SHAPE.shade, 0, 0, 0], hue: [0, 0, 0], alpha: 0.62 * (1 - bear.gone / 0.6) })
  }
  if (bear.gone <= 0) for (const s of [1, -1]) {
    const [x, y, z] = bear.world(BONE.head, [s * 0.3, 2.5, 2.5])
    lights.air.add({ x, y, z, w: 0.42, h: 0.42, shape: [SHAPE.glow, 2.4, 0.42, 0], hue: TEAL, alpha: 0.55, near: 0.25 })
  }
}

/** 내려칠 자리의 원: 가운데부터 둘레까지 차오르면(fill 1) 떨어진다 */
export function circle(lights: Lights, land: Ground, x: number, z: number, r: number, fill: number) {
  Marks.weld.n.value = 1
  Marks.weld.at.value.set([x, z, 0, 0], 0)
  Marks.weld.r.value[0] = r
  const mark = { x, y: land.height(x, z) + 0.05, z, w: r + 0.12, h: r + 0.12, hue: TEAL }
  lights.ground.add({ ...mark, shape: [SHAPE.capsule, 0, r, 0], near: 0.35 })
  const full = r * Math.sqrt(fill)
  lights.ground.add({ ...mark, w: full, h: full, shape: [SHAPE.glow, 0.35, full, 0], alpha: 0.42, near: 0.36 })
  lights.ground.add({ ...mark, shape: [SHAPE.capsule, 0, r, -1], near: HERO_NEAR - 1 })
}

/** 주먹의 빛: a 는 땅에서 잰 쪽, t 는 휘두른 뒤 흐른 시간 */
export interface Swing { x: number; z: number; a: number; t: number }
export const swingDone = (s: Swing) => s.t >= DRAWN + 0.19
/** 데모의 베기와 같은 빛 (feel.ts) */
export function blade(lights: Lights, land: Ground, s: Swing) {
  if (s.t >= DRAWN) lights.air.add({ x: s.x, y: land.height(s.x, s.z) + 0.86, z: s.z, turn: 0.34, w: 1.92, h: 1.92 * FLAT, shape: [SHAPE.cut, 1.76, laid(s.a, 0.34), (s.t - DRAWN) / 0.2], hue: MOON, near: HERO_NEAR - 0.6 })
}
/** 짙은 그늘을 주인공 바로 뒤에 세워 몸의 윤곽이 갈라진다 (feel.ts 와 같은 것). 자리는 미터 */
export const heroShade = (lights: Lights, x: number, y: number, z: number) => lights.shade.add({ x, y: y + 1.05, z, w: 1, h: 1.4, shape: [SHAPE.shade, 0, 0, 0], hue: [0, 0, 0], alpha: 0.5, near: HERO_NEAR - 0.75 })
