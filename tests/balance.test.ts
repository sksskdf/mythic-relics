import { describe, expect, it } from 'vitest'

import { botMove, botPick, botRevive, botShop, playFor } from '../src/dev/bot'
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
  it('첫 수호자는 6분 안에 이기고, 첫 목숨에 세계 끝까지 가지는 않는다', () => {
    for (const seed of [1, 2, 3]) {
      const { log, wins } = campaign(seed, 8)
      const first = log.find((l) => l.best >= 1)
      expect(first, `씨앗 ${seed}: ${JSON.stringify(log)}`).toBeTruthy()
      expect(wins[0]).toBeLessThanOrEqual(6)
      // 첫 목숨에 세계 끝(10지역)까지 가지는 않는다 (빌드가 잘 잡힌 판은 7지역쯤까지 내달린다)
      const life1 = log.filter((l) => l.lives === 1)
      expect(Math.max(...life1.map((l) => l.best)), `씨앗 ${seed}: ${JSON.stringify(log)}`).toBeLessThan(8)
    }
  })

  it('30분이면 네 번째 수호자까지 이기고, 되풀이할수록 전투력이 몇 배로 커진다', () => {
    const { meta, log } = campaign(7, 30)
    expect(meta.best, JSON.stringify(log)).toBeGreaterThanOrEqual(4)
    expect(powerOf(meta) / meta.firstPower).toBeGreaterThan(5)
  })
})

/** 봇이 걸으며 합성을 몇 번, 언제 하는지 (fuse가 거짓이면 합성 창에서 늘 '나중에') */
function fuseRun(seed: number, minutes: number, fuse = true) {
  const meta = freshMeta()
  meta.firstPower = powerOf(meta)
  const run = new Run(meta, seeded(seed))
  const lives: { reach: number; fused: number }[] = [{ reach: 0, fused: 0 }]
  let first = 0
  while (run.t < minutes * 60) {
    if (run.picking) run.choose(fuse ? botPick(run.picking, run) : (run.picking.find((o) => o.id === 'later') ?? botPick(run.picking, run)))
    run.move = botMove(run)
    run.step(1 / 30)
    const cur = lives[lives.length - 1]!
    cur.reach = Math.max(cur.reach, run.region)
    for (const e of run.events) {
      if (e.type === 'fuse') {
        cur.fused++
        if (!first) first = run.t
      }
      if (e.type === 'revive') {
        lives.push({ reach: 0, fused: 0 })
        botRevive(run)
      }
    }
    run.events.length = 0
  }
  return { meta, lives, first }
}

describe('합성 순환 (봇, 숨은 유적·비밀 신단에 들르지 않는 기본 길)', { timeout: 600_000 }, () => {
  it('첫 합성은 1.5~9분 사이, 두 번째 지역까지 간 목숨의 절반 넘게 합성한다', () => {
    let fusedLives = 0
    let deepLives = 0
    for (const seed of [1, 2, 3]) {
      const { lives, first } = fuseRun(seed, 15)
      expect(first, `씨앗 ${seed}`).toBeGreaterThan(90)
      expect(first, `씨앗 ${seed}`).toBeLessThan(540)
      // 마지막 목숨은 아직 진행 중이라 뺀다
      for (const l of lives.slice(0, -1).filter((l) => l.reach >= 2)) {
        deepLives++
        if (l.fused) fusedLives++
      }
    }
    expect(fusedLives / Math.max(1, deepLives)).toBeGreaterThan(0.5)
  })

  it('합성하는 봇이 합성을 늘 미루는 봇보다 멀리 간다', () => {
    let on = 0
    let off = 0
    for (const seed of [1, 2]) {
      on += fuseRun(seed, 20).meta.best
      off += fuseRun(seed, 20, false).meta.best
    }
    expect(on).toBeGreaterThan(off)
  })
})
