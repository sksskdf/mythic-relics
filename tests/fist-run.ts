import { FIST_GUESS, FIST_RULE } from '../src/data/fist'
import { HORDES, PLAIN, type HordeTable } from '../src/data/horde'
import type { FoeKind } from '../src/data/world'
import { botStay } from '../src/dev/bot'
import { broken, late, missed, moved, picked, type Body, type Cue, type Played, type Step } from '../src/dev/fist-clips'
import { M } from '../src/game/bear'
import type { Spot } from '../src/game/fist-cue'
import { Horde } from '../src/game/horde'
import { CELL, MAP_H, regionX0, REGION_W, routeIndex, type WorldMap } from '../src/game/map'
import { Run, worldMap, type Foe, type Rules, type RunEvent } from '../src/game/run'
import type { ShardId } from '../src/game/shards'
import { Titan } from '../src/game/titan'
import { LAIR_STOP } from '../src/look3d/guide'
import { METER, viewOf } from '../src/look3d/land'
import { Night, nightMeta, REGION } from '../src/look3d/start'
import type { Held, Plan } from './fist-picks'
import { DT, follow, seeded, SIZES, type Size } from './sage-run'

/**
 * 주먹을 재는 자 셋과, 떼가 제대로 오는지 보는 판, 데모의 숲에서 빈손을 재는 판 (#344), 책을 꽂고 재는 판 (#369). 화면 없이 돈다.
 * 여러 판을 돌리는 것은 scripts/fist-rulers.mjs, 바탕이 맞는지 보는 것은 horde.test.ts 와 fist-run.test.ts 다. 게임에는 안 들어간다.
 * 어느 판에서도 레벨은 오르지 않고, 다친 만큼 적어 두고 바로 채워 쓰러지지 않는다: 견주는 것은 주먹이다.
 */

export const LEVEL = 24
export { DT, HORDES, SIZES, type Size }
type Way = { x: number; y: number }
const gap = (a: Way, b: Way) => Math.hypot(a.x - b.x, a.y - b.y)
const unit = (x: number, y: number): Way => {
  const d = Math.hypot(x, y) || 1
  return { x: x / d, y: y / d }
}
const viewFor = (size: Size) => viewOf(SIZES[size][0], SIZES[size][1])
const spawnOf = (size: Size) => viewFor(size).spawn
export const halfOf = (size: Size): Way => {
  const { half } = viewFor(size)
  return { x: half.x / METER, y: half.z / METER }
}

/** 재는 주먹. 안 적은 것은 데모의 빈손 그대로다. power 는 피해의 배 */
export interface Fist {
  power?: number
  reach?: number
  crit?: number
  /** 꽂은 차례대로의 책. 적으면 빈 책이라도 조각만의 판(WORTH)에서 돈다 */
  book?: readonly ShardId[]
  /** 이어 터뜨리지 않고 한꺼번에 터뜨린다: 자 2가 견주는 쪽이다 */
  together?: boolean
}
/** 재는 판의 규칙: 데모의 것에 #344의 칸을 켠다 */
export const RULES: Rules = { sure: true, blows: true, fists: { level: LEVEL }, sent: true }
/** 책을 재는 판의 규칙. 조각 말고는 세지지 않는 판이라야 게임의 새 흐름과 같다: 안 켜면 봇이 구슬을 주우러 다녀 길부터 달라진다 */
export const WORTH: Rules = { ...RULES, plain: true, shards: {} }
const rulesOf = ({ book, together }: Fist): Rules => (!book ? RULES : together ? { ...WORTH, shards: { together } } : WORTH)

/** 데모의 몸 (24레벨, 유물 없이) 으로 여섯째 지역의 성소 앞에 선 판 */
export function body(seed: number, size: Size = '컴퓨터', fist: Fist = {}, rules: Rules = rulesOf(fist), map = worldMap()) {
  const { carry: _, ...meta } = nightMeta()
  const run = new Run(meta, seeded(seed), map, rules)
  run.spawnRadius = spawnOf(size)
  run.pickQueue.length = 0
  run.level = LEVEL
  run.need = Infinity
  run.refreshBase()
  run.hero.hp = run.hero.max
  hold(run, fist)
  // 빈 땅에서 재는 자는 막는 선에 닿지 않는다
  run.blows!.barred = (x, y) => outside(run, x, y)
  run.events.length = 0
  return run
}
function hold(run: Run, { power = 1, reach, crit, book = [] }: Fist) {
  plug(run, book)
  const stats = run.stats.bind(run)
  run.stats = () => {
    const s = stats()
    return { ...s, dmg: s.dmg * power, reach: reach ?? s.reach, crit: crit ?? s.crit }
  }
}

/** 책을 꽂는다. 꽂을 데가 없는 판이면 던진다: 그대로 돌면 빈손의 수가 책의 이름으로 적힌다 */
function plug(run: Run, book: readonly ShardId[]) {
  if (run.fist) run.fist.book = [...book]
  else if (book.length) throw new Error(`책을 꽂을 데가 없는 판이다: ${book.join(' ')}`)
}

// ===== 걸음 =====
export type Walk = (run: Run) => Way
/** 화살표가 가리키는 적: 가까운 놈. 다른 놈이 훨씬 가까울 때만 바꾼다 (look3d/guide.ts 의 held 와 같다). 적이 없으면 길을 따라 앞으로 간다 */
function arrow(): Walk {
  let mark: Foe | undefined
  return (run) => {
    const h = run.hero
    const list = run.foes.filter((f) => f.hp > 0 && f.kind !== 'bat')
    const next = list.reduce<Foe | undefined>((a, f) => (!a || gap(f, h) < gap(a, h) ? f : a), undefined)
    if (!mark || !list.includes(mark) || gap(next!, h) < gap(mark, h) * 0.7) mark = next
    const { route } = run.map
    const from = routeIndex(run.map, h.x, h.y)
    const to = mark ? routeIndex(run.map, mark.x, mark.y) : route.length
    const [x, y] = Math.abs(to - from) > 10 ? route[Math.min(route.length - 1, from + Math.sign(to - from) * 8)]! : [mark!.x, mark!.y]
    return unit(x - h.x, y - h.y)
  }
}
/** 곁에 적이 있으면 1.5초씩 섰다 걷는다 */
const pausing = (walk: Walk): Walk => (run) => (Math.floor(run.t / 1.5) % 2 && run.foes.some((f) => f.hp > 0 && gap(f, run.hero) < 45) ? { x: 0, y: 0 } : walk(run))
export const WALKS = {
  봇: (): Walk => botStay(),
  화살표: arrow,
  멈칫: () => pausing(arrow()),
  서기: (): Walk => () => ({ x: 0, y: 0 }),
} as const
export type WalkName = keyof typeof WALKS

/** 데모에서 주인공이 걷는 데까지만 걷는다 (look3d/start.ts 의 outside, hold 와 같다) */
const outside = (run: Run, x: number, y: number) => {
  const lair = run.map.lairs[REGION - 1]!
  return x < regionX0(REGION) + 30 || Math.hypot(x - lair.x, y - lair.y) < LAIR_STOP
}

/** 센 것: 휘두른 주먹 수, 걸린 초, 잃은 체력 (가득 찬 체력의 몇 배) */
export interface Count {
  fists: number
  sec: number
  lost: number
}
/** 한 걸음 가고, 센 것에 더하고, 그 걸음의 사건을 돌려준다. after 는 사건을 거두기 앞에 부른다 */
function stride(run: Run, walk: Walk, count: Count, after?: () => void): RunEvent[] {
  const h = run.hero
  const { x, y } = h
  run.move = walk(run)
  if (outside(run, h.x, h.y) && !outside(run, x, y)) Object.assign(h, { x, y })
  run.step(DT)
  if (outside(run, h.x, h.y) && !outside(run, x, y)) {
    if (!outside(run, h.x, y) && !run.blocked(h.x, y)) h.y = y
    else if (!outside(run, x, h.y) && !run.blocked(x, h.y)) h.x = x
    else Object.assign(h, { x, y })
  }
  // 유적이나 신단에서 유물이 나와도 줍지 않는다
  run.pickQueue.length = run.reveal = 0
  run.picking = null
  after?.()
  const events = run.events.splice(0)
  count.sec += DT
  count.fists += events.filter((e) => e.type === 'swing').length
  count.lost += Math.max(0, h.max - h.hp) / h.max
  h.hp = h.max
  return events
}

// ===== 자 셋 =====
/** 이만큼 지나도 안 끝나면 그만둔다 (초) */
const LONG = 240
/** 자로 잴 때는 치명타를 끈다: 대수를 치명타 없이 센다 */
const ruled = (fist: Fist): Fist => ({ crit: 0, ...fist })
/** 「떼」와 「덩치」의 자리: 여섯째 지역의 가운데를 화면보다 넓게 튼 빈 땅. 데모의 숲에는 반지름 5.2미터가 다 트인 데가 없어, 숲에서는 마흔을 고르게 둘러놓을 수 없다 */
const SPOT = { x: regionX0(REGION) + REGION_W / 2, y: MAP_H / 2 }
let bared: WorldMap | null = null
export function ground(): WorldMap {
  if (bared) return bared
  const map = worldMap()
  const walk = map.walk.slice()
  const c = (v: number) => Math.floor(v / CELL)
  for (let y = 1; y < map.rows - 1; y++) for (let x = c(SPOT.x - 480); x <= c(SPOT.x + 480); x++) walk[y * map.cols + x] = 1
  return (bared = { ...map, walk })
}
/** 규칙이 스스로 보내는 것(잎 떼까지)이 없고 성소도 끼어들지 않는 판. 빈 땅의 가운데에 선다 */
function ruler(seed: number, size: Size, fist: Fist, rules = rulesOf(fist)) {
  const run = body(seed, size, ruled(fist), rules, ground())
  run.first = true
  Object.assign(run.hero, SPOT)
  return run
}

/** 재는 판 하나에서 센 것. 못 끝낸 판은 그만둘 때까지의 수다 */
export interface Tally extends Count {
  /** 정한 시간 안에 끝났나 */
  done: boolean
  /** 주먹과 주먹 사이가 0.6초를 넘은 몫 */
  slow: number
  /** 니케에게서 돌아올 수 있던 몫 (가득 찬 체력의 몇 배). fistHeal 은 체력이 가득 차 있어도 온다: 채운 것이 아니고, 잃은 체력에서 빼지도 않는다 */
  healable: number
}
export interface Play {
  /** 이만큼 지나도 안 끝나면 그만둔다 (초) */
  long?: number
  /** 첫 걸음 앞에 한 번 */
  open?: (run: Run) => void
  /** 걸음마다, 그 걸음의 사건과 함께 */
  watch?: (run: Run, events: readonly RunEvent[]) => void
  /** 규칙. 안 적으면 책을 적었나로 고른다 */
  rules?: Rules
}
/** 사이가 이보다 길면 주먹이 끊긴 것이다 (걸음) */
const LATE = Math.round(0.6 / DT)
type When = (events: readonly RunEvent[]) => boolean
/** over 가 참이 될 때까지 걷고 치며 센다. after 는 stride 의 것이다. from 을 주면 그것이 참이 되게 한 주먹을 첫 주먹으로 치고, 그 걸음을 0초로 센다 */
function fight(run: Run, go: Walk, over: When, { long = LONG, open, watch }: Play, after?: () => void, from?: When): Tally {
  open?.(run)
  const t: Tally = { done: false, fists: 0, sec: 0, lost: 0, slow: 0, healable: 0 }
  let began = !from
  // 지난 걸음, 마지막 주먹이 나간 걸음, 길었던 사이의 수
  let [now, last, slow] = [0, 0, 0]
  while (!t.done && now * DT < long) {
    const { fists } = t
    const events = stride(run, go, t, after)
    now++
    watch?.(run, events)
    for (const e of events) if (e.type === 'fistHeal') t.healable += e.amt
    if (!began) {
      began = from!(events)
      Object.assign(t, { fists: began ? 1 : 0, sec: 0, lost: 0, healable: 0 })
      last = now
    } else if (t.fists > fists) {
      if (fists && now - last > LATE) slow++
      last = now
    }
    t.done = over(events)
  }
  t.slow = slow / Math.max(1, t.fists - 1)
  return t
}
const counted = ({ fists, sec, lost }: Count): Count => ({ fists, sec, lost })

/** 「떼」: 작은 놈 마흔을 둘레 50에서 100에 고르게 놓고, 서른둘이 쓰러질 때까지 */
export function crowdRun(seed: number, fist: Fist = {}, walk: WalkName = '봇', size: Size = '컴퓨터', play: Play = {}): Tally {
  const run = ruler(seed, size, fist, play.rules)
  const turn = seeded(seed * 7919 + 1)() * Math.PI * 2
  for (let i = 0; i < 40; i++) {
    const r = Math.sqrt(50 ** 2 + ((i + 0.5) / 40) * (100 ** 2 - 50 ** 2))
    const a = turn + i * 2.399963
    run.addFoe(PLAIN[i % PLAIN.length]!, run.hero.x + Math.cos(a) * r, run.hero.y + Math.sin(a) * r, REGION, 0, 0).aggro = true
  }
  let felled = 0
  return fight(run, WALKS[walk](), (events) => (felled += events.filter((e) => e.type === 'kill').length) >= 32, play)
}
/** 「떼」에서 센 셋. 못 끝냈으면 null */
export function crowd(seed: number, fist: Fist = {}, walk: WalkName = '봇', size: Size = '컴퓨터'): Count | null {
  const t = crowdRun(seed, fist, walk, size)
  return t.done ? counted(t) : null
}

/** 「덩치」: 덩치 하나가 화면 밖에서 혼자 와서 쓰러질 때까지. 처음 맞힌 주먹부터 센다 */
export function brute(seed: number, fist: Fist = {}, walk: WalkName = '봇', size: Size = '컴퓨터'): Count | null {
  const run = ruler(seed, size, fist)
  const horde = new Horde(run, { most: 1, sides: 4, stages: { 0: { waves: [{ kinds: ['brute'], n: 1 }], need: 1 } } }, seeded(seed * 7919 + 1))
  const t = fight(run, WALKS[walk](), () => horde.full, {}, () => horde.step(DT, halfOf(size)), (events) => events.some((e) => e.type === 'hit'))
  return t.done ? counted(t) : null
}

/** 「한 판」의 자리: 데모의 숲에서, 잎 떼와 성소는 없이 */
function woods(seed: number, size: Size, fist: Fist, table: HordeTable, rules?: Rules) {
  const run = body(seed, size, ruled(fist), rules)
  run.first = true
  return { run, horde: new Horde(run, table, seeded(seed * 7919 + 1)) }
}
/** 표의 한 줄을 다 치울 때까지. 단계 5는 조각을 박고 화면 밖에서 홀로 오는 큰 몬스터이고, 처음 맞힌 주먹부터 센다 */
function clear({ run, horde }: ReturnType<typeof woods>, stage: number, go: Walk, size: Size, play: Play): Tally {
  if (stage === 5) {
    const titan = new Titan(run)
    // 큰 몬스터가 와 있는 동안 잎을 멈추는 것은 부르는 쪽의 일이다. 어느 조각을 박았나는 그림만 바꾼다
    run.hush = true
    titan.call({ id: 'mjolnir', part: 1 })
    return fight(run, go, (events) => events.some((e) => e.type === 'bigDown'), play, () => titan.step(DT), () => titan.share < 1)
  }
  const half = halfOf(size)
  horde.to(stage)
  return fight(run, go, () => horde.full, play, () => horde.step(DT, half))
}

/** 이어 도는 「한 판」의 한 단계. to 는 치우고 선 자리고, 다음 단계는 거기서 시작한다. 못 치웠으면 null */
export interface Leg extends Tally {
  stage: number
  to: Way | null
}
/** 「한 판」: 표의 없음에서 넷까지를 차례로 치운다. 단계마다 하나씩 적고, 못 끝낸 단계가 나오면 거기서 멈춘다. books 를 적으면 단계마다 그 책으로 바꿔 꽂고, 책이 있는 단계까지 간다 */
export function trip(seed: number, fist: Fist = {}, walk: WalkName = '봇', size: Size = '컴퓨터', { books, table = HORDES.one, ...play }: Play & { books?: readonly (readonly ShardId[])[]; table?: HordeTable } = {}): Leg[] {
  const scene = woods(seed, size, fist, table, play.rules)
  const go = WALKS[walk]()
  const { hero } = scene.run
  const legs: Leg[] = []
  const last = books ? books.length - 1 : 4
  for (let stage = 0; stage <= last && legs.every((l) => l.done); stage++) {
    if (books) plug(scene.run, books[stage]!)
    const t = clear(scene, stage, go, size, play)
    legs.push({ ...t, stage, to: t.done ? { x: hero.x, y: hero.y } : null })
  }
  return legs
}
/** 「한 판」에서 센 셋을 단계마다. 못 끝낸 단계가 있으면 null */
export function round(seed: number, table: HordeTable, fist: Fist = {}, walk: WalkName = '봇', size: Size = '컴퓨터'): Count[] | null {
  const legs = trip(seed, fist, walk, size, { table })
  return legs.every((l) => l.done) ? legs.map(counted) : null
}

const trails = new Map<string, readonly Leg[]>()
/** 그 씨앗의 빈손 「한 판」이 그 단계(1부터)에 들어선 자리. 거기까지 못 간 씨앗이면 null */
export function startOf(seed: number, stage: number, walk: WalkName = '봇', size: Size = '컴퓨터'): Way | null {
  const key = [seed, walk, size].join()
  if (!trails.has(key)) trails.set(key, trip(seed, { book: [] }, walk, size))
  return trails.get(key)![stage - 1]?.to ?? null
}
/** 씨앗과 단계로 새로 심는 난수. 이웃한 씨앗은 첫 난수가 거의 같아서 곱해 흩는다 */
const sown = (seed: number, stage: number) => Math.imul(seed * 8 + stage, 0x9e3779b1) >>> 0
/** 「한 판」의 단계 하나만. 빈손으로 이어 온 판이 그 단계에 들어선 자리(at)에서 시작한다: 책이 달라도 시작 자리와 떼가 처음 서는 자리가 같다. 그 자리가 없는 씨앗은 못 끝낸 판이다 */
export function stageRun(seed: number, stage: number, fist: Fist = {}, walk: WalkName = '봇', size: Size = '컴퓨터', { at = startOf(seed, stage, walk, size), ...play }: Play & { at?: Way | null } = {}): Tally {
  if (!at) return { done: false, fists: 0, sec: 0, lost: 0, slow: 0, healable: 0 }
  const scene = woods(sown(seed, stage), size, fist, HORDES.one, play.rules)
  Object.assign(scene.run.hero, at)
  return clear(scene, stage, WALKS[walk](), size, play)
}

/**
 * 재는 명령의 칸 하나와 씨앗을 그 판으로 돌아 파일에 적을 줄로 돌려준다. 한 판이 한 줄이고, 집는 사람이 단계를 이어 도는 판(books)만 단계마다 한 줄이다.
 * 값을 아무도 안 보는 재기라 엉뚱한 판을 돌아도 눈에 띄지 않는다. 그래서 명령이 아니라 여기에 두고, 시험이 칸마다 어느 판인지 본다
 */
export function rowsFor(where: Omit<Plan, 'runs'> & { seed: number }, { books, long }: { books?: readonly Held[]; long?: number } = {}): (Omit<Plan, 'runs'> & Tally & { seed: number })[] {
  const { ruler, stage, walk, how, book, seed } = where
  if (books) return trip(seed, { book: [] }, walk, '컴퓨터', { long, books }).map(({ to: _, ...leg }) => ({ ...where, ...leg, book: books[leg.stage]! }))
  const fist = { book, together: how === '함께' }
  return [{ ...where, ...(ruler === '떼' ? crowdRun(seed, fist, walk, '컴퓨터', { long }) : stageRun(seed, stage!, fist, walk, '컴퓨터', { long })) }]
}

// ===== 재기 앞에 보는 것: 훑기와 아는 답 =====
/** 있어서는 안 되는 것의 수. 앞의 넷은 dev/fist-clips.ts 의 자가 짚은 줄이고, 나머지는 자가 못 보는 것이다 */
export interface Faults {
  /** 사건끼리 어긋난 것: 5m 밖으로 나간 터짐, 한 주먹에 같은 유물을 두 번 맞은 놈이 여기 든다 */
  broken: number
  missed: number
  /** 어긋난 차례와 때, 글과 다른 놈에게서 터진 것. 둘은 이어 터지는 판에서만 본다: 함께 터지는 판은 때도 고르는 법도 다르다 */
  late: number
  picked: number
  /** 함께 터지는 판에서, 유물이 서로 다른 놈에게서 터진 주먹. 내 둘레에서 터지는 첫 유물과 되부른 유물은 뺀다 */
  apart: number
  /** 터짐에 맞고 나에게로 끌려온 놈, 못 가는 땅에 든 놈, 숫자가 아닌 값이 나온 걸음 */
  pulled: number
  stuck: number
  odd: number
  /** 유물이 한 번도 안 터진 판 */
  silent: number
  /** 시간 안에 못 끝낸 판 */
  undone: number
  /** 자가 짚은 줄. 파일에만 적는다 */
  lines: string[]
}
/**
 * 판에 붙어 걸음을 적는다. 다 돌고 부르면 어긋난 것을 센다. 자리는 주인공에게서 잰다.
 * 놈의 자리는 사건을 넣는 바로 그때의 것이다: 맞으면 그 자리에서 3 밀리니, 한 걸음에 유물이 여럿 터지면 걸음의 처음 자리로는 뒤의 것이 본 자리를 모른다.
 * 주인공의 자리는 사건이 다 난 때의 것이다: 몬스터가 움직이면 또 밀려나니 그 바로 앞(blows.steer)에서 적는다.
 * 주먹에 맞은 놈은 이름으로 찾아 그놈이 서 있던 자리에 적어 준다: 자는 3 밀린 자리로 누구인지를 어림하는데, 벽에 걸린 놈은 비스듬히 밀려서 겹쳐 선 떼에서는 못 가린다.
 */
function tape(run: Run, together: boolean): () => Omit<Faults, 'undone'> {
  const h = run.hero
  const blows = run.blows!
  const { events } = run
  const [step, steer, push, hurt] = [run.step.bind(run), blows.steer.bind(blows), events.push.bind(events), run.hurtFoe.bind(run)]
  const [foes, fallen] = [new Map<number, Pick<Body, 'id' | 'kind' | 'r'>>(), new Map<number, Foe>()]
  const whole: Step[] = []
  /** 자리를 적은 데마다 끊은 것 */
  const parts: Step[] = []
  /** 끊은 것의 때마다, 그때의 자리 */
  const spots = new Map<number, Map<number, Spot>>()
  const own = { pulled: 0, stuck: 0, odd: 0 }
  const told = (e: RunEvent): e is Cue & RunEvent => e.type === 'swing' || e.type === 'hit' || e.type === 'kill' || e.type.startsWith('fist')
  const bodies = () => new Map([...fallen.values(), ...run.foes].map((f) => [f.id, { f, x: f.x, y: f.y, kx: f.kx, ky: f.ky }]))
  let [n, me]: [number, Way] = [0, h]
  let was = bodies()
  let marks: { from: number; at: typeof was }[] = []
  /** 주먹마다, 나간 때와 맞은 놈 */
  const cuts: { t: number; ids: number[] }[] = []
  /** hit 마다, 맞은 놈 */
  const whose = new WeakMap<RunEvent, Foe>()
  run.hurtFoe = (f, ...how) => {
    const from = events.length
    hurt(f, ...how)
    const e = events.slice(from).find((o) => o.type === 'hit')
    if (e) whose.set(e, f)
  }
  events.push = (...list) => {
    if (list.some((e) => e.type === 'swing' || e.type.startsWith('fist'))) marks.push({ from: events.length, at: bodies() })
    return push(...list)
  }
  blows.steer = (dt) => {
    me = { x: h.x, y: h.y }
    for (const e of events) if (e.type === 'fistBurst') for (const { id } of e.hits) {
      const { f, x, y, kx, ky } = was.get(id)!
      const out = (dx: number, dy: number) => dx * (x - h.x) + dy * (y - h.y)
      // 날기 시작한 몸은 밀리던 것이 0이 된다: 끌려온 것이 아니다
      if (out(f.x - x, f.y - y) < -1e-6 || (!f.air && out(f.kx - kx, f.ky - ky) < -1e-6)) own.pulled++
    }
    steer(dt)
  }
  run.step = (dt) => {
    was = bodies()
    marks = [{ from: 0, at: was }]
    for (const { id, kind, r } of run.foes) foes.set(id, { id, kind, r })
    const free = run.foes.filter((f) => f.kind !== 'bat' && !run.blocked(f.x, f.y))
    step(dt)
    n++
    own.stuck += free.filter((f) => run.blocked(f.x, f.y)).length
    let cut: number[] = []
    for (const e of events) {
      if (e.type === 'kill' && was.has(e.id)) fallen.set(e.id, was.get(e.id)!.f)
      if (e.type === 'swing') cuts.push({ t: n * DT, ids: (cut = []) })
      // 옆 주먹의 hit 도 slash 다: 첫 유물은 앞의 주먹이 맞힌 놈에게서만 터진다
      if (e.type === 'fistSides') cut = []
      const f = e.type === 'hit' && e.src === 'slash' && whose.get(e)
      if (f) cut.push(f.id)
    }
    const seen = (list: readonly RunEvent[]) => moved(list.filter(told), -me.x, -me.y)
    const cues = seen(events)
    if (cues.length) whole.push({ t: n * DT, events: cues })
    marks.forEach(({ from, at }, k) => {
      const t = n * DT + k * 1e-9
      spots.set(t, new Map([...at].map(([id, { x, y }]) => [id, [x - me.x, y - me.y] as const])))
      const list = events.slice(from, marks[k + 1]?.from)
      const stood = (e: RunEvent): RunEvent => {
        const o = at.get(whose.get(e)?.id ?? NaN)
        return e.type === 'hit' && o ? { ...e, x: o.x, y: o.y - o.f.r } : e
      }
      const part = seen(list[0]?.type === 'swing' ? list.map(stood) : list)
      if (part.length) parts.push({ t, events: part })
    })
    const sound = (v: unknown): boolean => (typeof v === 'number' ? Number.isFinite(v) : !v || typeof v !== 'object' || Object.values(v).every(sound))
    if (!sound([cues, h.x, h.y, h.hp, run.foes.map((f) => [f.x, f.y, f.kx, f.ky, f.hp])])) own.odd++
  }
  return () => {
    const play: Played = { held: run.fist!.book, steps: parts, foes: [...foes.values()], at: (id, t) => (spots.get(t) ?? spots.get(Math.ceil(t / DT - 1e-6) * DT))?.get(id) ?? null, long: n * DT }
    /** 규칙대로 건너뛴 유물: 주먹에 맞은 놈이 그것이 터질 때까지 모두 97 밖으로 나갔다. picked 는 이것도 안 터졌다고 짚는다 */
    const skipped = (line: string) => {
      const [, k, relic] = /^주먹 (\d+) 첫 유물 (\w+) 이 안 터졌다$/.exec(line) ?? []
      const cut = cuts[Number(k) - 1]
      if (!cut) return false
      const turn = [...new Set(play.held)].filter((id) => id !== 'megingjord' && id !== 'nike').findIndex((id) => id === relic)
      return cut.ids.map((id) => play.at(id, cut.t + FIST_GUESS.first + turn * FIST_RULE.gap)).every((at) => at && Math.hypot(...at) > FIST_RULE.edge)
    }
    const bursts = whole.flatMap((s) => s.events.filter((e) => e.type === 'fistBurst'))
    const from = new Map<number, Set<number>>()
    for (const e of bursts) if (e.from !== null && !e.echo) from.set(e.punch, (from.get(e.punch) ?? new Set()).add(e.from))
    // picked 는 신의 힘이 마지막 유물과 똑같은 때에 났나를 본다: 같은 걸음에 났으면 그 유물의 때로 적는다
    const timed = parts.map((s, i) => {
      const [e] = s.events
      const last = e?.type === 'fistGod' ? parts.slice(0, i).filter((o) => o.events.some((b) => b.type === 'fistBurst' && b.punch === e.punch && !b.echo)).at(-1) : undefined
      return last && s.t - last.t < DT / 2 ? { ...s, t: last.t } : s
    })
    // 자는 앞뒤 유물의 사이를 본다. 함께 터지는 판은 모두 한때라 차례를 지우고 넣는다
    const flat = together ? whole.map((s) => ({ ...s, events: s.events.map((e) => (e.type === 'fistBurst' ? { ...e, turn: 0 } : e)) })) : whole
    const found = { broken: broken(flat), missed: missed(play), late: together ? [] : late(play), picked: together ? [] : picked({ ...play, steps: timed }).filter((line) => !skipped(line)) }
    return {
      ...{ broken: found.broken.length, missed: found.missed.length, late: found.late.length, picked: found.picked.length },
      apart: together ? [...from.values()].filter((of) => of.size > 1).length : 0,
      ...own,
      silent: bursts.length ? 0 : 1,
      lines: Object.values(found).flat().slice(0, 20),
    }
  }
}
/** 훑기: 그 책이 제 단계를 도는 동안 있어서는 안 되는 것이 몇 번 있었나. 여섯 칸 책은 떼가 30초 동안 거듭 오는 줄이다. spoil 은 훑기가 살아 있는지 볼 때 판을 일부러 어그러뜨리는 것이다 */
export function sweep(seed: number, book: readonly ShardId[], { together = false, spoil, long }: { together?: boolean; spoil?: (run: Run) => void; long?: number } = {}): Faults {
  let faults!: ReturnType<typeof tape>
  const open = (run: Run) => {
    spoil?.(run)
    faults = tape(run, together)
  }
  const at = startOf(seed, Math.min(5, book.length))
  if (!at) throw new Error(`씨앗 ${seed}: 빈손이 단계 ${book.length}까지 못 갔다`)
  const { done } = stageRun(seed, book.length, { book, together }, '봇', '컴퓨터', { at, open, long })
  return { ...faults(), undone: done ? 0 : 1 }
}
/** 일부러 어그러뜨리기: 유물에 맞은 놈을 나에게로 끌어온다 */
export function pull(run: Run) {
  const hurt = run.hurtFoe.bind(run)
  run.hurtFoe = (f, ...how) => {
    hurt(f, ...how)
    if (how[3]?.startsWith('fist')) Object.assign(f, { x: (f.x + run.hero.x) / 2, y: (f.y + run.hero.y) / 2 })
  }
}
/** 아는 답: 40 안에 붙들고 벼르지 못하게 한 덩치 하나가 몇 주먹에 쓰러지나 */
export function pinned(book: readonly ShardId[]): number {
  const run = ruler(1, '컴퓨터', { book })
  const f = run.addFoe('brute', run.hero.x + 24, run.hero.y, REGION, 0, 0)
  const at = { x: f.x, y: f.y, kx: 0, ky: 0, stone: 1 }
  let n = 0
  for (let k = 0; f.hp > 0 && k < 60 / DT; k++) {
    Object.assign(f, at)
    run.step(DT)
    n += run.events.splice(0).filter((e) => e.type === 'swing').length
  }
  return n
}

// ===== 떼가 제대로 오나 =====
export interface Sent extends Count {
  /** 다 채운 단계의 수 (다섯이면 넷의 끝까지 갔다) */
  stages: number
  /** 떼로 보낸 것 가운데 화면 안에서 갑자기 나타나거나 옮겨진 것 */
  pops: string[]
  /** 안 보이는 데서 화면 밖의 다른 자리로 다시 세운 횟수 */
  moves: number
  /** 떼로 보낸 것이 곁(17미터)에 가장 많았던 수 */
  near: number
  /** 나타난 놈이 5.2미터 안에 오기까지 (초). 못 오고 10초가 지난 것은 Infinity, 10초가 되기 앞에 판이 끝났거나 오다가 쓰러진 것은 안 적는다 */
  comes: number[]
  /** 산 적이 하나도 안 보인 가장 긴 시간 (초) */
  blank: number
  /** 유적이나 신단이 연 싸움의 적이 살아 있는 동안 곁에 가장 많았던 산 적의 수 (떼까지, 잎은 빼고). 안 열렸으면 0 */
  trial: number
  /** 체력을 채우지 않았으면 쓰러졌을 수 */
  falls: number
  /** 0.5초마다 찍은 장의 수와, 거기서 몸 가운데가 4 안에 든 보이는 쌍을 모두 더한 수, 한 점(4 안)에 저까지 많게 몇이 겹쳤나 */
  shots: number
  pairs: number
  pile: number
  /** 앞뒤 걸음에 모두 보인 놈이 한 걸음에 0.52미터 넘게 튄 횟수. 내달리는 동안은 뺀다 */
  leaps: number
}
/** 겹쳤다고 보는 거리와 튀었다고 보는 거리 (규칙의 길이) */
const LAP = 4
const LEAP = 10
/** 표의 없음에서 넷까지. 잎 떼도 오는, 데모와 같은 자리에서 시작하는 판이다 */
export function sent(seed: number, table: HordeTable, walk: WalkName, size: Size, fist: Fist = {}): Sent {
  const run = body(seed, size, fist)
  const go = WALKS[walk]()
  const half = halfOf(size)
  const horde = new Horde(run, table, seeded(seed * 7919 + 1))
  const h = run.hero
  const seen = (f: Way, more = 0) => Math.abs(f.x - h.x) < half.x + more && Math.abs(f.y - h.y) < half.y + more
  const out: Sent = { fists: 0, sec: 0, lost: 0, stages: 0, pops: [], moves: 0, near: 0, comes: [], blank: 0, trial: 0, falls: 0, shots: 0, pairs: 0, pile: 0, leaps: 0 }
  const since = new Map<Foe, number>()
  let was = new Map<Foe, Way>()
  let [blank, life] = [0, 1]
  for (let stage = 0; stage <= 4; stage++) {
    horde.to(stage)
    const began = out.sec
    while (!horde.full) {
      if (out.sec - began > LONG) return out
      const { lost } = out
      const old = new Map(run.foes.filter((f) => f.kind !== 'bat' && f.dashT <= 0 && seen(f)).map((f) => [f, { x: f.x, y: f.y }]))
      stride(run, go, out, () => horde.step(DT, half))
      life = Math.min(1, life + run.stats().regen * DT) - (out.lost - lost)
      if (life <= 0) [out.falls, life] = [out.falls + 1, 1]
      const live = run.foes.filter((f) => f.hp > 0 && f.kind !== 'bat')
      const near = (list: readonly Foe[]) => list.filter((f) => gap(f, h) < 17 * M).length
      const ours = horde.foes.filter((f) => f.hp > 0)
      if (live.length > ours.length) out.trial = Math.max(out.trial, near(live))
      for (const f of ours) {
        const from = was.get(f)
        if (from && gap(from, f) > 2 * M) out.moves++
        if ((!from || gap(from, f) > 2 * M) && seen(f, f.r)) out.pops.push(`${out.sec.toFixed(1)}초 ${f.kind} ${(gap(f, h) / M).toFixed(1)}미터${from ? ' 옮김' : ''}`)
        if (!since.has(f)) since.set(f, out.sec)
        const t = out.sec - since.get(f)!
        if (t < Infinity && (gap(f, h) < 100 || t > 10)) {
          out.comes.push(t > 10 ? Infinity : t)
          since.set(f, -Infinity)
        }
      }
      was = new Map(ours.map((f) => [f, { x: f.x, y: f.y }]))
      out.near = Math.max(out.near, near(ours))
      const shown = live.filter((f) => seen(f))
      out.leaps += shown.filter((f) => old.has(f) && gap(old.get(f)!, f) > LEAP).length
      if (Math.round(out.sec / DT) % 30 === 0) {
        const laps = shown.map((f) => shown.filter((o) => gap(o, f) < LAP).length)
        out.shots++
        out.pairs += laps.reduce((a, n) => a + n - 1, 0) / 2
        out.pile = Math.max(out.pile, ...laps)
      }
      blank = shown.length ? 0 : blank + DT
      out.blank = Math.max(out.blank, blank)
    }
    out.stages++
  }
  return out
}

// ===== 빈손 =====
/** 그 종류 하나를 주먹으로 쳐서 쓰러질 때까지의 대수. p 는 지역의 어디인가 (0 서쪽 끝, 1 동쪽 끝). 주먹이 정말로 나가 맞은 수를 센다 */
export function hitsTo(kind: FoeKind, p: number, fist: Fist = {}, rules: Rules = rulesOf(fist)) {
  const run = ruler(1, '컴퓨터', fist, rules)
  const f = run.addFoe(kind, run.hero.x + 24, run.hero.y, REGION, p, 0)
  const at = { x: f.x, y: f.y }
  let n = 0
  while (f.hp > 0 && n < 500) {
    // 굳혀 두고 때린다: 밀려나지도 치지도 않는다
    Object.assign(f, at, { stone: 1, kx: 0, ky: 0 })
    run.step(DT)
    n += run.events.splice(0).filter((e) => e.type === 'hit').length
  }
  return n
}

export interface Bare extends Count {
  /** 주먹에 맞은 수, 6.8미터 안에서 만난 수와 그 가운데 쓰러뜨린 수 (모두 잎은 뺀다) */
  hits: number
  /** 주먹에 맞은 잎의 수 */
  leaves: number
  met: number
  kills: number
  falls: number
}
const TOLD = { 봇: () => (n: Night) => n.botMove(), 화살표: () => follow, 멈칫: () => (n: Night) => pausing(() => follow(n))(n.run) } as const
export type Bareness = keyof typeof TOLD
/** 지금 올라가 있는 데모의 숲을 유물 없이 걷는다. #344의 칸은 꺼져 있다. 유물을 고르는 창에서는 샘물만 고른다 */
export function bare(seed: number, walk: Bareness, size: Size, seconds = 120): Bare {
  const n = new Night(seeded(seed))
  const { run } = n
  run.spawnRadius = spawnOf(size)
  n.half = halfOf(size)
  Object.assign(run, { relics: {}, sets: {}, syn: {}, embers: 0, need: Infinity })
  run.refreshBase()
  const go = TOLD[walk]()
  const h = run.hero
  h.hp = h.max
  const out: Bare = { fists: 0, sec: 0, lost: 0, hits: 0, leaves: 0, met: 0, kills: 0, falls: 0 }
  const met = new Set<number>()
  // 맞은 것의 종류는 사건에 없다
  const hurt = run.hurtFoe.bind(run)
  run.hurtFoe = (f, amt, color, crit, src = 'slash') => {
    if (f.hp > 0 && src === 'slash') out[f.kind === 'bat' ? 'leaves' : 'hits']++
    hurt(f, amt, color, crit, src)
  }
  let life = 1
  while (out.sec < seconds && !n.over) {
    if (n.asking) {
      n.pick({ id: 'heal', level: 0, synergy: null })
      continue
    }
    const events = n.step(DT, go(n))
    out.sec += DT
    for (const f of run.foes) if (f.kind !== 'bat' && f.hp > 0 && gap(f, h) < 130) met.add(f.id)
    for (const e of events)
      if (e.type === 'swing') out.fists++
      else if (e.type === 'kill' && met.has(e.id)) out.kills++
    const took = Math.max(0, h.max - h.hp) / h.max
    out.lost += took
    life = Math.min(1, life + run.stats().regen * DT) - took
    if (life <= 0) [out.falls, life] = [out.falls + 1, 1]
    h.hp = h.max
  }
  out.met = met.size
  return out
}

// ===== 한 걸음을 셈하는 데 걸리는 시간 =====
/** 걸음마다 [산 적의 수, 밀리초, 떼로 보낸 것의 수]. table 이 있으면 여섯째 줄의 떼를 거듭 부르고, 없으면 지금 데모를 봇으로 돈다 */
export function pace(seed: number, table: HordeTable | null, seconds = 60): [number, number, number][] {
  const out: [number, number, number][] = []
  const count = (run: Run) => run.foes.filter((f) => f.hp > 0).length
  if (!table) {
    const n = new Night(seeded(seed))
    n.run.spawnRadius = spawnOf('컴퓨터')
    n.half = halfOf('컴퓨터')
    for (let t = 0; t < seconds; t += DT) {
      if (n.asking) n.pick(n.botPick())
      if (n.over) n.restart()
      const move = n.botMove()
      const from = performance.now()
      n.step(DT, move)
      out.push([count(n.run), performance.now() - from, 0])
    }
    return out
  }
  const run = body(seed)
  const go = WALKS.봇()
  const horde = new Horde(run, table, seeded(seed * 7919 + 1))
  horde.to(6)
  for (let t = 0; t < seconds; t += DT) {
    if (horde.full) horde.to(6)
    run.move = go(run)
    const h = run.hero
    const { x, y } = h
    const from = performance.now()
    run.step(DT)
    horde.step(DT, halfOf('컴퓨터'))
    out.push([count(run), performance.now() - from, horde.foes.length])
    run.events.length = run.pickQueue.length = run.reveal = 0
    run.picking = null
    if (outside(run, h.x, h.y)) Object.assign(h, { x, y })
    h.hp = h.max
  }
  return out
}
