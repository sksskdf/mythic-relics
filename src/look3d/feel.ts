import type { Audio, Cue } from '../audio/audio'
import { FIST_RULE } from '../data/fist'
import type { ChainId } from '../game/fist-cue'
import type { Foe, HitSrc, Run, RunEvent } from '../game/run'
import type { ShardGod } from '../game/shards'
import { HERO_NEAR } from './draw'
import { Dirt, EARTH } from './intro/dirt'
import { METER, type Land } from './land'
import { DEEP, FLAT, GOLD, laid, MOON, PALE, SHAPE, SWEEP, type Hue, type Lights, type Mark, type Spot } from './marks'
import { Numbers } from './numbers'
import { GOD_LIGHT, godNow } from './shard-light'

export { SWEEP }

/** 손맛: 맞은 티, 베기의 빛, 멈춤, 울림, 소리, 구슬과 레벨 오름. 시간은 모두 규칙의 시간으로 흐른다 */

const SWING = 0.2
/**
 * 규칙은 휘두르는 순간에 이미 맞았다고 친다. 그림에서는 팔이 벤 쪽을 지나는 이때(초)에 맞는다: 번쩍임도 소리도 숫자도 멈춤도 여기서 난다.
 * 몸짓(moves.ts)이 달라지면 이 값을 거기에 맞춘다
 */
export const REACHED = 0.08
/** 날이 나오는 때 (초): 팔이 부채꼴에 들어선 뒤다. 나온 지 두 장 만에 다 펼쳐져 적에게 닿는다 */
export const DRAWN = REACHED - 0.035
/** 다 얇아진 날이 점이 되는 때. 여기서 거둔다 */
export const SWUNG = DRAWN + SWING * 0.95
/** 팔마다 날을 기울이는 각: 번갈아 엇갈려 하나하나 갈려 보인다 */
export const TILT = 0.34
/** 가슴 높이 (미터) */
const CHEST = 0.86
/** 베기가 닿아 세상이 멈추는 시간 (초): 닿음 · 치명타 · 쓰러뜨림. 60장 화면의 두 장 · 세 장 · 네 장에 조금 못 미치게 두면 30장 · 120장 화면에서도 고르게 멈춘다 */
const STOP = { hit: 0.03, crit: 0.047, kill: 0.064 }
/** 멈춤의 밑천: 1초에 이만큼씩 차고 이만큼까지만 쌓인다. 잇달아 때려도 여덟에 하나 넘게는 멈추지 않아 걸음이 끊겨 보이지 않는다 */
export const PURSE = { fill: 0.14, most: 0.066 }
/** 때린 쪽으로 화면이 튕기는 거리 (미터) */
const PUNCH = { hit: 0.02, crit: 0.045, kill: 0.06 }
/** 맞은 자리의 터짐: 크기(미터)와 한꺼번에 뜨는 수 */
const BURST = { hit: 0.46, crit: 0.72, kill: 0.92, relic: 0.3, life: 0.15, most: 14 }
/** 여기에 맞은 것은 하얘지기만 한다: 유물의 별은 늘 금빛이라, 고리나 호에 띄우면 벼락에 맞은 것으로 보인다 */
const PLAINLY: readonly HitSrc[] = ['fistRing', 'fistArc', 'fistGod']
/** 주먹에서 이어 터지는 유물마다의 소리와 빠르기 */
const FIST: Readonly<Record<ChainId, readonly [Cue, number]>> = { mjolnir: ['thunder', 1.25], aegis: ['shock', 1], hermes: ['wave', 1.5] }
/** 신이 된 책의 주먹에서 나가는 날: 꼴은 여느 날 그대로고 빛깔만 그 신의 것이다. 토르의 금빛은 확정한 14번의 것이라 (story/film.ts 의 glow) 벼락보다 조금 옅다 */
const BLADES: Readonly<Record<ShardGod, Hue>> = { ...GOD_LIGHT, thor: [1.9, 1.32, 0.42] }
/** 신의 힘이 터지는 소리. 5초마다의 것은 천둥(thunder)처럼, 온 화면의 한 번은 토르가 될 때(fuse)처럼 낮고 무겁다 */
const GOD: Readonly<Record<ShardGod, Cue>> = { thor: 'godThunder', athena: 'godShock', hermes: 'godWind' }
/** 니케의 옆 주먹이 함께 나간 주먹의 소리는 이만큼 높다. 하나를 더 내면 안 들린다: 0.07초 안의 같은 소리는 버려진다 (audio.ts) */
const FLANKED = 1.3
/** 다친 뒤 잃은 체력이 주인공의 머리 위에 떠 있는 시간 (초). hud.css 의 num 이 다 흐려지기 조금 전까지다 */
const SORE = 0.6
/** 덩치와 정예가 땅을 치는 세기. 곰은 1.25다 (intro/beast.ts) */
const SLAM = 0.3
/** 현자의 예고가 터지는 크기 (규칙의 반지름): 이보다 작으면 뿌리 덫의 둘레에 솟는 뿌리(18), 그다음은 덫의 한가운데와 바위(22), 이보다 크면 손과 몸이 땅을 치는 것(34 · 70)이다 */
const BLAST = { root: 20, rock: 30 }
/** 떠 있는 조각의 수 */
const SPARKS = 240
/** 움직임을 줄여 달라는 기기에서는 화면을 울리지 않는다 */
const CALM = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
const STRAW: Hue = [0.75, 0.55, 0.3]
/** 주인공이 다쳤을 때에만 쓰는 빛깔 */
const HURT: Hue = [2.1, 0.36, 0.26]
/** 맞아서 튀는 짚은 달빛을 받아 더 밝다 */
const CHAFF: Hue = [1.25, 0.95, 0.5]
/** 떨 수 있는 기기를 떨게 한다 (떨고 쉬는 시간을 번갈아, 밀리초) */
const buzz = (...beat: number[]) => typeof navigator !== 'undefined' && navigator.vibrate?.(beat)
/** 책을 진 몸의 한가운데가 발에서 등 쪽으로 물러난 거리 (미터) */
const BOOK = 0.14

/** 이번에 휘두르는 팔 (1 왼팔, -1 오른팔): 0.6초 넘게 쉬었으면 오른팔부터, 아니면 번갈아. moves.ts 와 같은 차례로 센다 */
export class Arm {
  now = 1
  private rest = 9
  step(dt: number) {
    this.rest += dt
  }
  swing() {
    this.now = this.rest > 0.6 ? -1 : -this.now
    this.rest = 0
  }
}
/** 휘두른 날 하나: 벤 쪽과 닿는 거리(규칙의 것), 기울인 각, 각이 줄어드는 쪽으로 도나 */
export interface Swung {
  a: number
  r: number
  tilt: number
  back: boolean
}
/** 휘두른 지 t 초 된 날 (DRAWN 부터 SWUNG 까지). at 은 걷는 몸의 발치다. 니케의 옆 주먹도 이것으로 그린다 (fist-light.ts) */
export function blade(at: Spot, { a, r, tilt, back }: Swung, t: number, shape: number, hue: Hue, pad = 0.16): Mark {
  const far = r * METER + 0.3
  return { x: at.x, y: at.y + CHEST, z: at.z, turn: tilt, w: far + pad, h: (far + pad) * FLAT, shape: [shape, far, laid(a, tilt), (t - DRAWN) / SWING + (back ? 2 : 0)], hue, near: HERO_NEAR - 0.6 }
}

/** 그려진 주인공이 선 자리와 보는 쪽 (미터). 몸은 규칙의 자리를 조금 늦게 따라가므로, 몸에 붙는 그늘과 빛살은 여기에 맞춘다 */
export interface Stand {
  x: number
  y: number
  z: number
  yaw: number
}

interface Spark {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  /** 떨어지는 빠르기 */
  fall: number
  t: number
  life: number
  size: number
  hue: Hue
  long: boolean
}

/** 막 맞은 적은 이보다 오래 더 번쩍인다 (초). 규칙은 맞을 때마다 0.14로 되돌린다 */
const FRESH = 0.115
/**
 * 사건들의 i 째에 맞은 적의 id. 사건에는 누가 맞았는지가 없다: 쓰러졌으면 바로 뒤의 사건이 알려 준다.
 * 아니면 맞은 자리에 가장 가까운 것이다: 막 번쩍인 적이거나, 같은 걸음에 더 맞고 쓰러진 적이다
 */
export function whose(events: readonly RunEvent[], i: number, foes: readonly Foe[]) {
  const [e, next] = [events[i] as Extract<RunEvent, { type: 'hit' }>, events[i + 1]]
  if (next?.type === 'kill') return next.id
  let [id, best]: [number | undefined, number] = [undefined, Infinity]
  const near = (o: number, x: number, y: number) => {
    const d = Math.abs(x - e.x) + Math.abs(y - e.y)
    if (d < best) [id, best] = [o, d]
  }
  for (const f of foes) if (f.hp > 0 && f.flash > FRESH) near(f.id, f.x, f.y - f.r)
  for (const k of events.slice(i + 2)) if (k.type === 'kill') near(k.id, k.x, k.y - 5)
  return id
}

/** 맞은 적 하나: 맞은 자리와 밀려나는 쪽 (미터) */
interface Blow extends Spot {
  id: number | undefined
  /** 주인공에게서 멀어지는 쪽 (땅에서 길이 1) */
  dx: number
  dz: number
  amt: number
  big: boolean
  crit: boolean
  dead: boolean
}

/** 이번 걸음에 쓰러진 것과, 날이 닿을 때까지 미뤘으면 그것을 넣어 둔 데 */
interface Fallen {
  e: Extract<RunEvent, { type: 'kill' }>
  late: RunEvent[] | undefined
}

export class Feel {
  /** 세상을 멈춰 둘 남은 시간 (초) */
  hold = 0
  private purse = PURSE.most
  /** due 와 late 는 날이 닿을 때까지 미뤄 둔 것: 맞은 적들과, 규칙이 이미 알린 사건들 */
  private swings: { x: number; y: number; a: number; r: number; arm: number; t: number; due: Blow[] | null; late: RunEvent[] }[] = []
  /** 이번 걸음에 보일 사건들: 베기에 맞은 것은 규칙이 알린 때가 아니라 날이 닿은 때에 든다. 다른 빛(relics.ts)도 날보다 먼저 터지지 않게 이것을 받는다 */
  shown: RunEvent[] = []
  private readonly arm = new Arm()
  private bursts: (Spot & { turn: number; size: number; hue: Hue; seed: number; cut: boolean; t: number })[] = []
  private punch = { x: 0, z: 0, t: 9 }
  readonly numbers = new Numbers()
  private sparks: Spark[] = []
  private rings: { x: number; y: number; t: number; life: number; r: number }[] = []
  /** 덩치와 정예가 땅을 치고, 날아간 몸이 떨어지며 이는 흙먼지 */
  private readonly dirt: Dirt
  /** 옆으로 멎었으나 아직 땅에 안 닿은 몸과, 떨어질 자리 */
  private readonly drops = new Map<number, { x: number; y: number }>()
  /** 마지막으로 본 큰 몬스터의 번호: 쓰러뜨린 한 방은 그놈이 run.foes 에서 빠진 뒤에 온다 */
  private bulky = -1
  /** 마지막으로 맞은 것. x · y 는 때린 것이 있던 쪽 (길이 1) */
  private blow = { t: 9, big: false, x: 0, y: 0 }
  private quake = 0
  private t = 0
  /** 잇달아 나는 소리마다, 몇 칸 올랐나와 마지막으로 난 때 */
  private readonly climbs = { gem: { step: 0, at: -9 }, relic: { step: 0, at: -9 } }
  /** 이번 걸음에 이미 낸 유물의 소리와, 니케의 옆 주먹이 함께 나갔나 */
  private readonly rung = new Set<ChainId>()
  private flanked = false

  constructor(
    private readonly land: Land,
    private readonly audio: Audio,
  ) {
    this.dirt = new Dirt(land)
  }

  /** 그놈이 지금 떠 있는 높이 (미터): 별과 숫자가 나는 몸에 붙고, 떨어진 장에 흙먼지가 인다. 몸을 그리는 쪽(foes.ts 의 high)을 끼운다 */
  get high() {
    return this.numbers.high
  }
  set high(of: (id: number) => number) {
    this.numbers.high = of
  }

  /** 규칙이 dt 초 나아가며 낸 사건을 받는다 */
  update(run: Run, events: readonly RunEvent[], dt: number) {
    this.t += dt
    this.blow.t += dt
    this.quake = Math.max(0, this.quake - dt * 3.2)
    this.arm.step(dt)
    this.punch.t += dt
    this.purse = Math.min(PURSE.most, this.purse + PURSE.fill * dt)
    for (const s of this.swings) s.t += dt
    this.swings = this.swings.filter((s) => s.t < SWUNG)
    for (const b of this.bursts) b.t += dt
    this.bursts = this.bursts.filter((b) => b.t < BURST.life)
    for (const r of this.rings) r.t += dt
    this.rings = this.rings.filter((r) => r.t < r.life)
    for (const s of this.sparks) {
      s.t += dt
      s.vy -= s.fall * dt
      s.x += s.vx * dt
      s.y = Math.max(0.05, s.y + s.vy * dt)
      s.z += s.vz * dt
    }
    this.sparks = this.sparks.filter((s) => s.t < s.life)
    this.dirt.step(dt)
    this.shown = []
    this.rung.clear()
    this.flanked = events.some((e) => e.type === 'fistSides' && !e.ghost)
    this.bulky = run.foes.find((f) => f.core)?.id ?? this.bulky
    let late: RunEvent[] | undefined
    /** 이번 걸음에 쓰러진 것들과, 미뤘으면 그것을 넣어 둔 데 */
    const fallen: Fallen[] = []
    events.forEach((e, i) => {
      // 맞고 쓰러졌으면 쓰러진 사건이 바로 뒤에 온다: 함께 미룬다
      if (e.type === 'hit') late = this.struck(run, e, events[i + 1]?.type === 'kill', whose(events, i, run.foes))
      // 정예가 흘린 유물의 빛과 소리도 정예가 쓰러져 보인 다음이다
      else if (e.type === 'relicFound') late = this.swings.at(-1)?.due ? this.swings.at(-1)!.late : undefined
      else if (e.type === 'kill') fallen.push({ e, late })
      else late = this.along(e, fallen)
      ;(late ?? this.shown).push(e)
      // 휘두른 팔은 뒤에 오는 맞음을 받을 준비가 되어 있어야 한다
      if (!late) this.take(run, e)
    })
    if (this.shown.filter((e) => e.type === 'kill').length >= 3) this.stop(0.035)
    for (const s of this.swings) if (s.due && s.t >= REACHED) {
      for (const e of s.late) this.take(run, e)
      this.shown.push(...s.late)
      this.reach(run, s.due)
      s.due = null
    }
    for (const [id, { x, y }] of this.drops) {
      if (this.high(id) > 0) continue
      this.drops.delete(id)
      const at = this.land.at(x, y)
      this.dirt.puff(at.x, at.z, 9, EARTH, 2, 0.26)
    }
    this.numbers.update(run, this.land, this.stand(run), dt, this.blow.t < SORE)
  }

  /**
   * 성장의 사건이 함께 나올 때까지 미뤄 둘 데 (#386). 규칙은 그 걸음의 사건이 다 나온 뒤에 이것들을 붙인다: 바로 앞의 사건이 아니라 짝인 kill 을 찾는다.
   * 유물에 쓰러진 것은 그 자리에서 쓰러져 보이니 이것도 안 미룬다
   */
  private along(e: RunEvent, fallen: Fallen[]) {
    /** 짝은 한 번만 쓴다: 같은 자리에서 둘이 쓰러지기도 한다 */
    const pair = (of: (k: Fallen['e']) => boolean) => {
      const i = fallen.findIndex((k) => of(k.e))
      return i < 0 ? undefined : fallen.splice(i, 1)[0]!.late
    }
    /** 아직 안 나온 것이 있으면 그 가운데 가장 늦게 나올 데 */
    const after = (type: RunEvent['type']) => this.swings.filter((s) => s.due && s.late.some((o) => o.type === type)).at(-1)?.late
    if (e.type === 'rimGain') return pair((k) => k.x === e.x && k.y === e.y)
    if (e.type === 'bigDown') return pair((k) => k.id === e.id)
    if (e.type === 'rimFull') return after('rimGain')
    if (e.type === 'shardRise' && e.spots.length === 1) return after('bigDown')
    return undefined
  }

  /** 밑천이 있는 만큼만 멈춘다. 큰 것(must)은 밑천이 모자라도 멈추고, 그만큼 다음의 작은 것이 쉰다 */
  private stop(s: number, must = false) {
    const now = must ? s : Math.min(s, this.purse)
    if (now < 0.015) return
    this.purse -= now
    this.hold = Math.max(this.hold, now)
  }

  /** 맞은 적 하나. 베기에 맞은 것은 날이 닿을 때까지 미뤄 두고(미뤄 둔 사건들을 돌려준다), 유물에 맞은 것은 바로 터진다 */
  private struck(run: Run, e: Extract<RunEvent, { type: 'hit' }>, dead: boolean, id: number | undefined) {
    // 사건은 몸의 가운데로 치는 자리(발에서 6쯤 위)를 알려 준다
    const at = this.land.at(e.x, e.y + 6)
    const hero = this.land.at(run.hero.x, run.hero.y)
    const far = Math.hypot(at.x - hero.x, at.z - hero.z) || 1
    const blow: Blow = { id, ...at, y: this.land.height(at.x, at.z), dx: (at.x - hero.x) / far, dz: (at.z - hero.z) / far, amt: e.amt, big: e.big, crit: e.crit, dead }
    const swing = this.swings.at(-1)
    if (e.src === 'slash' && swing?.due) {
      swing.due.push(blow)
      return swing.late
    }
    if (!PLAINLY.includes(e.src)) {
      this.burst(blow, dead ? BURST.hit : BURST.relic, GOLD, false)
      this.count(blow, false)
    }
    if (dead) this.chaff(blow, 5)
    return undefined
  }
  private stand(run: Run) {
    const at = this.land.at(run.hero.x, run.hero.y)
    return { ...at, y: this.land.height(at.x, at.z) }
  }
  private count(b: Blow, cut: boolean) {
    this.numbers.hit(b.id, b, (b.big ? 1.8 : 1.25) * (b.id === this.bulky ? FIST_RULE.bulk : 1), b.amt, b.crit, cut)
  }
  /** 날이 닿았다: 터지고, 짚이 튀고, 숫자가 뜨고, 세상이 잠깐 멈추고, 화면이 때린 쪽으로 튕긴다 */
  private reach(run: Run, blows: readonly Blow[]) {
    if (!blows.length) return
    const god = godNow(run)
    const hue = god ? GOD_LIGHT[god] : MOON
    const rank = blows.some((b) => b.dead) ? 'kill' : blows.some((b) => b.crit) ? 'crit' : 'hit'
    for (const b of blows) {
      // 그새 걸어간 적은 지금 있는 자리에서 터진다
      const f = b.dead ? undefined : run.foes.find((f) => f.id === b.id)
      if (f) Object.assign(b, this.land.at(f.x, f.y))
      this.burst(b, BURST[b.dead ? 'kill' : b.crit ? 'crit' : 'hit'], hue, true)
      this.chaff(b, b.dead ? 9 : 5)
    }
    // 큰 것부터 자리를 받는다
    for (const b of [...blows].sort((p, q) => q.amt - p.amt)) this.count(b, true)
    this.stop(STOP[rank])
    const [x, z] = [blows.reduce((s, b) => s + b.dx, 0), blows.reduce((s, b) => s + b.dz, 0)]
    const k = PUNCH[rank] / (Math.hypot(x, z) || 1)
    this.punch = { x: x * k, z: z * k, t: 0 }
  }
  /** 맞은 몸이 떠 있는 높이 */
  private up({ id }: Blow) {
    return id === undefined ? 0 : this.high(id)
  }
  /** 적의 몸에서 주인공을 보는 쪽에 터진다. 자리가 모자라면 유물이 낸 것부터 비운다: 벤 적의 별이 유물의 별에 밀려 빠지면 누가 맞았는지 모른다 */
  private burst(b: Blow, size: number, hue: Hue, cut: boolean) {
    if (this.bursts.length >= BURST.most) {
      const old = cut ? this.bursts.findIndex((p) => !p.cut) : -1
      if (old < 0) return
      this.bursts.splice(old, 1)
    }
    const back = b.big ? 0.4 : 0.2
    this.bursts.push({ x: b.x - b.dx * back, y: b.y + (b.big ? 0.85 : 0.6) + this.up(b), z: b.z - b.dz * back, turn: Math.atan2(-b.dz * DEEP, b.dx), size, hue, seed: Math.floor(this.t * 61 + this.bursts.length * 7) % 50, cut, t: 0 })
  }
  /** 짚이 주인공의 반대쪽으로 튄다 */
  private chaff(b: Blow, n: number) {
    for (let i = 0; i < n && this.sparks.length < SPARKS; i++) {
      const [u, w] = [((i + 1) * 0.618 + this.t * 5) % 1, ((i + 1) * 0.377 + this.t * 3) % 1]
      const a = Math.atan2(b.dz, b.dx) + (u - 0.5) * 1.9
      const k = 2.2 + 3 * w
      this.sparks.push({ x: b.x, y: b.y + 0.5 + 0.3 * u + this.up(b), z: b.z, vx: Math.cos(a) * k, vy: 1.2 + 2.2 * u, vz: Math.sin(a) * k, fall: 9, t: 0, life: 0.34 + 0.2 * w, size: 0.1 + 0.07 * w, hue: CHAFF, long: true })
    }
  }

  private take(run: Run, e: RunEvent) {
    const { audio } = this
    switch (e.type) {
      case 'fistBurst':
        // 미리 나가는 주먹(ghost)은 소리가 없다. 니케가 되부른 유물은 같은 걸음에 또 터진다: 한 걸음에 한 번만 낸다
        if (e.ghost || this.rung.has(e.relic)) break
        this.rung.add(e.relic)
        audio.play(...FIST[e.relic])
        break
      case 'fistGod':
        // 책이 신이 되는 순간의 소리는 화면의 책이 낸다 (shard-book.ts)
        audio.play('slam', e.whole ? 1 : 1.1)
        audio.play(GOD[e.god], e.whole ? 0.7 : 0.75)
        if (e.whole) {
          audio.play('unlock')
          audio.play('relic')
          buzz(40, 50, 90)
        }
        this.quake = Math.max(this.quake, e.whole ? 1.25 : 0.7)
        break
      case 'swing':
        this.arm.swing()
        this.swings.push({ x: e.x, y: e.y, a: e.a, r: e.r, arm: this.arm.now, t: 0, due: [], late: [] })
        audio.play('swing', this.flanked ? FLANKED : 1)
        break
      case 'fistFall':
        if (e.by === null) this.drops.set(e.id, e)
        break
      case 'hit':
        audio.play(e.crit ? 'crit' : 'hit')
        break
      case 'kill':
        audio.play(e.kind === 'elite' || e.kind === 'bear' || e.kind === 'boss' ? 'killBig' : 'kill')
        // 곰이 무너지는 순간 세상이 멎는다
        if (e.kind === 'bear') this.stop(0.12, true)
        if (e.kind !== 'elite') break
        this.stop(0.09, true)
        this.quake = Math.max(this.quake, 0.6)
        this.rings.push({ x: e.x, y: e.y, t: 0, life: 0.45, r: 2.2 })
        break
      case 'hurt': {
        audio.play('hurt')
        const [x, y] = [(e.from?.x ?? e.x) - e.x, (e.from?.y ?? e.y) - e.y]
        const d = Math.hypot(x, y)
        // 어디서 왔는지 모르면 아래쪽이다
        this.blow = { t: 0, big: e.big, x: d && x / d, y: d ? y / d : 1 }
        this.quake = Math.max(this.quake, e.big ? 1 : 0.45)
        if (e.big) this.stop(0.06, true)
        break
      }
      case 'blow': {
        // 덩치와 정예는 땅을 친다: 곰의 내리치기를 작게 줄인 것이다. 작은 것이 들이받는 소리는 맞았을 때만 난다 (hurt)
        if (!e.big) break
        audio.play('slam', 1.35)
        const at = this.land.at(e.x, e.y)
        this.dirt.thump(at.x, at.z, SLAM)
        this.quake = Math.max(this.quake, 0.5)
        break
      }
      case 'dash':
        audio.play('throw', 0.8)
        break
      case 'spit':
        audio.play('fire')
        break
      case 'gem':
        this.climb('gem')
        break
      case 'relic':
        // 첫 무리를 이겨 책에 하나씩 새겨지는 것(start.ts 의 carve)만 여기서 낸다. 창에서 고른 것은 누를 때 이미 났다 (pick.ts)
        if (run.first) this.climb('relic')
        break
      case 'relicFound':
        audio.play('chest')
        audio.play('levelUp')
        buzz(30, 60, 80)
        this.scatter(e.x, e.y, 14, GOLD, 0.5, false)
        break
      case 'fuse':
        // 하늘이 갈라지는 소리 위로 힘이 열린다
        audio.play('slam')
        audio.play('thunder', 0.7)
        audio.play('unlock')
        audio.play('relic')
        buzz(40, 50, 90)
        this.quake = 1.25
        this.scatter(e.x, e.y, 20, GOLD, 0.6, true)
        break
      case 'unlock':
        audio.play('unlock')
        break
      case 'awake':
        audio.play('levelUp')
        this.scatter(e.x, e.y, 14, GOLD, 0.5, false)
        break
      case 'bearer':
        if (e.state !== 'come') break
        audio.play('boss')
        buzz(60, 50, 60)
        break
      case 'boss':
        // 현자가 땅을 뚫고 나온다
        audio.play('boss')
        audio.play('slam', 0.7)
        buzz(60, 50, 90)
        this.quake = 1.2
        break
      case 'bossSkill':
        // 기를 모은다: 낮게 이는 바람에 마른 가지 스치는 소리를 얹는다. 바람만으로는 싸움 곡에 묻힌다. 소리를 끄고 하는 사람은 발밑이 떨리는 것으로 안다
        audio.play('wave', 0.6)
        audio.play('fire', 0.5)
        this.quake = Math.max(this.quake, 0.5)
        break
      case 'bossStrike':
        // 손이 땅을 친다. 첫 예고가 터지는 것과 같은 때라 소리가 다르다: 같으면 하나가 빠진다 (audio.ts 의 gap)
        audio.play('killBig', 0.6)
        buzz(35)
        break
      case 'slam': {
        // 곰의 것은 제 소리가 있다 (intro/sound.ts)
        if (run.prelude) break
        const root = e.r < BLAST.root
        if (root) {
          // 뿌리는 0.2초마다 넷씩 솟는다: 간격이 짧은 소리라야 차례마다 난다
          audio.play('kill', 0.6)
          audio.play('fire', 0.65)
        } else audio.play('slam', e.r < BLAST.rock ? 1.2 : 0.85)
        this.quake = Math.max(this.quake, root ? 0.4 : 0.5 + e.r / 100)
        break
      }
      case 'enrage':
        // 깨어날 때와 같은 울음을 더 낮게
        audio.play('boss', 0.8)
        audio.play('slam', 0.6)
        this.quake = Math.max(this.quake, 0.9)
        break
      case 'victory':
        audio.play('win')
        buzz(80, 60, 140)
        this.quake = 1.3
        break
      case 'thorRelic':
        audio.play('slam')
        audio.play('thunder', 0.8)
        audio.play('unlock')
        buzz(40, 40, 70)
        this.quake = 1
        this.scatter(e.x, e.y, 16, GOLD, 0.6, true)
        break
      case 'thorCatch':
        // 받아 냈다: 막는 소리는 언제나, 벼락은 불렀을 때만. 아이기스의 충격파(shock)와 이름이 같으면 겹칠 때 하나가 빠진다
        audio.play('crit', 1.5)
        buzz(e.called ? 45 : 20)
        this.scatter(e.x, e.y, 8, GOLD, 0.4, false)
        break
      case 'thorLoop':
        audio.play('wave', 1.2)
        buzz(20)
        break
      case 'thorLine':
        audio.play('throw', 1.3)
        break
      case 'thorPull':
        audio.play('wave', 1.5)
        buzz(25)
        break
      case 'thorCall':
        // 걸음으로 부른 벼락은 저절로 치는 천둥보다 크다
        audio.play('slam', 0.9)
        audio.play('thunder', 0.62)
        buzz(45)
        this.quake = Math.max(this.quake, 1.1)
        break
      case 'thunder':
        // 둘레를 치는 천둥은 튀는 번개보다 낮고 무겁다
        audio.play('slam', 1.1)
        audio.play('thunder', 0.75)
        this.quake = Math.max(this.quake, 0.7)
        break
      case 'bolt':
        audio.play('thunder', 1.25)
        break
      case 'ring':
        audio.play('shock')
        break
      case 'levelUp':
        audio.play('levelUp')
        this.rings.push({ x: run.hero.x, y: run.hero.y, t: 0, life: 0.6, r: 1.9 })
        this.scatter(run.hero.x, run.hero.y, 12, PALE, 0.5, false)
        break
      case 'ambush':
        this.sprung(run.foes.filter((f) => f.aggro && Math.abs(Math.hypot(f.x - e.x, f.y - e.y) - run.spawnRadius * 0.6) < 6))
        break
      case 'trial':
        // 곁길 빈터와 비밀 신단의 적도 매복처럼 한꺼번에 솟는다
        if (e.state === 'wave') this.sprung(run.foes.filter((f) => f.trial && f.hp > 0))
        break
      case 'down':
        audio.play('lose')
        this.quake = 1
        break
      case 'revive':
        audio.play('unlock')
        // 앞 목숨에 미뤄 둔 것이 새 목숨에 나오지 않는다
        for (const s of this.swings) Object.assign(s, { due: null, late: [] })
        this.sparks = []
        this.bursts = []
        this.numbers.clear()
        this.dirt.dust = []
        this.dirt.rings = []
        this.drops.clear()
        this.rings = [{ x: e.x, y: e.y, t: 0, life: 0.9, r: 3 }]
        break
    }
  }

  /** 잇달아 나면 음이 한 칸씩 오른다 */
  private climb(cue: 'gem' | 'relic') {
    const c = this.climbs[cue]
    c.step = this.t - c.at < 0.6 ? Math.min(12, c.step + 1) : 0
    c.at = this.t
    this.audio.play(cue, Math.pow(2, c.step / 12))
  }

  /** 적이 한꺼번에 솟았다: 발치에서 검불이 튄다 */
  private sprung(foes: Run['foes']) {
    this.audio.play('boss')
    this.quake = Math.max(this.quake, 0.5)
    for (const f of foes) this.scatter(f.x, f.y, 5, STRAW, 0.2, true)
  }

  private scatter(x: number, y: number, n: number, hue: Hue, r: number, long: boolean) {
    const at = this.land.at(x, y)
    const ground = this.land.height(at.x, at.z)
    for (let i = 0; i < n && this.sparks.length < SPARKS; i++) {
      const a = (i / n) * Math.PI * 2 + this.t * 3
      const k = 0.7 + ((i * 0.618 + this.t) % 1) * 0.6
      this.sparks.push({ x: at.x + Math.cos(a) * r, y: ground + 0.15, z: at.z + Math.sin(a) * r, vx: Math.cos(a) * k * (long ? 1.4 : 0.3), vy: (long ? 2.6 : 2.2) * k, vz: Math.sin(a) * k * (long ? 1.4 : 0.3), fall: long ? 7 : 0.8, t: 0, life: (long ? 0.6 : 0.9) * k, size: long ? 0.13 : 0.12, hue, long })
    }
  }

  /** 주인공이 붉게 달아오르는 세기 (0~1). 작은 것 여럿에게 잇달아 맞아도 사이사이 붉은 옷이 보이게, 작은 것은 짧게 끝낸다 */
  flash(run: Run) {
    return run.down > 0 ? 0 : Math.max(0, 1 - this.blow.t / (this.blow.big ? 0.42 : 0.2)) ** 0.6
  }
  /** 화면이 울려 옮겨 가는 거리 (미터) */
  shake() {
    if (CALM) return { x: 0, z: 0 }
    const k = this.quake * this.quake * 0.13
    // 카메라가 거꾸로 밀리면 세상이 때린 쪽으로 튕긴다
    const p = Math.max(0, 1 - this.punch.t / 0.1) ** 2
    return { x: Math.sin(this.t * 91) * k - this.punch.x * p, z: Math.cos(this.t * 73) * k - this.punch.z * p }
  }

  draw(to: Lights, run: Run, near: (x: number, z: number) => boolean, body?: Stand) {
    const { land } = this
    // 짙은 그늘을 주인공 바로 뒤에 세워, 밝은 짚 더미 앞에서도 몸의 윤곽이 갈라진다. 등에 진 책까지 덮도록 책 쪽으로 조금 물러선다
    if (body && run.down <= 0) to.shade.add({ x: body.x - Math.sin(body.yaw) * BOOK, y: body.y + 1.05, z: body.z, w: 1, h: 1.4, shape: [SHAPE.shade, 0, 0, 0], hue: [0, 0, 0], alpha: 0.6, near: HERO_NEAR - 0.75 })
    // 토르가 되면 베기도 번개다. 싸우는 내내 가장 자주 보이는 빛이라 토르인지가 여기서 갈린다. 책이 신이 됐으면 여느 날에 빛깔만 그 신의 것이다
    const thor = run.hasClass('thor')
    const hue = thor ? GOLD : run.fist?.god ? BLADES[run.fist.god] : MOON
    for (const s of this.swings) {
      if (s.t < DRAWN) continue
      // 날은 걷는 몸을 따라간다
      const { x, z } = body ?? land.at(s.x, s.y)
      const how = { a: s.a, r: s.r, tilt: s.arm * TILT, back: s.arm < 0 }
      to.air.add(blade({ x, y: land.height(x, z), z }, how, s.t, thor ? SHAPE.slash : SHAPE.cut, hue, thor ? 0.45 : undefined))
    }
    for (const r of this.rings) {
      const at = land.at(r.x, r.y)
      const k = r.t / r.life
      const now = r.r * (1 - (1 - k) ** 3)
      to.ground.add({ x: at.x, y: land.height(at.x, at.z) + 0.07, z: at.z, w: now + 0.2, h: now + 0.2, shape: [SHAPE.ring, now, 0.16 * (1 - k), 0], hue: PALE, alpha: 1 - k * k, near: 0.5 })
    }
    this.dirt.draw(to)
    this.gems(to, run, near)
    for (const s of this.sparks) {
      const a = 1 - (s.t / s.life) ** 2
      if (s.long) to.air.add({ x: s.x, y: s.y, z: s.z, turn: Math.atan2(s.vy, s.vx), w: s.size, h: 0.03, shape: [SHAPE.streak, s.size * 2, 0.022, 0], hue: s.hue, alpha: a, near: 0.4 })
      else to.air.add({ x: s.x, y: s.y, z: s.z, w: s.size, h: s.size, shape: [SHAPE.orb, s.size, 0, 0], hue: s.hue, alpha: a, near: 0.6 })
    }
    for (const b of this.bursts) to.air.add({ x: b.x, y: b.y, z: b.z, turn: b.turn, w: b.size * 1.2, h: b.size * 1.2, shape: [SHAPE.burst, b.size, b.seed, 0.16 + 0.84 * (b.t / BURST.life)], hue: b.hue, near: HERO_NEAR - 0.55 })
    // 맞은 순간: 때린 쪽의 반 바퀴에서만 가시 같은 빛살이 뻗고, 때린 바로 그쪽이 가장 길다. 적의 떼에 묻히지 않게 앞에 그리되, 가늘고 짧아서 뒤의 적과 예고가 그대로 보인다
    const k = this.blow.t / 0.26
    if (body && k < 1 && run.down <= 0) {
      const n = this.blow.big ? 12 : 9
      const from = Math.atan2(-this.blow.y * 0.57, this.blow.x)
      const out = 0.34 * (1 - (1 - k) ** 2)
      for (let i = 0; i < n; i++) {
        const a = from + ((i + 0.5) / n) * Math.PI * 2
        const long = (this.blow.big ? 0.4 : 0.3) * (1 - k * 0.5) * 1.3 * Math.max(0, Math.cos(a - from)) ** 0.8 * (i % 2 ? 0.75 : 1)
        if (long < 0.08) continue
        // 화면에서는 키가 0.82배로 눌린다
        const [x, y] = [Math.cos(a) * (0.6 + out), Math.sin(a) * (1 + out)]
        const turn = Math.atan2(y * 0.82, x)
        to.air.add({ x: body.x - Math.sin(body.yaw) * BOOK + x + Math.cos(turn) * long, y: body.y + 1.05 + y + (Math.sin(turn) * long) / 0.82, z: body.z, turn, w: long, h: 0.13, shape: [SHAPE.streak, long, 0.09, 1], hue: HURT, alpha: 1 - k * 0.4, near: HERO_NEAR - 0.6 })
      }
    }
  }

  /** 경험 구슬은 달빛, 유물은 금빛 기둥 */
  private gems(to: Lights, run: Run, near: (x: number, z: number) => boolean) {
    for (const g of run.gems) {
      const at = this.land.at(g.x, g.y)
      if (!near(at.x, at.z)) continue
      const ground = this.land.height(at.x, at.z)
      const bob = Math.sin(this.t * 4 + g.x) * 0.04
      if (!g.relic) {
        const r = g.v >= 4 ? 0.17 : 0.12
        to.air.add({ x: at.x, y: ground + 0.2 + bob, z: at.z, w: r, h: r, shape: [SHAPE.orb, r, 0, 0], hue: PALE, near: 0.25 })
        continue
      }
      to.ground.add({ x: at.x, y: ground + 0.05, z: at.z, w: 1.3, h: 1.3, shape: [SHAPE.glow, 1.5, 1.3, 0], hue: GOLD, alpha: 0.6, near: 0.3 })
      to.air.add({ x: at.x, y: ground + 1.4, z: at.z, turn: Math.PI / 2, w: 1.4, h: 0.16, shape: [SHAPE.streak, 2.8, 0.1, 0], hue: GOLD, alpha: 0.5, near: 0.4 })
      to.air.add({ x: at.x, y: ground + 0.5 + bob, z: at.z, w: 0.32, h: 0.32, shape: [SHAPE.orb, 0.32, 0, 0], hue: GOLD, near: 0.8 })
    }
  }
}
