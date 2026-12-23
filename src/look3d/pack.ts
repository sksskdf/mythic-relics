import type { V3 } from './models/clay'
import { euler, times, type M3 } from './rig'

/** 등에 진 것. 이 표에서 고르기만 하면 되고, 걸음(moves.ts)도 그리기(hero.ts)도 무엇을 졌는지 묻지 않는다 */

/** 흔들림 하나: 1초에 몇 번, 얼마나 빨리 멎나(1이면 넘치지 않는다), 얼마나 크게, 어디에서 어디까지 */
export type Sway = readonly [hz: number, damp: number, size: number, from: number, to: number]
export interface Pack {
  /** 빚을 모델의 이름 (models/hero.ts) */
  model: 'book' | 'bell'
  /** 등에 매인 자리. 여기를 가운데로 흔들린다 */
  at: V3
  /** 앞뒤로 끄덕임(+면 아래가 등에서 떨어진다) · 좌우로 기욺 · 비틀림 · 위아래로 덜컥임 */
  nod: Sway
  roll: Sway
  twist: Sway
  jolt: Sway
  /** 짐 위에 따로 앉은 것들의 자리 (제 박자로 흔들린다) */
  riders: readonly V3[]
  /** 손이 쥐는 끈의 자리 (선 자세에서) */
  grip: V3
  /** 등이 하늘을 볼 만큼 몸이 숙으면 짐은 등에 눕는다: 그때 더 돌고 옮겨 갈 만큼 */
  lie?: { turn: V3; shift: V3 }
  /** 토르인 동안 등에서 떠올라 있는 짐이면 그 자리와 꼴. 없으면 늘 등에 있다 */
  loft?: Loft
}
/** 짐이 등에 앉은 자리와 돌린 방향과 크기. 모델은 여기에 앉은 채로 빚어져 있다 */
export interface Seat {
  at: V3
  turn: M3
  size: number
}
/** 떠올라 펼쳐지는 짐 (tome.ts 가 움직인다). 책의 틀은 책등이 y축, 책배가 +z, 두께가 x 다 */
export interface Loft {
  /** 덮은 채 등에 앉은 자리 (at 은 책등의 가운데) */
  seat: Seat
  /** 책등에서 덮은 책의 가운데까지, 책의 반 높이, 책등에서 두 짝이 도는 경첩까지 */
  middle: number
  tall: number
  hinge: number
  /** 활짝 펼쳤을 때 한 짝이 돈 각과, 떠 있는 동안의 크기 */
  open: number
  size: number
  /** 떠 있는 자리(몸이 선 자리에서 화면의 오른쪽 · 위 · 보는 이 쪽으로), 책등의 위가 향하는 쪽, 책장이 보는 쪽 */
  at: V3
  up: V3
  face: V3
}

/** 이야기책의 치수 (모델 길이): 반 높이, 책등에서 책배까지, 반 두께, 책등에서 두 짝이 도는 경첩까지 */
export const BOOK = { tall: 0.56, wide: 0.78, thick: 0.2, hinge: 0.18 }
/** 책장의 반 높이와 너비, 겉장 가운데에 비워 둔 그림 자리(책등에서 잰 가운데, 반 높이, 반 너비) */
export const PAGE = { tall: BOOK.tall - 0.03, wide: BOOK.wide - 0.038 }
export const OVAL = { at: BOOK.wide * 0.52, tall: 0.3, wide: 0.205 }
/** 등에 진 책은 떠 있을 때보다 작다: 등을 보일 때 머리 · 어깨 · 팔 · 허리 아래가 책 밖으로 나와, 다리 달린 책이 아니라 책을 진 사람으로 보인다 */
const SMALL = 0.64
/** 위가 등에서 떨어진 각과 옆으로 기운 각: 무거운 책이 어깨끈에 매달려 비스듬히 처졌다 */
const HANG = 0.227
const TILT = 0.21
/** 책이 등에 앉은 자리: 책등이 왼팔 쪽, 책배가 오른팔 쪽, 표지 한 짝이 뒤를 본다. 책의 가운데가 높이 1.2, 위 끝이 어깨, 아래 끝이 허리띠 밑이다 */
export const SEAT: Seat = {
  at: [Math.cos(TILT) * (BOOK.wide / 2) * SMALL, 1.2 + Math.sin(TILT) * (BOOK.wide / 2) * SMALL, -0.44],
  turn: times(euler([-HANG, 0, TILT]), euler([0, -Math.PI / 2, 0])),
  size: SMALL,
}

export const PACKS: Record<Pack['model'], Pack> = {
  /** 커다란 이야기책: 배낭처럼 어깨끈에 매달려 흔들린다. 등을 뚫지는 않는다 */
  book: {
    model: 'book', at: [0, 1.47, -0.22],
    nod: [2.4, 0.3, 1, -0.02, 0.2], roll: [1.9, 0.3, 1, -0.16, 0.16], twist: [1.8, 0.35, 0.5, -0.07, 0.07], jolt: [4.4, 0.35, 1, -0.07, 0.07],
    riders: [], grip: [0.175, 1.43, 0.24],
    lie: { turn: [HANG, 0, 0], shift: [0, 0.12, 0.105] },
    // 머리 뒤에서 위로 솟아 뜬다. 머리가 책장 아래쪽 앞에 또렷이 선다: 책의 아래 끝이 정수리에 맞닿으면 짙은 테가 이어져 머리에 얹은 간판으로 보인다.
    // 시선을 따라 멀찍이 물러나 있어, 화면에서는 머리 바로 뒤여도 숙인 몸이나 휘두른 팔에 닿지 않는다
    loft: { seat: SEAT, middle: BOOK.wide / 2, tall: BOOK.tall, hinge: BOOK.hinge, open: 1.28, size: 0.8, at: [0.05, 1.08, -1.45], up: [-0.07, 0.9, -0.42], face: [0, 0.42, 0.9] },
  },
  /** 청동 종: 고리가 어깨뼈 사이에 매달려 책보다 크고 느리게 흔들린다. 까마귀 둘이 앉아 있다 */
  bell: {
    model: 'bell', at: [0.02, 1.655, -0.375],
    nod: [1.5, 0.2, 1.3, -0.3, 0.3], roll: [1.3, 0.2, 1.6, -0.35, 0.35], twist: [1.6, 0.3, 0.7, -0.4, 0.4], jolt: [3.8, 0.3, 1, -0.07, 0.07],
    riders: [[0.192, 1.629, -0.548], [-0.14, 1.463, -0.667]], grip: [0.175, 1.43, 0.24],
  },
}
/** 주소 끝의 ?pack=bell 이면 종, 아니면 책 */
export const packFrom = (search: string): Pack => PACKS[new URLSearchParams(search).get('pack') === 'bell' ? 'bell' : 'book']
