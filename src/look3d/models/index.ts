import type { Clay } from './clay'
import { birch, goat, troll, wolf } from './straw'
import { crouch, elite, leafMask, shrine } from './wild'
import { grass, leaf, marker, stone, straw, tree } from './woods'

/** 숲에 세우는 나무의 키와 밑동 굵기 (미터). 가는 셋은 우듬지가 화면에 보이는 자리(길의 아래쪽)에 드문드문 선다 */
export const TREES = [
  { height: 13, radius: 0.2 },
  { height: 12.5, radius: 0.16 },
  { height: 12, radius: 0.18 },
  { height: 11.5, radius: 0.22 },
  { height: 11, radius: 0.15 },
  { height: 11, radius: 0.1 },
  { height: 10, radius: 0.09 },
  { height: 9, radius: 0.08 },
] as const
export const SLIM_FROM = 5
export const TALLEST = 13

/** 모델마다 빚는 법과, 빚은 뒤 점을 하나로 모으는 칸 크기 (0이면 그대로) */
export const MODELS: Record<string, { make: () => Clay; gather: number }> = {
  ...Object.fromEntries(TREES.map((t, i) => [`tree${i}`, { make: () => tree(i, t.height, t.radius), gather: 0 }])),
  ...Object.fromEntries([0, 1, 2, 3].map((i) => [`grass${i}`, { make: () => grass(i), gather: 0 }])),
  ...Object.fromEntries([1, 2, 3, 4].map((i) => [`stone${i}`, { make: () => stone(i), gather: 0 }])),
  ...Object.fromEntries([0, 1, 2].map((i) => [`leaf${i}`, { make: () => leaf(i), gather: 0 }])),
  goat: { make: goat, gather: 0.045 },
  wolf: { make: wolf, gather: 0.045 },
  birch: { make: birch, gather: 0.045 },
  troll: { make: troll, gather: 0.06 },
  crouch: { make: crouch, gather: 0.045 },
  eliteGoat: { make: () => elite('goat'), gather: 0.05 },
  eliteTroll: { make: () => elite('troll'), gather: 0.06 },
  leafMask: { make: leafMask, gather: 0 },
  shrine: { make: shrine, gather: 0 },
  straw: { make: straw, gather: 0 },
  marker: { make: marker, gather: 0 },
}
