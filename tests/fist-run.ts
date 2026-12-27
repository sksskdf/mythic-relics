import { HORDES, PLAIN, type HordeTable } from '../src/data/horde'
import type { FoeKind } from '../src/data/world'
import { botMove } from '../src/dev/bot'
import { M } from '../src/game/bear'
import { Horde } from '../src/game/horde'
import { CELL, MAP_H, regionX0, REGION_W, routeIndex, type WorldMap } from '../src/game/map'
import { Run, worldMap, type Foe, type Rules, type RunEvent } from '../src/game/run'
import { LAIR_STOP } from '../src/look3d/guide'
import { METER, viewOf } from '../src/look3d/land'
import { Night, nightMeta, REGION } from '../src/look3d/start'
import { DT, follow, seeded, SIZES, type Size } from './sage-run'

/**
 * 주먹을 재는 자 셋과, 떼가 제대로 오는지 보는 판, 데모의 숲에서 빈손을 재는 판 (#344). 화면 없이 돈다.
 * 여러 판을 돌리는 것은 scripts/fist-rulers.mjs, 바탕이 맞는지 보는 것은 fist-rulers.test.ts 다. 게임에는 안 들어간다.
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
}
/** 재는 판의 규칙: 데모의 것에 #344의 칸을 켠다 */
export const RULES: Rules = { sure: true, blows: true, fists: { level: LEVEL }, sent: true }

/** 데모의 몸 (24레벨, 유물 없이) 으로 여섯째 지역의 성소 앞에 선 판 */
export function body(seed: number, size: Size = '컴퓨터', fist: Fist = {}, rules: Rules = RULES, map = worldMap()) {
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
function hold(run: Run, { power = 1, reach, crit }: Fist) {
  const stats = run.stats.bind(run)
  run.stats = () => {
    const s = stats()
    return { ...s, dmg: s.dmg * power, reach: reach ?? s.reach, crit: crit ?? s.crit }
  }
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
  봇: (): Walk => botMove,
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
/** 이만큼 지나도 안 끝나면 그만둔다 (초). 끝나지 않은 판은 null 이다 */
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
function ruler(seed: number, size: Size, fist: Fist, rules = RULES) {
  const run = body(seed, size, ruled(fist), rules, ground())
  run.first = true
  Object.assign(run.hero, SPOT)
  return run
}

/** 「떼」: 작은 놈 마흔을 둘레 50에서 100에 고르게 놓고, 서른둘이 쓰러질 때까지 */
export function crowd(seed: number, fist: Fist = {}, walk: WalkName = '봇', size: Size = '컴퓨터'): Count | null {
  const run = ruler(seed, size, fist)
  const go = WALKS[walk]()
  const turn = seeded(seed * 7919 + 1)() * Math.PI * 2
  for (let i = 0; i < 40; i++) {
    const r = Math.sqrt(50 ** 2 + ((i + 0.5) / 40) * (100 ** 2 - 50 ** 2))
    const a = turn + i * 2.399963
    run.addFoe(PLAIN[i % PLAIN.length]!, run.hero.x + Math.cos(a) * r, run.hero.y + Math.sin(a) * r, REGION, 0, 0).aggro = true
  }
  const count = { fists: 0, sec: 0, lost: 0 }
  let felled = 0
  while (count.sec < LONG) if ((felled += stride(run, go, count).filter((e) => e.type === 'kill').length) >= 32) return count
  return null
}

/** 「덩치」: 덩치 하나가 화면 밖에서 혼자 와서 쓰러질 때까지. 처음 맞힌 주먹부터 센다 */
export function brute(seed: number, fist: Fist = {}, walk: WalkName = '봇', size: Size = '컴퓨터'): Count | null {
  const run = ruler(seed, size, fist)
  const go = WALKS[walk]()
  const horde = new Horde(run, { most: 1, sides: 4, stages: { 0: { waves: [{ kinds: ['brute'], n: 1 }], need: 1 } } }, seeded(seed * 7919 + 1))
  let count = { fists: 0, sec: 0, lost: 0 }
  let began = false
  for (let t = 0; t < LONG; t += DT) {
    const events = stride(run, go, count, () => horde.step(DT, halfOf(size)))
    if (!began) {
      began = events.some((e) => e.type === 'hit')
      count = { fists: began ? 1 : 0, sec: 0, lost: 0 }
    }
    if (horde.full) return count
  }
  return null
}

/** 「한 판」: 표의 없음에서 넷까지를 차례로 치울 때까지. 단계마다 하나씩 적는다. 데모의 숲에서, 잎 떼와 성소는 없이 */
export function round(seed: number, table: HordeTable, fist: Fist = {}, walk: WalkName = '봇', size: Size = '컴퓨터'): Count[] | null {
  const run = body(seed, size, ruled(fist))
  run.first = true
  const go = WALKS[walk]()
  const horde = new Horde(run, table, seeded(seed * 7919 + 1))
  const out: Count[] = []
  for (let stage = 0; stage <= 4; stage++) {
    horde.to(stage)
    const count = { fists: 0, sec: 0, lost: 0 }
    while (!horde.full) {
      if (count.sec > LONG) return null
      stride(run, go, count, () => horde.step(DT, halfOf(size)))
    }
    out.push(count)
  }
  return out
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
export function hitsTo(kind: FoeKind, p: number, fist: Fist = {}, rules: Rules = RULES) {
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
