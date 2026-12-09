import { describe, expect, it } from 'vitest'

import { botShop, playRun } from '../src/dev/bot'
import { freshMeta, powerOf } from '../src/game/meta'
import { Run } from '../src/game/run'

/** 씨앗을 고정한 난수 (판마다 같은 결과) */
function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

/** 봇이 처음부터 원정을 되풀이한다: 몇 분 만에 몇 깊이까지 가는지 */
export function campaign(seed: number, minutes: number) {
  const rand = seeded(seed)
  const meta = freshMeta()
  meta.firstPower = powerOf(meta)
  const log: { depth: number; win: boolean; t: number; total: number }[] = []
  let total = 0
  while (total < minutes * 60) {
    const run = new Run(meta, Math.min(meta.best + 1, meta.depth), rand)
    playRun(run)
    total += run.t
    log.push({ depth: run.depth, win: !!run.result?.win, t: run.t, total })
    botShop(meta)
    meta.depth = meta.best + 1
  }
  return { meta, log }
}

describe('성장 곡선 (봇)', { timeout: 300_000 }, () => {
  it('첫 수호자는 첫 판에는 어렵고, 8분 안에는 이긴다', () => {
    for (const seed of [1, 2, 3]) {
      const { log } = campaign(seed, 8)
      expect(log[0]!.win).toBe(false)
      const firstWin = log.find((r) => r.win)
      expect(firstWin, `씨앗 ${seed}: ${JSON.stringify(log)}`).toBeTruthy()
      expect(firstWin!.total).toBeLessThan(8 * 60)
    }
  })

  it('30분이면 깊이 4까지 이기고, 되풀이할수록 전투력이 몇 배로 커진다', () => {
    const { meta, log } = campaign(7, 30)
    expect(meta.best, JSON.stringify(log.map((r) => [r.depth, r.win, Math.round(r.total)]))).toBeGreaterThanOrEqual(4)
    expect(powerOf(meta) / meta.firstPower).toBeGreaterThan(5)
  })
})
