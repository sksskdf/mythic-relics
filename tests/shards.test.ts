import { describe, expect, it } from 'vitest'

import { godOf, LAST, lastShard, mateOf, PAIRS, PARTS, SEATS, seatsOf, SHARD_IDS, Shards, STARTERS, type ShardGod, type ShardId } from '../src/game/shards'

const count = (held: readonly ShardId[], id: ShardId) => held.filter((h) => h === id).length

/** 집은 차례와 운을 그대로 되풀이한 책. 운은 열둘로 나눈 값이라 후보가 넷까지면 모두 고르게 나온다 */
function replay(picks: readonly ShardId[], luck: readonly number[]) {
  let asked = 0
  const s = new Shards(() => ((luck[asked++] ?? 0) + 0.5) / 12)
  for (const id of picks) {
    s.rise()
    if (!s.take(id)) throw new Error(`${id} 이(가) 솟지 않았다`)
  }
  return { s, asked: () => asked }
}

/** 여기서 솟을 수 있는 모든 셋과, 그 셋이 나오는 운 */
const known = new Map<string, { set: readonly ShardId[]; luck: number[] }[]>()
function sets(picks: readonly ShardId[], luck: readonly number[]) {
  const key = `${picks}/${luck}`
  if (!known.has(key)) known.set(key, find(picks, luck))
  return known.get(key)!
}
function find(picks: readonly ShardId[], luck: readonly number[]) {
  const probe = replay(picks, luck)
  const before = probe.asked()
  probe.s.rise()
  const asks = probe.asked() - before
  expect(asks).toBeLessThanOrEqual(2)
  const out = new Map<string, { set: readonly ShardId[]; luck: number[] }>()
  for (let k = 0; k < 12 ** asks; k++) {
    const more = [...luck, ...[k % 12, Math.floor(k / 12)].slice(0, asks)]
    const set = replay(picks, more).s.rise()!
    if (!out.has(set.join())) out.set(set.join(), { set, luck: more })
  }
  return [...out.values()]
}

/** 그 차례로 정말 집은 책. 운은 되는 것을 찾아 쓴다 */
function gather(picks: readonly ShardId[], n = 0, luck: number[] = []): Shards | null {
  if (n === picks.length) return replay(picks, luck).s
  for (const s of sets(picks.slice(0, n), luck)) {
    const book = s.set.includes(picks[n]!) ? gather(picks, n + 1, s.luck) : null
    if (book) return book
  }
  return null
}

/** 고르기와 운의 모든 갈래. 솟을 때마다 visit, 다섯을 집으면 done */
function every({ visit, done }: { visit?: (picks: ShardId[], set: readonly ShardId[]) => void; done?: (held: ShardId[]) => void }, picks: ShardId[] = [], luck: number[] = []) {
  if (picks.length === LAST) return done?.(picks)
  for (const s of sets(picks, luck)) {
    visit?.(picks, s.set)
    for (const id of s.set) every({ visit, done }, [...picks, id], s.luck)
  }
}

describe('솟는 셋', () => {
  it('처음은 묠니르 · 아이기스 · 신발이다', () => {
    expect(new Shards(() => 0).rise()).toEqual(['mjolnir', 'aegis', 'hermes'])
  })

  it('어떻게 골라도 늘 다른 셋이고, 처음 것과 방금 것과 그 짝이 다 모일 때까지 끊기지 않는다', () => {
    let seen = 0
    every({
      visit(picks, set) {
        seen++
        expect(new Set(set).size).toBe(3)
        for (const id of set) expect(count(picks, id)).toBeLessThan(PARTS)
        if (!picks.length) return
        const last = picks.at(-1)!
        for (const id of [picks[0]!, last, ...(last === 'nike' ? [] : [mateOf(last)])]) if (count(picks, id) < PARTS) expect(set).toContain(id)
        if (last === 'nike') expect(set.includes('aegis') || set.includes('hermes')).toBe(true)
      },
    })
    expect(seen).toBeGreaterThan(100)
  })

  it('빈 자리는 솟은 지 가장 오래된 유물이 채운다', () => {
    // 처음 것과 방금 것이 겹쳐 자리가 난다. 아이기스 · 니케 · 신발이 같은 때라 운이 고른다
    expect(sets(['mjolnir'], []).map((s) => s.set[2]).sort()).toEqual(['aegis', 'hermes', 'nike'])
    // 방금 빈 자리를 채운 것은 다음 빈 자리에 다시 오지 않는다
    for (const s of sets(['mjolnir'], [])) for (const next of sets(['mjolnir', 'mjolnir'], s.luck)) expect(next.set).not.toContain(s.set[2])
  })

  it('니케의 짝은 이번 셋에 없는 쪽이다', () => {
    for (const [first, other] of [['aegis', 'hermes'], ['hermes', 'aegis']] as const) for (const s of sets([first, 'nike'], [])) expect(s.set).toEqual([first, 'nike', other])
  })

  it('가라앉았다 다시 솟아도 같은 셋이고, 솟지 않은 것은 집히지 않는다', () => {
    const s = new Shards(() => 0.9)
    const set = s.rise()
    expect(s.rise()).toBe(set)
    expect(s.take('nike')).toBe(false)
    expect(s.held).toEqual([])
    expect(s.take('aegis')).toBe(true)
    expect(s.take('mjolnir')).toBe(false)
  })
})

describe('신이 되는 셈', () => {
  it('처음 무엇을 집었든, 운이 어떻든 세 신이 모두 된다', () => {
    /** 운은 가장 나쁜 쪽으로, 고르기는 가장 좋은 쪽으로 */
    const can = (god: ShardGod, picks: ShardId[], luck: number[]): boolean =>
      picks.length === LAST ? godOf([...picks, lastShard(picks)]) === god : sets(picks, luck).every((s) => s.set.some((id) => can(god, [...picks, id], s.luck)))
    for (const start of STARTERS) for (const god of Object.keys(PAIRS) as ShardGod[]) expect(can(god, [start], []), `${start} 로 시작해 ${god}`).toBe(true)
  })

  it('한 유물 셋을 모으면 늘 신이 된다', () => {
    let gods = 0
    every({
      done(held) {
        const whole = [...held, lastShard(held)]
        for (const id of SHARD_IDS) expect(count(whole, id)).toBeLessThanOrEqual(PARTS)
        if (!SHARD_IDS.some((id) => count(held, id) === PARTS)) return
        gods++
        expect(godOf(whole), held.join()).not.toBeNull()
      },
    })
    expect(gods).toBeGreaterThan(0)
  })

  it('큰 몬스터는 신이 되는 조각을 갖고 온다', () => {
    // 책에 없던 짝
    expect(lastShard(['mjolnir', 'mjolnir', 'mjolnir', 'aegis', 'hermes'])).toBe('megingjord')
    // 니케만 셋이면 아이기스
    expect(lastShard(['mjolnir', 'nike', 'nike', 'nike', 'mjolnir'])).toBe('aegis')
    // 둘 다 셋째가 모자라면 먼저 집은 것
    expect(lastShard(['aegis', 'nike', 'nike', 'aegis', 'hermes'])).toBe('aegis')
    expect(lastShard(['mjolnir', 'nike', 'aegis', 'aegis', 'nike'])).toBe('nike')
  })

  it('이미 신이 될 책이면 덜 모은 쪽, 둘 넘게 모자라면 가장 많이 모은 것을 갖고 온다', () => {
    expect(lastShard(['mjolnir', 'mjolnir', 'mjolnir', 'megingjord', 'aegis'])).toBe('megingjord')
    expect(lastShard(['mjolnir', 'aegis', 'aegis', 'hermes', 'megingjord'])).toBe('aegis')
    expect(lastShard(['mjolnir', 'aegis', 'aegis', 'hermes', 'mjolnir'])).toBe('mjolnir')
  })

  it('한 유물이 셋이어도 짝이 없으면 여섯 칸이 차도 신이 아니다', () => {
    const s = gather(['mjolnir', 'aegis', 'aegis', 'mjolnir', 'hermes'])!
    expect(s.last).toBe('mjolnir')
    expect(s.finish()).toBeNull()
    expect(s.held).toEqual(['mjolnir', 'aegis', 'aegis', 'mjolnir', 'hermes', 'mjolnir'])
    expect(s.god).toBeNull()
    expect(godOf(s.held)).toBeNull()
  })

  it('아테나와 헤르메스가 될 책에서도 마지막 조각이 맞고, 그것을 꽂으면 그 신이 된다', () => {
    for (const [picks, last, god] of [
      [['aegis', 'aegis', 'aegis', 'nike', 'mjolnir'], 'nike', 'athena'],
      [['aegis', 'nike', 'nike', 'aegis', 'nike'], 'aegis', 'athena'],
      [['hermes', 'hermes', 'hermes', 'aegis', 'mjolnir'], 'nike', 'hermes'],
      [['hermes', 'nike', 'hermes', 'mjolnir', 'mjolnir'], 'hermes', 'hermes'],
    ] as const) {
      const s = gather(picks)
      expect(s, picks.join()).not.toBeNull()
      expect(s!.last, picks.join()).toBe(last)
      expect(s!.finish(), picks.join()).toBe(god)
      expect(s!.held.at(-1)).toBe(last)
    }
  })

  it('신이 안 될 책에서 모은 수가 같으면 방금 집은 유물이 마지막 조각이다', () => {
    expect(lastShard(['mjolnir', 'megingjord', 'hermes', 'nike', 'aegis'])).toBe('aegis')
    expect(lastShard(['aegis', 'nike', 'mjolnir', 'megingjord', 'hermes'])).toBe('hermes')
  })
  it('하나만 더 있으면 신이 되는 책에서 같으면 먼저 집은 것이 마지막 조각이다', () => {
    const picks: ShardId[] = ['mjolnir', 'mjolnir', 'megingjord', 'megingjord', 'aegis']
    expect(gather(picks)!.last).toBe('mjolnir')
  })

  it('니케로 두 신이 함께 되면 먼저 집은 유물의 신이다', () => {
    expect(godOf(['hermes', 'nike', 'nike', 'nike', 'aegis', 'aegis'])).toBe('hermes')
    expect(godOf(['aegis', 'nike', 'nike', 'nike', 'hermes', 'hermes'])).toBe('athena')
  })

  it('책이 다 차기 전에는 신이 아니고, 다섯 칸 뒤에는 솟지 않는다', () => {
    const s = new Shards(() => 0)
    while (s.held.length < LAST) {
      expect(s.last).toBeNull()
      expect(s.finish()).toBeNull()
      const set = s.rise()!
      s.take((['mjolnir', 'megingjord'] as const).find((id) => set.includes(id)) ?? set[0]!)
      expect(s.god).toBeNull()
    }
    expect(s.rise()).toBeNull()
    expect(s.finish()).toBe('thor')
    s.finish()
    expect(s.held).toHaveLength(SEATS)
  })
})

describe('책의 자리', () => {
  it('어떻게 골라도 여섯 칸이 겹치지 않고, 신이 될 때 말고는 앉은 조각을 옮기지 않는다', () => {
    every({
      done(held) {
        const whole = [...held, lastShard(held)]
        const god = godOf(whole)
        for (let n = 1; n <= SEATS; n++) {
          const now = seatsOf(whole.slice(0, n))
          expect(new Set(now.map((s) => s.seat)).size).toBe(n)
          if (n === SEATS && god) continue
          expect(now.slice(0, n - 1)).toEqual(seatsOf(whole.slice(0, n - 1)))
          // 왼쪽 쪽은 끝까지 처음 집은 유물의 자리다
          for (const s of now) if (s.id === whole[0]) expect(s.seat).toBe(s.part)
        }
        if (!god) return
        const end = seatsOf(whole)
        const left = end.find((s) => s.seat === 0)!.id
        if (PAIRS[god].includes(whole[0]!)) expect(left).toBe(whole[0])
        for (const s of end) if (PAIRS[god].includes(s.id)) expect(s.seat).toBe(s.part + (s.id === left ? 0 : 3))
      },
    })
  })

  it('신의 두 유물에 처음 집은 유물이 없으면 둘 가운데 먼저 집은 쪽이 왼쪽에 앉는다', () => {
    const left = (held: ShardId[]) => [godOf(held), ...[0, 1, 2].map((seat) => seatsOf(held).find((s) => s.seat === seat)!.id)]
    // 짝의 표(PAIRS)에서 뒤에 적힌 유물을 먼저 집은 책과, 앞에 적힌 유물을 먼저 집은 책
    expect(left(['hermes', 'megingjord', 'megingjord', 'mjolnir', 'aegis', 'megingjord'])).toEqual(['thor', 'megingjord', 'megingjord', 'megingjord'])
    expect(left(['mjolnir', 'nike', 'nike', 'nike', 'hermes', 'megingjord'])).toEqual(['hermes', 'nike', 'nike', 'nike'])
    expect(left(['hermes', 'mjolnir', 'mjolnir', 'mjolnir', 'aegis', 'megingjord'])).toEqual(['thor', 'mjolnir', 'mjolnir', 'mjolnir'])
  })

  it('짝은 앞 토막부터, 다른 유물은 뒤 토막부터 앉고 넘치면 왼쪽도 뒤에서부터 앉는다', () => {
    const at = (held: ShardId[]) => seatsOf(held).map((s) => s.seat)
    expect(at(['mjolnir', 'megingjord', 'aegis', 'megingjord'])).toEqual([0, 3, 5, 4])
    expect(at(['mjolnir', 'aegis', 'aegis', 'hermes', 'aegis'])).toEqual([0, 5, 4, 3, 2])
    expect(at(['mjolnir', 'aegis', 'aegis', 'hermes', 'megingjord'])).toEqual([0, 5, 4, 3, 2])
  })
})
