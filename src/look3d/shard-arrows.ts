import type { GrowView } from '../game/fist-cue'
import type { ShardId } from '../game/shards'
import { HERO_NEAR, type Painter } from './draw'
import type { Ground } from './gods'
import { DEEP, Marks, RISE, SHAPE, type Spot } from './marks'
import { clamp } from './models/clay'
import { flat, heart, type Flat } from './shard-ground'
import { LIGHT, type Framing, type Picture, type Stand } from './shard-light'

/**
 * 몸을 두른 짧은 화살표 (#375): 솟은 셋이 저마다 어느 쪽에 있는지 가리킨다. 하나를 권하지 않게 크기와 짙기가 같다.
 * 떨어진 마지막 하나에는 하나다. 조각이 화면 끝으로 가면 끈다: 거기서부터는 큰 화살표(hud.ts)가 가리킨다.
 */

/**
 * 화살표의 길이와 너비, 몸 가운데(발에서 화면으로 heart 위)를 두른 고리의 반지름 (화면의 미터).
 * 바로 위에서는 고리를 over 만큼 넓힌다: 0.9m면 머리와 등의 책(발에서 1.56m까지)에 밑동이 얹혀 고깔로 보인다
 */
export const ARROW = { long: 0.4, wide: 0.22, ring: 0.9, over: 0.15, heart: 0.7 }
/** 솟으며 켜지는 시간. 제 문양에 half 넘게 들면 full 까지 가며 dim 으로 옅어진다. 바로 위에서는 넓힌 고리만큼 더 드니 half 와 full 도 over 만큼 올린다 */
const FADE = { on: 0.2, half: 0.5, full: 0.75, dim: 0.35, over: { half: 0.25, full: 0.2 } }
/** 큰 화살표가 켜지는 금 (화면의 반을 1로 친 자리) */
const EDGE = 0.92
/** 주인공의 몸(3)과 짙은 테 다음, 적의 예고(4) 앞에 그린다. 옆과 아래의 것은 몸보다 앞이고, 위쪽의 것은 몸의 바로 뒤라 머리와 책에 가린다 (gods.ts 의 BEHIND 와 같은 깊이) */
const [ORDER, NEAR, BEHIND] = [3.8, HERO_NEAR + 2, HERO_NEAR - 0.75]
/** 문양이 차지하는 네모: 왼쪽, 오른쪽, 위, 아래 (화면의 미터, 가운데에서) */
const ART: Readonly<Record<ShardId, readonly [number, number, number, number]>> = {
  mjolnir: [-0.73, 0.68, 0.71, -0.76],
  megingjord: [-0.75, 0.75, 0.56, -0.85],
  aegis: [-0.71, 0.69, 0.78, -0.72],
  hermes: [-0.81, 0.81, 0.75, -0.73],
  nike: [-0.72, 0.78, 0.81, -0.74],
}

/** 화면에서의 자리와 도는 각 (반시계로) */
export interface Pointer extends Flat {
  turn: number
}
/** 얼마나 위쪽을 가리키나: 바로 위 1, 옆과 아래 0. 그 사이는 끊기지 않는다 */
const over = (turn: number) => Math.max(0, Math.sin(turn)) ** 2
/** 발이 body 에 선 주인공 둘레에서, 발치가 foot 인 조각의 문양 가운데를 가리키는 화살표. 고리는 가리키는 쪽으로 넓히니 각이 안 바뀐다 */
export function arrowAt(foot: Spot, body: Spot): Pointer {
  const [to, me] = [heart(foot), flat(body)]
  const turn = Math.atan2(to.v - me.v - ARROW.heart, to.u - me.u)
  const ring = ARROW.ring + ARROW.over * over(turn)
  return { u: me.u + Math.cos(turn) * ring, v: me.v + ARROW.heart + Math.sin(turn) * ring, turn }
}
/** 화살표의 넓이 가운데 네모 안에 든 몫 */
export function buried({ u, v, turn }: Pointer, [l, r, t, b]: readonly [number, number, number, number]) {
  const [c, s] = [Math.cos(turn), Math.sin(turn)]
  let n = 0
  for (let i = 0; i <= 10; i++)
    for (let j = 0; j <= 6; j++) {
      const [p, q] = [(i / 10 - 0.5) * ARROW.long, (j / 6 - 0.5) * ARROW.wide]
      const [x, y] = [u + p * c - q * s, v + p * s + q * c]
      if (x > l && x < r && y > b && y < t) n++
    }
  return n / 77
}

export class ShardArrows implements Picture {
  /** 이번 장에 그린 것 */
  list: (Pointer & { id: ShardId; alpha: number })[] = []
  private spots: { id: ShardId; x: number; y: number }[] = []
  private on = 0
  private trial = false
  private readonly air = new Marks(false, 5, ORDER)

  constructor(
    painter: Pick<Painter, 'add'>,
    private readonly land: Ground,
  ) {
    painter.add(this.air.mesh)
    this.air.mesh.visible = false
  }

  update({ phase, t, spots }: GrowView, _dt: number) {
    const up = phase === 'rise' || phase === 'up'
    this.spots = up ? spots.map(({ id, x, y }) => ({ id, x, y })) : []
    this.on = phase === 'rise' ? clamp(t / FADE.on) : 1
  }
  draw(eye: Framing, body: Stand) {
    const at = this.trial ? (Object.keys(ART) as ShardId[]).map((id, i) => ({ id, x: eye.cx + Math.cos(i) * 3, z: eye.cz + Math.sin(i) * 3 })) : this.spots.map(({ id, x, y }) => ({ id, ...eye.at(x, y) }))
    this.list = at.flatMap(({ id, x, z }) => {
      if (at.length === 1 && Math.max(Math.abs(x - eye.cx) / eye.half.x, Math.abs(z - eye.cz) / eye.half.z) > EDGE) return []
      const foot = { x, y: this.land.height(x, z), z }
      const [p, to, [l, r, t, b]] = [arrowAt(foot, body), heart(foot), ART[id]]
      const [half, full] = [FADE.half + FADE.over.half * over(p.turn), FADE.full + FADE.over.full * over(p.turn)]
      const sunk = clamp((buried(p, [to.u + l, to.u + r, to.v + t, to.v + b]) - half) / (full - half))
      return [{ id, ...p, alpha: (this.trial ? 1 : this.on) * (1 - (1 - FADE.dim) * sunk) }]
    })
    const me = flat(body)
    for (const { id, u, v, turn, alpha } of this.list) {
      const s = v - me.v
      this.air.add({ x: u, y: body.y + s * RISE, z: body.z - s * DEEP, turn, w: ARROW.long / 2, h: ARROW.wide, shape: [SHAPE.streak, ARROW.long / 2, ARROW.wide / 2, 1], hue: LIGHT[id], alpha, near: Math.sin(turn) > 0 ? BEHIND : NEAR })
    }
    this.air.send()
  }
  clear() {
    this.spots = []
    this.list = []
    this.trial = false
    this.air.mesh.visible = false
  }
  rehearse(on: boolean) {
    this.clear()
    this.trial = on
  }
}
