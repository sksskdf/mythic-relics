import { describe, expect, it } from 'vitest'

import { botShop, playFor } from '../src/dev/bot'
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

/** 봇이 처음부터 세계를 걷는다: 몇 분 만에 몇 번째 수호자까지 이기는지 */
export function campaign(seed: number, minutes: number) {
  const meta = freshMeta()
  meta.firstPower = powerOf(meta)
  const run = new Run(meta, seeded(seed))
  const log: { min: number; x: number; y: number; best: number; lives: number; faith: number; level: number; region: number }[] = []
  const wins: number[] = []
  for (let min = 1; min <= minutes; min++) {
    const before = meta.best
    playFor(run, 60)
    if (meta.best > before) wins.push(min)
    log.push({ min, x: Math.round(run.hero.x), y: Math.round(run.hero.y), best: meta.best, lives: run.life, faith: Math.round(meta.total), level: run.level, region: run.region })
  }
  botShop(meta)
  return { meta, log, wins, run }
}

describe('성장 곡선 (봇)', { timeout: 600_000 }, () => {
  it('첫 목숨에는 첫 수호자를 못 이기고, 8분 안에는 이긴다', () => {
    for (const seed of [1, 2, 3]) {
      const { log, wins } = campaign(seed, 8)
      const first = log.find((l) => l.best >= 1)
      expect(first, `씨앗 ${seed}: ${JSON.stringify(log)}`).toBeTruthy()
      expect(first!.lives, `씨앗 ${seed}: ${JSON.stringify(log)}`).toBeGreaterThan(1)
      expect(wins[0]).toBeLessThanOrEqual(8)
    }
  })

  it('30분이면 네 번째 수호자까지 이기고, 되풀이할수록 전투력이 몇 배로 커진다', () => {
    const { meta, log } = campaign(7, 30)
    expect(meta.best, JSON.stringify(log)).toBeGreaterThanOrEqual(4)
    expect(powerOf(meta) / meta.firstPower).toBeGreaterThan(5)
  })
})
