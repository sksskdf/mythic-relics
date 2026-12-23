import type { V3 } from './models/clay'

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
  riders: readonly [V3, V3]
  /** 손이 쥐는 끈의 자리 (선 자세에서) */
  grip: V3
}

export const PACKS: Record<Pack['model'], Pack> = {
  /** 커다란 이야기책: 배낭처럼 등에 납작하게 붙어, 어깨의 고리에 매달려 흔들린다. 등을 뚫지는 않는다 */
  book: {
    model: 'book', at: [0, 1.47, -0.22],
    nod: [2.4, 0.3, 1, -0.02, 0.2], roll: [1.9, 0.3, 1, -0.16, 0.16], twist: [1.8, 0.35, 0.5, -0.07, 0.07], jolt: [4.4, 0.35, 1, -0.07, 0.07],
    riders: [[0, 1.47, -0.22], [0, 1.47, -0.22]], grip: [0.175, 1.43, 0.24],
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
