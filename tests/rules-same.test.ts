import { expect, it } from 'vitest'

import { playFor } from '../src/dev/bot'
import { freshMeta } from '../src/game/meta'
import { Run } from '../src/game/run'

/**
 * 데모에서만 켜는 규칙(Rules)을 더할 때, 끈 판이 전과 똑같은지 가린다.
 * 씨앗 셋으로 봇이 3분씩 논 자취를 30초마다 한 값으로 줄여 적어 둔다. 1초마다의 자리 · 체력 · 신앙 · 레벨 · 적의 수와, 그때까지 난수를 부른 수가 들어간다.
 * 지금 게임의 규칙이나 숫자를 일부러 바꾼 것이면 새 값으로 고친다. 데모의 칸을 더하다가 떨어지면 끈 판까지 바뀐 것이다
 */
const KEPT: Record<number, string> = {
  1: 'yw17um yeeldc 1dcls4f 1xbxjtb pzyel3 vpmyzs',
  2: '1ibtqd1 1mn8529 pnwgaq 1jfzjw0 132qlhf 874kou',
  3: '5bkpcn sb13kj dqtt3o 1e81goq 17l7k7o 15yaud5',
}

function trace(seed: number) {
  let s = seed >>> 0
  let calls = 0
  const run = new Run(freshMeta(), () => {
    calls++
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  })
  const out: string[] = []
  let sum = 0x811c9dc5
  for (let sec = 1; sec <= 180; sec++) {
    playFor(run, 1)
    const h = run.hero
    const line = [h.x.toFixed(3), h.y.toFixed(3), h.hp.toFixed(3), run.meta.faith.toFixed(3), run.level, run.foes.length, calls].join()
    for (let i = 0; i < line.length; i++) sum = Math.imul(sum ^ line.charCodeAt(i), 0x01000193) >>> 0
    if (sec % 30 === 0) out.push(sum.toString(36))
  }
  return out.join(' ')
}

for (const seed of [1, 2, 3])
  it(`데모의 규칙을 끈 판은 전과 똑같이 돈다 (씨앗 ${seed})`, { timeout: 120_000 }, () => {
    expect(trace(seed)).toBe(KEPT[seed])
  })
