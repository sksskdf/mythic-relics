import { LAST, lastShard, mateOf, PARTS, SHARD_IDS, Shards, STARTERS, type ShardId } from '../src/game/shards'

/**
 * 유물의 값을 재는 셈: 나올 수 있는 책, 집는 사람 일곱, 자 2에서 7의 판정 (#356).
 * 셈하는 법은 #304의 「유물의 값을 재는 법」 그대로다. 값을 하나도 보기 앞에 적었고, 문턱 · 식 · 판 수는 값을 본 뒤에 고치지 않는다.
 * 화면도 판도 모른다: 재는 명령이 한 판에 한 줄씩 남긴 파일을 받아 셈만 한다. 게임에는 안 들어간다.
 */

export type Held = readonly ShardId[]
const count = (held: Held, id: ShardId) => held.filter((h) => h === id).length
const sum = (list: Iterable<number>) => {
  let s = 0
  for (const v of list) s += v
  return s
}
const dot = (a: Float64Array, b: Float64Array) => {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!
  return s
}
/** 더하고 나누다 생긴 끝자리의 차이는 같은 값으로 본다 */
const HAIR = 1e-9

// ===== 갈래: 나올 수 있는 책과 서로 다른 주먹 =====
/** 같은 주먹으로 묶는 열쇠: 이어 터지는 셋(처음 솟는 셋과 같다)이 처음 나온 차례와 다섯 유물의 개수 */
export const punchKey = (held: Held) => `${[...new Set(held)].filter((id) => STARTERS.includes(id)).join('>')} ${SHARD_IDS.map((id) => count(held, id)).join('')}`

/** 서로 다른 주먹 하나. 꽂은 조각의 수가 곧 그 주먹으로 치울 단계다. 이 주먹이 되는 책은 여럿일 수 있고, 재는 판은 book 으로 돈다 */
export interface Punch {
  key: string
  stage: number
  book: Held
}
export const PUNCHES: Punch[] = []
const known = new Map<string, number>()
function punchOf(book: Held) {
  const key = punchKey(book)
  if (!known.has(key)) known.set(key, PUNCHES.push({ key, stage: book.length, book }) - 1)
  return known.get(key)!
}

/** 갈래의 한 마디: 여기까지 꽂은 책과 그 주먹(PUNCHES 의 몇째), 여기서 솟을 수 있는 셋마다의 몫 */
interface Fork {
  held: Held
  punch: number
  rises: { share: number; next: Fork[] }[]
}
/** 운은 열둘로 나눠 모두 넣어 본다. 같은 때 솟은 후보가 넷까지라 고르게 갈린다 (shards.test.ts 와 같다) */
const LUCK = 12
/** 이 책에서 솟을 수 있는 셋과, 그 셋이 나오는 운과 몫. 운을 더 물으면 그 자리의 열둘로 갈린다 */
function* sets(held: Held, luck: readonly number[], share = 1): Generator<{ set: Held; luck: readonly number[]; share: number }> {
  let asked = 0
  const s = new Shards(() => ((luck[asked++] ?? 0) + 0.5) / LUCK)
  for (const id of held) {
    s.rise()
    if (!s.take(id)) throw new Error(`${id} 이(가) 솟지 않았다`)
  }
  const set = s.rise()!
  if (asked <= luck.length) yield { set, luck, share }
  else for (let k = 0; k < LUCK; k++) yield* sets(held, [...luck, k], share / LUCK)
}
function grow(held: Held, luck: readonly number[]): Fork {
  const node: Fork = { held, punch: held.length ? punchOf(held) : -1, rises: [] }
  if (held.length === LAST) return node
  // 같은 셋이 솟았으면 그 뒤도 같다
  const same = new Map<string, { set: Held; luck: readonly number[]; share: number }>()
  for (const s of sets(held, luck)) {
    const was = same.get(s.set.join())
    if (was) was.share += s.share
    else same.set(s.set.join(), s)
  }
  for (const s of same.values()) node.rises.push({ share: s.share, next: s.set.map((id) => grow([...held, id], s.luck)) })
  return node
}
const ROOT = grow([], [])

/** 책 한 권: 꽂은 차례, 아무거나 집는 사람이 이 책을 갖게 될 몫, 단계 1부터의 주먹 (PUNCHES 의 몇째) */
export interface Book {
  held: Held
  share: number
  path: readonly number[]
}
/** n 조각을 꽂은 책 모두. 꽂은 차례까지 친다 */
export function booksOf(n: number): Book[] {
  const out = new Map<string, Book>()
  const go = (node: Fork, share: number, path: readonly number[]) => {
    if (node.held.length < n) {
      for (const r of node.rises) for (const c of r.next) go(c, (share * r.share) / r.next.length, [...path, c.punch])
      return
    }
    const was = out.get(node.held.join())
    if (was) was.share += share
    else out.set(node.held.join(), { held: node.held, share, path })
  }
  go(ROOT, 1, [])
  return [...out.values()]
}
export const BOOKS = booksOf(LAST)
/** 큰 몬스터의 조각까지 여섯 칸이 다 찬 책의 서로 다른 주먹. 자로는 재지 않고 훑기만 돈다 */
export const SIXES: Punch[] = [...new Map(BOOKS.map(({ held }) => [...held, lastShard(held)]).map((book) => [punchKey(book), { key: punchKey(book), stage: book.length, book }])).values()]

// ===== 집는 사람 =====
/** 주먹마다 제 단계를 치우는 데 드는 주먹 수 (PUNCHES 의 차례) */
export type Cost = Float64Array
/** 솟은 것 하나의 점수. 가장 높은 것을 집고, 같으면 고르게 나눠 뽑는다. cost 는 그것을 꽂은 책으로 바로 다음 단계를 치울 때 드는 주먹 수다 */
export type Taste = (id: ShardId, held: Held, cost: number) => number
const even: Taste = () => 0
const mate: Taste = (id, held) => (held[0] && held[0] !== 'nike' && id === mateOf(held[0]) ? PARTS + 1 : count(held, id))
const fresh: Taste = (id, held) => (held.includes(id) ? 0 : 1)
export const PICKERS = {
  보고: (_id, _held, cost) => -cost,
  거꾸로: (_id, _held, cost) => cost,
  아무거나: even,
  '늘 키우기': (id, held) => count(held, id),
  /** 첫 유물의 짝이 없으면 늘 키우기 */
  '늘 짝': mate,
  /** 다 있으면 셋을 고르게 */
  '늘 새것': fresh,
  /** 세 유물을 세 자리에 따로 심은 난수로 앉히므로 표에서는 아무거나와 같다. 진짜 거리로는 자 8의 흉내에서 본다 */
  '가장 가까운 것': even,
} satisfies Record<string, Taste>
export type Who = keyof typeof PICKERS
/** 문턱 없이 하나 더 적는 「눈으로 읽는 사람」: 다음이 떼뿐이면 늘 짝, 덩치 · 큰 덩치 · 큰 몬스터가 섞였으면 늘 새것과 같다 */
const BIG: readonly number[] = [2, 4, 5]
export const READER: Taste = (id, held, cost) => (BIG.includes(held.length + 1) ? fresh : mate)(id, held, cost)

/** 그 사람이 단계마다 그 주먹을 들고 있을 몫 (PUNCHES 의 차례). 난수로 뽑지 않고, 나올 수 있는 모든 갈래에 몫을 곱해 더한다. cost 는 고를 때 보는 표다 */
export function sharesOf(taste: Taste, cost: Cost = new Float64Array(PUNCHES.length)): Float64Array {
  const out = new Float64Array(PUNCHES.length)
  const go = (node: Fork, share: number) => {
    if (node.held.length) out[node.punch]! += share
    for (const r of node.rises) {
      const likes = r.next.map((c) => taste(c.held.at(-1)!, node.held, cost[c.punch]!))
      const best = Math.max(...likes) - HAIR
      const picks = r.next.filter((_, i) => likes[i]! >= best)
      for (const c of picks) go(c, (share * r.share) / picks.length)
    }
  }
  go(ROOT, 1)
  return out
}
const ANY = sharesOf(PICKERS.아무거나)

/** 그 사람이 한 판에서 정말로 집는 차례 (확인 판). 단계마다의 책이고 0은 빈 책이다. 솟는 셋도, 같은 점수를 나누는 것도 사람과 씨앗마다 따로 심은 난수로 뽑는다. pick 은 홀수 씨앗과 짝수 씨앗의 표(halves)다. 보고와 거꾸로는 제 씨앗이 들지 않은 쪽을 본다: 고른 표에 그 판이 들어 있으면 저절로 이긴다 */
export function pathOf(who: Who, seed: number, pick?: readonly [Cost, Cost]): Held[] {
  const cost = pick?.[seed % 2 ? 1 : 0] ?? new Float64Array(PUNCHES.length)
  const rand = dice(Math.imul(seed * 8 + Object.keys(PICKERS).indexOf(who), 0x9e3779b1) >>> 0)
  const s = new Shards(rand)
  const out: Held[] = [[]]
  while (out.length <= LAST) {
    const up = s.rise()!
    const likes = up.map((id) => PICKERS[who](id, s.held, cost[punchOf([...s.held, id])]!))
    const best = up.filter((_, i) => likes[i]! >= Math.max(...likes) - HAIR)
    s.take(best[Math.floor(rand() * best.length)]!)
    out.push([...s.held])
  }
  return out
}

/** 그 몫대로 들었을 때 단계 1에서 5까지 드는 주먹 수 */
export function stagesOf(shares: Float64Array, cost: Cost): number[] {
  const out = Array<number>(LAST).fill(0)
  PUNCHES.forEach((p, i) => (out[p.stage - 1]! += shares[i]! * cost[i]!))
  return out
}

/** 보고 집는 사람과 거꾸로 집는 사람. pick 의 표로 고르고 score 의 표로 센다: 한 표로 둘 다 하면 운 좋게 나온 책을 골라 저절로 이긴다 */
export function seeing(pick: Cost, score: Cost) {
  const [see, back] = [PICKERS.보고, PICKERS.거꾸로].map((t) => stagesOf(sharesOf(t, pick), score)) as [number[], number[]]
  const gain = stagesOf(ANY, score).map((any, i) => any - see[i]!)
  return {
    see: sum(see),
    back: sum(back),
    /** 단계마다 아무거나보다 덜 든 주먹 */
    gain,
    /** 자 5의 앞: 단계 2에서 4의 평균 */
    front: sum(gain.slice(1, 4)) / 3,
    /** 자 5의 뒤: 거꾸로보다 덜 든 몫 */
    rear: 1 - sum(see) / sum(back),
  }
}

// ===== 가장 빠른 1할 =====
const TENTH = 0.1
/**
 * 가장 빠른 1할에서 유물마다 든 책의 몫과 첫 칸마다의 몫. 빠른 책부터 무게(share)를 더해 10%가 찰 때까지이고, 걸친 책은 남은 몫만 센다.
 * 값이 같은 책이 함께 걸치면 같은 비로 나눠 센다: 늘어놓은 차례가 답을 바꾸지 않는다
 */
export function fastest(books: readonly Book[], cost: Cost) {
  const list = books.map((b) => ({ ...b, cost: sum(b.path.map((p) => cost[p]!)) })).sort((a, b) => a.cost - b.cost)
  const none = () => Object.fromEntries(SHARD_IDS.map((id) => [id, 0])) as Record<ShardId, number>
  const out = { holds: none(), firsts: none() }
  for (let i = 0, left = TENTH; i < list.length && left > HAIR; ) {
    let to = i + 1
    while (to < list.length && list[to]!.cost - list[i]!.cost <= HAIR) to++
    const tied = list.slice(i, to)
    const all = sum(tied.map((b) => b.share))
    const part = Math.min(1, left / all)
    for (const b of tied) {
      out.firsts[b.held[0]!] += (b.share * part) / TENTH
      for (const id of new Set(b.held)) out.holds[id] += (b.share * part) / TENTH
    }
    left -= all * part
    i = to
  }
  return out
}

// ===== 줄 =====
/** 어떤 판인가 */
export interface Where {
  /** 튼 빈 땅의 「떼」, 숲의 「한 판」 */
  ruler: '떼' | '한 판'
  walk: '봇' | '화살표'
  /** 이어 터뜨리나, 한자리에서 함께 터뜨리나. 「함께」는 자 2에만 있다 */
  how: '이어' | '함께'
  /** 꽂은 차례대로. 빈손은 비어 있다 */
  book: Held
  /** 「한 판」의 몇째 단계인가. 「떼」에는 없다 */
  stage?: number
}
/**
 * 한 판이 한 줄이다. 칸의 이름은 여기서 정하고 재는 명령이 따른다. 적기만 하는 칸은 더 있어도 된다.
 * 한 파일에는 CELLS 의 판만 둔다: 집는 사람이 단계를 이어 도는 확인 판이 섞이면 두 번 적힌 줄로 보고 판정하지 않는다
 */
export interface Row extends Where {
  seed: number
  /** 240초 안에 끝났나. 못 끝낸 판도 한 줄로 남긴다: 그 판의 수는 셈에 안 들어 비어 있어도 된다 */
  done: boolean
  /** 못 끝낸 까닭이 흠이 아니라서 지휘가 빼기로 했나 (#304의 10절 5). 100에 하나를 셀 때만 빠진다: 셈에서는 다른 못 끝낸 판과 똑같이 그 씨앗을 짝째 뺀다 */
  spared?: boolean
  /** 휘두른 주먹 수(swing 사건의 수), 걸린 초, 잃은 체력 (가득 찬 체력의 몇 배). 끝난 줄에는 자를 가리지 않고 셋이 다 있어야 한다 */
  fists: number
  sec: number
  lost: number
}
/** JSON에 없는 수는 그대로 적으면 null 이 되어, 빈칸이었는지 끝없이 컸는지 알 수 없다: 글자로 적고 읽을 때 되돌린다 */
const WORDS: Record<string, number> = { NaN, Infinity, '-Infinity': -Infinity }
/** 줄 하나를 파일에 적을 글로 */
export const lineOf = (row: object) => `${JSON.stringify(row, (_, v: unknown) => (typeof v === 'number' && !Number.isFinite(v) ? `${v}` : v))}\n`
/** 줄 파일의 글을 줄로. 한 줄이 JSON 하나다. 깨진 줄은 어느 파일의 몇째 줄인지만 대고 던진다: 줄의 글을 옮기면 재는 중에 값이 보인다 */
export const rowsOf = (text: string, file = ''): Row[] =>
  text.split('\n').flatMap((line, i) => {
    if (!line.trim()) return []
    try {
      const row = JSON.parse(line, (_, v: unknown) => (typeof v === 'string' && Object.hasOwn(WORDS, v) ? WORDS[v] : v)) as Row | null
      if (typeof row === 'object' && row) return [row]
    } catch {
      // 아래에서 함께 던진다
    }
    throw new Error(`${file}:${i + 1} 깨진 줄이다`)
  })

/** 재는 칸: 이 판을 씨앗만 바꿔 runs 번 돈다 */
export interface Cell extends Where {
  runs: number
}
const [M, A, H] = ['mjolnir', 'aegis', 'hermes'] as const
/** 자 2의 책: 둘을 이은 여섯과 셋을 이은 여섯. 셋을 이은 책은 넷째 조각부터 나와서 첫 유물이 둘이다 */
const TWOS: readonly Held[] = [[M, A], [A, M], [M, H], [H, M], [A, H], [H, A]]
const THREES: readonly Held[] = [[M, A, M, H], [M, H, M, A], [A, M, A, H], [A, H, A, M], [H, M, H, A], [H, A, H, M]]
/** 자 3의 세 쌍: 둘씩 모은 책을 앞뒤로 */
const TURNS: readonly (readonly [name: string, one: Held, other: Held])[] = [
  ['묠2아2', [M, M, A, A], [A, A, M, M]],
  ['묠2신2', [M, M, H, H], [H, H, M, M]],
  ['아2신2', [A, A, H, H], [H, H, A, A]],
]
const crowd = (book: Held, walk: Where['walk'], how: Where['how'], runs: number): Cell => ({ ruler: '떼', walk, how, book, runs })
const round = (book: Held, stage: number, walk: Where['walk'], runs: number): Cell => ({ ruler: '한 판', walk, how: '이어', book, stage, runs })
/** 자마다 돌 판. 자 5와 6은 자 4의 표로 셈해 새 판이 없다 */
export const CELLS = {
  2: (['이어', '함께'] as const).flatMap((how) => [...TWOS, ...THREES].map((b) => crowd(b, '봇', how, 96))),
  3: ([['봇', 96], ['화살표', 480]] as const).flatMap(([walk, runs]) => TURNS.flatMap(([, one, other]) => [crowd(one, walk, '이어', runs), crowd(other, walk, '이어', runs)])),
  4: PUNCHES.map((p) => round(p.book, p.stage, '봇', 192)),
  /** 새로 도는 것은 빈손뿐이고, 견주는 아무거나는 자 4의 단계 4다. 화살표 48판은 적기만 한다 */
  7: [round([], 4, '봇', 192), round([], 4, '화살표', 48)],
}
/** 재는 명령이 도는 칸. 확인 판은 집는 사람(who)이 단계를 이어 돌아 책도 단계도 돌면서 정해진다. ruler 의 이름이 달라야 자 4에 빠진 줄의 자리를 채우지 않는다 */
export interface Plan extends Omit<Cell, 'ruler'> {
  ruler: Cell['ruler'] | '이어 도는 판'
  who?: Who
}
/** 재는 명령마다 돌 칸 (#304의 6절과 9절) */
export const PLANS = {
  // 책마다 나란히 적을 값이다. 단계 4가 자 7과 겹쳐서 같은 파일에 두면 두 번 적힌 줄이 된다
  빈손: [crowd([], '봇', '이어', 96), crowd([], '화살표', '이어', 480), ...[1, 2, 3, 4, 5].map((stage) => round([], stage, '봇', 192))],
  자2: CELLS[2],
  자3: CELLS[3],
  자7: CELLS[7],
  맞추기: CELLS[4].filter((c) => c.stage === 5).map((c) => ({ ...c, runs: 4 })),
  자4: CELLS[4],
  확인: ([['봇', 192], ['화살표', 48]] as const).flatMap(([walk, runs]) => (Object.keys(PICKERS) as Who[]).map((who) => ({ ruler: '이어 도는 판' as const, walk, how: '이어' as const, book: [], who, runs }))),
} satisfies Record<string, Plan[]>
/** 훑기가 도는 책: 서로 다른 주먹 293가지와 여섯 칸 책의 115가지. 재는 책 가운데 이어 터지는 유물이 둘 이상인 것은 함께 터지는 판도 돈다 */
export const SWEEPS = [...PUNCHES, ...SIXES].flatMap(({ key, stage, book }): { book: Held; together?: true }[] => [{ book }, ...(stage <= LAST && key.includes('>') ? [{ book, together: true as const }] : [])])

/** 한 칸의 판들을 씨앗의 차례로 */
export interface Got {
  fists: Float64Array
  lost: Float64Array
  done: Uint8Array
}
const nameOf = (w: Omit<Plan, 'runs'>) => [w.ruler, w.stage ?? '', w.walk, w.how, punchKey(w.book)].join(' ')
/** 책에 아는 이름뿐인가. punchKey 는 모르는 이름을 빼고 묶어서 다른 책의 칸에 앉힌다 */
const named = (book: Held) => Array.isArray(book) && book.every((id) => SHARD_IDS.includes(id))
/** 수가 다 있나. 못 끝낸 판의 것은 비어 있어도 된다 */
const filled = (r: Row) => typeof r.done === 'boolean' && (!r.done || (r.fists > 0 && [r.fists, r.sec, r.lost].every(Number.isFinite)))
/**
 * 볼 칸마다 씨앗 first 부터 정한 판이 꼭 한 줄씩 있나. 모자란지는 줄의 수로 센다: 못 끝낸 판도 한 줄이다.
 * 못 끝낸 판이 빼기로 한 것 말고도 100에 하나를 넘는 칸이 있으면 판정하지 않는다. 칸마다 그 안이면 자 전체도 그 안이다.
 * 책에 모르는 이름이 있는 줄은 어느 칸의 것인지 알 수 없어, 어느 자에서든 센다
 */
export function gather(rows: readonly Row[], cells: readonly Cell[], first: number) {
  const got = cells.map(({ runs }): Got => ({ fists: new Float64Array(runs), lost: new Float64Array(runs), done: new Uint8Array(runs) }))
  const seen = cells.map(({ runs }) => new Uint8Array(runs))
  const at = new Map(cells.map((c, i) => [nameOf(c), i]))
  const lame = cells.map(() => 0)
  let odd = 0
  for (const r of rows) {
    const i = named(r.book) ? at.get(nameOf(r)) : -1
    if (i === undefined) continue
    const k = r.seed - first
    // 모르는 책이거나 정한 씨앗 밖이면 undefined 다
    if (seen[i]?.[k] !== 0 || !filled(r)) {
      odd++
      continue
    }
    seen[i]![k] = 1
    if (!r.done) {
      if (!r.spared) lame[i]!++
      continue
    }
    got[i]!.fists[k] = r.fists
    got[i]!.lost[k] = r.lost
    got[i]!.done[k] = 1
  }
  const lines = seen.map(sum)
  const why: string[] = []
  const tell = (what: string, bad: (i: number) => boolean, n: readonly number[]) => {
    const list = cells.flatMap((_, i) => (bad(i) ? [i] : []))
    if (list.length) why.push(`${what} ${list.length}/${cells.length}칸 (${nameOf(cells[list[0]!]!)}: ${cells[list[0]!]!.runs}판 가운데 ${n[list[0]!]}판)`)
  }
  tell('판이 모자라다:', (i) => lines[i]! < cells[i]!.runs, lines)
  if (odd) why.push(`정한 씨앗이 아니거나 두 번 적혔거나 수가 빠진 줄 ${odd}`)
  tell('못 끝낸 판이 100에 하나를 넘는다:', (i) => lame[i]! * 100 > cells[i]!.runs, lame)
  return { why, undone: sum(lines) - sum(got.map((g) => sum(g.done))), got }
}

// ===== 판정 =====
/** 문턱에 댄 값 하나. who 는 그 값의 유물이다 */
export interface Mark {
  what: string
  value: number
  bar: number
  ok: boolean
  who?: ShardId
}
export interface Verdict {
  /** 넘었나. 판이 모자라거나, 못 끝낸 판이 많거나, 남은 씨앗이 없어 값이 안 나오면 판정하지 않는다: null 이고, 값도 돌려주지 않는다 */
  ok: boolean | null
  /** 판정하지 않은 까닭. 자 7에서는 적기만 하는 화살표의 값이 빠진 까닭도 여기 한 줄 남는다: 판정은 그것과 상관없다 */
  why: string[]
  /** 모두 ok 여야 넘는다 */
  marks: Mark[]
  /** 씨앗을 짝째 2,000번 다시 뽑아 ok 가 뒤집힌 몫. 5%를 넘으면 문턱에 붙은 것(close)이고, 붙어도 판정은 그대로다 */
  flips: number
  close: boolean
  /** 못 끝낸 판의 수 */
  undone: number
  /** 적기만 하는 값. 「남은 씨앗」은 못 끝낸 씨앗을 빼고 셈에 든 것 가운데 가장 적은 수이고, 따로 뽑는 무리마다 하나다 */
  notes: Record<string, number>
}
export interface Options {
  /** 첫 씨앗. 첫 번째 재기는 1, 고친 뒤는 1001 */
  first?: number
  /** 몇 번 다시 뽑나 */
  times?: number
}
const TIMES = 2000
const over = (value: number, bar: number) => value > bar + HAIR
const above = (what: string, value: number, bar: number): Mark => ({ what, value, bar, ok: over(value, bar) })
const within = (what: string, value: number, bar: number): Mark => ({ what, value, bar, ok: value <= bar + HAIR })

/** 씨앗마다의 무게: 원본은 한 번씩이고, 다시 뽑으면 뽑힌 횟수다. 씨앗 하나가 뽑히면 그 씨앗의 모든 책과 단계가 함께 온다 */
type Draw = Float64Array
/** 함께 뽑는 씨앗의 무리: runs 판 가운데 at 의 자리들 */
interface Pool {
  runs: number
  at: readonly number[]
}
const pool = (runs: number, keep: (i: number) => boolean = () => true): Pool => ({ runs, at: Array.from({ length: runs }, (_, i) => i).filter(keep) })
const drawn = ({ runs, at }: Pool, pick: (i: number) => number): Draw => {
  const w = new Float64Array(runs)
  for (let i = 0; i < at.length; i++) w[at[pick(i)]!]! += 1
  return w
}
const once = (p: Pool) => drawn(p, (i) => i)
const again = (p: Pool, rand: () => number) => drawn(p, () => Math.floor(rand() * p.at.length))
/** 난수. 다시 뽑는 것의 씨앗은 늘 1이다 */
const dice = (seed = 1) => {
  let s = seed
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32
}

const refused = ({ why, undone }: { why: string[]; undone: number }): Verdict => ({ ok: null, why, marks: [], flips: NaN, close: false, undone, notes: {} })
/** 원본으로 판정하고, 무리마다 따로 다시 뽑아 같은 셈을 되풀이한다 */
function judged(undone: number, pools: readonly Pool[], look: (...w: Draw[]) => Mark[], notes: Record<string, number>, times: number): Verdict {
  const pass = (marks: readonly Mark[]) => marks.every((k) => k.ok)
  const marks = look(...pools.map(once))
  // 한쪽만 0이라 끝없이 커진 값(Infinity)은 값이다
  const empty = marks.filter((k) => Number.isNaN(k.value))
  if (empty.length) return refused({ why: [`셈에 남은 씨앗이 없어 값이 안 나온다: ${empty.map((k) => k.what).join(' · ')}`], undone })
  const ok = pass(marks)
  const rand = dice()
  let flips = 0
  for (let t = 0; t < times; t++) if (pass(look(...pools.map((p) => again(p, rand)))) !== ok) flips++
  return { ok, why: [], marks, flips: flips / times, close: flips / times > 0.05, undone, notes }
}

/** 견주는 두 쪽을 씨앗마다 더한 것과, 셈에 넣은 씨앗의 수. 어느 칸에서든 못 끝낸 씨앗은 양쪽에서 함께 뺀다 (0으로 둔다) */
function duel(one: readonly Got[], other: readonly Got[], what: 'fists' | 'lost') {
  const all = [...one, ...other]
  const use = all[0]!.fists.map((_, i) => (all.every((g) => g.done[i]) ? 1 : 0))
  const side = (list: readonly Got[]) => use.map((u, i) => u && sum(list.map((g) => g[what][i]!)))
  return { one: side(one), other: side(other), runs: sum(use) }
}

/** 자 2, 이어 터지는 값이 있나: 같은 책을 이어 터뜨리면 함께 터뜨린 것보다 주먹이 10% 넘게 덜 든다. 열두 책을 모두 더한 값 하나로 본다 */
export function judge2(rows: readonly Row[], { first = 1, times = TIMES }: Options = {}): Verdict {
  const { got, ...found } = gather(rows, CELLS[2], first)
  if (found.why.length) return refused(found)
  const n = TWOS.length + THREES.length
  const pair = (from: number, to: number) => duel(got.slice(from, to), got.slice(n + from, n + to), 'fists')
  const less = ({ one, other }: ReturnType<typeof duel>, w: Draw) => 1 - dot(one, w) / dot(other, w)
  const all = pool(CELLS[2][0]!.runs)
  const whole = pair(0, n)
  const notes = { 둘만: less(pair(0, TWOS.length), once(all)), 셋만: less(pair(TWOS.length, n), once(all)), '남은 씨앗': whole.runs }
  return judged(found.undone, [all], (w) => [above('이어가 덜 든 몫', less(whole, w), 0.1)], notes, times)
}

/** 많은 쪽 ÷ 적은 쪽 − 1 */
const apart = (x: number, y: number) => (x === y ? 0 : Math.max(x, y) / Math.min(x, y) - 1)
/**
 * 자 3, 차례가 싸움에도 남나: 차례만 다른 세 쌍 가운데 둘에서 주먹 수가 10% 넘게, 또는 잃은 체력이 20% 넘게 갈린다.
 * 체력은 다시 뽑은 것의 95%가 원본과 같은 쪽일 때만 본다. 그 문은 원본에서 한 번만 정한다. 주먹 수와 체력의 씨앗은 따로 뽑는다
 */
export function judge3(rows: readonly Row[], { first = 1, times = TIMES }: Options = {}): Verdict {
  const { got, ...found } = gather(rows, CELLS[3], first)
  if (found.why.length) return refused(found)
  const [bot, arrow] = [pool(CELLS[3][0]!.runs), pool(CELLS[3].at(-1)!.runs)]
  const [base, far] = [once(bot), once(arrow)]
  const duels = TURNS.map(([name], k) => {
    const pair = (from: number, what: 'fists' | 'lost') => duel([got[from + k * 2]!], [got[from + k * 2 + 1]!], what)
    return { name, fists: pair(0, 'fists'), lost: pair(TURNS.length * 2, 'lost'), walked: pair(TURNS.length * 2, 'fists') }
  })
  const notes: Record<string, number> = { '남은 봇 씨앗': Math.min(...duels.map((d) => d.fists.runs)), '남은 화살표 씨앗': Math.min(...duels.map((d) => d.lost.runs)) }
  const pairs = duels.map(({ name, fists, lost, walked }) => {
    const gap = (d: ReturnType<typeof duel>, w: Draw) => apart(dot(d.one, w), dot(d.other, w))
    const side = (w: Draw) => Math.sign(dot(lost.one, w) - dot(lost.other, w))
    const rand = dice()
    let same = 0
    for (let t = 0; t < times; t++) if (side(again(arrow, rand)) === side(far)) same++
    Object.assign(notes, {
      [`${name} 주먹`]: gap(fists, base),
      [`${name} 체력`]: gap(lost, far),
      [`${name} 체력이 같은 쪽`]: same / times,
      [`${name} 앞이 잃은 체력`]: sum(lost.one) / lost.runs,
      [`${name} 뒤가 잃은 체력`]: sum(lost.other) / lost.runs,
      [`${name} 화살표 주먹`]: gap(walked, far),
    })
    const open = same / times >= 0.95
    return (w: Draw, v: Draw) => over(gap(fists, w), 0.1) || (open && over(gap(lost, v), 0.2))
  })
  const look = (w: Draw, v: Draw): Mark[] => {
    const value = pairs.filter((split) => split(w, v)).length
    return [{ what: '갈린 쌍', value, bar: 2, ok: value >= 2 }]
  }
  return judged(found.undone, [bot, arrow], look, notes, times)
}

/** 자 4의 표: 주먹마다 씨앗마다 든 주먹 수와, 단계마다 셈에 넣는 씨앗. 한 주먹이라도 못 끝낸 씨앗은 그 단계의 모든 책에서 뺀다 */
export interface Table {
  fists: readonly Float64Array[]
  use: readonly Float64Array[]
}
/** CELLS[4] 로 모은 것(gather)에서 만든다. 확인 판의 보고와 거꾸로도 이 표를 본다 */
export const tableOf = (got: readonly Got[]): Table => ({
  fists: got.map((g) => g.fists),
  use: Array.from({ length: LAST + 1 }, (_, stage) => Float64Array.from(got[0]!.done, (_, i) => (PUNCHES.every((p, k) => p.stage !== stage || got[k]!.done[i]) ? 1 : 0))),
})
/** 그 무게로 본 주먹마다의 평균 */
export function costOf({ fists, use }: Table, w: Draw): Cost {
  const on = use.map((u) => u.map((v, i) => v * w[i]!))
  const all = on.map(sum)
  return Float64Array.from(PUNCHES, (p, k) => dot(fists[k]!, on[p.stage]!) / all[p.stage]!)
}

/** 그 무리에서 셈에 남은 씨앗이 가장 적은 단계의 것 */
const left = ({ use }: Table, p: Pool) => Math.min(...use.slice(1).map((u) => dot(u, once(p))))

/** 자 4, 정답이 하나인가: 가장 빠른 1할의 책에서 어느 유물도 90%, 어느 첫 칸도 60%를 넘지 않는다. 책의 값은 지나온 다섯 단계의 평균을 더한 것이다 */
export function judge4(rows: readonly Row[], { first = 1, times = TIMES }: Options = {}): Verdict {
  const { got, ...found } = gather(rows, CELLS[4], first)
  if (found.why.length) return refused(found)
  const table = tableOf(got)
  const all = pool(CELLS[4][0]!.runs)
  const top = (what: string, shares: Record<ShardId, number>, bar: number): Mark => {
    const who = [...SHARD_IDS].sort((a, b) => shares[b] - shares[a])[0]!
    return { ...within(what, shares[who], bar), who }
  }
  const look = (books: readonly Book[], cost: Cost) => {
    const { holds, firsts } = fastest(books, cost)
    return [top('가장 많이 든 유물', holds, 0.9), top('가장 많은 첫 칸', firsts, 0.6)]
  }
  const cost = costOf(table, once(all))
  const { holds, firsts } = fastest(BOOKS, cost)
  const notes: Record<string, number> = { '남은 씨앗': left(table, all) }
  for (const id of SHARD_IDS) notes[`${id} 든 책`] = holds[id]
  for (const id of STARTERS) notes[`첫 칸 ${id}`] = firsts[id]
  // 큰 몬스터의 대수는 나중에 맞춘다. 같은 책들을 넷째 단계까지만 더한 값으로 봐도 같은 판정인지 적어 둔다
  for (const k of look(BOOKS.map((b) => ({ ...b, path: b.path.slice(0, -1) })), cost)) notes[`넷째까지: ${k.what}`] = k.value
  return judged(found.undone, [all], (w) => look(BOOKS, costOf(table, w)), notes, times)
}

/** 고르는 표와 세는 표를 가르는 두 무리: 홀수 씨앗과 짝수 씨앗 */
const parity = (runs: number, first: number) => [1, 0].map((odd) => pool(runs, (i) => (first + i) % 2 === odd)) as [odd: Pool, even: Pool]
/** 씨앗을 반으로 가른 두 표 */
export const halves = (table: Table, first: number) => parity(table.use[0]!.length, first).map((p) => costOf(table, once(p))) as [odd: Cost, even: Cost]
const leftOf = (table: Table, first: number) => {
  const [odd, even] = parity(table.use[0]!.length, first)
  return { '남은 홀수 씨앗': left(table, odd), '남은 짝수 씨앗': left(table, even) }
}
/** 한쪽으로 고르고 다른 쪽으로 센 것과, 바꿔서 한 번 더 한 것 */
const crossed = (odd: Cost, even: Cost) => [seeing(odd, even), seeing(even, odd)] as const
const mean = (x: number, y: number) => (x + y) / 2
/** 그 사람이 단계 1에서 5까지 드는 것. pick 의 한쪽으로 고르고 score 의 다른 쪽으로 센 것과, 바꿔서 한 번 더 한 것의 평균이다 (자 5와 6의 값과 같다). score 에 초의 표를 넣으면 단계마다 든 초다 */
export function spentBy(who: Who, pick: readonly [Cost, Cost], score = pick): number[] {
  const [x, y] = [stagesOf(sharesOf(PICKERS[who], pick[0]), score[1]), stagesOf(sharesOf(PICKERS[who], pick[1]), score[0])]
  return x.map((v, i) => mean(v, y[i]!))
}
/** 자 4의 표에서 더한, 단계 1에서 5까지 드는 주먹 수와 초. 초도 주먹의 표로 고른다. 표가 다 차지 않았으면 null */
export function sumsFrom(rows: readonly Row[], first = 1): ((who: Who) => Record<'fists' | 'sec', number[]>) | null {
  const [fists, sec] = (['fists', 'sec'] as const).map((k) => gather(rows.map((r) => ({ ...r, fists: r[k] })), CELLS[4], first)) as [ReturnType<typeof gather>, ReturnType<typeof gather>]
  if (fists.why.length) return null
  const [pick, score] = [halves(tableOf(fists.got), first), halves(tableOf(sec.got), first)]
  return (who) => ({ fists: spentBy(who, pick), sec: spentBy(who, pick, score) })
}
/** 확인 판의 사람들이 집는 차례. 보고와 거꾸로는 자 4의 줄로 만든 표를 본다. 그 표가 다 차지 않았으면 던진다 */
export function pathsFrom(rows: readonly Row[], first = 1): (who: Who, seed: number) => Held[] {
  const { got, why } = gather(rows, CELLS[4], first)
  if (why.length) throw new Error(`보고와 거꾸로가 볼 자 4의 표가 다 차지 않았다: ${why.join(' / ')}`)
  const pick = halves(tableOf(got), first)
  return (who, seed) => pathOf(who, seed, pick)
}

/** 자 5, 고르는 값이 있나: 보고 집는 사람이 단계 2에서 4까지 평균 두 주먹 넘게 아무거나보다 덜 들고, 다섯 단계의 합에서 거꾸로보다 15% 넘게 덜 든다 */
export function judge5(rows: readonly Row[], { first = 1, times = TIMES }: Options = {}): Verdict {
  const { got, ...found } = gather(rows, CELLS[4], first)
  if (found.why.length) return refused(found)
  const table = tableOf(got)
  const [odd, even] = halves(table, first)
  const [x, y] = crossed(odd, even)
  const total = (shares: Float64Array) => mean(sum(stagesOf(shares, odd)), sum(stagesOf(shares, even)))
  const notes: Record<string, number> = { 보고: mean(x.see, y.see), 거꾸로: mean(x.back, y.back), 아무거나: total(ANY), '눈으로 읽는 사람': total(sharesOf(READER)), ...leftOf(table, first) }
  for (const stage of [2, 3, 4]) notes[`단계 ${stage}에서 덜 든 주먹`] = mean(x.gain[stage - 1]!, y.gain[stage - 1]!)
  const look = (w: Draw, v: Draw) => {
    const [x, y] = crossed(costOf(table, w), costOf(table, v))
    return [above('아무거나보다 덜 든 주먹', mean(x.front, y.front), 2), above('거꾸로보다 덜 든 몫', mean(x.rear, y.rear), 0.15)]
  }
  return judged(found.undone, parity(CELLS[4][0]!.runs, first), look, notes, times)
}

const HABITS = (['늘 키우기', '늘 짝', '늘 새것', '가장 가까운 것'] as const).map((name) => ({ name, shares: sharesOf(PICKERS[name]) }))
/** 자 6, 버릇 하나가 이기나: 버릇 넷의 벌어짐이 10% 안이고, 넷 다 보고 집는 사람보다 더 든다. 버릇도 보고와 같은 두 표로 세어 평균한다 */
export function judge6(rows: readonly Row[], { first = 1, times = TIMES }: Options = {}): Verdict {
  const { got, ...found } = gather(rows, CELLS[4], first)
  if (found.why.length) return refused(found)
  const table = tableOf(got)
  const totals = (odd: Cost, even: Cost) => {
    const [x, y] = crossed(odd, even)
    return { see: mean(x.see, y.see), habits: HABITS.map(({ shares }) => mean(sum(stagesOf(shares, odd)), sum(stagesOf(shares, even)))) }
  }
  const look = (w: Draw, v: Draw) => {
    const { see, habits } = totals(costOf(table, w), costOf(table, v))
    return [within('버릇 넷의 벌어짐', Math.max(...habits) / Math.min(...habits) - 1, 0.1), above('가장 빠른 버릇이 보고보다 더 든 몫', Math.min(...habits) / see - 1, 0)]
  }
  const { see, habits } = totals(...halves(table, first))
  return judged(found.undone, parity(CELLS[4][0]!.runs, first), look, { 보고: see, ...Object.fromEntries(HABITS.map(({ name }, i) => [name, habits[i]!])), ...leftOf(table, first) }, times)
}

/** 자 7, 안 집으면 뒤처지나: 단계 4를 빈손으로 치우면 아무거나 집은 사람의 2.5배 넘게 든다 */
export function judge7(rows: readonly Row[], { first = 1, times = TIMES }: Options = {}): Verdict {
  const [bot, arrow] = CELLS[7] as [Cell, Cell]
  const four = PUNCHES.flatMap((p, i) => (p.stage === 4 ? [i] : []))
  const { got, ...found } = gather(rows, [bot, ...four.map((i) => CELLS[4][i]!)], first)
  const walked = gather(rows, [arrow], first)
  const lacks = walked.why.length ? [`화살표의 빈손은 적지 않는다: ${walked.why.join(' / ')}`] : []
  if (found.why.length) return refused({ ...found, why: [...found.why, ...lacks] })
  // 아무거나의 몫을 곱해 두면 그 씨앗에서 아무거나가 든 주먹이 된다
  const weighed = got.slice(1).map((g, k): Got => ({ ...g, fists: g.fists.map((v) => v * ANY[four[k]!]!) }))
  const { one, other, runs } = duel([got[0]!], weighed, 'fists')
  const notes: Record<string, number> = { 빈손: sum(one) / runs, 아무거나: sum(other) / runs, '남은 씨앗': runs }
  if (!lacks.length) {
    const d = duel(walked.got, [], 'fists')
    notes['화살표의 빈손'] = sum(d.one) / d.runs
  }
  const verdict = judged(found.undone, [pool(bot.runs)], (w) => [above('빈손은 아무거나의 몇 배', dot(one, w) / dot(other, w), 2.5)], notes, times)
  return { ...verdict, why: [...verdict.why, ...lacks] }
}

export const JUDGES = { 2: judge2, 3: judge3, 4: judge4, 5: judge5, 6: judge6, 7: judge7 }
/**
 * 그 칸의 값을 보여도 되나. 판정하지 않은 자는 값을 하나도 내지 않는다: 못 끝낸 판을 뺄지는 값을 보기 앞에 정한다 (#304의 10절 5).
 * 자 4의 칸은 자 5와 6도 보고, 확인 판은 자 4의 표를 따라 집은 것이라 셋이 다 판정된 뒤에 보인다. 어느 자의 것도 아닌 칸은 안 보인다
 */
export function shownBy(verdicts: Record<keyof typeof JUDGES, Pick<Verdict, 'ok'>>): (w: Omit<Plan, 'runs'>) => boolean {
  const open = (...of: (keyof typeof JUDGES)[]) => of.every((n) => verdicts[n].ok !== null)
  const cells = new Map(([[2, open(2)], [3, open(3)], [4, open(4, 5, 6)], [7, open(7)]] as const).flatMap(([n, ok]) => CELLS[n].map((c) => [nameOf(c), ok] as const)))
  return (w) => (w.who ? open(4, 5, 6) : (cells.get(nameOf(w)) ?? false))
}
