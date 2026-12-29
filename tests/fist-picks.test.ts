import { describe, expect, it } from 'vitest'

import { LAST, lastShard, SHARD_IDS, Shards, type ShardId } from '../src/game/shards'
import { BOOKS, booksOf, CELLS, costOf, fastest, gather, halves, judge2, judge3, judge4, judge5, judge6, judge7, JUDGES, lineOf, pathOf, pathsFrom, PICKERS, PLANS, punchKey, PUNCHES, rowsOf, seeing, sharesOf, shownBy, SIXES, spentBy, stagesOf, sumsFrom, SWEEPS, tableOf, type Cell, type Held, type Punch, type Row, type Verdict, type Who } from './fist-picks'

/** 유물의 값을 재는 셈이 옳게 고르고, 더하고, 가르나 (#356). 판은 하나도 돌리지 않는다: 손셈의 식과 꾸민 줄로만 본다 */

const count = (held: Held, id: ShardId) => held.filter((x) => x === id).length
const sum = (list: Iterable<number>) => [...list].reduce((a, b) => a + b, 0)
function seeded(seed: number) {
  let s = seed >>> 0
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32
}

// ===== 손셈 =====
/** 조각마다의 세기(주먹의 배). #304의 유물의 표 그대로이고, 여기서는 손셈에만 쓴다 */
const POWER = { mjolnir: [0, 0.5, 0.6, 0.7], aegis: [0, 0.3, 0.4, 0.5], hermes: [0, 0.5, 0.6, 0.7], nike: [0, 0.5, 0.6, 0.7] } as const
/** 단계마다 치울 것: 작은 놈 · 큰 놈 · 큰 놈의 대수 */
type Load = readonly [small: number, big: number, hits: number]
const ST: readonly Load[] = [[0, 0, 0], [32, 0, 0], [49, 1, 15], [60, 0, 0], [64, 1, 30], [0, 1, 120]]
/** 「떼」에서 치울 것은 책과 상관없이 작은 놈 서른둘이다 */
const CROWD: Load = [32, 0, 0]
/** #356에 적힌 식. 도구가 옳게 더하고 고르는지 볼 때만 쓴다 */
function hand(book: Held, [s, b, T]: Load = ST[book.length]!) {
  const n = (id: ShardId) => count(book, id)
  const S = { mjolnir: POWER.mjolnir[n('mjolnir')]!, aegis: POWER.aegis[n('aegis')]!, hermes: POWER.hermes[n('hermes')]!, nike: POWER.nike[n('nike')]! }
  const f = 1 + 0.25 * book.length + 0.25 * n('megingjord')
  const kill = (many: number, power: number) => many * Math.min(1, (power * f) / 4)
  const k = kill(4.6, 1) + (n('megingjord') ? kill(3.4, 0.5) : 0) + kill([0, 1, 2, 4][n('mjolnir')]!, S.mjolnir)
    + kill((book[0] === 'aegis' ? [0, 3.5, 7, 7] : [0, 2, 4, 4])[n('aegis')]!, S.aegis)
    + kill([0, 1, 4, 6][n('hermes')]!, S.hermes) + (n('nike') ? kill(4, S.nike) : 0)
  const hit = f * (1 + S.mjolnir + S.aegis + S.hermes + S.nike)
  return (s ? s / k : 0) + b * Math.ceil(T / hit - 1e-9)
}
/** 주먹마다 제 단계를 치우는 손셈 (PUNCHES 의 차례) */
const HAND = Float64Array.from(PUNCHES, (p) => hand(p.book))
/** 아무거나 집는 사람이 단계마다 드는 손셈 */
const ANY = stagesOf(sharesOf(PICKERS.아무거나), HAND)
/** 단계 2에서 4까지, 아무거나의 평균은 두고 그 둘레의 차이만 k 배로 한 손셈 */
const bent = (k: number) => PUNCHES.map((p, i) => (p.stage > 1 && p.stage < LAST ? ANY[p.stage - 1]! + k * (HAND[i]! - ANY[p.stage - 1]!) : HAND[i]!))
/** 버릇 넷의 벌어짐이 꼭 want 가 되게, 모든 주먹에 같은 수를 더한 손셈 */
const spread = (want: number) => {
  const habits = (['늘 키우기', '늘 짝', '늘 새것', '가장 가까운 것'] as const).map((who) => sum(stagesOf(sharesOf(PICKERS[who]), HAND)))
  const [low, high] = [Math.min(...habits), Math.max(...habits)]
  return HAND.map((c) => c + ((high - low) / want - low) / LAST)
}

// ===== 꾸민 줄 =====
/** 칸마다 정한 판을 채운 줄. i 는 그 칸이 목록의 몇째인가 */
type Fake = (cell: Cell, seed: number, i: number) => number
const made = (cells: readonly Cell[], fists: Fake, lost: Fake = () => 0, first = 1): Row[] =>
  cells.flatMap((cell, i) => {
    const { runs, ...where } = cell
    return Array.from({ length: runs }, (_, k) => ({ ...where, seed: first + k, done: true, fists: fists(cell, first + k, i), sec: 1, lost: lost(cell, first + k, i) }))
  })
/** 자 4의 표를 채운 줄. 자 5와 6도 이것을 본다 */
const table = (cost: ArrayLike<number>) => made(CELLS[4], (_, __, i) => cost[i]!)
/** 문턱만 볼 때는 다시 뽑기를 줄인다 */
const FEW = { times: 20 }
/** 자마다 손셈으로 채운 줄. 자 2는 손셈으로 볼 근거가 없어 이어가 8할 든다고 둔다 */
const FULL = {
  2: () => made(CELLS[2], (c) => (c.how === '이어' ? 8 : 10)),
  3: () => made(CELLS[3], (c) => hand(c.book, CROWD)),
  4: () => table(HAND),
  5: () => table(HAND),
  6: () => table(HAND),
  7: () => [...made(CELLS[7], () => hand([], ST[4])), ...table(HAND)],
}
const RULERS = [2, 3, 4, 5, 6, 7] as const

describe('갈래: 나올 수 있는 책과 주먹', { timeout: 120_000 }, () => {
  it('다섯 조각까지의 책은 594권이고, 서로 다른 주먹은 단계마다 3 · 15 · 36 · 79 · 160가지다', () => {
    expect([1, 2, 3, 4, 5].map((n) => booksOf(n).length)).toEqual([3, 15, 54, 179, 594])
    expect([1, 2, 3, 4, 5].map((n) => PUNCHES.filter((p) => p.stage === n).length)).toEqual([3, 15, 36, 79, 160])
    expect(new Set(PUNCHES.map((p) => p.key)).size).toBe(293)
    for (const b of BOOKS) expect(b.path.map((p) => PUNCHES[p]!.key)).toEqual([1, 2, 3, 4, 5].map((n) => punchKey(b.held.slice(0, n))))
  })
  it('큰 몬스터의 조각까지 여섯 칸이 찬 책의 서로 다른 주먹은 115가지다', () => {
    expect(SIXES.length).toBe(115)
    expect(new Set(SIXES.map((p) => p.key)).size).toBe(115)
    expect(SIXES.every((p) => p.stage === 6 && p.book.length === 6 && punchKey(p.book) === p.key && lastShard(p.book.slice(0, 5)) === p.book[5])).toBe(true)
  })
  it('책마다의 몫은 `Shards` 를 운에 맡기고 셋을 1/3씩 4만 번 집어 본 것과 맞는다', () => {
    expect(sum(BOOKS.map((b) => b.share))).toBeCloseTo(1, 9)
    const rand = seeded(7)
    const seen = new Map(BOOKS.map((b) => [b.held.join(), 0]))
    const N = 40_000
    for (let i = 0; i < N; i++) {
      const s = new Shards(rand)
      while (s.held.length < LAST) s.take(s.rise()![Math.floor(rand() * 3)]!)
      expect(seen.has(s.held.join())).toBe(true)
      seen.set(s.held.join(), seen.get(s.held.join())! + 1)
    }
    // 카이제곱: 몫이 맞으면 593 안팎이고 표준편차가 34다
    const off = sum(BOOKS.map((b) => (seen.get(b.held.join())! - N * b.share) ** 2 / (N * b.share)))
    expect(off).toBeGreaterThan(593 - 5 * 34)
    expect(off).toBeLessThan(593 + 5 * 34)
  })
  it('이어 터지는 셋이 처음 나온 차례와 다섯 유물의 개수가 같으면 같은 주먹이다', () => {
    const same = (a: Held, b: Held) => punchKey(a) === punchKey(b)
    expect(same(['mjolnir', 'aegis', 'mjolnir', 'nike'], ['mjolnir', 'nike', 'mjolnir', 'aegis'])).toBe(true)
    expect(same(['mjolnir', 'aegis'], ['aegis', 'mjolnir'])).toBe(false)
    expect(same(['mjolnir', 'mjolnir', 'aegis'], ['mjolnir', 'aegis', 'aegis'])).toBe(false)
  })
  it('자 2와 3의 책은 모두 솟는 규칙으로 나온다. 셋을 하나씩 든 책은 나오지 않는다', () => {
    const can = new Set([1, 2, 3, 4].flatMap((n) => booksOf(n).map((b) => b.held.join())))
    for (const { book } of [...CELLS[2], ...CELLS[3]]) expect(can.has(book.join()), book.join()).toBe(true)
    expect(booksOf(3).filter((b) => (['mjolnir', 'aegis', 'hermes'] as const).every((id) => b.held.includes(id)))).toEqual([])
  })
  it('자마다 돌 판이 #304의 6절을 글로 옮겨 적은 것과 한 칸도 안 다르다', () => {
    const SIGNS: Record<string, ShardId> = { 묠: 'mjolnir', 아: 'aegis', 신: 'hermes' }
    const cells = (walk: string, how: string, runs: number, books: string) => books.split(' · ').map((b) => ({ ruler: '떼', walk, how, book: [...b].map((c) => SIGNS[c]), runs }))
    const linked = '묠아 · 아묠 · 묠신 · 신묠 · 아신 · 신아 · 묠아묠신 · 묠신묠아 · 아묠아신 · 아신아묠 · 신묠신아 · 신아신묠'
    expect(CELLS[2]).toEqual([...cells('봇', '이어', 96, linked), ...cells('봇', '함께', 96, linked)])
    const turned = '묠묠아아 · 아아묠묠 · 묠묠신신 · 신신묠묠 · 아아신신 · 신신아아'
    expect(CELLS[3]).toEqual([...cells('봇', '이어', 96, turned), ...cells('화살표', '이어', 480, turned)])
    // 나올 수 있는 주먹마다 한 칸이고, 꽂은 수가 곧 단계다
    expect(CELLS[4].map(({ book, ...c }) => c)).toEqual(CELLS[4].map(({ book }) => ({ ruler: '한 판', walk: '봇', how: '이어', stage: book.length, runs: 192 })))
    expect(CELLS[4].map((c) => punchKey(c.book)).sort()).toEqual([1, 2, 3, 4, 5].flatMap((n) => [...new Set(booksOf(n).map((b) => punchKey(b.held)))]).sort())
    const bare = { ruler: '한 판', how: '이어', book: [], stage: 4 }
    expect(CELLS[7]).toEqual([{ ...bare, walk: '봇', runs: 192 }, { ...bare, walk: '화살표', runs: 48 }])
  })
  it('재는 판의 수가 #304의 표와 같다', () => {
    const runs = (cells: readonly Cell[], walk?: string) => sum(cells.filter((c) => !walk || c.walk === walk).map((c) => c.runs))
    expect([runs(CELLS[2]), runs(CELLS[3], '봇'), runs(CELLS[3], '화살표')]).toEqual([2304, 576, 2880])
    expect([runs(CELLS[4].filter((c) => c.stage! < 5)), runs(CELLS[4].filter((c) => c.stage === 5))]).toEqual([25_536, 30_720])
    expect([runs(CELLS[7], '봇'), runs(CELLS[7], '화살표')]).toEqual([192, 48])
  })
  it('재는 명령마다 돌 칸이 #304의 6절과 9절을 옮겨 적은 것과 같다', () => {
    // 자마다 제 칸을 돈다
    expect([PLANS.자2, PLANS.자3, PLANS.자4, PLANS.자7]).toEqual([CELLS[2], CELLS[3], CELLS[4], CELLS[7]])
    const bare = { how: '이어', book: [] }
    expect(PLANS.빈손).toEqual([{ ...bare, ruler: '떼', walk: '봇', runs: 96 }, { ...bare, ruler: '떼', walk: '화살표', runs: 480 }, ...[1, 2, 3, 4, 5].map((stage) => ({ ...bare, ruler: '한 판', walk: '봇', stage, runs: 192 }))])
    // 큰 몬스터 맞추기: 단계 5의 160가지를 네 판씩
    expect(PLANS.맞추기).toEqual(CELLS[4].filter((c) => c.stage === 5).map((c) => ({ ...c, runs: 4 })))
    expect(PLANS.맞추기.length).toBe(160)
    // 확인 판은 집는 사람 일곱이고, 자 4의 칸에는 하나도 앉지 않는다
    const people: Who[] = ['보고', '거꾸로', '아무거나', '늘 키우기', '늘 짝', '늘 새것', '가장 가까운 것']
    expect(PLANS.확인).toEqual([['봇', 192], ['화살표', 48]].flatMap(([walk, runs]) => people.map((who) => ({ ...bare, ruler: '이어 도는 판', walk, who, runs }))))
  })
  it('훑기는 다섯 조각까지의 293가지와 여섯 칸 책의 115가지를 다 돌고, 이어 터지는 유물이 둘 이상인 재는 책은 함께 터지는 판도 돈다', () => {
    const [one, both] = [SWEEPS.filter((s) => !s.together), SWEEPS.filter((s) => s.together)].map((list) => list.map((s) => punchKey(s.book)))
    expect(one).toEqual([...PUNCHES, ...SIXES].map((p) => p.key))
    const linked = PUNCHES.filter((p) => new Set(p.book.filter((id) => ['mjolnir', 'aegis', 'hermes'].includes(id))).size > 1)
    expect([one!.length, both]).toEqual([408, linked.map((p) => p.key)])
    // 자 2가 함께로 도는 책이 다 들어 있다
    for (const { book } of CELLS[2]) expect(both).toContain(punchKey(book))
  })
})

describe('손셈의 식을 표 대신 넣으면 손셈의 값이 그대로 나온다', { timeout: 120_000 }, () => {
  it('집는 사람마다 다섯 단계의 합', () => {
    const five = judge5(FULL[5](), FEW)
    const six = judge6(FULL[6](), FEW)
    const near = (notes: Record<string, number>, names: string[]) => names.map((n) => notes[n]!.toFixed(1))
    expect(near(five.notes, ['아무거나', '보고', '거꾸로'])).toEqual(['105.4', '93.6', '118.1'])
    // 적기만 하는 사람. 난수로 6만 번 집어 따로 센 값은 103.48 ± 0.02다
    expect(near(five.notes, ['눈으로 읽는 사람'])).toEqual(['103.5'])
    expect(near(six.notes, ['늘 키우기', '늘 짝', '늘 새것', '가장 가까운 것', '보고'])).toEqual(['110.2', '107.1', '101.8', '105.4', '93.6'])
    // 자 5의 문턱 곁에 적힌 손셈은 2.7주먹과 20%, 자 6의 것은 벌어짐 10% 안이다
    expect(five.marks.map((k) => k.value.toFixed(2))).toEqual(['2.65', '0.21'])
    expect(six.marks.map((k) => k.value.toFixed(3))).toEqual(['0.082', '0.088'])
    expect([2, 3, 4].map((k) => five.notes[`단계 ${k}에서 덜 든 주먹`]!).reduce((a, b) => a + b) / 3).toBeCloseTo(five.marks[0]!.value, 9)
    expect([five.ok, six.ok]).toEqual([true, true])
  })
  it('홀수 씨앗의 표로 고르고 짝수 씨앗의 표로 센 것과, 바꿔서 한 번 더 한 것을 평균한다', () => {
    // 짝수 씨앗의 표는 홀수 씨앗의 표를 단계 안에서 거꾸로 늘어놓고 반 곱을 더한 것이다
    const turned = HAND.map((_, i) => {
      const at = PUNCHES.flatMap((p, k) => (p.stage === PUNCHES[i]!.stage ? [k] : []))
      return 1.5 * HAND[at[at.length - 1 - at.indexOf(i)]!]!
    })
    const cross = (pick: Float64Array, score: Float64Array) => {
      const [see, back, any] = (['보고', '거꾸로', '아무거나'] as const).map((who) => stagesOf(sharesOf(PICKERS[who], pick), score)) as [number[], number[], number[]]
      return { see: sum(see), front: (any[1]! + any[2]! + any[3]! - see[1]! - see[2]! - see[3]!) / 3, rear: 1 - sum(see) / sum(back) }
    }
    const [x, y] = [cross(HAND, turned), cross(turned, HAND)]
    expect(Math.abs(x.front - y.front)).toBeGreaterThan(0.1)
    expect([seeing(HAND, turned), seeing(turned, HAND)].map((v) => v.front.toFixed(9))).toEqual([x, y].map((v) => v.front.toFixed(9)))
    for (const first of [1, 1001]) {
      const rows = made(CELLS[4], (_, seed, i) => (seed % 2 ? HAND : turned)[i]!, undefined, first)
      const [five, six] = [judge5(rows, { ...FEW, first }), judge6(rows, { ...FEW, first })]
      expect(five.marks.map((k) => k.value.toFixed(9))).toEqual([((x.front + y.front) / 2).toFixed(9), ((x.rear + y.rear) / 2).toFixed(9)])
      for (const v of [five, six]) expect(v.notes['보고']).toBeCloseTo((x.see + y.see) / 2, 9)
      // 표를 보지 않는 사람도 두 표로 세어 평균한다
      for (const who of ['늘 키우기', '늘 짝', '늘 새것'] as const) expect(six.notes[who]).toBeCloseTo((sum(stagesOf(sharesOf(PICKERS[who]), HAND)) + sum(stagesOf(sharesOf(PICKERS[who]), turned))) / 2, 9)
      expect(six.notes['가장 가까운 것']).toBeCloseTo(five.notes['아무거나']!, 9)
      // 확인 판의 보고와 거꾸로가 볼 두 표도 같은 줄에서 나온다
      const { why, got } = gather(rows, CELLS[4], first)
      const near = (tables: readonly Float64Array[]) => tables.map((t) => [...t].map((v) => v.toFixed(9)))
      const both = halves(tableOf(got), first)
      expect([why, near(both)]).toEqual([[], near([HAND, turned])])
      // 단계마다 나눠 적는 것도 같은 꼴이다. 세는 표를 바꾸면 고른 것은 그대로고 그 표로 센다
      expect(sum(spentBy('보고', both))).toBeCloseTo((x.see + y.see) / 2, 9)
      expect(near([Float64Array.from(spentBy('보고', both, [both[0].map((v) => v * 2 + 1), both[1].map((v) => v * 2 + 1)]))])).toEqual(near([Float64Array.from(spentBy('보고', both), (v) => v * 2 + 1)]))
    }
  })
  it('가장 빠른 1할은 니케 85%, 첫 칸 아이기스 43%다. 무게를 594권에 똑같이 주면 메긴교르드 93%, 묠니르 49%로 바뀐다', () => {
    const { marks, ok, notes } = judge4(rowsOf(FULL[4]().map((r) => `${JSON.stringify(r)}\n`).join('')), FEW)
    expect(marks.map((k) => [k.who, k.value.toFixed(2)])).toEqual([['nike', '0.85'], ['aegis', '0.43']])
    expect(ok).toBe(true)
    // 적기만 하는 값. 큰 몬스터의 단계를 빼면 첫 칸 아이기스가 65%다 (난수로 40만 번 집어 따로 센 값은 65.5%다)
    expect(notes['넷째까지: 가장 많은 첫 칸']!.toFixed(2)).toBe('0.65')
    const flat = fastest(BOOKS.map((b) => ({ ...b, share: 1 / BOOKS.length })), HAND)
    expect([flat.holds.megingjord.toFixed(2), flat.firsts.mjolnir.toFixed(2)]).toEqual(['0.93', '0.49'])
  })
  it('모든 책이 같은 값이면 1할도 전체와 같다: 유물마다 43에서 64%, 첫 칸은 33%씩', () => {
    const { holds, firsts } = fastest(BOOKS, new Float64Array(PUNCHES.length))
    expect(SHARD_IDS.map((id) => holds[id].toFixed(2)).sort()).toEqual(['0.43', '0.57', '0.61', '0.64', '0.64'])
    expect(SHARD_IDS.map((id) => firsts[id].toFixed(2))).toEqual(['0.33', '0.00', '0.33', '0.00', '0.33'])
  })
  it('자 3은 16.2 · 0.0 · 14.0%, 자 7은 4.06배다', () => {
    const three = judge3(FULL[3](), FEW)
    expect(['묠2아2 주먹', '묠2신2 주먹', '아2신2 주먹'].map((n) => (three.notes[n]! * 100).toFixed(1))).toEqual(['16.2', '0.0', '14.0'])
    const seven = judge7(FULL[7](), FEW)
    expect(seven.marks[0]!.value.toFixed(2)).toBe('4.06')
    expect([three.ok, seven.ok]).toEqual([true, true])
  })
  it('늘 키우기 · 늘 짝 · 늘 새것이 집는 것', () => {
    const wins = (name: keyof typeof PICKERS, held: Held, set: Held) => {
      const s = set.map((id) => PICKERS[name](id, held, 0))
      return set.filter((_, i) => s[i] === Math.max(...s))
    }
    expect(wins('늘 키우기', ['aegis', 'nike', 'nike'], ['aegis', 'nike', 'hermes'])).toEqual(['nike'])
    expect(wins('늘 짝', ['aegis', 'hermes', 'hermes'], ['aegis', 'nike', 'hermes'])).toEqual(['nike'])
    expect(wins('늘 짝', ['mjolnir', 'hermes', 'hermes'], ['mjolnir', 'nike', 'hermes'])).toEqual(['hermes'])
    expect(wins('늘 새것', ['mjolnir', 'aegis'], ['mjolnir', 'aegis', 'nike'])).toEqual(['nike'])
    // 다 있으면 몇 개씩 들었든 셋을 고르게
    expect(wins('늘 새것', ['mjolnir', 'mjolnir', 'aegis', 'nike'], ['mjolnir', 'aegis', 'nike'])).toHaveLength(3)
  })
})

describe('확인 판에서 집는 차례와, 줄을 적고 읽기', { timeout: 120_000 }, () => {
  const WHO = Object.keys(PICKERS) as (keyof typeof PICKERS)[]
  it('일곱 사람이 씨앗마다 하나씩 집어 본 몫이, 모든 갈래를 더한 몫과 맞는다', () => {
    const [runs, at] = [4000, new Map(PUNCHES.map((p, i) => [p.key, i]))]
    for (const who of WHO) {
      const [took, shares] = [new Float64Array(PUNCHES.length), sharesOf(PICKERS[who], HAND)]
      for (let seed = 1; seed <= runs; seed++) for (const book of pathOf(who, seed, [HAND, HAND]).slice(1)) took[at.get(punchKey(book))!]! += 1 / runs
      // 표준오차의 다섯 배 안이고, 집을 수 없는 것은 하나도 안 집는다
      const off = took.map((v, i) => Math.abs(v - shares[i]!) - 5 * Math.sqrt((shares[i]! * (1 - shares[i]!)) / runs))
      expect(Math.max(...off), who).toBeLessThan(1e-9)
    }
  })
  it('빈 책에서 다섯 조각까지 하나씩 는다. 같은 사람과 씨앗이면 같은 차례고, 고르는 법이 같아도 사람이 다르면 난수가 다르다', () => {
    const path = pathOf('보고', 7, [HAND, HAND])
    expect(path.map((b) => b.length)).toEqual([0, 1, 2, 3, 4, 5])
    path.slice(1).forEach((b, i) => expect(b.slice(0, i)).toEqual(path[i]))
    expect(pathOf('보고', 7, [HAND, HAND])).toEqual(path)
    const differ = Array.from({ length: 20 }, (_, i) => i + 1).filter((seed) => pathOf('아무거나', seed).join('|') !== pathOf('가장 가까운 것', seed).join('|'))
    expect(differ.length).toBeGreaterThan(15)
  })
  it('보고와 거꾸로는 제 씨앗이 들지 않은 쪽의 표로 고른다: 홀수 씨앗이면 짝수의 표, 짝수면 홀수의 표', () => {
    // 홀수의 표에서는 묠니르를, 짝수의 표에서는 신발을 먼저 꽂은 책이 싸다
    const [odd, even] = (['mjolnir', 'hermes'] as const).map((id) => Float64Array.from(PUNCHES, (p) => (p.book[0] === id ? 1 : 2)))
    for (const seed of [1, 2, 1001, 1002]) expect(pathOf('보고', seed, [odd!, even!])[1]).toEqual([seed % 2 ? 'hermes' : 'mjolnir'])
    for (const seed of [1, 2, 3, 4]) expect(pathOf('거꾸로', seed, [odd!, even!])[1]).not.toEqual([seed % 2 ? 'hermes' : 'mjolnir'])
  })
  it('확인 판은 자 4의 줄로 만든 표를 보고 집는다. 그 표가 다 차지 않았으면 던진다', () => {
    const rows = table(HAND)
    const paths = pathsFrom(rows)
    for (const who of Object.keys(PICKERS) as Who[]) expect(paths(who, 3)).toEqual(pathOf(who, 3, [HAND, HAND]))
    // 표를 안 보고 집은 차례와는 다르다
    expect([1, 2, 3, 4, 5].filter((seed) => `${paths('보고', seed)}` === `${pathOf('보고', seed)}`)).toEqual([])
    expect(() => pathsFrom(rows.slice(1))).toThrow(/^보고와 거꾸로가 볼 자 4의 표가 다 차지 않았다: 판이 모자라다: 1\/293칸/)
    // 고친 뒤의 씨앗으로 돈 표는 그 첫 씨앗을 대야 읽힌다
    const again = made(CELLS[4], (_, __, i) => HAND[i]!, () => 0, 1001)
    expect(() => pathsFrom(again)).toThrow('다 차지 않았다')
    expect(pathsFrom(again, 1001)('보고', 1003)).toEqual(pathOf('보고', 1003, [HAND, HAND]))
  })
  it('JSON에 없는 수는 글자로 적고, 읽으면 그 수로 돌아온다', () => {
    const row = { book: ['nike'], fists: Infinity, sec: NaN, lost: -Infinity, seed: 3 }
    expect(lineOf(row)).toBe('{"book":["nike"],"fists":"Infinity","sec":"NaN","lost":"-Infinity","seed":3}\n')
    expect(rowsOf(`${lineOf(row)}\n${lineOf({ seed: 4 })}`)).toEqual([row, { seed: 4 }])
  })
  it('깨진 줄은 어느 파일의 몇째 줄인지만 댄다: 줄의 글을 옮기면 재는 중에 값이 보인다', () => {
    for (const bad of ['{"fists":17,"sec', '17', 'null', '"fists 17"']) expect(() => rowsOf(`${lineOf({ seed: 1 })}\n${bad}\n`, '자2.jsonl')).toThrow(/^자2\.jsonl:3 깨진 줄이다$/)
  })
})

describe('판정 곁에 적는 것', { timeout: 120_000 }, () => {
  it('단계마다의 초는 주먹의 표로 고른 책이 든 초다', () => {
    // 초는 단계의 열 배에, 아이기스를 먼저 꽂은 책만 하나 더 든다. 주먹으로는 그 책이 빨라서, 초를 보고 집으면 다른 책을 집는다
    const sec = (c: Cell) => c.stage! * 10 + Number(c.book[0] === 'aegis')
    const rows = table(HAND).map((r) => ({ ...r, sec: sec({ ...r, runs: 0 }) }))
    const sums = sumsFrom(rows)!
    for (const who of ['보고', '아무거나'] as const) {
      const shares = sharesOf(PICKERS[who], HAND)
      const want = [1, 2, 3, 4, 5].map((stage) => stage * 10 + sum(PUNCHES.map((p, i) => (p.stage === stage && p.book[0] === 'aegis' ? shares[i]! : 0))))
      sums(who).sec.forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 6))
      sums(who).fists.forEach((v, i) => expect(v).toBeCloseTo(stagesOf(shares, HAND)[i]!, 6))
    }
    expect(sumsFrom(rows.slice(1))).toBe(null)
  })
  it('판정하지 않은 자의 칸은 값을 안 보인다. 자 5나 6만 못 해도 자 4의 칸을, 셋 가운데 하나만 못 해도 확인 판을 가린다', () => {
    const verdicts = (...off: number[]) => Object.fromEntries(RULERS.map((n) => [n, { ok: off.includes(n) ? null : n % 2 > 0 }])) as Parameters<typeof shownBy>[0]
    const trip = PLANS.확인[0]!
    const look = (...off: number[]) => {
      const shown = shownBy(verdicts(...off))
      return [...([2, 3, 4, 7] as const).map((n) => new Set(CELLS[n].map(shown)).size === 1 && shown(CELLS[n][0]!)), shown(trip)]
    }
    expect(look()).toEqual([true, true, true, true, true])
    expect(look(2)).toEqual([false, true, true, true, true])
    expect(look(3)).toEqual([true, false, true, true, true])
    for (const n of [4, 5, 6]) expect(look(n)).toEqual([true, true, false, true, false])
    expect(look(7)).toEqual([true, true, true, false, true])
    // 어느 자의 것도 아닌 칸은 다 판정돼도 안 보인다
    expect(shownBy(verdicts())({ ...CELLS[2][0]!, walk: '화살표' })).toBe(false)
  })
})

describe('문턱 바로 양쪽을 가른다', { timeout: 120_000 }, () => {
  it('판정마다의 문턱이 #304의 5절과 같다', () => {
    const bars = { 2: [0.1], 3: [2], 4: [0.9, 0.6], 5: [2, 0.15], 6: [0.1, 0], 7: [2.5] }
    for (const n of RULERS) expect(JUDGES[n](FULL[n](), FEW).marks.map((k) => k.bar), `자 ${n}`).toEqual(bars[n])
  })
  it('자 2: 이어가 9.9% 덜 들면 못 넘고 10.1%면 넘는다. 꼭 10%도 못 넘는다', () => {
    const at = (less: number) => judge2(made(CELLS[2], (c) => (c.how === '이어' ? 1000 - less * 1000 : 1000)), FEW)
    expect([0.099, 0.1, 0.101].map((v) => at(v).ok)).toEqual([false, false, true])
    expect(at(0.101).marks[0]!.value).toBeCloseTo(0.101, 9)
    // 책마다의 비가 아니라 열둘을 더한 값 하나로 본다: 주먹이 적게 드는 여섯만 반으로 줄면 책마다는 25%지만 더해서는 5%다
    const half = judge2(made(CELLS[2], (c, _, i) => (i % 12 < 6 ? (c.how === '이어' ? 5 : 10) : 90)), FEW)
    expect([half.ok, half.marks[0]!.value.toFixed(2), half.notes['둘만'], half.notes['셋만']]).toEqual([false, '0.05', 0.5, 0])
  })

  /** 세 쌍의 앞쪽 책이 저마다 그만큼 더 든다. 주먹은 봇에서만, 체력은 화살표에서만 봐야 하니 다른 걸음에는 크게 갈린 값을 넣어 둔다 */
  const three = (fists: number[], lost: number[]) => {
    const more = (gap: number[], i: number) => (i % 2 ? 100 : 100 * (1 + gap[(i >> 1) % 3]!))
    return judge3(made(CELLS[3], (c, _, i) => more(c.walk === '봇' ? fists : [9, 9, 9], i), (c, _, i) => more(c.walk === '화살표' ? lost : [9, 9, 9], i)), FEW)
  }
  it('자 3: 셋 가운데 둘이 주먹 10%나 체력 20%를 넘어야 넘는다', () => {
    expect(three([0.101, 0.101, 0], [0, 0, 0]).ok).toBe(true)
    expect(three([0.101, 0.099, 0], [0, 0, 0]).ok).toBe(false)
    expect(three([0, 0, 0], [0, 0.201, 0.201]).ok).toBe(true)
    expect(three([0, 0, 0], [0, 0.199, 0.201]).ok).toBe(false)
    // 한 쌍은 주먹으로, 한 쌍은 체력으로 갈려도 둘이다. 한 쌍이 둘 다로 갈린 것은 하나다
    expect(three([0.101, 0, 0], [0, 0, 0.201]).ok).toBe(true)
    expect(three([0.101, 0, 0], [0.201, 0, 0]).ok).toBe(false)
    // 덜 드는 쪽이 앞이어도 같다
    expect(three([1 / 1.101 - 1, 1 / 1.101 - 1, 0], [0, 0, 0]).ok).toBe(true)
    // 비가 커도 둘 다 작으면 사람은 못 느끼므로 잃은 체력을 그대로도 적는다
    const { notes } = three([0, 0, 0], [0, 0.5, 0])
    expect([notes['묠2신2 체력'], notes['묠2신2 앞이 잃은 체력'], notes['묠2신2 뒤가 잃은 체력'], notes['묠2신2 화살표 주먹']]).toEqual([0.5, 150, 100, 9])
  })
  it('자 3: 다시 뽑으면 쪽이 바뀌는 체력은 비가 커도 보지 않는다', () => {
    // 480판 가운데 한 판에서만 크게 다쳤다: 그 판이 안 뽑히면(열에 넷) 두 쪽이 같아진다
    const once = judge3(made(CELLS[3], () => 10, (_, seed, i) => (i % 2 || seed > 1 ? 1 : 200)), { times: 400 })
    expect(once.notes['묠2아2 체력']).toBeGreaterThan(0.4)
    expect(once.notes['묠2아2 체력이 같은 쪽']).toBeLessThan(0.75)
    expect([once.ok, once.flips]).toEqual([false, 0])
  })
  it('자 3: 체력은 다시 뽑은 것의 95%가 원본과 같은 쪽일 때만 본다', () => {
    // 앞의 책은 480판 가운데 n 판에서만 480을 잃고, 뒤의 책은 판마다 rest 를 잃는다. 다시 뽑은 데에 그 n 판이 rest 번 넘게 들어야 같은 쪽이다
    for (const [n, rest, same, ok] of [[2, 0, '0.87', false], [4, 0, '0.98', true], [10, 5.5, '0.93', false], [10, 4.5, '0.97', true]] as const) {
      const v = judge3(made(CELLS[3], () => 10, (_, seed, i) => (i % 2 ? rest : seed > n ? 0 : 480)))
      expect([v.notes['묠2아2 체력이 같은 쪽']!.toFixed(2), v.ok], `${n}판과 ${rest}`).toEqual([same, ok])
      // 뒤의 책이 하나도 안 잃었으면 비가 끝없이 커진다. 그것도 값이다
      expect(v.notes['묠2아2 체력']).toBeCloseTo(n / rest - 1, 9)
    }
  })

  /** 책의 몫은 모두 2916분의 몇으로 떨어진다. 다섯째 단계의 주먹을 섞어 골라 그 합을 꼭 want 로 맞춘다 */
  const parts = sharesOf(PICKERS.아무거나).map((s) => Math.round(s * 2916))
  const fill = (ok: (p: Punch) => boolean, want: number) => {
    const rand = seeded(5)
    for (let k = 0; k < 100; k++) {
      let left = want
      const list = PUNCHES.flatMap((p, i) => (p.stage === LAST && ok(p) ? [{ i, at: rand() }] : [])).sort((a, b) => a.at - b.at)
      const picks = list.filter(({ i }) => parts[i]! <= left && ((left -= parts[i]!), true))
      if (!left) return new Set(picks.map(({ i }) => i))
    }
    throw new Error(`몫의 합이 ${want}이 되게 고르지 못했다`)
  }
  /** 고른 주먹의 책이 가장 빠르고, 그다음은 rest 의 책이 모두 같은 값이다 */
  const four = (fast: Set<number>, rest: (p: Punch) => boolean) => judge4(table(PUNCHES.map((p, i) => (p.stage < LAST ? 10 : fast.has(i) ? 10 : rest(p) ? 20 : 30))), FEW)
  it('자 4: 1할에서 한 유물이 90%, 한 첫 칸이 60%를 넘으면 못 넘는다', () => {
    const nike = (p: Punch) => p.book.includes('nike')
    // 1할은 291.6이다. 주먹의 몫을 더해 문턱에 가장 가까이 가는 값이 262(89.8%)와 263(90.2%)이고, 첫 칸은 174(59.7%)와 176(60.4%)이다
    for (const [want, ok] of [[262, true], [263, false]] as const) {
      const v = four(fill(nike, want), (p) => !nike(p))
      expect(v.marks.map((k) => k.ok)).toEqual([ok, true])
      expect([v.marks[0]!.who, v.marks[0]!.value.toFixed(6), v.ok]).toEqual(['nike', (want / 291.6).toFixed(6), ok])
      // 넷째 단계까지는 모두 같은 값이라, 거기까지만 더하면 1할이 전체와 같다
      expect([v.notes['넷째까지: 가장 많이 든 유물']!.toFixed(2), v.notes['넷째까지: 가장 많은 첫 칸']!.toFixed(2)]).toEqual(['0.64', '0.33'])
    }
    const aegis = (p: Punch) => p.book[0] === 'aegis'
    for (const [want, ok] of [[174, true], [176, false]] as const) {
      const v = four(fill(aegis, want), (p) => !aegis(p))
      expect(v.marks.map((k) => k.ok)).toEqual([true, ok])
      expect([v.marks[1]!.who, v.marks[1]!.value.toFixed(6), v.ok]).toEqual(['aegis', (want / 291.6).toFixed(6), ok])
    }
  })

  it('자 5: 아무거나보다 두 주먹, 거꾸로보다 15%를 둘 다 넘어야 넘는다', () => {
    const { front, see, back } = seeing(HAND, HAND)
    for (const [want, ok] of [[1.99, false], [2.01, true]] as const) {
      const v = judge5(table(bent(want / front)), FEW)
      expect(v.marks.map((k) => k.ok)).toEqual([ok, true])
      expect([v.marks[0]!.value.toFixed(6), v.ok]).toEqual([want.toFixed(6), ok])
    }
    // 마지막 단계에 모두에게 같은 수를 더하면 고르는 것과 앞은 그대로고 뒤의 비만 준다
    for (const [want, ok] of [[0.149, false], [0.151, true]] as const) {
      const more = (back - see) / want - back
      const v = judge5(table(PUNCHES.map((p, i) => HAND[i]! + (p.stage === LAST ? more : 0))), FEW)
      expect(v.marks.map((k) => k.ok)).toEqual([true, ok])
      expect([v.marks[1]!.value.toFixed(6), v.ok]).toEqual([want.toFixed(6), ok])
    }
  })
  it('자 6: 버릇 넷이 10% 안에 들고, 넷 다 보고 집는 사람보다 더 들어야 넘는다', () => {
    for (const [want, ok] of [[0.099, true], [0.1, true], [0.101, false]] as const) {
      const v = judge6(table(spread(want)), FEW)
      expect(v.marks.map((k) => k.ok)).toEqual([ok, true])
      expect([v.marks[0]!.value.toFixed(6), v.ok]).toEqual([want.toFixed(6), ok])
    }
    // 바로 다음 단계는 새 유물이 조금 싸고, 마지막 단계는 종류가 많을수록 비싸다: 다음만 보고 집는 사람이 늘 짝에 진다
    const kinds = (p: Punch) => new Set(p.book).size
    const trap = (k: number) => judge6(table(PUNCHES.map((p) => (p.stage < LAST ? 10 - 0.1 * kinds(p) : 20 + k * kinds(p)))), FEW)
    const lead = (k: number) => trap(k).notes['늘 짝']! - trap(k).notes['보고']!
    const even = (0.1 * lead(0.1)) / (lead(0.1) - lead(0.2)) + 0.1
    for (const [k, ok] of [[even * 0.9, true], [even * 1.1, false]] as const) {
      const v = trap(k)
      expect(v.marks.map((x) => x.ok)).toEqual([true, ok])
      expect(Math.abs(v.marks[1]!.value)).toBeLessThan(0.002)
      expect(v.ok).toBe(ok)
    }
  })
  it('자 7: 빈손이 아무거나의 2.49배면 못 넘고 2.51배면 넘는다', () => {
    for (const [want, ok] of [[2.49, false], [2.51, true]] as const) {
      const rows = [...made(CELLS[7], (c) => (c.walk === '봇' ? ANY[3]! * want : 7)), ...table(HAND)]
      const v = judge7(rows, FEW)
      expect([v.marks[0]!.value.toFixed(6), v.ok]).toEqual([want.toFixed(6), ok])
      expect([v.notes['빈손'], v.notes['아무거나'], v.notes['화살표의 빈손']].map((n) => n!.toFixed(6))).toEqual([ANY[3]! * want, ANY[3]!, 7].map((n) => n.toFixed(6)))
      // 화살표는 적기만 한다: 없어도 판정은 같다
      const bot = judge7(rows.filter((r) => r.walk === '봇'), FEW)
      expect([bot.marks, bot.notes['화살표의 빈손']]).toEqual([v.marks, undefined])
    }
  })
})

describe('판이 모자라거나 못 끝낸 판이 많으면 판정하지 않는다', { timeout: 120_000 }, () => {
  const none = (n: (typeof RULERS)[number], rows: Row[], why: string) => {
    const v = JUDGES[n](rows, FEW)
    expect([v.ok, v.marks, v.notes], `자 ${n}`).toEqual([null, [], {}])
    expect(v.why.join(), `자 ${n}`).toContain(why)
    return v
  }
  const runsOf = (n: (typeof RULERS)[number]) => CELLS[n === 5 || n === 6 ? 4 : n][0]!.runs
  it.each(RULERS)('자 %i: 한 줄이 빠지거나, 두 번 적히거나, 씨앗이 정한 데서 벗어나거나, 단계나 책이 틀리거나, 수가 비면 판정하지 않는다', (n) => {
    const rows = FULL[n]()
    const [head, ...rest] = rows as [Row, ...Row[]]
    expect(JUDGES[n](rows, FEW).ok).toBe(true)
    none(n, rest, '판이 모자라다')
    none(n, [...rows, head], '두 번 적혔거나')
    none(n, [{ ...head, seed: 1001 }, ...rest], '판이 모자라다')
    // 정한 씨앗을 다 채우고도 한 줄이 더 있다
    none(n, [...rows, { ...head, seed: runsOf(n) + 1 }], '정한 씨앗이 아니거나')
    // 다른 판의 줄은 빈자리를 채우지 않는다. 「이어 도는 판」은 집는 사람이 단계를 이어 도는 확인 판이다
    for (const other of [{ ruler: '이어 도는 판' }, { walk: '멈칫' }, { how: '따로' }, { stage: (head.stage ?? 0) + 1 }]) none(n, [{ ...head, ...other } as Row, ...rest], '판이 모자라다')
    // 파일에서 읽은 줄이라 무엇이든 들어올 수 있다. JSON에서는 NaN이 null 이 된다. 열 줄이 저마다 하나씩 틀리면 열로 센다
    const broken = [{ fists: 0 }, { fists: NaN }, { fists: '9' }, { sec: undefined }, { sec: null }, { lost: NaN }, { done: 'false' }, { done: undefined }, { book: [...head.book, 'thor'] }, { book: undefined }]
    none(n, rows.map((r, i) => ({ ...r, ...broken[i] }) as Row), '수가 빠진 줄 10')
    none(n, [], '판이 모자라다')
    // 고친 뒤의 재기는 씨앗 1001부터다
    const next = rows.map((r) => ({ ...r, seed: r.seed + 1000 }))
    none(n, next, '판이 모자라다')
    expect(JUDGES[n](next, { ...FEW, first: 1001 }).ok).toBe(true)
  })
  it.each(RULERS)('자 %i: 못 끝낸 판도 한 줄로 세고, 한 주먹에서 100판에 한 판을 넘으면 판정하지 않는다', (n) => {
    const rows = FULL[n]()
    // 못 끝낸 판의 수는 비어 있어도 된다
    const undone = (k: number) => rows.map((r, i) => (i < k ? { ...r, done: false, fists: NaN, sec: NaN, lost: NaN } : r))
    const most = Math.floor(runsOf(n) / 100)
    const v = JUDGES[n](undone(most), FEW)
    expect([v.ok, v.undone]).toEqual([true, most])
    expect(none(n, undone(most + 1), '못 끝낸 판이 100에 하나를 넘는다').undone).toBe(most + 1)
    // 빼기로 한 판은 100에 하나를 셀 때만 빠진다. 못 끝낸 판의 수와 남은 씨앗은 똑같이 센다
    const spared = (k: number) => undone(k).map((r, i) => (i ? r : { ...r, spared: true }))
    const seeds = ({ notes }: Verdict) => sum(Object.keys(notes).filter((k) => k.startsWith('남은')).map((k) => notes[k]!))
    const w = JUDGES[n](spared(most + 1), FEW)
    expect([w.ok, w.undone, seeds(JUDGES[n](rows, FEW)) - seeds(w)]).toEqual([true, most + 1, most + 1])
    none(n, spared(most + 2), '못 끝낸 판이 100에 하나를 넘는다')
  })
  it('못 끝낸 판이 있으면 그 단계의 그 씨앗을 견주는 모든 책에서 뺀다', () => {
    // 자 4의 표: 셋째 단계의 씨앗 7에서 한 주먹이 못 끝났다. 그 씨앗의 다른 주먹들이 아무리 많이 들어도 값은 그대로다
    const bad = PUNCHES.findIndex((p) => p.stage === 3)
    const spoil = (r: Row, i: number): Row => (r.stage === 3 && r.seed === 7 ? { ...r, done: Math.floor(i / 192) !== bad, fists: 1e6 } : r)
    const [was, now] = [table(HAND), table(HAND).map(spoil)]
    for (const n of [4, 5, 6] as const) {
      const [a, b] = [JUDGES[n](was, FEW), JUDGES[n](now, FEW)]
      expect(b.undone).toBe(1)
      for (const k of Object.keys(a.notes)) if (!k.startsWith('남은')) expect(b.notes[k], `자 ${n} ${k}`).toBeCloseTo(a.notes[k]!, 9)
    }
    // 다른 단계의 그 씨앗은 그대로 센다: 홀수 씨앗의 평균이 2, 두 표의 평균이 1 는다
    const more = judge5(now.map((r) => (r.stage === 2 && r.seed === 7 ? { ...r, fists: r.fists + 192 } : r)), FEW)
    expect(more.notes['아무거나']! - judge5(was, FEW).notes['아무거나']!).toBeCloseTo(1, 9)
    // 자 7: 빈손이 못 끝낸 씨앗 9는 표에서도, 표의 한 주먹이 못 끝낸 씨앗 10은 빈손과 나머지 주먹에서도 뺀다
    const lame = PUNCHES.find((p) => p.stage === 4)!.key
    const seven = judge7(FULL[7]().map((r) => (r.stage === 4 && (r.seed === 9 || r.seed === 10) ? { ...r, done: punchKey(r.book) !== (r.seed === 9 ? punchKey([]) : lame), fists: 1e6 } : r)), FEW)
    expect([seven.marks[0]!.value.toFixed(2), seven.notes['남은 씨앗']]).toEqual(['4.06', 190])
    // 자 3의 체력: 한 책이 못 끝낸 씨앗은 짝이 되는 책에서도 뺀다. 다른 쌍에서는 그대로 센다
    const three = (r: Row): Row => (r.walk === '화살표' && r.seed === 5 ? { ...r, done: punchKey(r.book) !== punchKey(CELLS[3][0]!.book), lost: r.book[0] === 'aegis' ? 100 : 1 } : { ...r, lost: 1 })
    const v = judge3(FULL[3]().map(three), FEW)
    expect([v.notes['묠2아2 체력'], v.undone]).toEqual([0, 1])
    expect(v.notes['아2신2 체력']!).toBeCloseTo(99 / 480, 9)
  })
  it('셈에 남은 씨앗의 수를 무리마다 적는다. 한 무리에 하나도 안 남아 값이 안 나오면 판정하지 않는다', () => {
    const left = (v: Verdict) => Object.fromEntries(Object.entries(v.notes).filter(([k]) => k.startsWith('남은')))
    const [one, two] = [{ '남은 씨앗': 192 }, { '남은 홀수 씨앗': 96, '남은 짝수 씨앗': 96 }]
    expect(RULERS.map((n) => left(JUDGES[n](FULL[n](), FEW)))).toEqual([{ '남은 씨앗': 96 }, { '남은 봇 씨앗': 96, '남은 화살표 씨앗': 480 }, one, two, two, one])
    // 자 3은 가장 많이 빠진 쌍의 것이다: 첫 쌍에서는 두 책이 다른 씨앗에서 하나씩, 둘째 쌍에서는 한 책이 하나를 못 끝냈다
    const lame = [CELLS[3][6]!, CELLS[3][7]!, CELLS[3][8]!].map((c) => punchKey(c.book))
    const three = FULL[3]().map((r) => ({ ...r, done: r.walk === '봇' || lame.indexOf(punchKey(r.book)) !== r.seed - 1 }))
    expect(left(judge3(three, FEW))).toEqual({ '남은 봇 씨앗': 96, '남은 화살표 씨앗': 478 })
    /** 단계 5의 k 째 주먹이 씨앗 at(k) 에서 못 끝났다. 칸마다는 한 판뿐이라 못 끝낸 판이 많다고는 하지 않는다 */
    const spoil = (at: (k: number) => number) => {
      const bad = new Map(PUNCHES.filter((p) => p.stage === LAST).map((p, k) => [p.key, at(k)]))
      return table(HAND).map((r) => ({ ...r, done: r.stage !== LAST || bad.get(punchKey(r.book)) !== r.seed }))
    }
    // 160가지가 저마다 다른 씨앗(홀수 90, 짝수 70)에서 못 끝나면 192 가운데 32만 남는다
    const each = ([4, 5, 6] as const).map((n) => JUDGES[n](spoil((k) => (k < 90 ? 2 * k + 1 : 2 * (k - 89))), FEW))
    expect(each.map((v) => [v.ok, v.undone])).toEqual([[true, 160], [true, 160], [true, 160]])
    expect(each.map(left)).toEqual([{ '남은 씨앗': 32 }, { '남은 홀수 씨앗': 6, '남은 짝수 씨앗': 26 }, { '남은 홀수 씨앗': 6, '남은 짝수 씨앗': 26 }])
    // 홀수 씨앗만 다 빠지면 자 4는 짝수로 셈하지만, 고르는 표가 둘이어야 하는 자 5와 6은 값이 없다
    const odd = spoil((k) => (k < 96 ? 2 * k + 1 : 0))
    expect(left(judge4(odd, FEW))).toEqual({ '남은 씨앗': 96 })
    for (const n of [5, 6] as const) expect(none(n, odd, '셈에 남은 씨앗이 없어').undone).toBe(96)
  })
  it('자 7: 적기만 하는 화살표의 판이 모자라거나 못 끝나면 까닭을 한 줄 남긴다. 판정은 그대로다', () => {
    const rows = FULL[7]()
    const all = judge7(rows, FEW)
    expect(all.why).toEqual([])
    const without = rows.filter((r) => r.walk === '봇')
    const stuck = rows.map((r) => ({ ...r, done: r.walk === '봇' || r.seed !== 3 }))
    for (const [bad, why] of [[without, '판이 모자라다'], [stuck, '못 끝낸 판이 100에 하나를 넘는다']] as const) {
      const v = judge7(bad, FEW)
      expect([v.ok, v.marks, v.flips, v.undone, v.notes['화살표의 빈손']]).toEqual([true, all.marks, all.flips, 0, undefined])
      expect(v.why.map((w) => [w.startsWith('화살표의 빈손은 적지 않는다'), w.includes(why)])).toEqual([[true, true]])
    }
    // 봇의 판까지 모자라면 까닭이 둘이다
    expect(none(7, without.slice(1), '화살표의 빈손은 적지 않는다').why).toHaveLength(2)
  })
})

describe('씨앗을 다시 뽑아 판정이 뒤집힌 몫', { timeout: 120_000 }, () => {
  it('문턱에 꼭 붙은 값은 반쯤, 표준편차의 두 배 떨어진 값은 2.3%쯤 뒤집힌다. 5%를 넘으면 붙었다고 적는다', () => {
    // 씨앗마다 빈손이 4씩 많고 적다: 192판의 평균은 4 ÷ √192만큼 흔들린다
    const at = (away: number) => judge7([...made(CELLS[7], (_, seed) => 2.5 * 10 + (seed % 2 ? 4 : -4) + (away * 4) / Math.sqrt(192)), ...table(PUNCHES.map(() => 10))])
    const [on, off] = [at(0), at(2)]
    expect([on.ok, on.close]).toEqual([false, true])
    expect(on.flips).toBeGreaterThan(0.42)
    expect(on.flips).toBeLessThan(0.52)
    expect([off.ok, off.close]).toEqual([true, false])
    expect(off.flips).toBeGreaterThan(0.01)
    expect(off.flips).toBeLessThan(0.04)
  })
  it('씨앗 하나가 뽑히면 그 씨앗의 모든 책과 단계가 함께 온다: 씨앗끼리 아무리 달라도 짝의 비가 같으면 하나도 안 뒤집힌다', () => {
    const wild = (seed: number) => 1 + (seed % 7) * 3
    const two = made(CELLS[2], (c, seed) => wild(seed) * (c.how === '이어' ? 0.899 : 1))
    const three = made(CELLS[3], (_, seed, i) => wild(seed) * (i % 2 ? 1 : 1.101), (_, seed, i) => wild(seed) * (i % 2 ? 1 : 1.199))
    const seven = [...made(CELLS[7], (_, seed) => wild(seed) * ANY[3]! * 2.501), ...made(CELLS[4], (c, seed) => wild(seed) * hand(c.book))]
    for (const v of [judge2(two), judge3(three), judge7(seven)]) expect([v.ok, v.flips, v.close]).toEqual([true, 0, false])
  })
  it('자 5와 6은 다시 뽑은 표로 고르기도 다시 한다', () => {
    // 묠니르를 든 주먹이 짝수 씨앗에서는 반만 들고 홀수 씨앗에서는 0.01 덜 드는데, 씨앗 1에서만 1.92 더 든다. 원본의 홀수 표로는 묠니르를 피하고, 씨앗 1이 안 뽑히면(열에 넷) 묠니르를 집어 넘는다
    const rows = made(CELLS[4], (c, seed) => 20 - (c.book.includes('mjolnir') ? (seed % 2 ? 0.01 - (seed === 1 ? 1.92 : 0) : 10) : 0))
    const { ok, flips } = judge5(rows, { times: 400 })
    expect(ok).toBe(false)
    expect(flips).toBeGreaterThan(0.29)
    expect(flips).toBeLessThan(0.44)
    // 자 6의 보고도 같은 표에서 골라야 하니 값이 같다
    expect(judge6(rows, FEW).notes['보고']).toBe(judge5(rows, FEW).notes['보고'])
  })
  it.each(RULERS)('자 %i: 같은 줄이면 뒤집힌 몫까지 늘 같고, 횟수를 안 주면 2,000번 다시 뽑는다', (n) => {
    // 문턱 곁에 놓고 판마다 흔든다
    const rand = seeded(3)
    const shaken = (fists: Fake): Fake => (c, seed, i) => fists(c, seed, i) * (1 + rand() - rand())
    const [flat, wide] = [bent(2 / seeing(HAND, HAND).front), spread(0.1)]
    const rows = {
      2: () => made(CELLS[2], shaken((c) => (c.how === '이어' ? 9 : 10))),
      3: () => made(CELLS[3], shaken((_, __, i) => (i % 2 ? 10 : 11))),
      4: () => made(CELLS[4], shaken((_, __, i) => HAND[i]!)),
      5: () => made(CELLS[4], shaken((_, __, i) => flat[i]!)),
      6: () => made(CELLS[4], shaken((_, __, i) => wide[i]!)),
      7: () => [...made(CELLS[7], shaken(() => ANY[3]! * 2.5)), ...table(HAND)],
    }[n]()
    const v = JUDGES[n](rows)
    expect(v).toEqual(JUDGES[n](rows, { times: 2000 }))
    expect(v.flips).toBeGreaterThan(0)
  })
})

it('차이가 없는 표 200벌에서는 「보고」도 덜 들지 않는다. 고르는 표와 세는 표를 안 가르면 잡음을 골라 저절로 덜 든다', { timeout: 120_000 }, () => {
  const rand = seeded(11)
  // 판마다 표준편차가 4주먹인 잡음뿐이다
  const noise = () => 20 + 4 * Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand())
  const ones = new Float64Array(192).fill(1)
  let [split, same] = [0, 0]
  for (let k = 0; k < 200; k++) {
    const noisy = { fists: PUNCHES.map(() => Float64Array.from(ones, noise)), use: Array.from({ length: LAST + 1 }, () => ones) }
    const [odd, even] = halves(noisy, 1)
    split += (seeing(odd, even).front + seeing(even, odd).front) / 2 / 200
    const whole = costOf(noisy, ones)
    same += seeing(whole, whole).front / 200
  }
  expect(Math.abs(split)).toBeLessThan(0.2)
  expect(same).toBeGreaterThan(split + 0.15)
})
