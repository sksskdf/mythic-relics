import { FIST_GUESS } from '../data/fist'
import type { GrowView, RiseSpot, Spot } from '../game/fist-cue'
import type { Seated, ShardGod, ShardId } from '../game/shards'
import { AE, HE, ME, MJ, moved, NI, Script, small, type Body, type Clip } from './fist-clips'

/** 정해진 책 열한 벌과, 조각과 책의 편 여덟 (#304). 책을 그리는 손이 고친다. 되감는 틀은 fist-clips.ts 의 것이고, 점검 페이지와 시험만 부른다 */

// ===== 5. 정해진 한 벌: 조각과 책 =====

/** 멈춰 놓고 보는 책들: 꽂은 차례와, 그때 shards.ts 의 seatsOf 가 주는 자리 */
export const BOOKS: readonly { held: readonly ShardId[]; seats: readonly number[]; mate: ShardId | null; god: ShardGod | null; why: string }[] = [
  { held: [], seats: [], mate: null, god: null, why: '빈칸 여섯 (1번 그림)' },
  { held: [MJ], seats: [0], mate: ME, god: null, why: '왼쪽은 큰 자국, 오른쪽은 짝의 흐린 자국 (4 · 5번)' },
  { held: [AE], seats: [0], mate: NI, god: null, why: '짝은 니케' },
  { held: [HE], seats: [0], mate: NI, god: null, why: '짝은 니케' },
  { held: [MJ, ME, ME, AE], seats: [0, 3, 4, 5], mate: ME, god: null, why: '짝은 앞 토막부터, 다른 유물은 뒤 토막부터' },
  { held: [MJ, AE, NI, HE], seats: [0, 5, 4, 3], mate: ME, god: null, why: '이어 터지는 셋이 다 들었다. 오른쪽은 작은 문양 셋이다' },
  { held: [MJ, AE, AE, AE, NI], seats: [0, 5, 4, 3, 2], mate: ME, god: null, why: '넘쳐서 왼쪽도 뒤에서부터' },
  { held: [MJ, MJ, MJ, ME, ME], seats: [0, 1, 2, 3, 4], mate: ME, god: null, why: '한 칸 남았다 (10번)' },
  { held: [MJ, AE, AE, MJ, HE, MJ], seats: [0, 5, 4, 1, 3, 2], mate: ME, god: null, why: '묠니르 셋이 찼지만 짝이 없어 신이 아니다' },
  { held: [MJ, MJ, MJ, ME, ME, ME], seats: [0, 1, 2, 3, 4, 5], mate: ME, god: 'thor', why: '두 유물이 다 찼다 (13번)' },
  { held: [HE, MJ, MJ, MJ, AE, ME], seats: [5, 0, 1, 2, 4, 3], mate: ME, god: 'thor', why: '신발로 시작했지만 토르다. 두 유물이 두 쪽으로 모였다' },
]
/** 책에 앉은 조각들. part 는 그 유물을 몇째로 꽂았나다 */
const seated = (held: readonly ShardId[], seats: readonly number[]): Seated[] => held.map((id, i) => ({ id, part: held.slice(0, i).filter((h) => h === id).length, seat: seats[i]! }))
const book = (held: readonly ShardId[], seats: readonly number[], level: number, rim: number, how: Partial<GrowView> = {}): GrowView => ({ phase: 'away', t: 0, spots: [], seats: seated(held, seats), mate: held[0] === MJ ? ME : held[0] ? NI : null, rim, level, god: null, big: null, ...how })

const [UP, DOWN] = [FIST_GUESS.rise + 2 * FIST_GUESS.stagger, FIST_GUESS.linger + FIST_GUESS.sink]
/** 솟는 거리 3.2m, 세 방향: 왼쪽, 위 오른쪽, 아래 오른쪽. 걷던 쪽(+x)의 좌우 45도는 비어 있다 */
const THIRDS: readonly Spot[] = [[-61.4, 0], [30.7, -53.2], [30.7, 53.2]]
const three = (ids: readonly (readonly [ShardId, number])[], near?: ShardId, hold = 0): RiseSpot[] => ids.map(([id, part], i) => ({ id, part, x: THIRDS[i]![0], y: THIRDS[i]![1], near: id === near, hold: id === near ? hold : 0 }))
const FIRST = [[AE, 0], [HE, 0], [MJ, 0]] as const
/** 다시 솟을 때는 방금 집은 유물이 걷던 쪽 앞에 선다. 아직 하나도 안 집었으면 묠니르다 */
const AGAIN: readonly RiseSpot[] = ([[MJ, 61.4, 0], [AE, -30.7, -53.2], [HE, -30.7, 53.2]] as const).map(([id, x, y]) => ({ id, part: 0, x, y, near: false, hold: 0 }))
const SECOND = [[MJ, 1], [ME, 0], [AE, 0]] as const
/** 밀려난 둘레: 나에게서 5.2m, 조각에게서 2.3m 밖. 1은 셋째 조각의 바로 너머다 */
const CLEARED: readonly Body[] = [small(1, 54, 92), small(2, 108, 8), small(3, 102, -30), small(4, -110, 14), small(5, -40, 100), small(6, -56, -92), small(7, 92, 62)]

/** 신이 되는 순간 둘러서 있는 다음 떼 스물넷: 나에게서 5.2m 밖에서부터 바깥으로. 섞인 꼴은 떼의 표(src/data/horde.ts 의 MIXED)와 같다 */
const FLOOD: readonly Body[] = Array.from({ length: 24 }, (_, i) => {
  const [a, r] = [i * 2.39996, 100 + i * 3]
  return small(101 + i, +(Math.cos(a) * r).toFixed(1), +(Math.sin(a) * r).toFixed(1), (['runner', 'grunt', 'grunt', 'runner', 'grunt', 'shooter'] as const)[i % 6])
})

/** 고르기 한 번: 0에 솟고, 1.65에 다가가 미리 한 주먹, 2.0부터 머물다 2.25에 집고, 0.61초 뒤 꽂힌다. 셋째 자리의 것을 집는다 */
const choose = (name: string, why: string, ids: typeof FIRST | typeof SECOND, before: GrowView, held: readonly ShardId[], seats: readonly number[], write: (s: Script) => unknown): Clip => {
  const [id, part] = ids[2]
  const [x, y] = THIRDS[2]!
  const seat = seats.at(-1)!
  const step = (t: number, k: number) => ({ t, x: x * k, y: y * k })
  const taken = 2.25
  const [here, set] = [step(1.65, 0.56), taken + FIST_GUESS.fly]
  const peek = new Script(moved(CLEARED, -here.x, -here.y), held, id)
  write(peek)
  const left = three(ids).slice(0, 2)
  const after = book(held, seats, before.level, 0)
  return {
    name, why, held, long: 4, foes: CLEARED, shots: [], moves: [],
    walk: [step(0, 0), step(0.8, 0), here, step(1.9, 0.62), step(2, 0.82), step(taken, 0.86)],
    steps: [
      { t: 0, events: [{ type: 'rimFull', level: before.level }, { type: 'shardRise', again: false, spots: three(ids) }] },
      ...moved(peek.steps, here.x, here.y).map((s) => ({ ...s, t: here.t + s.t })),
      { t: taken, events: [{ type: 'shardTake', id, part, seat, x, y, fly: FIST_GUESS.fly }, { type: 'shardSink', left: left.map((s) => s.id) }] },
      { t: set, events: [{ type: 'shardSet', id, part, seat }] },
    ],
    views: [
      { t: 0, view: { ...before, phase: 'rise', spots: three(ids) } },
      { t: UP, view: { ...before, phase: 'up', spots: three(ids) } },
      { t: 1.6, view: { ...before, phase: 'up', t: 1.6 - UP, spots: three(ids, id) } },
      { t: 2, view: { ...before, phase: 'up', t: 2 - UP, spots: three(ids, id) } },
      { t: taken - 0.001, view: { ...before, phase: 'up', t: taken - UP, spots: three(ids, id, 1) } },
      { t: taken, view: { ...before, phase: 'sink', spots: left } },
      { t: set, view: { ...after, phase: 'sink', t: FIST_GUESS.fly, spots: left } },
      { t: taken + DOWN, view: after },
    ],
  }
}

/**
 * 큰 몬스터가 마지막 조각을 갖고 와 떨구고, 꽂는 순간 신이 된다(13번 그림). 세상이 calm 초 서 있는 동안 등의 책이 펼쳐지고,
 * 이어 나간 첫 주먹에 밀려난 둘레에 서 있던 다음 떼가 온 화면의 벼락을 맞는다(14번). 여기의 초는 눈에 보이는 시간이다: 게임에서는 calm 동안 규칙의 시계가 선다.
 * god 이 null 이면 거기까지 가지 않는다: 떼도 그대로 서 있다
 */
const ending = (name: string, why: string, held: readonly ShardId[], seats: readonly number[], last: Seated, reseated: readonly number[], god: ShardGod | null): Clip => {
  const five = book(held, seats, 6, 0)
  const wait: GrowView = { ...five, big: { id: 90, shard: last.id, part: last.part, hp: 1 } }
  const spot = (near: boolean, hold = 0): RiseSpot[] => [{ id: last.id, part: last.part, x: 60, y: 0, near, hold }]
  // 걸어가는 자리로 셈하면 28.8 안에 드는 것이 3.30초, 14 안에 드는 것이 3.54초다. 거기서 0.25초를 머문다
  const [down, near, stay, taken] = [2, 3.3, 3.54, 3.79]
  const set = taken + FIST_GUESS.fly
  const all = seated([...held, last.id], reseated)
  const strike = god ? new Script(FLOOD, [...held, last.id]).punch([], [], 101).whole(god).steps : []
  return {
    name, why, held, long: god ? 7.5 : 5.5, shots: [],
    // 떼는 두 배 먼 데서 걸어와, 조각을 집을 때에 맞춰 둘러선다
    foes: [{ id: 90, kind: 'elite', x: 124, y: 0, r: 10, core: { id: last.id, part: last.part } }, ...FLOOD.map((f) => ({ ...f, x: 50 + f.x * 2, y: f.y * 2 }))],
    moves: [{ id: 90, t: 0, over: 1.7, x: 60, y: 0 }, ...FLOOD.map(({ id, x, y }) => ({ id, t: 1.8, over: 2, x: 50 + x, y }))],
    walk: [{ t: 0, x: 0, y: 0 }, { t: 2.8, x: 0, y: 0 }, { t: 3.6, x: 50, y: 0 }],
    steps: [
      { t: 0, events: [{ type: 'bigCome', id: 90, x: 124, y: 0 }] },
      { t: down, events: [{ type: 'kill', x: 60, y: 0, kind: 'elite', id: 90, region: 6 }, { type: 'bigDown', id: 90, x: 60, y: 0 }, { type: 'shardRise', again: false, spots: spot(false) }] },
      { t: taken, events: [{ type: 'shardTake', id: last.id, part: last.part, seat: last.seat, x: 60, y: 0, fly: FIST_GUESS.fly }] },
      { t: set, events: [{ type: 'shardSet', id: last.id, part: last.part, seat: last.seat }, { type: 'bookGod', god, x: 50, y: 0, seats: all }] },
      ...moved(strike, 50, 0).map((s) => ({ ...s, t: set + FIST_GUESS.calm + s.t })),
    ],
    views: [
      { t: 0, view: wait },
      { t: 1.99, view: { ...wait, t: 1.99, big: { ...wait.big!, hp: 0.05 } } },
      { t: down, view: { ...five, phase: 'rise', spots: spot(false) } },
      { t: down + FIST_GUESS.rise, view: { ...five, phase: 'up', spots: spot(false) } },
      { t: near, view: { ...five, phase: 'up', t: near - down - FIST_GUESS.rise, spots: spot(true) } },
      { t: stay, view: { ...five, phase: 'up', t: stay - down - FIST_GUESS.rise, spots: spot(true) } },
      { t: taken - 0.001, view: { ...five, phase: 'up', t: taken - down - FIST_GUESS.rise, spots: spot(true, 1) } },
      { t: taken, view: five },
      { t: set, view: { ...five, t: FIST_GUESS.fly, seats: all, mate: god ? all.find((s) => s.seat === 3)!.id : five.mate, god } },
    ],
  }
}

const EMPTY = book([], [], 1, 0)
const FELL: readonly Body[] = ([[40, 10], [36, -14], [44, 2], [30, 22], [48, -8], [38, 18], [34, -4], [46, 12]] as const).map(([x, y], i) => small(i + 1, x, y))

export const GROWS: readonly Clip[] = [
  {
    name: '빛이 테두리로', why: '여덟이 쓰러질 때마다 빛이 책으로 가고 테두리가 찬다 (1번 그림)', held: [], long: 3.4, foes: FELL, shots: [], walk: [], moves: [],
    steps: FELL.map(({ id, x, y }, i) => ({ t: 0.3 + i * 0.32, events: [{ type: 'kill', x, y, kind: 'grunt', id, region: 6 }, { type: 'rimGain', x, y, rim: (i + 1) / 8 }, ...(i === 7 ? [{ type: 'rimFull', level: 2 } as const] : [])] })),
    views: [{ t: 0, view: EMPTY }, ...FELL.map((_, i) => ({ t: 0.3 + i * 0.32, view: { ...EMPTY, t: 0.3 + i * 0.32, rim: (i + 1) / 8, level: i === 7 ? 2 : 1 } }))],
  },
  choose('첫 셋, 묠니르', '솟고, 다가가면 미리 튀고, 날아가 꽂히고, 남은 둘이 가라앉는다 (2 · 3 · 4번)', FIRST, book([], [], 2, 1), [MJ], [0], (s) => s.punch([1]).bolt(1)),
  choose('둘째 셋, 아이기스', '모은 토막은 반쯤 밝다. 다른 유물이 오른쪽 뒤 자리에 작은 문양으로 앉는다 (6번)', SECOND, book([MJ], [0], 3, 1), [MJ, AE], [0, 5], (s) => s.punch([1]).bolt(1).ring(1, [1])),
  {
    name: '가라앉았다 다시', why: '6초가 지나 셋이 다 가라앉고, 같은 셋이 다른 자리에 다시 솟는다. 숨은 8초는 2초로 줄였다', held: [], long: 5, foes: CLEARED, shots: [], walk: [], moves: [],
    steps: [{ t: 1, events: [{ type: 'shardSink', left: [AE, HE, MJ] }] }, { t: 4, events: [{ type: 'shardRise', again: true, spots: [...AGAIN] }] }],
    views: ([[0, 'up', 5], [1, 'sink', 0], [1 + DOWN, 'away', 0], [4, 'rise', 0], [4 + UP, 'up', 0]] as const).map(([t, phase, late]) => ({ t, view: book([], [], 2, 1, { phase, t: late, spots: phase === 'away' ? [] : t < 4 ? three(FIRST) : AGAIN }) })),
  },
  ending('마지막 조각, 토르', '가슴의 조각과 빈칸이 같은 박자로 빛나고, 꽂는 순간 두 쪽이 금빛이 되고, 책이 다 펼쳐진 뒤 첫 주먹에 온 화면이 친다 (11에서 14번)', [MJ, MJ, MJ, ME, ME], [0, 1, 2, 3, 4], { id: ME, part: 2, seat: 5 }, [0, 1, 2, 3, 4, 5], 'thor'),
  ending('섞은 책이 토르로', '신발로 시작한 책이 토르가 되며 두 유물이 두 쪽으로 모인다', [HE, MJ, MJ, MJ, AE], [0, 5, 4, 3, 2], { id: ME, part: 0, seat: 1 }, [5, 0, 1, 2, 4, 3], 'thor'),
  ending('신이 안 된 책', '여섯 칸이 찼지만 묠니르의 짝이 없다. 금빛 고리 하나와 책의 번쩍임뿐이고, 세상도 서지 않고 떼도 그대로다', [MJ, AE, AE, MJ, HE], [0, 5, 4, 1, 3], { id: MJ, part: 2, seat: 2 }, [0, 5, 4, 1, 3, 2], null),
  {
    name: '끝의 세 쪽', why: '세 신의 쪽이 0.7초씩 넘어가고 된 신만 금빛이다', held: [MJ, MJ, MJ, ME, ME, ME], long: 2.4, foes: [], shots: [], walk: [], moves: [],
    steps: (['thor', 'athena', 'hermes'] as const).map((god, i) => ({ t: 0.1 + i * 0.7, events: [{ type: 'bookPage', god, lit: god === 'thor' }] })),
    views: [{ t: 0, view: book([MJ, MJ, MJ, ME, ME, ME], [0, 1, 2, 3, 4, 5], 6, 0, { god: 'thor' }) }],
  },
]
