import type { Stage } from '../src/game/fist-cue'
import { SAFE_R, type Run, type RunEvent } from '../src/game/run'
import type { ShardGod, ShardId } from '../src/game/shards'
import { MIMICS } from '../src/look3d/intro/mimics'
import { LORD_GROW, type Night } from '../src/look3d/start'
import { begin, DT, gap, hand, LONG, SIZES, type Hand, type Size } from './grow-run'
import { WALKS } from './sage-run'

/**
 * 성장(#304)의 한 판이 끝까지 가나 (#391): 곰 앞에서 시작해 책을 채우고 현자를 이길 때까지 사람 흉내로 돌고, 한 판을 한 줄로 센다. 여러 판을 돌리는 것은 scripts/grow-fight.mjs 다.
 * 체력을 채우지 않는다: 쓰러지는지를 보는 판이다. 세는 것(counter · ledger)과 넘었는지 보는 것(judge)은 걸음의 기록과 줄만 보고 판은 모른다.
 */

export { LORD_GROW, SIZES }

// ===== 걸음의 기록 =====
/** 한 걸음. 사건과 채운 체력 말고는 그 걸음이 끝난 때의 것이다 */
export interface Beat {
  events: readonly RunEvent[]
  /** 책을 끼기 앞인가 */
  prelude: boolean
  stage: Stage
  /** 와 있는 큰 몬스터와 그 남은 몫 */
  big: { id: number; hp: number } | null
  hero: { x: number; y: number; hp: number; max: number; down: boolean }
  /** 니케가 이 걸음에 정말로 채운 체력 */
  healed: number
  /** 깨어 있는 현자: 남은 몫과 가득 찬 체력 */
  lord: { left: number; max: number } | null
  /** 곁에 산 적. 현자는 뺀다 */
  near: number
  /** 고르는 동안인가, 성소의 힘이 닿는 데인가 */
  slow: boolean
  safe: boolean
  over: Night['over']
}

/**
 * 니케가 정말로 채운 체력을 걸음마다 알려 준다. fistHeal 의 amt 는 체력이 가득 차 있어도 0.02 이고, 걸음이 끝난 뒤에 보면 그사이 맞은 것과 섞인다: 규칙이 사건을 넣는 그때의 체력을 읽는다.
 * 이긴 걸음은 0이다. 옆 주먹이 현자를 쓰러뜨리면 그 사이에 규칙이 체력을 가득 채운다
 */
export function nursed({ events, hero }: Run): () => number {
  const { push } = events
  let [from, sum, won] = [0, 0, false]
  events.push = (...list) => {
    for (const { type } of list) {
      if (type === 'fistSides') from = hero.hp
      else if (type === 'fistHeal') sum += hero.hp - from
      else if (type === 'victory') won = true
    }
    return push.apply(events, list)
  }
  return () => {
    const healed = won ? 0 : sum
    ;[sum, won] = [0, false]
    return healed
  }
}

/** 곁: 현자를 만날 때 이 안의 적을 센다 (sage-run.ts 와 같다) */
const NEAR = 240
/** 성소 안에서 맞고 밖으로 밀려난 걸음에도 체력이 찬다 */
const PUSHED = 20
/** 한 걸음씩 내준다. 터가 열린 뒤 쓰러지면 「다시 싸우기」를 누르고, 책을 다 끼고 규칙의 시간으로 20분이 지나면 그친다 */
export function* beats(n: Night, walk: Hand): Generator<Beat, void> {
  const { run } = n
  const { hero: h, map } = run
  const healed = nursed(run)
  for (let t = 0; t < LONG; t++) {
    if (n.over === 'beaten') n.restart('lair')
    const { prelude } = run
    const events = n.step(DT, walk(n))
    if (prelude && !run.prelude) t = 0
    const { stage, big } = n.growth!.now
    const { boss } = run
    yield {
      events,
      prelude: run.prelude,
      stage,
      big: big && { id: big.id, hp: big.hp },
      hero: { x: h.x, y: h.y, hp: h.hp, max: h.max, down: run.down > 0 },
      healed: healed(),
      lord: boss && { left: boss.hp / boss.max, max: boss.max },
      near: run.foes.filter((f) => f.hp > 0 && f !== boss && gap(f, h) < NEAR).length,
      slow: run.slow < 1,
      safe: map.shrines.some((s) => gap(s, h) < SAFE_R + PUSHED),
      over: n.over,
    }
  }
}

// ===== 셈 =====
/** 현자와의 한 싸움: 깨어난 때부터 이기거나 쓰러질 때까지 */
export interface Fight {
  won: boolean
  steps: number
  /** 현자의 남은 몫과 가득 찬 체력 */
  left: number
  max: number
  /** 잃은 체력과 니케가 채운 체력 (가득 찬 체력의 몇 배) */
  lost: number
  healed: number
}
/** 한 판에서 센 것. 때는 모두 걸음의 수이고 책을 다 낀 걸음이 0이다. 끝내 안 난 일은 null: 끝없이 긴 판으로 친다 */
export interface Count {
  /** 꽂은 조각과 쓰러뜨린 큰 몬스터 */
  sets: number
  downs: number
  /** 첫 조각과 여섯째 조각이 꽂힌 때 */
  first: number | null
  full: number | null
  /** 책이 차기 앞에 쓰러진 횟수 */
  falls: number
  /** 큰 몬스터가 처음 맞은 때부터, 처음 보인 때부터 쓰러질 때까지. 놓쳤거나 쓰러져서 다시 와도 이어 센다 */
  big: number | null
  seen: number | null
  /** 큰 몬스터를 놓친 횟수, 셋이 안 집혀 가라앉은 횟수 */
  gone: number
  sunk: number
  /** 현자가 깨어날 때까지 대목마다 잃은 체력과, 니케가 채운 체력 (가득 찬 체력의 몇 배) */
  lost: Partial<Record<Stage, number>>
  healed: number
  /** 그 가운데 둘째 니케가 꽂힌 걸음부터의 것. 니케가 둘이 안 됐으면 null */
  two: { lost: number; healed: number } | null
  /** 쓰러진 데 */
  fell: { stage: Stage; x: number; y: number }[]
  god: ShardGod | null
  /** 현자가 처음 깨어난 때, 그때의 체력(가득 찬 체력의 몫)과 곁의 수 */
  met: { at: number; hp: number; near: number } | null
  /** 터가 열린 뒤 현자를 처음 깨우기 앞에 쓰러진 횟수. 싸움으로 치지 않는다. 진 싸움 뒤에 다시 가다 쓰러진 것은 세지 않는다 */
  early: number
  fights: Fight[]
  /** 마지막 걸음의 대목 */
  stage: Stage
}

const hurtOf = (events: readonly RunEvent[]) => events.reduce((sum, e) => sum + (e.type === 'hurt' ? e.amt : 0), 0)
const has = ({ events }: Beat, ...types: RunEvent['type'][]) => events.some((e) => types.includes(e.type))
const SEATS = 6

export function counter() {
  const c: Count = { sets: 0, downs: 0, first: null, full: null, falls: 0, big: null, seen: null, gone: 0, sunk: 0, lost: {}, healed: 0, two: null, fell: [], god: null, met: null, early: 0, fights: [], stage: 'fight' }
  let t = -1
  let nikes = 0
  /** 큰 몬스터가 처음 맞은 때와 보인 때 */
  let [hit, came]: (number | null)[] = [null, null]
  let fight: (Fight & { from: number }) | null = null
  let won = false
  const end = (how: Partial<Fight>) => {
    const { from, ...f } = fight!
    c.fights.push({ ...f, steps: t - from, ...how })
    fight = null
  }
  return {
    c,
    add(b: Beat) {
      if (b.prelude || won) return
      t++
      const { hero, lord, stage } = b
      c.stage = stage
      if (b.big && b.big.hp < 1) hit ??= t
      const [lost, healed] = [hurtOf(b.events) / hero.max, b.healed / hero.max]
      if (has(b, 'boss')) {
        c.met ??= { at: t, hp: hero.hp / hero.max, near: b.near }
        // 달아나 잠든 현자를 다시 깨운 것은 같은 싸움이다
        fight ??= { from: t, won: false, steps: 0, left: 1, max: 0, lost: 0, healed: 0 }
      }
      if (fight) {
        fight.lost += lost
        fight.healed += healed
        if (lord) Object.assign(fight, lord)
      }
      for (const e of b.events) {
        if (e.type === 'shardSet') {
          if (++c.sets === 1) c.first = t
          if (c.sets === SEATS) c.full = t
          if (e.id === 'nike' && ++nikes === 2) c.two = { lost: 0, healed: 0 }
        } else if (e.type === 'shardSink') c.sunk += e.left.length > 2 ? 1 : 0
        else if (e.type === 'bookGod') c.god = e.god
        else if (e.type === 'bigCome') came ??= t
        else if (e.type === 'bigGone') c.gone++
        else if (e.type === 'bigDown') {
          c.downs++
          // 한 걸음에 다 맞고 쓰러졌으면 맞은 때가 안 적혀 있다
          c.big = t - (hit ?? t)
          c.seen = t - (came ?? t)
        } else if (e.type === 'victory') {
          end({ won: true, left: 0 })
          won = true
          return
        } else if (e.type === 'down') {
          c.fell.push({ stage, x: Math.round(hero.x), y: Math.round(hero.y) })
          if (c.full === null) c.falls++
          if (fight) end({})
          else if (stage === 'sage' && !c.met) c.early++
        }
      }
      // 현자가 깨어난 걸음부터는 싸움의 것이다
      if (c.met) return
      c.lost[stage] = (c.lost[stage] ?? 0) + lost
      c.healed += healed
      if (c.two) {
        c.two.lost += lost
        c.two.healed += healed
      }
    },
  }
}

/** 현자는 닿은 피해를 0.35초씩 모아 알린다: 물러나거나 쓰러진 뒤에도 그만큼은 남은 것이 온다 (걸음) */
const LATE = Math.round(0.35 / DT) + 1
/**
 * 체력의 셈이 안 맞는 걸음을 센다: 앞의 체력 - 맞은 것 + 니케가 채운 것 = 뒤의 체력. 앞의 체력은 앞 걸음의 끝에 적어 둔 값이라, 걸음 사이에 누가 채우면 걸린다.
 * 셈이 안 서는 걸음은 뺀다: 쓰러지고 일어나는 걸음과 누운 동안, 이긴 걸음, 현자 앞, 성소 안, 고르는 동안 체력이 1에 멎은 걸음. 남은 걸음이 seen, 그 가운데 맞은 걸음이 hurt 다
 */
export function ledger() {
  let last: Beat | null = null
  let since = LATE + 1
  const out = { bad: 0, seen: 0, hurt: 0 }
  return {
    out,
    add(b: Beat) {
      since = b.lord ? 0 : since + 1
      const was = last
      last = b
      if (!was || was.hero.down || b.hero.down || was.safe || b.safe || since <= LATE || has(b, 'down', 'revive', 'victory') || (was.slow && b.hero.hp === 1)) return
      const lost = hurtOf(b.events)
      out.seen++
      if (lost) out.hurt++
      if (Math.abs(was.hero.hp - lost + b.healed - b.hero.hp) > 1e-6) out.bad++
    },
  }
}

// ===== 한 판 =====
/** 봇은 솟은 것 가운데 아무거나, 나머지는 가장 가까운 것을 집는다. 서기는 화살표만 따라가다가 현자의 곁에서 멈춰 선다 */
export const WHO = ['봇', '화살표', '서기'] as const
export type Who = (typeof WHO)[number]
export function handOf(n: Night, who: Who, seed: number): Hand {
  const bot = who === '봇'
  const bear = MIMICS[bot ? '봇' : '곧게 걷기'](seed)
  const walk = hand(n, bot ? '봇' : '화살표', seed, bot ? 'any' : 'near')
  const beside = who === '서기' ? WALKS.서기() : walk
  return (n) => (n.run.prelude ? bear(n.run, n.found) : n.run.boss ? beside(n) : walk(n))
}

/** 진 싸움이 이만큼이면 그만둔다 */
const LOSSES = 6
/** 언제 멈추나 */
export const STOPS: Record<'현자' | '첫 싸움' | '끝', (c: Count, b: Beat) => boolean> = {
  현자: (c) => !!c.met,
  '첫 싸움': (c) => c.fights.length > 0,
  끝: (c, b) => b.over === 'thor' || (c.fights.length >= LOSSES && !c.fights.at(-1)!.won),
}

export interface Where {
  seed: number
  who: Who
  size: Size
  stop: keyof typeof STOPS
  /** 이 책을 든 채 터 앞에서 시작한다. 어림에만 쓴다: 체력이 가득하고 남은 떼가 없는 자리다 */
  book?: readonly ShardId[]
}
export interface Row extends Where, Count {
  /** 멈추는 때까지 갔나. 못 간 판은 20분이 지난 것이다 */
  done: boolean
}

/** 책을 든 채 터 앞에 선 판. 온 화면의 한 번은 끝의 떼에 이미 쓴 것으로 친다. load 가 restart 보다 먼저다: 거꾸로면 빈 책으로 덮인다 */
export function atLair(seed: number, size: Size, book: readonly ShardId[]) {
  const n = begin(seed, size)
  n.growth!.load({ book, gods: [], stage: 'sage', up: null, share: 1, whole: false })
  n.restart('lair')
  return n
}

/** 한 판을 돌아 한 줄로. each 는 걸음마다 부른다 */
export function whole({ seed, who, size, stop, book }: Where, each?: (b: Beat, n: Night) => void): Row {
  const n = book ? atLair(seed, size, book) : begin(seed, size, { bear: true })
  const { c, add } = counter()
  let done = false
  for (const b of beats(n, handOf(n, who, seed))) {
    add(b)
    each?.(b, n)
    done = STOPS[stop](c, b)
    if (done) break
  }
  return { seed, who, size, stop, ...(book ? { book } : {}), done, ...c }
}

/** 값을 하나도 내지 않고 도구가 옳은지 묻는다: 멈추는 때까지 갔나, 조각 여섯과 큰 몬스터 하나인가, 두 번 돌아 같은가, 체력의 셈이 맞나(한 번도 안 맞은 판에서는 모른다) */
export function check(where: Where) {
  const once = () => {
    let print = 0x811c9dc5
    const { out, add } = ledger()
    const row = whole(where, (b, { run }) => {
      add(b)
      for (const f of [run.hero, ...run.foes]) for (const v of [f.x, f.y, f.hp]) print = Math.imul(print ^ Math.round(v * 1000), 0x01000193) >>> 0
    })
    return { row, out, tell: JSON.stringify([row, print]) }
  }
  const [{ row, out, tell }, again] = [once(), once()]
  return { ended: row.done, six: row.sets === SEATS && row.downs === 1, same: tell === again.tell, hp: out.hurt > 0 && out.bad === 0 }
}

// ===== 넘었나 =====
/** 두 크기가 저마다 이만큼 돈다 */
export const RUNS = 24
export const SECOND = Math.round(1 / DT)
/** 줄 세운 가운데의 둘의 평균. 끝내 안 난 것은 끝없이 길다 */
export function middle(list: readonly (number | null)[]) {
  const s = list.map((v) => v ?? Infinity).sort((a, b) => a - b)
  return s.length ? (s[(s.length - 1) >> 1]! + s[s.length >> 1]!) / 2 : NaN
}
const beat = (r: Row) => !!r.fights.at(-1)?.won
/** 첫 싸움에 이긴 판만 센다 */
const opening = ({ fights: [f] }: Row) => (f?.won ? f.steps : undefined)
const lostFirst = ({ fights: [f] }: Row) => f?.won === false

/** 초는 판마다의 걸음 수의 가운데 값이고(undefined 인 판은 뺀다), 판은 그런 판의 수다. 두 끝도 넘은 것이다 */
type Bar = { what: string; who: Who; from?: number; to?: number } & ({ unit: '초'; of: (r: Row) => number | null | undefined } | { unit: '판'; of: (r: Row) => boolean })
/** #391의 두 표. 못 넘어도 여기를 고치지 않는다 */
export const BARS = {
  자8: [
    { what: '첫 조각', who: '봇', unit: '초', of: (r) => r.first, to: 15 },
    { what: '책이 차기까지', who: '봇', unit: '초', of: (r) => r.full, from: 120, to: 210 },
    { what: '책이 차기까지', who: '화살표', unit: '초', of: (r) => r.full, to: 300 },
    { what: '책이 차기 앞에 쓰러진 판', who: '봇', unit: '판', of: (r) => r.falls > 0, to: 0 },
    { what: '책이 차기 앞에 쓰러진 판', who: '화살표', unit: '판', of: (r) => r.falls > 0, to: 3 },
    { what: '20분 안에 책이 안 찬 판', who: '봇', unit: '판', of: (r) => r.full === null, to: 0 },
    { what: '20분 안에 책이 안 찬 판', who: '화살표', unit: '판', of: (r) => r.full === null, to: 0 },
    { what: '큰 몬스터가 처음 맞고 쓰러질 때까지', who: '봇', unit: '초', of: (r) => r.big, from: 8, to: 15 },
  ],
  현자: [
    { what: '이긴 첫 싸움의 시간', who: '봇', unit: '초', of: opening, from: 35, to: 70 },
    { what: '이긴 첫 싸움의 시간', who: '화살표', unit: '초', of: opening, from: 45, to: 90 },
    { what: '첫 싸움에 쓰러진 판', who: '화살표', unit: '판', of: lostFirst, to: 8 },
    { what: '첫 싸움에 쓰러진 판', who: '서기', unit: '판', of: lostFirst, from: 12 },
    { what: '여섯 번 안에 이긴 판', who: '화살표', unit: '판', of: (r) => beat(r) && r.fights.length <= LOSSES, from: RUNS },
    { what: '이겨 끝 화면까지 간 판', who: '봇', unit: '판', of: (r) => beat(r) && r.done, from: RUNS },
  ],
} satisfies Record<string, Bar[]>
export type Table = keyof typeof BARS

interface Mark extends Pick<Bar, 'what' | 'who' | 'unit'> {
  size: Size
  value: number
  /** 초로 재는 것의 가장 늦은 판 */
  late?: number
  bar: string
  ok: boolean
}
/** 한 칸의 줄. 씨앗이 다르고 24판이라야 한다: 모자란 채로 값을 내면 판을 보고 더 돌지 정하게 된다 */
function cell(rows: readonly Row[], who: Who, size: Size): Row[] {
  const mine = rows.filter((r) => r.who === who && r.size === size)
  const seeds = new Set(mine.map((r) => r.seed)).size
  if (mine.length !== RUNS || seeds !== RUNS) throw new Error(`${who} · ${size}: 서로 다른 씨앗 ${RUNS}판이라야 한다. 줄 ${mine.length}, 씨앗 ${seeds}`)
  return mine.sort((a, b) => a.seed - b.seed)
}
export function judge(table: Table, rows: readonly Row[]): Mark[] {
  return BARS[table].flatMap((b: Bar) =>
    (Object.keys(SIZES) as Size[]).map((size) => {
      const { what, who, unit, from, to } = b
      const mine = cell(rows, who, size)
      const steps = b.unit === '초' ? mine.map(b.of).filter((v) => v !== undefined) : []
      const value = b.unit === '초' ? middle(steps) / SECOND : mine.filter(b.of).length
      return {
        what, who, unit, size, value,
        ...(steps.length ? { late: Math.max(...steps.map((v) => v ?? Infinity)) / SECOND } : {}),
        bar: from === undefined ? `${to}${unit}까지` : to === undefined ? `${from}${unit}부터` : `${from}에서 ${to}${unit}`,
        ok: value >= (from ?? -Infinity) && value <= (to ?? Infinity),
      }
    }),
  )
}

/** 이 판의 수보다 적으면 적기만 하고, 이 몫을 넘으면 니케가 1초에 한 번만 채우게 줄인다 (#391) */
export const NURSE = { runs: 6, most: 0.9 }
/** 니케가 너무 채우나: 니케가 둘이 된 화살표의 판에서, 둘이 된 걸음부터 현자가 깨어날 때까지 채운 체력의 합 ÷ 잃은 체력의 합 */
export function nursing(rows: readonly Row[]) {
  const two = rows.flatMap((r) => (r.who === '화살표' && r.two ? [r.two] : []))
  const share = two.reduce((s, r) => s + r.healed, 0) / two.reduce((s, r) => s + r.lost, 0)
  return { runs: two.length, share, over: two.length < NURSE.runs ? null : share > NURSE.most }
}
