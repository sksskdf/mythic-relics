import { bakePart } from './hero'

/** 켤 때 주인공의 부품을 빚는 워커. 이름을 받아 다 빚은 점들을 돌려준다 */
addEventListener('message', (e: MessageEvent<{ name: string; coarse: number }>) => {
  const baked = bakePart(e.data.name, e.data.coarse)
  postMessage(baked, { transfer: Object.values(baked).map((a: Float32Array | Uint32Array | Uint8Array) => a.buffer) })
})
