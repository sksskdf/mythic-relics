import { describe, expect, it } from 'vitest'

import { power, RISE_RULE, strong } from '../src/data/fist'
import { FISTS, HORDES, PLAIN } from '../src/data/horde'
import type { FistBurst } from '../src/game/fist-cue'
import type { Foe, Run, RunEvent } from '../src/game/run'
import { SHARD_IDS, type ShardId } from '../src/game/shards'
import { viewOf } from '../src/look3d/land'
import { CELLS, PUNCHES } from './fist-picks'
import { body, crowdRun, DT, pinned, pull, rowsFor, RULES, SIZES, stageRun, startOf, sweep, trip, WALKS, type Faults, type Fist, type Play } from './fist-run'

/** 책을 꽂고 재는 판 (#369): 단계 하나만 도는 판이 늘 같은 데서 시작하나, 세는 것이 맞나. 책이 든 판의 값은 여기서도 보지 않는다. 여러 판을 돌려 적는 명령은 fist-rulers.test.mjs 가 본다 */

const BARE: Fist = { book: [] }

describe('단계 하나만 도는 판', { timeout: 120_000 }, () => {
  /** 첫 걸음을 마친 때의 주인공과 떼의 자리, 다음에 나올 난수. pace 는 한 걸음에 걷는 길이다 */
  const first = (play: (more: Play) => unknown) => {
    let out = { hero: { x: 0, y: 0 }, pace: 0, foes: [] as { kind: string; x: number; y: number }[], next: 0 }
    play({ long: DT / 2, watch: (run) => (out = { hero: { x: run.hero.x, y: run.hero.y }, pace: run.stats().speed * DT, foes: run.foes.map(({ kind, x, y }) => ({ kind, x, y })), next: run['rand']() }) })
    return out
  }
  const opening = (seed: number, stage: number, fist: Fist = BARE, at = startOf(seed, stage)) => first((more) => stageRun(seed, stage, fist, '봇', '컴퓨터', { at, ...more }))
  it('빈손으로 이어 온 판이 그 단계에 들어선 자리에서 시작한다', () => {
    const legs = trip(3, BARE)
    expect(legs.map((l) => [l.stage, l.done])).toEqual([0, 1, 2, 3, 4].map((stage) => [stage, true]))
    for (const stage of [1, 2, 3, 4]) {
      const [at, { hero, pace }] = [startOf(3, stage)!, opening(3, stage)]
      expect(at).toEqual(legs[stage - 1]!.to)
      expect(Math.hypot(hero.x - at.x, hero.y - at.y), `단계 ${stage}`).toBeLessThan(pace + 1e-9)
    }
    // 빈손이 들어선 적 없는 단계
    expect(startOf(3, 6)).toBe(null)
  })
  it('화살표의 판은 화살표의 빈손이 들어선 자리에서 시작한다: 같은 씨앗의 봇과 자리가 섞이지 않는다', () => {
    const bot = startOf(3, 2)
    const { to } = trip(3, BARE, '화살표')[1]!
    let from: unknown
    stageRun(3, 2, BARE, '화살표', '컴퓨터', { long: DT / 2, open: ({ hero: { x, y } }) => (from = { x, y }) })
    expect([from, startOf(3, 2, '화살표')]).toEqual([to, to])
    expect(bot).not.toEqual(to)
  })
  it('같은 씨앗과 단계면 주먹이 달라도 떼가 같은 데에 처음 서고, 씨앗이나 단계가 다르면 다른 데에 선다', () => {
    const seen = new Set<string>()
    for (const seed of [1, 2])
      for (const stage of [1, 2, 3, 4] as const) {
        const open = opening(seed, stage)
        expect(open.foes.length).toBe(HORDES.one.stages[stage].waves[0]!.n)
        for (const fist of [{ ...BARE, power: 2 }, { ...BARE, reach: 66 }]) expect(opening(seed, stage, fist)).toEqual(open)
        // 주인공에게서 본 자리
        seen.add(open.foes.map((f) => `${(f.x - open.hero.x).toFixed(1)} ${(f.y - open.hero.y).toFixed(1)}`).join())
      }
    expect(seen.size).toBe(8)
    // 자리가 달라서가 아니다: 한자리에서 시작해도 씨앗이 다르면 떼가 다른 데에 선다
    const here = startOf(1, 2)
    expect(new Set([1, 2, 3].map((seed) => JSON.stringify(opening(seed, 2, BARE, here).foes))).size).toBe(3)
  })
  it('단계 5는 큰 몬스터 하나가 홀로 온다. 주먹이 달라도 같은 때 같은 데서 오고, 처음 맞힌 주먹부터 쓰러질 때까지 센다', () => {
    const come = (fist: Fist) => {
      const seen = { bigCome: '', hits: 0, others: 0, step: 0, hush: true, last: [] as string[] }
      // 처음 맞힌 주먹부터의 걸음
      const at: number[] = []
      const t = stageRun(1, 5, fist, '봇', '컴퓨터', {
        watch: (run, events) => {
          seen.step++
          seen.last = events.map((e) => e.type).filter((type) => type === 'kill' || type === 'bigDown')
          seen.others = Math.max(seen.others, run.foes.length - 1)
          seen.hush &&= run.hush
          for (const e of events) {
            if (e.type === 'bigCome') seen.bigCome ||= `${seen.step} ${e.x} ${e.y}`
            if (e.type === 'hit') seen.hits++
            // 맞히기 앞의 빈 주먹은 안 센다
            if (e.type === 'swing' && seen.hits + events.filter((o) => o.type === 'hit').length) at.push(seen.step)
          }
        },
      })
      return { ...seen, at, t }
    }
    const [bare, two] = [come(BARE), come({ ...BARE, power: 2 })]
    expect([bare.t.done, bare.hits, bare.others, bare.hush]).toEqual([true, RISE_RULE.big, 0, true])
    expect([two.t.done, two.hits, two.bigCome]).toEqual([true, RISE_RULE.big / 2, bare.bigCome])
    for (const { t, at, step } of [bare, two]) {
      expect(t.fists).toBe(at.length)
      // 오기를 기다린 8초와 걸어온 동안은 안 센다
      expect(at[0]! * DT).toBeGreaterThan(RISE_RULE.come)
      expect(t.sec).toBeCloseTo((step - at[0]!) * DT, 6)
      expect(t.slow).toBeCloseTo(at.slice(1).filter((v, i) => v - at[i]! > 36).length / (at.length - 1), 9)
    }
    // 쓰러진 바로 그 걸음에 끝난다
    expect(bare.last).toEqual(['kill', 'bigDown'])
  })
  it('큰 몬스터를 처음 맞히기 앞의 빈 주먹과 잃은 체력과 돌아올 수 있던 몫은 안 센다', () => {
    let hit = false
    const t = stageRun(1, 5, BARE, '봇', '컴퓨터', {
      watch: ({ hero, events: next }, events) => {
        if ((hit ||= events.some((e) => e.type === 'hit'))) return
        hero.hp -= 1
        next.push({ type: 'swing', x: 0, y: 0, a: 0, r: 0 }, { type: 'fistHeal', x: 0, y: 0, amt: 1 })
      },
    })
    expect(t).toEqual(stageRun(1, 5, BARE))
  })
  it.each([1, 2, 3, 4])('봇은 오래 걸리는 싸움을 두고 떠나지 않는다: 처음 맞힌 뒤로는 큰 몬스터와 100 넘게 떨어지지 않는다 (씨앗 %i)', (seed) => {
    let [began, far] = [false, 0]
    const t = stageRun(seed, 5, BARE, '봇', '컴퓨터', {
      watch: ({ foes, hero }, events) => {
        began ||= events.some((e) => e.type === 'hit')
        if (began && foes.some((f) => Math.hypot(f.x - hero.x, f.y - hero.y) > 100)) far++
      },
    })
    expect([t.done, far]).toEqual([true, 0])
  })
  it('봇은 주먹이 안 닿는 놈 앞에 갇히지 않는다: 원거리 놈이 벽과 못 들어가는 선 사이의 좁은 틈에 끼는 판도 끝낸다', () => {
    expect(stageRun(163, 4, BARE).done).toBe(true)
  })
  it('봇은 한 대에 쓰러지는 놈만 이어져도 떠나지 않고, 때릴 놈이 없으면 떠난다', () => {
    /** 45초 동안 한자리에 붙들어 둔다. 40초 넘게 앞으로 못 나가면 봇이 길 앞으로 옮겨 놓는다 */
    const leaves = (foes: boolean) => {
      const run = body(1, '컴퓨터', { ...BARE, power: 99, crit: 0 })
      const [go, at] = [WALKS.봇(), startOf(1, 2)!]
      run.first = true
      for (let n = 0; n * DT < 45; n++) {
        Object.assign(run.hero, at, { hp: run.hero.max })
        if (foes && !run.foes.length) run.addFoe('grunt', at.x + 30, at.y, 6, 0, 0)
        run.move = go(run)
        if (Math.hypot(run.hero.x - at.x, run.hero.y - at.y) > 1) return true
        run.step(DT)
      }
      expect(run.kills).toBeGreaterThan(foes ? 60 : -1)
      return false
    }
    expect([leaves(true), leaves(false)]).toEqual([false, true])
  })
  it('큰 몬스터를 기다리는 동안도 시간 한도에 든다', () => {
    let steps = 0
    const t = stageRun(1, 5, BARE, '봇', '컴퓨터', { long: 3, watch: () => steps++ })
    expect([t.done, t.fists, Math.abs(steps * DT - 3) <= DT]).toEqual([false, 0, true])
  })
  it('같은 씨앗이면 책이 달라도, 함께 터져도 떼와 큰 몬스터가 같은 때 같은 데에 처음 서고 난수도 같다. 같은 책 두 벌은 한 칸도 안 다르다', () => {
    /** 재는 주먹 가운데 빈손과 다르게 시작하는 것. 어느 주먹인지만 찍는다 */
    const off = <T extends { book: Fist['book'] }>(list: readonly T[], open: (fist: Fist) => unknown, bare = JSON.stringify(open(BARE))) =>
      list.flatMap(({ book }) => [false, true].filter((together) => JSON.stringify(open({ book, together })) !== bare).map((together) => `${book}${together ? ' 함께' : ''}`))
    const punches = (stage: number) => PUNCHES.filter((p) => p.stage === stage)
    for (const stage of [1, 2, 3, 4, 5]) expect(off(punches(stage), (fist) => opening(2, stage, fist)), `단계 ${stage}`).toEqual([])
    // 자 2와 3은 「떼」를 같은 씨앗끼리 짝지어 견준다
    for (const walk of ['봇', '화살표'] as const) expect(off([...CELLS[2], ...CELLS[3]], (fist) => first((more) => crowdRun(2, fist, walk, '컴퓨터', more))), walk).toEqual([])
    const come = (fist: Fist) => {
      let [step, at] = [0, '']
      stageRun(2, 5, fist, '봇', '컴퓨터', { long: 20, watch: (_, events) => (step++, events.forEach((e) => e.type === 'bigCome' && (at ||= `${step} ${e.x} ${e.y}`))) })
      return at
    }
    expect(come(BARE)).not.toBe('')
    // 큰 몬스터는 8초 뒤에야 온다: 판이 길어 열에 하나만 본다
    expect(off(punches(5).filter((_, i) => i % 10 === 0), come)).toEqual([])
    const [one, two] = [0, 1].map(() => JSON.stringify(stageRun(2, 3, { book: ['mjolnir', 'megingjord', 'aegis'] })))
    expect(one === two).toBe(true)
  })
  it('책은 새 목록으로 꽂는다: 넣은 목록을 나중에 고쳐도 판의 책은 그대로다', () => {
    const book: ShardId[] = ['mjolnir']
    let held: readonly ShardId[] = []
    stageRun(1, 1, { book }, '봇', '컴퓨터', { long: DT / 2, open: () => book.push('aegis'), watch: (run) => (held = [...run.fist!.book]) })
    expect(held).toEqual(['mjolnir'])
  })
  it('같은 판을 두 벌 돌면 한 칸도 안 다르다', () => {
    expect(stageRun(2, 1, BARE)).toEqual(stageRun(2, 1, BARE))
    expect(stageRun(2, 1, { ...BARE, power: 2 })).not.toEqual(stageRun(2, 1, BARE))
  })
  it('시작 자리가 없는 씨앗이면 못 끝낸 판이다', () => {
    expect(stageRun(1, 4, BARE, '봇', '컴퓨터', { at: null }).done).toBe(false)
  })
})

describe('재는 명령의 칸 하나', { timeout: 120_000 }, () => {
  /** 책이 든 판의 값은 보지 않고 같은가만 본다 */
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
  const book: ShardId[] = ['mjolnir', 'aegis']
  it('칸에 적힌 걸음과 책으로, 이어인지 함께인지와 단계도 적힌 대로 돈다', () => {
    const seen = new Set<string>()
    for (const walk of ['봇', '화살표'] as const) {
      for (const how of ['이어', '함께'] as const) {
        const t = crowdRun(1, { book, together: how === '함께' }, walk)
        const where = { ruler: '떼', walk, how, book, seed: 1 } as const
        expect(same(rowsFor(where), [{ ...where, ...t }]), `떼 ${walk} ${how}`).toBe(true)
        seen.add(JSON.stringify(t))
      }
      const t = stageRun(1, 2, { book }, walk)
      const where = { ruler: '한 판', walk, how: '이어', book, stage: 2, seed: 1 } as const
      expect(same(rowsFor(where), [{ ...where, ...t }]), `한 판 ${walk}`).toBe(true)
      seen.add(JSON.stringify(t))
    }
    // 여섯이 서로 다른 판이라, 하나가 다른 것으로 바뀌면 위에서 걸린다
    expect(seen.size).toBe(6)
  })
  it('집는 사람이 이어 도는 판은 단계마다 한 줄이고, 그 단계에 든 책과 집는 사람의 이름을 적는다', () => {
    const books: ShardId[][] = [[], ['hermes'], ['hermes', 'aegis']]
    const where = { ruler: '이어 도는 판', walk: '화살표', how: '이어', book: [], who: '아무거나', seed: 2 } as const
    const legs = trip(2, BARE, '화살표', '컴퓨터', { books }).map(({ to: _, ...leg }) => ({ ...where, ...leg, book: books[leg.stage] }))
    const rows = rowsFor(where, { books })
    expect([rows.length, same(rows, legs), same(rowsFor({ ...where, walk: '봇' }, { books }), legs.map((l) => ({ ...l, walk: '봇' })))]).toEqual([3, true, false])
  })
  it('시간 한도를 줄이면 어느 판이든 거기서 그친다', () => {
    const where = { walk: '봇', how: '이어', book, seed: 1 } as const
    const cut = [rowsFor({ ...where, ruler: '떼' }, { long: 1 }), rowsFor({ ...where, ruler: '한 판', stage: 2 }, { long: 1 }), rowsFor({ ...where, ruler: '이어 도는 판' }, { long: 1, books: [[], book] })]
    expect(cut.map((rows) => rows.map((r) => [r.done, r.sec < 1.1]))).toEqual(Array(3).fill([[false, true]]))
  })
})

describe('한 판에서 세는 것', { timeout: 120_000 }, () => {
  it('「떼」는 작은 놈 마흔을 50에서 100에 고르게 둘러놓고 서른둘이 쓰러진 걸음에 끝난다. 둘러놓는 각은 씨앗마다 다르다', () => {
    const turns = [1, 2].map((seed) => {
      let [turn, felled, last] = [0, 0, 0]
      const { done } = crowdRun(seed, BARE, '봇', '컴퓨터', {
        open: ({ foes, hero }) => {
          const far = foes.map((f) => Math.hypot(f.x - hero.x, f.y - hero.y))
          // 안쪽 반과 바깥쪽 반의 넓이가 같은 금의 안팎에 스물씩이다
          expect([foes.length, Math.min(...far) > 50, Math.max(...far) < 100, far.filter((d) => d < Math.hypot(50, 100) / Math.SQRT2).length]).toEqual([40, true, true, 20])
          expect(foes.map((f) => f.kind).sort()).toEqual(Array.from({ length: 40 }, (_, i) => PLAIN[i % PLAIN.length]!).sort())
          turn = Math.atan2(foes[0]!.y - hero.y, foes[0]!.x - hero.x)
        },
        watch: (_, events) => (felled += last = events.filter((e) => e.type === 'kill').length),
      })
      expect([done, felled >= 32, felled - last < 32]).toEqual([true, true, true])
      return turn
    })
    expect(Math.abs(turns[0]! - turns[1]!)).toBeGreaterThan(0.01)
  })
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
  it('책을 단계마다 적으면 그 책으로 바꿔 꽂고, 책이 있는 단계까지만 간다', () => {
    const books: ShardId[][] = [[], ['mjolnir'], ['mjolnir', 'aegis']]
    const held = new Set<string>()
    const legs = trip(1, BARE, '봇', '컴퓨터', { books, watch: (run) => held.add(run.fist!.book.join(' ')) })
    expect([...held]).toEqual(books.map((b) => b.join(' ')))
    expect(legs.map((l) => [l.stage, l.done])).toEqual([[0, true], [1, true], [2, true]])
  })
  it('잃은 체력은 걸음마다 가득 찬 체력에서 모자란 몫을 다 더한 것이다', () => {
    let lost = 0
    const open = (run: Run) => {
      const step = run.step.bind(run)
      run.step = (dt) => {
        step(dt)
        lost += Math.max(0, run.hero.max - run.hero.hp) / run.hero.max
      }
    }
    const t = crowdRun(1, BARE, '화살표', '컴퓨터', { open })
    expect(lost).toBeGreaterThan(0)
    expect(t.lost).toBeCloseTo(lost, 9)
  })
  it('몬스터가 나서는 둘레는 화면의 크기에 맞춘다', () => {
    const [pc, phone] = (['컴퓨터', '휴대폰'] as const).map((size) => ({ is: body(1, size).spawnRadius, want: viewOf(SIZES[size][0], SIZES[size][1]).spawn }))
    expect([pc!.is, phone!.is]).toEqual([pc!.want, phone!.want])
    // 두 화면의 둘레가 달라야 위의 줄이 크기를 본 것이다
    expect(pc!.want).not.toBe(phone!.want)
  })
  it('주먹 사이가 0.6초를 넘은 몫과, 니케에게서 돌아올 수 있던 몫을 따로 적는다', () => {
    const all: number[] = []
    for (const seed of [2, 5]) {
      let step = 0
      const at: number[] = []
      // 체력이 가득 차 있어도 오는 사건이다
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
      expect(t.healable).toBeCloseTo((step - 1) * 0.02, 6)
      expect(t.lost).toBe(stageRun(seed, 1, BARE).lost)
    }
    // 문턱의 양쪽에 붙은 틈이 다 든 판들이다. 규칙이 바뀌어 없어지면 다른 씨앗을 고른다
    expect([all.some((v) => v > 0.5 && v < 0.6 - 1e-9), all.some((v) => v > 0.6 + 1e-9 && v < 0.7)]).toEqual([true, true])
  })
})

describe('재기 앞에 보는 것', { timeout: 120_000 }, () => {
  const CLEAN: Faults = { broken: 0, missed: 0, late: 0, picked: 0, apart: 0, pulled: 0, stuck: 0, odd: 0, silent: 0, undone: 0, lines: [] }
  const [BOLT, ARC]: ShardId[][] = [['mjolnir'], ['hermes', 'mjolnir']]
  /** 걸음이 끝날 때마다 손을 댄다. 참을 돌려주면 그만한다 */
  const after = (change: (run: Run) => boolean) => (run: Run) => {
    const step = run.step.bind(run)
    let over = false
    run.step = (dt) => {
      step(dt)
      over ||= change(run)
    }
  }
  it('훑기: 유물이 든 판에 어긋난 것이 없다. 큰 몬스터와 싸우는 판과 여섯 칸 책의 판도 그렇다', () => {
    expect(sweep(1, BOLT!)).toEqual(CLEAN)
    expect(sweep(1, ARC!)).toEqual(CLEAN)
    expect(sweep(1, ['mjolnir', 'aegis', 'aegis', 'aegis', 'hermes'])).toEqual(CLEAN)
    // 여섯 칸 책은 떼가 거듭 오는 줄이다
    let most = 0
    const spoil = after((run) => ((most = Math.max(most, run.foes.length)), false))
    expect(sweep(1, ['hermes', 'mjolnir', 'aegis', 'aegis', 'hermes', 'aegis'], { spoil })).toEqual(CLEAN)
    expect(most).toBeGreaterThan(20)
  })
  it('훑기: 주먹에 맞은 놈은 hit 의 자리가 아니라 그놈으로 안다. 비스듬히 밀려 딴 놈의 자리에 가 있어도 안 헷갈린다', () => {
    let astray = 0
    // 주먹에 맞은 놈의 hit 을, 안 맞은 딴 놈의 자리에 적는다
    const spoil = (run: Run) => {
      const hurt = run.hurtFoe.bind(run)
      run.hurtFoe = (f, ...how) => {
        const from = run.events.length
        hurt(f, ...how)
        const e = run.events.slice(from).find((o) => o.type === 'hit' && o.src === 'slash')
        const other = run.foes.find((o) => o !== f && o.flash <= 0)
        if (e?.type !== 'hit' || !other) return
        Object.assign(e, { x: other.x, y: other.y - other.r })
        astray++
      }
    }
    expect(sweep(1, BOLT!, { spoil })).toEqual(CLEAN)
    expect(astray).toBeGreaterThan(0)
  })
  it('훑기: 신의 힘은 마지막 유물과 같은 걸음에 났나를 본다. 되부른 유물이 사이에 끼어도 된다', () => {
    // 되부른 유물 바로 뒤에 신의 힘이 나는 책이다
    const book: ShardId[] = ['hermes', 'nike', 'nike', 'nike', 'hermes', 'hermes']
    let gods = 0
    const spoil = after(({ events }) => ((gods += events.filter((e) => e.type === 'fistGod').length), false))
    expect(sweep(1, book, { spoil })).toEqual(CLEAN)
    expect(gods).toBeGreaterThan(0)
    // 신의 힘을 한 걸음 미루면 하나도 빠짐없이 걸린다. 그 걸음에는 서 있게 한다: 걸으면 자리가 달라져, 때를 안 봐도 걸린다
    let moved = 0
    const late = (run: Run) => {
      const step = run.step.bind(run)
      const held: RunEvent[] = []
      run.step = (dt) => {
        if (held.length) run.move = { x: 0, y: 0 }
        step(dt)
        const now = held.splice(0)
        const k = run.events.findIndex((e) => e.type === 'fistGod')
        if (k >= 0) {
          moved++
          held.push(...run.events.splice(k))
        }
        if (now.length) run.events.push(...now)
      }
    }
    const { picked } = sweep(1, book, { spoil: late })
    expect(moved > 0 && picked === moved).toBe(true)
  })
  /** 처음 나온 그런 터짐 하나를 고친다 */
  const burst = (change: (e: FistBurst) => void, turn = 0) => after((run) => {
    const e = run.events.find((o): o is FistBurst & typeof o => o.type === 'fistBurst' && o.turn === turn && o.hits.length > 0)
    if (e) change(e)
    return !!e
  })
  it.each<[keyof Faults, string, (run: Run) => void]>([
    ['broken', '5m 밖의 놈을 맞혔다', burst((e) => (e.hits[0]!.x += 200))],
    ['missed', '맞은 놈 하나가 빠졌다', burst((e) => e.hits.pop())],
    ['late', '차례가 하나 밀렸다', burst((e) => e.turn++)],
    ['picked', '없는 놈에게서 터졌다', burst((e) => (e.from = -1))],
    ['pulled', '맞은 놈이 나에게로 끌려왔다', pull],
    ['pulled', '맞은 놈이 나에게로 밀린다', (run) => {
      const hurt = run.hurtFoe.bind(run)
      run.hurtFoe = (f, ...how) => {
        hurt(f, ...how)
        if (how[3]?.startsWith('fist')) Object.assign(f, { kx: run.hero.x - f.x, ky: run.hero.y - f.y })
      }
    }],
    ['pulled', '맞은 놈이 나에게로 0.01 끌려왔다', (run) => {
      const hurt = run.hurtFoe.bind(run)
      run.hurtFoe = (f, ...how) => {
        const { x, y } = f
        hurt(f, ...how)
        const d = 100 * Math.hypot(run.hero.x - x, run.hero.y - y)
        if (how[3]?.startsWith('fist')) Object.assign(f, { x: x + (run.hero.x - x) / d, y: y + (run.hero.y - y) / d })
      }
    }],
    ['odd', '체력이 수가 아니다', after((run) => Number.isNaN((run.hero.hp = NaN)))],
    ['silent', '유물이 안 터진다', (run) => (run.fist!.struck = () => {})],
    ['stuck', '못 가는 땅에 섰다', (run) => {
      // 다음 걸음에 도로 놓는다: 거기 두면 끝까지 못 잡는다
      let back: (() => void) | null = null
      after((r) => {
        const f = r.foes[0]
        if (back) return back(), true
        if (!f) return false
        const { x, y } = f
        const spot = Array.from({ length: 4000 }, (_, i) => ({ x: r.hero.x + Math.cos(i) * i * 0.2, y: r.hero.y + Math.sin(i) * i * 0.2 })).find((s) => r.blocked(s.x, s.y))!
        Object.assign(f, spot)
        back = () => void Object.assign(f, { x, y })
        return false
      })(run)
    }],
  ])('훑기가 짚는다: %s, %s', (kind, _, spoil) => {
    expect(sweep(1, BOLT!, { spoil })[kind]).toBeGreaterThan(0)
  })
  /** 그 차례의 터짐 하나를 지운다. 빼지 않고 자가 안 보는 사건으로 바꾼다: 다른 사건의 차례는 그대로다 */
  const erase = (events: RunEvent[], turn: number) => {
    const k = events.findIndex((e) => e.type === 'fistBurst' && e.turn === turn)
    if (k >= 0) events[k] = { type: 'gem' }
    return k >= 0
  }
  it('훑기: 고를 놈이 있는데 통째로 안 터진 유물을 짚는다. 첫 유물도 둘째 유물도 그렇다', () => {
    const mute = (turn: number) => after(({ events }) => erase(events, turn))
    for (const [book, turn] of [[BOLT!, 0], [ARC!, 1]] as const) expect(sweep(1, book, { spoil: mute(turn) }).picked).toBeGreaterThan(0)
  })
  it('훑기: 맞은 놈이 모두 97 밖으로 나가 규칙대로 건너뛴 유물은 짚지 않는다. 하나라도 안에 남았거나 되돌아왔으면 짚는다', () => {
    /**
     * 둘 넘게 맞고 아무도 안 쓰러진 첫 주먹에서, 맞은 놈을 첫 유물의 때까지 104에 붙들어 둔다. 옮겨만 두면 빠른 놈은 그새 97 안으로 돌아온다. 옆 주먹만 맞은 놈은 그대로 둔다.
     * stay: 하나는 94에 붙들고 유물을 지운다. home: 첫 유물의 때가 지난 뒤 60으로 되돌린다. back: 되돌리고 둘째 유물을 지운다
     */
    const once = (seed: number, book: ShardId[], how?: 'stay' | 'home' | 'back') => {
      let [punch, swings, steps, bursts] = [0, 0, 0, 0]
      let cut: Foe[] = []
      const spoil = after(({ events, foes, hero }) => {
        const put = (list: Foe[], d: number) => {
          for (const f of list) {
            const k = d / Math.hypot(f.x - hero.x, f.y - hero.y)
            Object.assign(f, { x: hero.x + (f.x - hero.x) * k, y: hero.y + (f.y - hero.y) * k })
          }
        }
        const swung = events.some((e) => e.type === 'swing')
        swings += Number(swung)
        const sides = events.flatMap((e) => (e.type === 'fistSides' && !e.again ? e.hits.map((h) => h.id) : []))
        if (!punch && swung && !events.some((e) => e.type === 'kill') && sides.length >= Number(book.includes('nike'))) {
          cut = foes.filter((f) => f.flash > 0 && !sides.includes(f.id))
          if (cut.length > 1) punch = swings
        }
        if (punch && steps < 6) {
          put(cut, 104)
          if (how === 'stay') put(cut.slice(0, 1), 94)
        } else if (punch && steps === 6 && (how === 'home' || how === 'back')) put(cut, 60)
        steps += Number(punch > 0)
        const rub = { stay: 0, home: NaN, back: 1, none: NaN }[how ?? 'none']
        if (events.some((e) => e.type === 'fistBurst' && e.punch === punch) && !erase(events, rub)) bursts++
        return false
      })
      const { picked } = sweep(seed, book, { spoil })
      return { found: punch > 0, picked, bursts }
    }
    /** 그런 주먹이 없는 판도 있다: 있는 첫 씨앗에서 본다 */
    const away = (book: ShardId[], how?: Parameters<typeof once>[2]) => {
      let out = once(1, book, how)
      for (let seed = 2; !out.found && seed <= 8; seed++) out = once(seed, book, how)
      return out
    }
    const gone = { found: true, picked: 0, bursts: 0 }
    expect([away(BOLT!), away(['nike', 'mjolnir']), away(BOLT!, 'stay'), away(ARC!, 'back')]).toEqual([gone, gone, { ...gone, picked: 1 }, { ...gone, picked: 1 }])
    // 돌아온 놈에게서 둘째 유물이 터져 또 맞아도, 첫 유물을 건너뛴 것은 그대로다
    expect(away(ARC!, 'home')).toEqual({ ...gone, bursts: 1 })
  })
  it('훑기: 시간 안에 못 끝낸 판을 짚는다', () => {
    expect(sweep(1, BOLT!, { long: 5 }).undone).toBe(1)
  })
  it('훑기: 함께 터지는 판은 한 주먹의 유물이 모두 한 놈에게서 터졌나를 본다. 이어 터지는 판에서는 보지 않는다', () => {
    const spoil = burst((e) => (e.from = -1), 1)
    const [apart, plain] = [sweep(1, ARC!, { together: true, spoil }), sweep(1, ARC!, { spoil })]
    expect([apart.apart > 0, plain.apart, plain.picked > 0]).toEqual([true, 0, true])
  })
  it('훑기: 함께 터지는 판은 유물이 모두 한때에 터진다. 첫 유물인 아이기스는 내 둘레에서 터지니 놈을 견주지 않고, 되부른 유물도 뺀다', () => {
    const seen = { broken: 0, missed: 0, late: 0, picked: 0, silent: 0 }
    expect(sweep(1, ARC!, { together: true })).toMatchObject({ ...seen, apart: 0 })
    expect(sweep(1, ['aegis', 'hermes'], { together: true })).toMatchObject({ ...seen, apart: 0 })
    // 앞의 유물에 3 밀린 놈이 호의 금에 걸치는 판이다: 걸음의 처음 자리로 보면 놓친 놈으로 짚는다
    expect(sweep(1, ['mjolnir', 'mjolnir', 'hermes'], { together: true })).toMatchObject(seen)
    const echo = after((run) => {
      for (const e of run.events) if (e.type === 'fistBurst' && e.turn === 1) Object.assign(e, { from: -1, echo: true })
      return false
    })
    expect(sweep(1, ARC!, { together: true, spoil: echo }).apart).toBe(0)
  })
  it.each([false, true])('훑기: 금에 걸친 놈도 봐주지 않는다 (함께 터지는 판 %s)', (together) => {
    let left = 0
    // 고리의 금에서 3이 안 되게 안쪽에 선 산 놈 하나를, 뒤따르는 제 hit 과 함께 뺀다
    const graze = after(({ events }) => {
      const e = events.find((o): o is FistBurst & typeof o => o.type === 'fistBurst')
      const k = e?.hits.findIndex((h) => !h.dead && e.r - Math.hypot(h.x - e.x, h.y - e.y) < 3) ?? -1
      if (k < 0) return false
      const told = events.flatMap((o, i) => (o.type === 'hit' && i > events.indexOf(e as (typeof events)[number]) ? [i] : []))
      events.splice(told[k]!, 1)
      left += e!.hits.splice(k, 1).length
      return true
    })
    const { missed, lines } = sweep(1, ['aegis', 'aegis'], { together, spoil: graze })
    expect([left, missed, lines.length]).toEqual([1, 1, 1])
  })
  it('아는 답: 덩치 하나가 빈손으로는 표의 대수, 유물이 더해지면 셈만큼 덜 든다', () => {
    const brute = FISTS.brute!
    expect(pinned([])).toBe(brute)
    // 조각 하나에 주먹이 1.25배, 벼락이 주먹의 절반이다: 대수 / (1.25 × 1.5)를 올린 것
    expect(pinned(BOLT!)).toBe(Math.ceil(brute / (power(BOLT!) * (1 + strong('mjolnir', 1)))))
    // 딱 떨어지는 책도 있다: 소수의 끝자리가 한 주먹을 더 만들지 않는다
    for (const { book } of PUNCHES.filter((p) => !p.book.includes('nike'))) {
      const each = power(book) * (1 + SHARD_IDS.filter((id) => id !== 'megingjord' && book.includes(id)).reduce((n, id) => n + strong(id as 'mjolnir', book.filter((b) => b === id).length as 1), 0))
      expect(pinned(book) === Math.ceil(brute / each - 1e-6), book.join(' ')).toBe(true)
    }
  })
})
