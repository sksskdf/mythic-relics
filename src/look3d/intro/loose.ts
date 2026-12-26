import type * as THREE from 'three'

import type { Painter } from '../draw'
import { SIZE, type Hero } from '../hero'
import type { V3 } from '../models/clay'
import type { Rigged } from '../models/doll'
import { euler, EXTRAS, times, type M3 } from '../rig'
import type { Tome } from '../tome'
import { inside } from './inside'

/** 등에서 떨어져 있는 책: 처음에는 어디에도 없고, 곰이 떨어뜨리면 땅에 있고, 끼면 제 길로 등에 돌아간다 */

/** 떨어진 책의 크기: 주인공 키의 3분의 1쯤이다. 등에 메면 0.7로 커진다 */
export const SMALL = 0.45
/** 덮은 채 앞표지를 하늘로 두고 누운 책, 조금 세워 이쪽에 표지를 보인다 */
export const LYING: M3 = times(euler([0.4, 0, 0]), times(euler([0, 0.35, 0]), [0, 0, 1, -1, 0, 0, 0, -1, 0]))
/** 앞표지가 보는 이를 향해 선 책 */
export const FACING: M3 = times(euler([-0.35, 0, 0]), euler([0, Math.PI / 2, 0]))

/** 책의 뼈만 따르는 면과, 어깨끈의 면을 가른다: 땅에 떨어진 책에는 끈이 없다 */
export function split(pack: Rigged): [Rigged, Rigged] {
  const book: number[] = []
  const strap: number[] = []
  const own = (i: number) => (EXTRAS as readonly number[]).includes(pack.joint[i * 4]!)
  for (let i = 0; i < pack.idx.length; i += 3) (own(pack.idx[i]!) ? book : strap).push(pack.idx[i]!, pack.idx[i + 1]!, pack.idx[i + 2]!)
  return [{ ...pack, idx: new Uint32Array(book) }, { ...pack, idx: new Uint32Array(strap) }]
}

/** 주인공의 부품(몸 · 머리 · 책 · 어깨끈)에 테를 두르고, 책과 끈의 테를 돌려준다: 감출 때 함께 감춘다 */
export function outlined(painter: Painter, hero: Hero): THREE.Object3D[] {
  const { scene } = inside(painter)
  return hero.parts.flatMap((b, i) => {
    painter.outline(b)
    return i > 1 ? [scene.children[scene.children.length - 1]!] : []
  })
}

type Own = Pick<Tome, 'step'> & { home: boolean; started: boolean; up: boolean; way: number; spread: { x: number; v: number }; at: V3; turn: M3; size: number; lift: number; glass: number }

export class Loose {
  at: V3 = [0, 0, 0]
  turn: M3 = LYING
  size = SMALL
  shown = false
  /** 어깨끈이 보이나 */
  strap = false
  /** 아직 등으로 돌아가지 않았나 */
  mine = true
  private readonly tome: Own

  /** rims 는 책의 테와 어깨끈의 테 (outlined) */
  constructor(
    private readonly hero: Hero,
    private readonly rims: readonly THREE.Object3D[],
  ) {
    const mover = hero.mover as unknown as { gift: number; tome: Own }
    const tome = (this.tome = mover.tome)
    // 처음부터 등에 없다: 부르는 쪽이 자리를 정하다가, 낄 때 제 길로 등에 돌아간다
    // 앞 판에서 적을 가려 옅어진 채였으면 떨어진 책까지 옅다
    Object.assign(tome, { home: false, started: true, up: false, way: 1, glass: 0 })
    const step = tome.step.bind(tome)
    tome.step = (seat, root, v, cue, dt) => {
      mover.gift = 9
      if (!this.mine) return step(seat, root, v, { ...cue, up: false, near: [] }, dt)
      Object.assign(tome.spread, { x: 0, v: 0 })
      Object.assign(tome, { at: [this.at[0] / SIZE - root.x, this.at[1] / SIZE - root.y, this.at[2] / SIZE - root.z], turn: this.turn, size: this.size, lift: 0 })
      return false
    }
  }
  /** 손을 떠나 등으로 날아가기 시작한다 */
  wear() {
    this.mine = false
    this.tome.up = true
  }
  /** 등에 앉았나 */
  get home() {
    return this.tome.home
  }
  /** 등에 앉은 뒤에 부른다: 책은 데모의 것 그대로 움직인다 */
  release() {
    delete (this.tome as Partial<Own>).step
    this.shown = this.strap = true
    this.draw()
  }
  /** hero.draw() 앞에서 부른다 */
  draw() {
    const [, , book, strap] = this.hero.parts
    book!.count = this.shown ? 1 : 0
    strap!.count = this.strap ? 1 : 0
    this.rims.forEach((m, i) => (m.visible = i ? this.strap : this.shown))
  }
}
