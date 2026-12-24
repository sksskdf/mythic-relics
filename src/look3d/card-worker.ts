import { nameOf } from './card'

/** 그래픽을 먼저 켜고 카드의 이름을 알려 준다 (card.ts) */
postMessage(typeof OffscreenCanvas === 'undefined' ? null : nameOf(new OffscreenCanvas(1, 1)))
