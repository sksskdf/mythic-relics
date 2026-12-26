import { Run } from '../src/game/run'
import { openBear } from '../src/look3d/intro/begin'
import { nightMeta, REGION } from '../src/look3d/start'

/** 곰과의 싸움이 막 넘어온 판 (시험들이 함께 쓴다) */
export const LEVEL = 24
export function openRun(seed: number) {
  let s = seed >>> 0
  const rand = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32
  const { carry: _, ...meta } = nightMeta()
  const run = new Run(meta, rand, undefined, { thor: { kills: 40 }, sure: true, prelude: true })
  openBear(run, REGION, LEVEL)
  return run
}
