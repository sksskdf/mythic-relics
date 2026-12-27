import { describe, expect, it } from 'vitest'

import { crowdRun, DT, RULES, stageRun, startOf, trip, type Fist } from './fist-run'

/** 책을 꽂고 재는 판 (#369): 단계 하나만 도는 판이 늘 같은 데서 시작하나, 세는 것이 맞나. 책이 든 판의 값은 여기서도 보지 않는다. 여러 판을 돌려 적는 명령은 fist-rulers.test.mjs 가 본다 */

const BARE: Fist = { book: [] }

describe('단계 하나만 도는 판', { timeout: 30_000 }, () => {
  /** 첫 걸음을 마친 때의 주인공과 떼의 자리. pace 는 한 걸음에 걷는 길이다 */
  const opening = (seed: number, stage: number, fist: Fist = BARE, at = startOf(seed, stage)) => {
    let out = { hero: { x: 0, y: 0 }, pace: 0, foes: [] as { kind: string; x: number; y: number }[] }
    stageRun(seed, stage, fist, '봇', '컴퓨터', { at, long: DT / 2, watch: (run) => (out = { hero: { x: run.hero.x, y: run.hero.y }, pace: run.stats().speed * DT, foes: run.foes.map(({ kind, x, y }) => ({ kind, x, y })) }) })
    return out
  }
  it('빈손으로 이어 온 판이 그 단계에 들어선 자리에서 시작한다', () => {
    const legs = trip(3, BARE)
    expect(legs.map((l) => [l.stage, l.done])).toEqual([0, 1, 2, 3, 4].map((stage) => [stage, true]))
    for (const stage of [1, 2, 3, 4]) {
      const [at, { hero, pace }] = [startOf(3, stage)!, opening(3, stage)]
      expect(at).toEqual(legs[stage - 1]!.to)
      expect(Math.hypot(hero.x - at.x, hero.y - at.y), `단계 ${stage}`).toBeLessThan(pace + 1e-9)
    }
  })
  it('같은 씨앗과 단계면 주먹이 달라도 떼가 같은 데에 처음 서고, 씨앗이나 단계가 다르면 다른 데에 선다', () => {
    const seen = new Set<string>()
    for (const seed of [1, 2])
      for (const stage of [1, 2, 3, 4]) {
        const open = opening(seed, stage)
        expect(open.foes.length).toBe([16, 24, 20, 28][stage - 1])
        for (const fist of [{ ...BARE, power: 2 }, { ...BARE, reach: 66 }]) expect(opening(seed, stage, fist)).toEqual(open)
        // 주인공에게서 본 자리
        seen.add(open.foes.map((f) => `${(f.x - open.hero.x).toFixed(1)} ${(f.y - open.hero.y).toFixed(1)}`).join())
      }
    expect(seen.size).toBe(8)
    // 자리가 달라서가 아니다: 한자리에서 시작해도 씨앗이 다르면 떼가 다른 데에 선다
    const here = startOf(1, 2)
    expect(new Set([1, 2, 3].map((seed) => JSON.stringify(opening(seed, 2, BARE, here).foes))).size).toBe(3)
  })
  it('같은 판을 두 벌 돌면 한 칸도 안 다르다', () => {
    expect(stageRun(2, 1, BARE)).toEqual(stageRun(2, 1, BARE))
    expect(stageRun(2, 1, { ...BARE, power: 2 })).not.toEqual(stageRun(2, 1, BARE))
  })
  it('시작 자리가 없는 씨앗이면 못 끝낸 판이다', () => {
    expect(stageRun(1, 4, BARE, '봇', '컴퓨터', { at: null }).done).toBe(false)
  })
})

describe('한 판에서 세는 것', { timeout: 30_000 }, () => {
  it('책을 적으면 빈 책이라도 구슬이 없는 조각만의 판이다', () => {
    const most = (fist: Fist) => {
      let n = 0
      crowdRun(1, fist, '봇', '컴퓨터', { watch: ({ gems }) => void (n = Math.max(n, gems.length)) })
      return n
    }
    expect([most(BARE), most({}) > 0]).toEqual([0, true])
  })
  it('책을 꽂을 데가 없는 판에 책을 주면 던진다: 빈손의 값이 책의 이름으로 적히지 않게', () => {
    expect(() => crowdRun(1, { book: ['mjolnir'] }, '봇', '컴퓨터', { rules: RULES })).toThrow('꽂을 데가 없는')
  })
  it('시간 안에 못 끝내면 그때까지의 수와 함께 못 끝냈다고 적고, 이어 도는 판은 거기서 멈춘다', () => {
    const t = crowdRun(1, BARE, '봇', '컴퓨터', { long: 3 })
    expect([t.done, Math.abs(t.sec - 3) < DT * 1.01, t.fists > 0]).toEqual([false, true, true])
    // 못 끝낸 단계는 다음 단계를 시작할 자리도 없다
    expect(trip(1, BARE, '봇', '컴퓨터', { long: 6 }).map((l) => [l.done, !!l.to])).toEqual([[true, true], [false, false]])
  })
  it('책을 단계마다 적으면 책이 있는 단계까지만 간다', () => {
    expect(trip(1, BARE, '봇', '컴퓨터', { books: [[], [], []] }).map((l) => [l.stage, l.done])).toEqual([[0, true], [1, true], [2, true]])
  })
  it('주먹 사이가 0.6초를 넘은 몫과, 니케가 채운 체력을 따로 적는다', () => {
    const all: number[] = []
    for (const seed of [2, 5]) {
      let step = 0
      const at: number[] = []
      // 걸음마다 체력 2%를 채운 척한다
      const t = stageRun(seed, 1, BARE, '봇', '컴퓨터', {
        watch: (run, events) => {
          step++
          for (const e of events) if (e.type === 'swing') at.push(step * DT)
          run.events.push({ type: 'fistHeal', x: 0, y: 0, amt: 0.02 })
        },
      })
      const gaps = at.slice(1).map((v, i) => v - at[i]!)
      all.push(...gaps)
      expect([at.length, t.done]).toEqual([t.fists, true])
      expect(t.slow).toBeCloseTo(gaps.filter((v) => v > 0.6 + 1e-9).length / gaps.length, 9)
      // 마지막 걸음에 넣은 것은 거둘 걸음이 없다
      expect(t.healed).toBeCloseTo((step - 1) * 0.02, 6)
      expect(t.lost).toBe(stageRun(seed, 1, BARE).lost)
    }
    // 문턱의 양쪽에 붙은 틈이 다 든 판들이다. 규칙이 바뀌어 없어지면 다른 씨앗을 고른다
    expect([all.some((v) => v > 0.5 && v < 0.6 - 1e-9), all.some((v) => v > 0.6 + 1e-9 && v < 0.7)]).toEqual([true, true])
  })
})
