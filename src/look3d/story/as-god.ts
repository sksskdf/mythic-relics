import { PAIRS, type ShardGod } from '../../game/shards'

/** 토르의 편을 다른 신의 편으로 바꾼다: 유물과 신의 이름만 모두 바꾸고 자리와 때는 그대로 둔다. 편을 신마다 하나씩 더하지 않으려고 둔다 (shards.html 의 ?as) */
export function asGod<T>(clip: T, god: ShardGod): T {
  const names: Readonly<Record<string, string>> = { thor: god, [PAIRS.thor[0]]: PAIRS[god][0], [PAIRS.thor[1]]: PAIRS[god][1] }
  const swap = (v: unknown): unknown =>
    typeof v === 'string' ? (names[v] ?? v) : Array.isArray(v) ? v.map(swap) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, o]) => [k, swap(o)])) : v
  return swap(clip) as T
}
