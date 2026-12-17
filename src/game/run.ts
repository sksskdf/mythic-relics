import { MAX_RELIC_LEVEL, MAX_RELICS, RELIC_IDS, RELICS, SETS, SYNERGIES, type RelicId, type SynergyDef, type SynergyKey } from '../data/relics'
import { FAITH_PER_KILL, FOES, GUARDIAN_FAITH, UPGRADES, bossHp, depthDef, depthDmg, depthFaith, depthHp, type FoeKind } from '../data/world'
import { buildMap, isWalk, regionName, regionOf, regionX0, REGION_W, type Lair, type Pack, type Ruin, type WorldMap } from './map'
import { baseStats, costOf, relicUnlocked, starMul, upgradeLevel, type Meta } from './meta'

/**
 * 하나로 이어진 세계를 걷는 한 사람. 화면이 바뀌지 않는다: 마을에서 나와 지역을 지나고,
 * 수호자를 이겨 문을 열고, 쓰러지면 마지막 성소에서 다시 일어난다 (유물과 레벨만 처음부터).
 * 그림·소리·DOM을 모른다: `step(dt)`로 흐르고, 보여 줄 일은 `events`에 쌓는다.
 */

export const HERO_R = 5
/** 이 거리 밖의 적은 멈춰 있다 (화면 밖에서 아무 일도 일어나지 않게) */
const ACTIVE = 460
/** 무리가 깨어나는 거리 */
const WAKE = 400
/** 성소 둘레 안전한 곳: 적이 들어오지 못하고 체력이 빨리 찬다 */
export const SAFE_R = 86
/** 제단 앞에 서면 제단을 연다 */
export const ALTAR_R = 26
/** 수호자가 기술을 내지른 뒤 내지르기 자세로 버티는 시간(초): 그림만 바뀌고 싸움 규칙에는 쓰이지 않는다 */
export const RECOIL = 0.45
/** 바로 쏘는 기술 앞에 기를 모으는 시간 (초) */
export const WINDUP = 0.55

let shared: WorldMap | null = null
/** 모두가 함께 쓰는 세계 지도 (같은 씨앗이라 늘 같다) */
export const worldMap = () => (shared ??= buildMap())

export interface Foe {
  id: number
  kind: FoeKind
  x: number
  y: number
  hp: number
  max: number
  speed: number
  r: number
  dmg: number
  xp: number
  bleed: number
  bleedT: number
  /** 메두사에게 굳은 남은 시간 */
  stone: number
  /** 맞은 뒤 하얗게 번쩍이는 시간 */
  flash: number
  kx: number
  ky: number
  /** 걷는 모습 위상 */
  phase: number
  /** 어느 지역의 적인가 (겉모습과 신앙) */
  region: number
  /** 어느 무리 (0이면 떠도는 적) */
  pack: number
  /** 주인공을 알아챘나 */
  aggro: boolean
  /** 돌아갈 자리 */
  hx: number
  hy: number
  /** 수호자의 내리찍기 대기 */
  slam: number
  /** 수호자의 고유 공격 대기, 체력 절반 아래에서 성난 상태 */
  skill: number
  /** 수호자가 몇 번째 기술을 쓸 차례인가 (기술을 돌려 쓴다) */
  turn: number
  enraged: boolean
  /** 돌진·쏘기 대기, 돌진 준비(>0이면 멈칫), 한 방향으로 움직일 때의 속도 */
  cd: number
  wind: number
  dashT: number
  vx: number
  vy: number
  /** 쓰러뜨리면 유물을 떨구는 정예 */
  relic?: boolean
  /** 숨은 유적의 시험에서 나온 적 */
  trial?: boolean
  /** 수호자 공격 자세(그림만): 기를 모으는 남은 시간·전체 시간, 무슨 기술, 어느 쪽을 보나, 내지른 뒤 움찔 */
  cast?: number
  castT?: number
  castKind?: string
  lx?: number
  ly?: number
  recoil?: number
  /** 기를 모은 뒤 쏘기까지 남은 시간 (바로 쏘는 기술) */
  defer?: number
}

/** 유물이 어디서 나왔나: 정예, 수호자, 숨은 유적의 시험 */
export type RelicFrom = 'elite' | 'guardian' | 'ruin'

/** 적이 쏜 것 */
export type BulletKind = 'ice' | 'rock' | 'soul' | 'ember' | 'star' | 'venom'

/** 수호자가 쏘는 탄의 생김새 (지역 번호 1~10) */
export const BOSS_SHOT: Record<number, BulletKind> = { 1: 'rock', 2: 'ice', 3: 'rock', 4: 'soul', 5: 'ember', 6: 'rock', 7: 'ice', 8: 'soul', 9: 'star', 10: 'venom' }

export interface Bullet {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  dmg: number
  /** 생김새: 얼음 조각, 돌, 넋, 불씨, 별, 독 (규칙은 모두 같다) */
  kind?: BulletKind
}

export interface Shot {
  kind: 'spear' | 'arrow' | 'wave' | 'soul'
  x: number
  y: number
  vx: number
  vy: number
  r: number
  dmg: number
  pierce: number
  life: number
  bleed: boolean
  hit: Set<number>
}

export interface Gem {
  x: number
  y: number
  v: number
  /** 유물 (보석 대신 빛기둥 속 유물 상자) */
  relic?: RelicFrom
  got?: boolean
}

/** 수호자의 내리찍기 예고: 시간이 다 되면 그 원 안에 있으면 맞는다 */
export interface Telegraph {
  x: number
  y: number
  r: number
  /** line이면 (x,y)에서 (x2,y2)까지 너비 r의 띠 */
  shape?: 'line'
  x2?: number
  y2?: number
  t: number
  total: number
  dmg: number
}

export type RunEvent =
  | { type: 'swing'; x: number; y: number; a: number; r: number }
  | { type: 'hit'; x: number; y: number; amt: number; crit: boolean; color: string; big: boolean; src: HitSrc; boss: boolean }
  | { type: 'kill'; x: number; y: number; kind: FoeKind; id: number; region: number }
  | { type: 'bolt'; pts: [number, number][] }
  | { type: 'ring'; x: number; y: number; r: number }
  | { type: 'throw'; kind: Shot['kind'] }
  /** 주인공이 맞았다: 얼마나, 어디서 (닿아서 받는 피해는 0.35초마다 모아서 한 번) */
  | { type: 'hurt'; amt: number; x: number; y: number; big: boolean }
  | { type: 'gem' }
  /** 유물을 주웠다: 잠깐 세계가 멈추고 빛기둥이 선 뒤 고르기 창이 열린다 */
  | { type: 'relicFound'; from: RelicFrom; x: number; y: number }
  /** 레벨이 올랐다: 고르기 없이 조금 강해진다 */
  | { type: 'levelUp'; level: number }
  /** 숨은 유적의 시험: 시작(물결 번호), 성공, 멀리 떠나 그만둠 */
  | { type: 'trial'; state: 'wave' | 'won' | 'left'; wave: number; x: number; y: number }
  | { type: 'relic'; id: RelicId; level: number }
  | { type: 'unlock'; title: string; name: string; desc: string; synergy: boolean }
  | { type: 'boss'; name: string; region: number; x: number; y: number }
  | { type: 'bossLeave' }
  | { type: 'victory'; x: number; y: number; foes: [number, number][] }
  | { type: 'slam'; x: number; y: number; r: number }
  | { type: 'beam'; x: number; y: number; x2: number; y2: number }
  | { type: 'enrage'; x: number; y: number; region: number }
  | { type: 'bossSkill'; x: number; y: number; kind: 'charge' | 'ice' | 'beam' | 'spin' | 'fire' }
  /** 수호자가 모은 기를 내지른 순간 (그림·소리용) */
  | { type: 'bossStrike'; x: number; y: number; region: number; kind: string; lx: number; ly: number }
  | { type: 'spit'; x: number; y: number }
  | { type: 'dash'; id: number }
  | { type: 'shrine'; region: number; first: boolean; x: number; y: number }
  | { type: 'region'; region: number; name: string }
  | { type: 'gate'; region: number; x: number; y: number }
  | { type: 'faith'; x: number; y: number; amt: number; big: boolean }
  | { type: 'ambush'; x: number; y: number }
  | { type: 'down'; t: number; kills: number; faith: number; level: number; region: number; gift: number }
  | { type: 'revive'; x: number; y: number }
  | { type: 'travel'; x: number; y: number }
  | { type: 'gaze'; x: number; y: number; a: number; r: number }
  | { type: 'moon'; x: number; y: number; r: number }
  | { type: 'gold'; x: number; y: number; r: number }
  /** 까마귀가 적을 쪼았다 (까마귀 자리에서 적까지) */
  | { type: 'peck'; x: number; y: number; x2: number; y2: number }
  /** 헤파이스토스의 망치가 내리쳤다 */
  | { type: 'anvil'; x: number; y: number; r: number }
  /** 로키의 허수아비: 섰다, 터졌다 */
  | { type: 'decoy'; x: number; y: number }
  | { type: 'trick'; x: number; y: number; r: number }

/** 무엇에 맞았나 (맞은 자리 연출을 고르는 데 쓴다) */
export type HitSrc = 'slash' | 'bolt' | 'ring' | 'spear' | 'arrow' | 'wave' | 'bleed' | 'storm' | 'orb' | 'gaze' | 'moon' | 'gold' | 'peck' | 'fire' | 'trick' | 'soul'

export interface PickOption {
  id: RelicId | 'heal'
  level: number
  synergy: SynergyDef | null
}

export interface Stats {
  dmg: number
  interval: number
  speed: number
  reach: number
  armor: number
  cdMul: number
  regen: number
}

export class Run {
  /** 세계를 다닌 시간과 이번 목숨의 시간 (초) */
  t = 0
  lifeT = 0
  kills = 0
  /** 몇 번째 목숨 (쓰러질 때마다 하나씩) */
  life = 1
  hero = { x: 0, y: 0, hp: 100, max: 100, face: 0, moving: false, walk: 0, hurt: 0 }
  /** 닿아서 받은 피해를 모았다가 0.35초마다 한 번씩 맞은 티를 낸다 */
  private touch = { amt: 0, x: 0, y: 0, t: 0 }
  foes: Foe[] = []
  gems: Gem[] = []
  shots: Shot[] = []
  bullets: Bullet[] = []
  teles: Telegraph[] = []
  relics: Partial<Record<RelicId, number>> = {}
  sets: Record<string, boolean> = {}
  syn: Partial<Record<SynergyKey, boolean>> = {}
  /** 불꽃 구슬이 적마다 다시 태울 수 있는 때 */
  private orbHit = new Map<number, number>()
  /** 헤파이스토스의 쇳물 웅덩이 */
  pools: { x: number; y: number; r: number; t: number; total: number; tick: number }[] = []
  /** 로키의 허수아비 (둘레의 적이 이쪽으로 몰려든다) */
  decoy: { x: number; y: number; t: number; total: number } | null = null
  events: RunEvent[] = []
  level = 1
  xp = 0
  need = 6
  /** 주웠지만 아직 고르지 않은 유물 (나온 곳 차례대로) */
  pickQueue: RelicFrom[] = []
  /** 지금 고르기 창이 어디서 왔나 */
  pickFrom: RelicFrom = 'elite'
  /** 유물을 주운 뒤 고르기 창이 열리기까지 남은 시간 (그동안 세계가 멈추고 빛기둥이 선다) */
  reveal = 0
  /** 지금 치르는 숨은 유적의 시험 */
  trial: { ruin: Ruin; wave: number } | null = null
  /** 이번 목숨에 이긴 유적과, 유물을 이미 떨군 정예 무리 */
  private ruinsWon = new Set<number>()
  private relicTaken = new Set<number>()
  /** 이번 목숨에 남은 다시 뽑기 */
  rerolls = 0
  /** 지금 고르는 중인 유물 (있으면 세계가 멈춘다) */
  picking: PickOption[] | null = null
  /** 깨어나 싸우는 수호자 */
  boss: Foe | null = null
  /** 쓰러져 다시 일어나기까지 남은 시간 (0이면 살아 있다) */
  down = 0
  /** 지금 서 있는 지역 */
  region = 0
  /** 이번 목숨에 쓰러뜨린 적에게서 얻은 신앙 */
  lifeFaith = 0
  lifeKills = 0
  /** 바깥에서 매 걸음 넣는 이동 방향 */
  move = { x: 0, y: 0 }
  /** 떠도는 적이 나타나는 거리: 화면 대각선의 반보다 조금 멀리 (바깥에서 화면 크기로 맞춘다) */
  spawnRadius = 210
  /** 수호자가 나타날 거리 (화면 안) */
  /** 수호자가 솟는 거리 (가로·세로): 화면 크기에 맞춰 바깥에서 정한다 */
  bossSpot = { rx: 150, ry: 100 }
  readonly map: WorldMap

  private cds: Partial<Record<string, number>> = {}
  private atk = 0
  /** 이번 목숨에 깨어난 무리, 남은 수 */
  private woke = new Set<number>()
  private left = new Map<number, number>()
  private ambushed = new Set<number>()
  /** 달아났다 돌아와도 수호자의 깎인 체력은 남는다 (이번 목숨 동안) */
  /** 터로 돌아간 수호자의 남은 체력과 돌아간 때 (떨어져 있는 동안 천천히 회복한다) */
  private bossHp = new Map<number, { hp: number; t: number }>()
  private wanderT = 4
  private swarmT = 30
  private later: { t: number; f: () => void }[] = []
  private nextId = 1
  private base: ReturnType<typeof baseStats>

  constructor(
    readonly meta: Meta,
    private readonly rand: () => number = Math.random,
    map?: WorldMap,
  ) {
    this.map = map ?? worldMap()
    this.base = baseStats(meta)
    this.newLife(false)
  }

  /** 지금 지역의 이름 */
  get regionName() {
    return regionName(this.region)
  }
  /** 문이 닫혀 있어 더 갈 수 없는 x (지금까지 이긴 수호자 다음 지역의 끝) */
  get limitX() {
    const g = this.map.gates[this.meta.best]
    return g ? g.x - 10 : this.map.w - 20
  }
  /** 이 지역 수호자를 이겼나 */
  beaten(r: number) {
    return r <= this.meta.best
  }
  /** 주인공이 서 있는 성소 (제단 앞이면) */
  altar() {
    if (this.down) return null
    const h = this.hero
    return this.map.shrines.find((s) => Math.hypot(s.x - h.x, s.y + 6 - h.y) < ALTAR_R) ?? null
  }
  /** 안전한 성소 둘레인가 */
  safeAt(x: number, y: number) {
    return this.map.shrines.some((s) => Math.hypot(s.x - x, s.y - y) < SAFE_R)
  }

  /** 새 목숨: 마지막 성소에서 레벨 1, 유물 없이 (제단 강화만큼 강하게) */
  private newLife(revive: boolean) {
    const m = this.meta
    this.base = baseStats(m)
    const s = this.map.shrines[Math.min(m.shrine, this.map.shrines.length - 1)]!
    const h = this.hero
    h.x = s.x
    h.y = s.y + 22
    h.hp = h.max = this.base.hp
    h.hurt = 0
    this.touch = { amt: 0, x: 0, y: 0, t: 0 }
    h.face = 0
    this.region = regionOf(h.x)
    this.relics = {}
    this.sets = {}
    this.syn = {}
    this.orbHit.clear()
    this.pools = []
    this.decoy = null
    this.cds = {}
    this.level = 1
    this.xp = 0
    this.need = 6
    this.pickQueue = []
    this.reveal = 0
    this.trial = null
    this.ruinsWon.clear()
    this.relicTaken.clear()
    this.picking = null
    this.foes = []
    this.gems = []
    this.shots = []
    this.bullets = []
    this.teles = []
    this.later = []
    this.boss = null
    this.woke.clear()
    this.left.clear()
    this.ambushed.clear()
    this.bossHp.clear()
    this.lifeT = 0
    this.lifeFaith = 0
    this.lifeKills = 0
    this.wanderT = 4
    this.swarmT = 30
    this.rerolls = upgradeLevel(m, 'reroll')
    const pool = RELIC_IDS.filter((id) => relicUnlocked(m, id))
    for (let i = 0; i < upgradeLevel(m, 'start'); i++) {
      const free = pool.filter((id) => !this.relics[id])
      if (free.length) this.addRelic(free[Math.floor(this.rand() * free.length)]!, true)
    }
    if (revive) {
      this.life++
      this.events.push({ type: 'revive', x: h.x, y: h.y })
    }
  }

  /** 제단 강화를 산 뒤: 체력과 힘을 지금 목숨에 바로 반영한다 */
  refreshBase() {
    const was = this.hero.max
    this.base = baseStats(this.meta)
    this.hero.max = this.base.hp * this.levelHp()
    this.hero.hp = Math.min(this.hero.max, this.hero.hp + Math.max(0, this.hero.max - was))
  }

  /** 제단에서 닿아 본 다른 성소로 건너간다 */
  travel(region: number) {
    if (!this.altar() || region > this.meta.reach || region < 0) return false
    const s = this.map.shrines[region]!
    this.hero.x = s.x
    this.hero.y = s.y + 22
    this.meta.shrine = region
    this.foes = this.foes.filter((f) => f.aggro && Math.hypot(f.x - s.x, f.y - s.y) < ACTIVE)
    this.boss = null
    this.events.push({ type: 'travel', x: s.x, y: s.y })
    return true
  }

  // ===== 수치 =====
  stats(): Stats {
    const r = this.relics
    const dmg = this.base.dmg * (1 + 0.3 * (r.megingjord ?? 0)) * this.levelMul()
    const aspd = this.base.aspd * (1 + 0.15 * (r.hermes ?? 0)) * (this.sets.norse2 ? 1.2 : 1)
    const cut = 1 - 0.07 * (r.kronos ?? 0)
    return {
      dmg,
      interval: 0.75 / aspd,
      speed: 68 * (1 + 0.15 * (r.hermes ?? 0) + 0.1 * (r.sleipnir ?? 0)),
      reach: 26 * (1 + 0.1 * (r.megingjord ?? 0) + 0.12 * (r.nike ?? 0)),
      armor: Math.max(0.35, 1 - 0.12 * (r.aegis ?? 0)),
      cdMul: (this.sets.greek4 ? 0.7 : 1) * cut,
      regen: (this.sets.greek2 ? 0.015 : 0) + 0.004 * (r.nike ?? 0),
    }
  }

  // ===== 유물 =====
  addRelic(id: RelicId, quiet = false) {
    const level = (this.relics[id] ?? 0) + 1
    this.relics[id] = level
    if (!quiet) this.events.push({ type: 'relic', id, level })
    const owned = Object.keys(this.relics) as RelicId[]
    for (const s of SETS) {
      const n = owned.filter((k) => RELICS[k].realm === s.realm).length
      if (n >= s.n && !this.sets[s.key]) {
        this.sets[s.key] = true
        if (!quiet) this.events.push({ type: 'unlock', title: '묶음 효과', name: s.name, desc: s.desc, synergy: false })
      }
    }
    for (const s of SYNERGIES) {
      if (this.relics[s.a] && this.relics[s.b] && !this.syn[s.key]) {
        this.syn[s.key] = true
        if (!quiet) this.events.push({ type: 'unlock', title: '짝 효과 완성', name: s.name, desc: s.desc, synergy: true })
      }
    }
  }

  /** 레벨이 오를 때 고를 것들. 시너지를 완성하는 유물이 있으면 한 자리는 대개 그것으로 */
  options(): PickOption[] {
    const owned = Object.keys(this.relics) as RelicId[]
    const full = owned.length >= MAX_RELICS
    let pool = RELIC_IDS.filter((id) => relicUnlocked(this.meta, id) && (this.relics[id] ?? 0) < MAX_RELIC_LEVEL && (!full || this.relics[id]))
    const n = 3 + upgradeLevel(this.meta, 'choice')
    const synFor = (id: RelicId) =>
      this.relics[id] ? null : (SYNERGIES.find((s) => !this.syn[s.key] && ((s.a === id && this.relics[s.b]) || (s.b === id && this.relics[s.a]))) ?? null)
    const picks: RelicId[] = []
    const syn = pool.filter((id) => synFor(id))
    if (syn.length && this.rand() < 0.6) picks.push(syn[Math.floor(this.rand() * syn.length)]!)
    pool = pool.filter((id) => !picks.includes(id))
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1))
      ;[pool[i], pool[j]] = [pool[j]!, pool[i]!]
    }
    while (picks.length < n && pool.length) picks.push(pool.pop()!)
    const list: PickOption[] = picks.map((id) => ({ id, level: (this.relics[id] ?? 0) + 1, synergy: synFor(id) }))
    if (list.length < n) list.push({ id: 'heal', level: 0, synergy: null })
    return list
  }

  /** 고르기 창의 유물을 새로 뽑는다 (남은 횟수가 있을 때) */
  reroll(): boolean {
    if (!this.picking || this.rerolls <= 0) return false
    this.rerolls--
    this.picking = this.options()
    return true
  }

  choose(o: PickOption) {
    if (o.id === 'heal') this.hero.hp = Math.min(this.hero.max, this.hero.hp + this.hero.max * 0.4)
    else this.addRelic(o.id)
    this.picking = null
  }

  // ===== 한 걸음 =====
  step(dt: number) {
    if (this.picking) return
    // 유물을 주운 순간: 잠깐 멈추고 빛기둥이 선 뒤 고르기 창
    if (this.reveal > 0) {
      this.reveal -= dt
      if (this.reveal <= 0) {
        this.reveal = 0
        this.pickFrom = this.pickQueue.shift() ?? 'elite'
        this.picking = this.options()
      }
      return
    }
    const h = this.hero
    this.t += dt
    if (this.down > 0) {
      this.down -= dt
      this.moveFoes(dt, this.stats())
      if (this.down <= 0) {
        this.down = 0
        this.newLife(true)
      }
      return
    }
    this.lifeT += dt
    const S = this.stats()

    // 이동: 걸을 수 있는 곳만, 벽을 따라 미끄러진다
    const ml = Math.hypot(this.move.x, this.move.y)
    h.moving = ml > 0.05
    if (h.moving) {
      const k = Math.min(1, ml)
      this.slide(h, (this.move.x / ml) * S.speed * k * dt, (this.move.y / ml) * S.speed * k * dt)
      h.walk += dt * 8
    }
    if (S.regen) h.hp = Math.min(h.max, h.hp + h.max * S.regen * dt)
    if (this.safeAt(h.x, h.y)) h.hp = Math.min(h.max, h.hp + h.max * 0.3 * dt)
    h.hurt = Math.max(0, h.hurt - dt)
    this.touch.t = Math.max(0, this.touch.t - dt)

    this.places()
    this.spawn(dt)
    this.slash(dt, S)
    this.relicActs(dt, S)
    this.moveShots(dt, S)
    this.moveFoes(dt, S)
    this.collect(dt)

    if (this.later.length) {
      for (const l of this.later) l.t -= dt
      const due = this.later.filter((l) => l.t <= 0)
      this.later = this.later.filter((l) => l.t > 0)
      due.forEach((l) => l.f())
    }
    if (h.hp <= 0) {
      this.fall()
      return
    }
    if (this.pickQueue.length) {
      this.reveal = 1.1
      this.events.push({ type: 'relicFound', from: this.pickQueue[0]!, x: h.x, y: h.y })
    }
  }

  /** 막힌 곳인가: 걸을 수 없는 땅, 또는 닫힌 문 너머 */
  blocked(x: number, y: number) {
    return x > this.limitX || !isWalk(this.map, x, y)
  }

  /** 주인공이 맞은 순간: 깜빡임, 살짝 밀려남, 화면과 체력 띠가 알려 준다 */
  private heroHit(amt: number, fx: number, fy: number, big: boolean) {
    const h = this.hero
    h.hurt = big ? 0.45 : 0.3
    const dx = h.x - fx
    const dy = h.y - fy
    const d = Math.hypot(dx, dy)
    if (d > 0.01) this.slide(h, (dx / d) * (big ? 7 : 4), (dy / d) * (big ? 7 : 4))
    this.events.push({ type: 'hurt', amt, x: h.x, y: h.y, big })
  }

  private slide(e: { x: number; y: number }, dx: number, dy: number) {
    if (dx && !this.blocked(e.x + dx, e.y)) e.x += dx
    if (dy && !this.blocked(e.x, e.y + dy)) e.y += dy
  }

  /** 성소에 닿기, 지역 넘기, 수호자의 터에 들어서기 */
  private places() {
    const h = this.hero
    const m = this.meta
    const r = regionOf(h.x)
    if (r !== this.region) {
      this.region = r
      this.events.push({ type: 'region', region: r, name: regionName(r) })
    }
    for (const s of this.map.shrines) {
      if (Math.hypot(s.x - h.x, s.y - h.y) > 40) continue
      if (m.shrine !== s.region || s.region > m.reach) {
        const first = s.region > m.reach
        m.shrine = s.region
        m.reach = Math.max(m.reach, s.region)
        this.events.push({ type: 'shrine', region: s.region, first, x: s.x, y: s.y })
      }
    }
    // 수호자: 아직 이기지 못한 지역의 터에 들어서면 깨어난다
    const lair = this.map.lairs[r - 1]
    if (lair && !this.beaten(r)) {
      const d = Math.hypot(lair.x - h.x, lair.y - h.y)
      if (!this.boss && d < lair.r * 0.85) this.wakeBoss(lair)
      else if (this.boss && d > lair.r + 260) {
        // 멀리 달아나면 터로 돌아가 다시 잠든다 (깎인 체력은 그대로)
        this.bossHp.set(r, { hp: this.boss.hp, t: this.t })
        this.foes = this.foes.filter((f) => f !== this.boss)
        this.boss = null
        this.teles = []
        this.events.push({ type: 'bossLeave' })
      }
    }
    this.ruinTrial(r)
    // 에워싸는 싸움터
    for (const a of this.map.ambushes) {
      if (a.region !== r || this.ambushed.has(a.id) || Math.hypot(a.x - h.x, a.y - h.y) > a.r) continue
      this.ambushed.add(a.id)
      this.events.push({ type: 'ambush', x: h.x, y: h.y })
      this.ring(r > 2 ? 'runner' : 'grunt', 14 + r * 2, 0.6)
    }
  }

  /** 숨은 유적: 들어서면 적 두 물결이 에워싸고, 모두 쓰러뜨리면 가운데에 유물이 나온다 */
  private ruinTrial(r: number) {
    const h = this.hero
    const t = this.trial
    if (!t) {
      if (this.boss) return
      const ru = this.map.ruins.find((u) => u.region === r && !this.ruinsWon.has(u.id) && Math.hypot(u.x - h.x, u.y - h.y) < u.r * 0.7)
      if (ru) {
        this.trial = { ruin: ru, wave: 1 }
        this.trialWave(ru, 1)
      }
      return
    }
    const ru = t.ruin
    if (Math.hypot(ru.x - h.x, ru.y - h.y) > 520) {
      // 멀리 떠나면 시험은 멈춘다 (나중에 다시 들어서면 처음부터)
      for (const f of this.foes) f.trial = false
      this.trial = null
      this.events.push({ type: 'trial', state: 'left', wave: t.wave, x: ru.x, y: ru.y })
      return
    }
    if (this.foes.some((f) => f.trial && f.hp > 0)) return
    if (t.wave < 2) {
      t.wave++
      this.trialWave(ru, t.wave)
      return
    }
    this.ruinsWon.add(ru.id)
    this.trial = null
    this.gems.push({ x: ru.x, y: ru.y, v: 0, relic: 'ruin' })
    this.events.push({ type: 'trial', state: 'won', wave: 2, x: ru.x, y: ru.y })
  }

  private trialWave(ru: Ruin, wave: number) {
    const kinds: FoeKind[] =
      wave === 1
        ? ['brute', 'shooter', 'shooter', 'grunt', 'grunt', 'grunt', 'runner', 'runner', 'grunt', 'grunt']
        : ['elite', 'brute', 'shooter', 'shooter', 'runner', 'runner', 'runner', 'grunt', 'grunt', 'grunt', 'grunt', 'shooter']
    const n = kinds.length
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.rand() * 0.3
      let x = ru.x + Math.cos(a) * (ru.r + 30)
      let y = ru.y + Math.sin(a) * (ru.r + 30) * 0.8
      if (this.blocked(x, y)) {
        x = ru.x + Math.cos(a) * ru.r * 0.8
        y = ru.y + Math.sin(a) * ru.r * 0.6
      }
      if (this.blocked(x, y)) continue
      const f = this.addFoe(kinds[i]!, x, y, ru.region, 0.8, 0)
      f.aggro = true
      f.trial = true
    }
    this.events.push({ type: 'trial', state: 'wave', wave, x: ru.x, y: ru.y })
  }

  private wakeBoss(lair: Lair) {
    const h = this.hero
    // 터 가운데 쪽으로, 화면 안에서 되도록 먼 곳에서 땅을 뚫고 나온다
    const a = Math.atan2(lair.y - h.y, lair.x - h.x)
    let x = h.x + Math.cos(a) * this.bossSpot.rx
    let y = h.y + Math.sin(a) * this.bossSpot.ry
    if (this.blocked(x, y)) {
      x = lair.x
      y = lair.y
    }
    const b = this.addFoe('boss', x, y, lair.region, 1, 0)
    const kept = this.bossHp.get(lair.region)
    // 6초가 지나면 떨어져 있던 1초마다 최대 체력의 4%씩 회복한다: 잠깐 물러났다 오면 깎은 체력이 남고, 오래 쉬면 다시 가득 찬다
    if (kept) b.hp = Math.min(b.max, kept.hp + Math.max(0, this.t - kept.t - 6) * b.max * 0.04)
    b.aggro = true
    this.boss = b
    for (const f of this.foes) {
      if (f === b) continue
      const dx = f.x - b.x
      const dy = f.y - b.y
      const d = Math.hypot(dx, dy)
      if (d < 80) {
        const k = (80 - d) / Math.max(d, 1)
        this.slide(f, dx * k, dy * k)
      }
    }
    this.events.push({ type: 'boss', name: depthDef(lair.region).boss, region: lair.region, x: b.x, y: b.y })
  }

  /** 가까운 무리를 깨우고, 거친 곳에서는 가끔 떠도는 적과 박쥐 떼가 온다 */
  private spawn(dt: number) {
    const h = this.hero
    for (const p of this.map.packs) {
      if (this.woke.has(p.id) || Math.abs(p.x - h.x) > WAKE || Math.hypot(p.x - h.x, p.y - h.y) > WAKE) continue
      if (p.x > this.limitX) continue
      this.wakePack(p)
    }
    const r = this.region
    if (r < 1 || this.boss || this.safeAt(h.x, h.y)) return
    if (this.map.shrines.some((s) => Math.hypot(s.x - h.x, s.y - h.y) < 200)) return
    const near = this.foes.reduce((n, f) => n + (f.aggro && Math.abs(f.x - h.x) < 260 ? 1 : 0), 0)
    this.wanderT -= dt
    if (this.wanderT <= 0) {
      this.wanderT = Math.max(1.2, 2.6 - r * 0.12)
      if (near < 40) {
        const n = 1 + Math.floor(this.rand() * 2) + (r > 3 ? 1 : 0)
        for (let i = 0; i < n; i++) {
          const roll = this.rand()
          const f = this.spawnAround(roll < 0.12 ? 'shooter' : roll < 0.45 ? 'runner' : 'grunt', this.rand() * Math.PI * 2, this.spawnRadius)
          if (f) f.aggro = true
        }
      }
    }
    this.swarmT -= dt
    if (this.swarmT <= 0) {
      this.swarmT = 34 + this.rand() * 12
      this.swarm(8 + r * 2)
    }
  }

  private wakePack(p: Pack) {
    this.woke.add(p.id)
    const n = this.left.get(p.id) ?? p.kinds.length
    for (let i = 0; i < n; i++) {
      const a = (i / Math.max(1, n)) * Math.PI * 2 + this.rand()
      const rr = i === 0 ? 0 : 8 + this.rand() * 22
      let x = p.x + Math.cos(a) * rr
      let y = p.y + Math.sin(a) * rr * 0.7
      if (this.blocked(x, y)) {
        x = p.x
        y = p.y
      }
      const f = this.addFoe(p.kinds[i]!, x, y, p.region, p.p, p.id)
      if (p.relic && p.kinds[i] === 'elite' && !this.relicTaken.has(p.id)) f.relic = true
      // 마을 어귀 무리는 곧장 다가온다: 시작하고 몇 초 안에 첫 싸움
      if (p.id === 1) f.aggro = true
    }
  }

  /** 지역 안에서 얼마나 깊이 들어왔나 (0~1) */
  private progress(x: number) {
    const r = regionOf(x)
    return r < 1 ? 0 : Math.max(0, Math.min(1, (x - regionX0(r)) / REGION_W))
  }

  /** 주인공 둘레 거리 dist, 각도 a 근처에서 걸을 수 있는 곳에 놓는다 (없으면 null) */
  private spawnAround(kind: FoeKind, a: number, dist: number): Foe | null {
    const h = this.hero
    for (let k = 0; k < 6; k++) {
      const aa = a + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5
      for (const dd of [dist, dist * 0.8, dist * 1.15]) {
        const x = h.x + Math.cos(aa) * dd
        const y = h.y + Math.sin(aa) * dd
        if (this.blocked(x, y) || this.safeAt(x, y)) continue
        const r = Math.max(1, regionOf(x))
        return this.addFoe(kind, x, y, r, this.progress(x), 0)
      }
    }
    return null
  }

  /** 주인공을 빙 둘러 n마리를 한꺼번에 놓는다 */
  private ring(kind: FoeKind, n: number, k = 1) {
    const off = this.rand() * Math.PI * 2
    for (let i = 0; i < n; i++) {
      const f = this.spawnAround(kind, off + (i / n) * Math.PI * 2, this.spawnRadius * k)
      if (f) f.aggro = true
    }
  }

  private swarm(n: number) {
    const h = this.hero
    const a = this.rand() * Math.PI * 2
    const dir = a + Math.PI
    const r = Math.max(1, this.region)
    for (let i = 0; i < n; i++) {
      const side = (i - n / 2) * 7
      const x = h.x + Math.cos(a) * this.spawnRadius + Math.cos(a + Math.PI / 2) * side + (this.rand() - 0.5) * 16
      const y = h.y + Math.sin(a) * this.spawnRadius + Math.sin(a + Math.PI / 2) * side + (this.rand() - 0.5) * 16
      const f = this.addFoe('bat', x, y, r, this.progress(h.x), 0)
      f.aggro = true
      // 주인공 쪽을 겨냥하되 살짝 흩어진다
      const aim = Math.atan2(h.y - f.y, h.x - f.x) * 0.5 + dir * 0.5 + (this.rand() - 0.5) * 0.2
      f.vx = Math.cos(aim) * f.speed
      f.vy = Math.sin(aim) * f.speed
      f.cd = 7
    }
  }

  addFoe(kind: FoeKind, x: number, y: number, region: number, p: number, pack: number): Foe {
    const def = FOES[kind]
    const d = Math.max(1, region)
    const hp = kind === 'boss' ? def.hp * bossHp(d) * (d === 1 ? 0.8 : 0.85) : def.hp * depthHp(d) * (1 + 0.9 * p)
    const f: Foe = {
      id: this.nextId++,
      kind,
      x,
      y,
      hp,
      max: hp,
      speed: def.speed * (0.9 + this.rand() * 0.2),
      r: def.r,
      dmg: def.dmg * depthDmg(d) * (1 + 0.5 * p),
      xp: def.xp,
      bleed: 0,
      bleedT: 0,
      stone: 0,
      flash: 0,
      kx: 0,
      ky: 0,
      phase: this.rand() * 10,
      region: d,
      pack,
      aggro: false,
      hx: x,
      hy: y,
      slam: 2.5,
      skill: 4.5,
      turn: 0,
      enraged: false,
      cd: 1.5 + this.rand() * 2,
      wind: 0,
      dashT: 0,
      vx: 0,
      vy: 0,
    }
    this.foes.push(f)
    return f
  }

  /** 무리 하나가 모두 알아챈다 */
  private alert(f: Foe) {
    if (f.aggro) return
    f.aggro = true
    if (f.pack) for (const o of this.foes) if (o.pack === f.pack) o.aggro = true
  }

  private slash(dt: number, S: Stats) {
    const h = this.hero
    this.atk -= dt
    if (this.atk > 0) return
    const target = this.nearest(h, S.reach + 14)
    if (!target) return
    this.atk = S.interval
    h.face = Math.atan2(target.y - h.y, target.x - h.x)
    const face = h.face
    const swing = () => {
      this.events.push({ type: 'swing', x: h.x, y: h.y, a: face, r: S.reach })
      for (const o of this.foes) {
        if (o.hp <= 0) continue
        if (Math.hypot(o.x - h.x, o.y - h.y) > S.reach + o.r) continue
        let da = Math.abs(Math.atan2(o.y - h.y, o.x - h.x) - face)
        if (da > Math.PI) da = Math.PI * 2 - da
        if (da < 1.25) {
          if (this.relics.fenrir) this.applyBleed(o, S.dmg)
          this.hurtFoe(o, S.dmg, '#ffffff', true)
          const k = 5 / Math.max(1, Math.hypot(o.x - h.x, o.y - h.y))
          o.kx += (o.x - h.x) * k
          o.ky += (o.y - h.y) * k
        }
      }
    }
    swing()
    if (this.syn.galeMight) this.later.push({ t: 0.12, f: swing })
  }

  private relicActs(dt: number, S: Stats) {
    const h = this.hero
    const r = this.relics
    const ready = (id: string, base: number) => {
      const left = (this.cds[id] ?? base * S.cdMul) - dt
      this.cds[id] = left
      if (left <= 0) {
        this.cds[id] = base * S.cdMul
        return true
      }
      return false
    }
    // 바람의 발굽: 달리는 동안에만 쌓이는 1초 박자
    if (this.syn.windHoof && h.moving && ready('windHoof', 1.0)) {
      this.chain(h, 2, S.dmg * 1.2)
    }
    if (r.mjolnir && ready('mjolnir', 2.0)) this.chain(h, 2 + r.mjolnir + (this.syn.stormHoof ? 3 : 0), S.dmg * 1.4)
    if (r.aegis && ready('aegis', 4 - 0.5 * r.aegis)) {
      this.events.push({ type: 'ring', x: h.x, y: h.y, r: 50 })
      for (const f of this.foes) {
        const d = Math.hypot(f.x - h.x, f.y - h.y)
        if (d < 50 + f.r) {
          this.hurtFoe(f, S.dmg * 1.2, '#f4cc52', false, 'ring')
          const k = (f.kind === 'boss' ? 6 : 28) / Math.max(d, 1)
          f.kx += (f.x - h.x) * k
          f.ky += (f.y - h.y) * k
        }
      }
      if (this.syn.stormShield) this.chain(h, 3, S.dmg * 1.4)
    }
    if (r.gungnir && ready('gungnir', 1.5)) {
      const f = this.nearest(h, 200)
      if (f) {
        const a = Math.atan2(f.y - h.y, f.x - h.x)
        for (const da of this.syn.victorySpear ? [-0.3, 0, 0.3] : [0]) this.shots.push(shot('spear', h, a + da, 230, 4, S.dmg * (1.6 + 0.6 * r.gungnir), 99, 1.1, false))
        this.events.push({ type: 'throw', kind: 'spear' })
      }
    }
    if (r.apollo && ready('apollo', 1.1)) {
      const sun = !!this.syn.sunSpear
      const near = this.foes.filter((f) => f.hp > 0 && Math.hypot(f.x - h.x, f.y - h.y) < 160)
      for (let i = 0; i < r.apollo + (this.syn.goldenAge ? 2 : 0) && near.length; i++) {
        const f = near[Math.floor(this.rand() * near.length)]!
        const a = Math.atan2(f.y - h.y, f.x - h.x)
        this.shots.push(shot('arrow', h, a, 200, 2, S.dmg * 1.1 * (sun ? 1.5 : 1), sun ? 4 : 1, 1.0, false))
      }
      if (near.length) this.events.push({ type: 'throw', kind: 'arrow' })
    }
    if (r.trident && ready('trident', 2.8)) {
      const n = 2 + r.trident + (this.syn.goldTide ? 2 : 0)
      const off = this.rand() * Math.PI
      for (let i = 0; i < n; i++) this.shots.push(shot('wave', h, off + (i * Math.PI * 2) / n, 110, 6, S.dmg * 1.5, 99, 1.4, !!this.syn.bloodTide))
      this.events.push({ type: 'throw', kind: 'wave' })
    }
    this.relicActs2(S, ready)
    this.relicActs3(dt, S, ready)
  }

  /** 브리싱가멘 불꽃 구슬의 자리 (그림도 이것을 쓴다) */
  orbs(): [number, number][] {
    const lv = this.relics.brisingamen
    if (!lv || this.down > 0) return []
    const n = 1 + lv + (this.syn.sunMoon ? 2 : 0) + (this.syn.endlessFire ? 1 : 0)
    const h = this.hero
    const out: [number, number][] = []
    const spin = this.syn.endlessFire ? 6.4 : 3.2
    for (let i = 0; i < n; i++) {
      const a = this.t * spin + (i * Math.PI * 2) / n
      out.push([h.x + Math.cos(a) * 34, h.y - 4 + Math.sin(a) * 24])
    }
    return out
  }

  /** 후긴과 무닌 까마귀의 자리 (그림도 이것을 쓴다) */
  ravens(): [number, number][] {
    const lv = this.relics.huginn
    if (!lv || this.down > 0) return []
    const n = 1 + lv + (this.syn.ravenStorm ? 1 : 0)
    const h = this.hero
    const out: [number, number][] = []
    for (let i = 0; i < n; i++) {
      const a = -this.t * 1.7 + (i * Math.PI * 2) / n
      out.push([h.x + Math.cos(a) * 46, h.y - 18 + Math.sin(a) * 20 + Math.sin(this.t * 5 + i) * 3])
    }
    return out
  }

  /** 깊은 지역의 유물들: 까마귀, 쇳물, 허수아비 */
  private relicActs3(dt: number, S: Stats, ready: (id: string, base: number) => boolean) {
    const h = this.hero
    const r = this.relics
    if (r.huginn && ready('huginn', this.syn.ravenStorm ? 0.45 : 0.9)) {
      const hit = new Set<number>()
      for (const [rx, ry] of this.ravens()) {
        const f = this.nearest({ x: rx, y: ry }, 90, hit)
        if (!f) continue
        hit.add(f.id)
        this.events.push({ type: 'peck', x: rx, y: ry, x2: f.x, y2: f.y })
        this.hurtFoe(f, S.dmg * 0.9, '#c9b8ff', false, 'peck')
      }
    }
    const forge = !!this.syn.forgeFire
    if (r.hephaestus && ready('hephaestus', 3.0)) {
      const pr = forge ? 40 : 26
      this.events.push({ type: 'anvil', x: h.x, y: h.y, r: pr })
      this.pools.push({ x: h.x, y: h.y, r: pr, t: forge ? 4 : 2.5, total: forge ? 4 : 2.5, tick: 0.5 })
      for (const f of this.foes) if (f.hp > 0 && Math.hypot(f.x - h.x, f.y - h.y) < pr + f.r) this.hurtFoe(f, S.dmg * 1.5, '#ff8a3a', false, 'fire')
    }
    if (this.pools.length) {
      const tick = S.dmg * (0.6 + 0.25 * (r.hephaestus ?? 1)) * 0.5
      for (const p of this.pools) {
        p.t -= dt
        p.tick -= dt
        if (p.tick > 0) continue
        p.tick += 0.5
        for (const f of this.foes) if (f.hp > 0 && Math.hypot(f.x - p.x, (f.y - p.y) * 1.4) < p.r + f.r) this.hurtFoe(f, tick, '#ff8a3a', false, 'fire')
      }
      this.pools = this.pools.filter((p) => p.t > 0)
    }
    if (r.loki && !this.decoy && ready('loki', 6 - 0.5 * r.loki)) {
      // 허수아비는 가장 가까운 적 쪽으로 조금 떨어진 곳에 선다
      const t = this.nearest(h, 140)
      const a = t ? Math.atan2(t.y - h.y, t.x - h.x) : this.rand() * Math.PI * 2
      const x = h.x + Math.cos(a) * 34
      const y = h.y + Math.sin(a) * 24
      const ok = !this.blocked(x, y)
      this.decoy = { x: ok ? x : h.x, y: ok ? y : h.y, t: 2.5, total: 2.5 }
      this.events.push({ type: 'decoy', x: this.decoy.x, y: this.decoy.y })
    }
    if (this.decoy) {
      const d = this.decoy
      d.t -= dt
      if (d.t <= 0) {
        this.decoy = null
        const R = 58
        this.events.push({ type: 'trick', x: d.x, y: d.y, r: R })
        const dmg = S.dmg * (2 + 0.5 * (r.loki ?? 1))
        for (const f of this.foes) if (f.hp > 0 && Math.hypot(f.x - d.x, f.y - d.y) < R + f.r) this.hurtFoe(f, dmg, '#7be36a', false, 'trick')
        if (this.syn.trickSoul) for (let i = 0; i < 5; i++) this.shots.push(shot('soul', d, (i * Math.PI * 2) / 5 + this.rand(), 150, 4, S.dmg * 1.6, 3, 1.2, false))
      }
    }
  }

  /** 새 유물들: 불꽃 구슬, 메두사의 눈길, 달빛 */
  private relicActs2(S: Stats, ready: (id: string, base: number) => boolean) {
    const h = this.hero
    const r = this.relics
    const orbs = this.orbs()
    for (const [ox, oy] of orbs)
      for (const f of this.foes) {
        if (f.hp <= 0 || Math.hypot(f.x - ox, f.y - oy) > 7 + f.r) continue
        if ((this.orbHit.get(f.id) ?? 0) > this.t) continue
        this.orbHit.set(f.id, this.t + 0.45)
        this.hurtFoe(f, S.dmg * 0.7, '#ffa040', false, 'orb')
      }
    if (r.medusa && ready('medusa', 3.5)) {
      const t = this.nearest(h, 120)
      if (t) {
        const a = Math.atan2(t.y - h.y, t.x - h.x)
        const len = 96
        this.events.push({ type: 'gaze', x: h.x, y: h.y, a, r: len })
        for (const f of this.foes) {
          if (f.hp <= 0) continue
          const d = Math.hypot(f.x - h.x, f.y - h.y)
          if (d > len + f.r) continue
          let da = Math.abs(Math.atan2(f.y - h.y, f.x - h.x) - a)
          if (da > Math.PI) da = Math.PI * 2 - da
          if (da > 0.62) continue
          const dur = 1.2 + 0.2 * r.medusa
          f.stone = f.kind === 'boss' ? dur * 0.3 : dur
          this.hurtFoe(f, S.dmg * 1.2, '#c8d0b8', false, 'gaze')
        }
      }
    }
    if (r.artemis && ready('artemis', 2.4)) {
      const spots: [number, number][] = []
      const near = this.foes.filter((f) => f.hp > 0 && Math.hypot(f.x - h.x, f.y - h.y) < 170)
      for (let i = 0; i < 1 + r.artemis + (this.syn.stillNight ? 2 : 0) && near.length; i++) {
        const f = near.splice(Math.floor(this.rand() * near.length), 1)[0]!
        spots.push([f.x, f.y])
      }
      if (this.syn.sunMoon) for (const o of orbs) spots.push(o)
      for (const [x, y] of spots) {
        this.events.push({ type: 'moon', x, y, r: 22 })
        for (const f of this.foes) if (f.hp > 0 && Math.hypot(f.x - x, f.y - y) < 22 + f.r) this.hurtFoe(f, S.dmg * 2.2, '#e8f0ff', false, 'moon')
      }
    }
  }

  /** 드라우프니르: 쓰러진 적 자리에서 금빛 고리가 터진다 (잇따라 터질 때는 조금씩 늦게) */
  private goldRing(x: number, y: number) {
    this.later.push({
      t: 0.06,
      f: () => {
        this.events.push({ type: 'gold', x, y, r: 40 })
        const dmg = this.stats().dmg * 2
        for (const o of this.foes) if (o.hp > 0 && Math.hypot(o.x - x, o.y - y) < 40 + o.r) this.hurtFoe(o, dmg, '#ffd84a', false, 'gold')
      },
    })
  }

  private chain(from: { x: number; y: number }, jumps: number, dmg: number) {
    const hit = new Set<number>()
    let p = from
    const pts: [number, number][] = [[from.x, from.y]]
    for (let i = 0; i < jumps; i++) {
      const f = this.nearest(p, i === 0 ? 110 : 60, hit)
      if (!f) break
      hit.add(f.id)
      pts.push([f.x, f.y])
      this.hurtFoe(f, dmg, '#8fd3ff', false, 'bolt')
      p = f
    }
    if (pts.length > 1) this.events.push({ type: 'bolt', pts })
  }

  private moveShots(dt: number, S: Stats) {
    for (const s of this.shots) {
      s.x += s.vx * dt
      s.y += s.vy * dt
      s.life -= dt
      for (const f of this.foes) {
        if (f.hp <= 0 || s.hit.has(f.id) || Math.hypot(s.x - f.x, s.y - f.y) > s.r + f.r) continue
        s.hit.add(f.id)
        if (s.bleed) this.applyBleed(f, S.dmg)
        this.hurtFoe(f, s.dmg, s.kind === 'wave' ? '#5ad1c6' : s.kind === 'spear' ? '#8fd3ff' : s.kind === 'soul' ? '#b4f0ff' : '#ffe08a', s.kind === 'wave' && !!this.syn.goldTide, s.kind)
        if (--s.pierce <= 0) {
          s.life = 0
          break
        }
      }
    }
    this.shots = this.shots.filter((s) => s.life > 0)
  }

  /** 적끼리 서로 조금씩 밀어내어 한 덩어리로 포개지지 않게 (한 마리씩 읽히도록). 24픽셀 칸으로 가까운 것만 본다 */
  private spread(list: Foe[]) {
    const C = 24
    const grid = new Map<number, Foe[]>()
    const key = (x: number, y: number) => Math.floor(x / C) * 4096 + Math.floor(y / C)
    for (const f of list) {
      if (f.hp <= 0 || f.kind === 'bat' || f.kind === 'boss') continue
      const k = key(f.x, f.y)
      const a = grid.get(k)
      if (a) a.push(f)
      else grid.set(k, [f])
    }
    for (const f of list) {
      if (f.hp <= 0 || f.kind === 'bat' || f.kind === 'boss') continue
      const cx = Math.floor(f.x / C)
      const cy = Math.floor(f.y / C)
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) {
          const cell = grid.get((cx + dx) * 4096 + cy + dy)
          if (!cell) continue
          for (const o of cell) {
            if (o.id <= f.id) continue
            const ex = o.x - f.x
            const ey = o.y - f.y
            const want = (f.r + o.r) * 0.85
            const d2 = ex * ex + ey * ey
            if (d2 >= want * want) continue
            const d = Math.sqrt(d2) || 0.01
            const push = Math.min(1.5, (want - d) * 0.5)
            const ux = d > 0.01 ? ex / d : (f.id % 2 ? 1 : -1)
            const uy = d > 0.01 ? ey / d : 0
            this.slide(f, -ux * push, -uy * push)
            this.slide(o, ux * push, uy * push)
          }
        }
    }
  }

  private moveFoes(dt: number, S: Stats) {
    const h = this.hero
    const alive = this.down <= 0
    const active: Foe[] = []
    for (const f of this.foes) {
      if (f.hp <= 0) continue
      const dx = h.x - f.x
      const dy = h.y - f.y
      const d = Math.hypot(dx, dy) || 1
      // 멀리 있는 적은 그 자리에 멈춰 있고, 아주 멀면 무리로 돌아간다 (다시 다가오면 깨어난다)
      if (d > ACTIVE && f.kind !== 'bat') {
        if (d > ACTIVE * 2 && f.kind !== 'boss') {
          f.hp = 0
          if (f.pack) {
            this.left.set(f.pack, (this.left.get(f.pack) ?? 0) + 1)
            this.woke.delete(f.pack)
          }
        }
        continue
      }
      active.push(f)
      if (f.bleedT > 0) {
        f.bleedT -= dt
        f.hp -= f.bleed * dt
        if (f.hp <= 0) {
          this.killFoe(f)
          continue
        }
      }
      if (f.stone > 0) {
        // 돌로 굳은 동안은 움직이지도 공격하지도 못한다
        f.stone -= dt
        f.kx *= 0.8
        f.ky *= 0.8
        continue
      }
      if (!f.aggro && alive && (d < 120 || (f.kind === 'shooter' && d < 140))) this.alert(f)
      let mx = dx / d
      let my = dy / d
      let sp = f.speed
      if (!f.aggro || !alive) {
        // 제자리 둘레를 어슬렁거린다 (쓰러진 주인공에게서는 물러난다)
        const hx = f.hx - f.x
        const hy = f.hy - f.y
        const hd = Math.hypot(hx, hy)
        if (!alive && d < 60) {
          mx = -mx
          my = -my
          sp = f.speed * 0.6
        } else if (hd > 18) {
          mx = hx / hd
          my = hy / hd
          sp = f.speed * 0.5
        } else {
          mx = Math.cos(f.phase * 0.07)
          my = Math.sin(f.phase * 0.05)
          sp = f.speed * 0.15
        }
      } else if (f.kind === 'boss' && (f.dashT > 0 || f.wind > 0)) {
        // 돌진: 멈칫했다가 정한 쪽으로 내달린다
        if (f.wind > 0) {
          f.wind -= dt
          sp = 0
          if (f.wind <= 0) f.dashT = 0.7
        } else {
          f.dashT -= dt
          mx = f.vx
          my = f.vy
          sp = f.speed * 5.5
        }
      } else if (f.kind === 'bat') {
        // 정해진 방향으로 날아가고, 시간이 다 되면 사라진다
        f.cd -= dt
        if (f.cd <= 0) {
          f.hp = 0
          continue
        }
        mx = f.vx / f.speed
        my = f.vy / f.speed
      } else if (f.kind === 'runner') {
        // 가까우면 멈칫했다가 그 방향으로 돌진
        if (f.dashT > 0) {
          f.dashT -= dt
          mx = f.vx
          my = f.vy
          sp = f.speed * 2.4
        } else if (f.wind > 0) {
          f.wind -= dt
          sp = 0
          if (f.wind <= 0) {
            f.vx = mx
            f.vy = my
            f.dashT = 0.45
          }
        } else {
          f.cd -= dt
          if (f.cd <= 0 && d < 120) {
            f.wind = 0.45
            f.cd = 2.6 + this.rand()
            this.events.push({ type: 'dash', id: f.id })
          }
        }
      } else if (f.kind === 'shooter') {
        // 거리를 두고 머물며 쏜다
        if (d < 80) sp = -f.speed * 0.6
        else if (d < 110) sp = 0
        f.cd -= dt
        if (f.cd <= 0 && d < 150) {
          f.cd = 2.8 + this.rand() * 0.8
          const bs = 62
          this.bullets.push({ x: f.x, y: f.y - 4, vx: mx * bs, vy: my * bs, life: 3, dmg: f.dmg * 0.7 })
          this.events.push({ type: 'spit', x: f.x, y: f.y })
        }
      }
      // 로키의 허수아비: 둘레의 적은 주인공 대신 허수아비로 몰려든다 (수호자는 속지 않는다)
      const dc = this.decoy
      if (dc && alive && f.aggro && f.kind !== 'boss' && f.kind !== 'bat' && f.dashT <= 0) {
        const ex = dc.x - f.x
        const ey = dc.y - f.y
        const ed = Math.hypot(ex, ey)
        if (ed < 150) {
          mx = ed > 6 ? ex / ed : 0
          my = ed > 6 ? ey / ed : 0
          sp = f.speed * 1.1
        }
      }
      const ox = mx * sp * dt + f.kx * dt * 6
      const oy = my * sp * dt + f.ky * dt * 6
      if (f.kind === 'bat') {
        f.x += ox
        f.y += oy
      } else {
        this.slide(f, ox, oy)
        // 성소 둘레에는 들어오지 못한다
        for (const s of this.map.shrines) {
          const sx = f.x - s.x
          const sy = f.y - s.y
          const sd = Math.hypot(sx, sy)
          if (sd < SAFE_R && sd > 0) this.slide(f, (sx / sd) * (SAFE_R - sd), (sy / sd) * (SAFE_R - sd))
        }
      }
      f.kx *= Math.pow(0.02, dt)
      f.ky *= Math.pow(0.02, dt)
      f.flash = Math.max(0, f.flash - dt)
      f.phase += dt * f.speed * 0.25
      if (alive && f.aggro && d < f.r + HERO_R) {
        h.hp -= f.dmg * S.armor * dt
        this.touch.amt += f.dmg * S.armor * dt
        this.touch.x = f.x
        this.touch.y = f.y
      }
      // 수호자 몸 안으로 파고들지 못하게 밀어낸다 (닿은 피해는 위에서 이미 받았다)
      if (f.kind === 'boss' && alive && d > 0.01 && d < f.r + HERO_R + 2) {
        const k = f.r + HERO_R + 2 - d
        this.slide(h, ((h.x - f.x) / d) * k, ((h.y - f.y) / d) * k)
      }
      if (f.kind === 'boss' && alive) this.bossAct(f, d, mx, my, dt)
    }
    this.spread(active)
    for (const tg of this.teles) {
      tg.t -= dt
      if (tg.t <= 0) {
        let inside: boolean
        if (tg.shape === 'line') {
          this.events.push({ type: 'beam', x: tg.x, y: tg.y, x2: tg.x2!, y2: tg.y2! })
          inside = tg.dmg > 0 && segDist(h.x, h.y, tg.x, tg.y, tg.x2!, tg.y2!) < tg.r / 2 + HERO_R
        } else {
          this.events.push({ type: 'slam', x: tg.x, y: tg.y, r: tg.r })
          inside = Math.hypot(h.x - tg.x, h.y - tg.y) < tg.r
        }
        if (alive && inside) {
          h.hp -= tg.dmg * S.armor
          this.heroHit(tg.dmg * S.armor, tg.x, tg.y, true)
        }
      }
    }
    this.teles = this.teles.filter((t) => t.t > 0)
    for (const b of this.bullets) {
      b.life -= dt
      b.x += b.vx * dt
      b.y += b.vy * dt
      if (this.safeAt(b.x, b.y)) b.life = 0
      if (alive && Math.hypot(h.x - b.x, h.y - 4 - b.y) < HERO_R + 3) {
        b.life = 0
        // 한 번 맞으면 잠깐은 탄에 다시 맞지 않는다 (부채꼴 얼음이 한꺼번에 박히지 않게)
        if (h.hurt < 0.18) {
          h.hp -= b.dmg * S.armor
          this.heroHit(b.dmg * S.armor, b.x - b.vx, b.y - b.vy, false)
        }
      }
    }
    this.bullets = this.bullets.filter((b) => b.life > 0)
    // 닿아서 받은 피해: 계속 깎이지만, 맞은 티는 모아서 끊어 낸다 (안 그러면 무리 속에서 맞는 줄 모른다)
    if (alive && this.touch.amt > 0 && this.touch.t <= 0) {
      this.heroHit(this.touch.amt, this.touch.x, this.touch.y, false)
      this.touch.amt = 0
      this.touch.t = 0.35
    }
    // 겹침 풀기: 가까이 있는 것끼리만 가볍게
    for (let i = 0; i < active.length; i++) {
      const a = active[i]!
      if (a.hp <= 0) continue
      for (let j = i + 1; j < Math.min(active.length, i + 14); j++) {
        const b = active[j]!
        const dx = b.x - a.x
        const dy = b.y - a.y
        const d = Math.hypot(dx, dy)
        const m = a.r + b.r
        if (d > 0 && d < m) {
          const p = (m - d) / 2 / d
          const wa = a.kind === 'boss' ? 0.1 : 1
          const wb = b.kind === 'boss' ? 0.1 : 1
          this.slide(a, -dx * p * wa, -dy * p * wa)
          this.slide(b, dx * p * wb, dy * p * wb)
        }
      }
    }
    this.foes = this.foes.filter((f) => f.hp > 0)
  }

  private collect(dt: number) {
    const h = this.hero
    for (const g of this.gems) {
      const d = Math.hypot(g.x - h.x, g.y - h.y)
      if (d < 46 * (1 + 0.4 * (this.relics.sleipnir ?? 0))) {
        const k = Math.min(1, dt * 9)
        g.x += (h.x - g.x) * k
        g.y += (h.y - g.y) * k
      }
      if (d < 7) {
        g.got = true
        if (g.relic) this.pickQueue.push(g.relic)
        else {
          this.gainXp(g.v)
          this.events.push({ type: 'gem' })
        }
      }
    }
    // 멀리 두고 온 보석은 사라진다
    this.gems = this.gems.filter((g) => !g.got && Math.abs(g.x - h.x) < 900)
  }

  private gainXp(v: number) {
    this.xp += v
    while (this.xp >= this.need) {
      this.xp -= this.need
      this.level++
      this.need = Math.round(6 + this.level * 3.2)
      // 레벨은 고르기 없이 조금씩 강해진다: 피해, 최대 체력, 조금 회복
      const h = this.hero
      const was = h.max
      h.max = this.base.hp * this.levelHp()
      h.hp = Math.min(h.max, h.hp + (h.max - was) + h.max * 0.15)
      this.events.push({ type: 'levelUp', level: this.level })
    }
  }

  /** 이번 목숨에 이미 시험을 넘긴 유적인가 */
  ruinWon(id: number) {
    return this.ruinsWon.has(id)
  }

  /** 레벨마다 주는 피해 +25% */
  levelMul() {
    return 1 + 0.25 * (this.level - 1)
  }
  /** 레벨마다 최대 체력 +8% */
  levelHp() {
    return 1 + 0.08 * (this.level - 1)
  }

  hurtFoe(f: Foe, amt: number, color: string, canCrit: boolean, src: HitSrc = 'slash') {
    if (f.hp <= 0) return
    this.alert(f)
    const ap = this.relics.idun ?? 0
    const crit = canCrit && this.rand() < 0.12 + 0.06 * ap
    const dealt = crit ? amt * (2 + 0.2 * ap) : amt
    f.hp -= dealt
    f.flash = 0.14
    // 맞은 작은 적은 정말로 조금 밀려난다 (치명타는 더 멀리): 무리 속에 주인공 둘레가 트이게
    if (f.kind !== 'boss') {
      const dx = f.x - this.hero.x
      const dy = f.y - this.hero.y
      const d = Math.hypot(dx, dy)
      const k = (f.kind === 'elite' ? 1 : 3) * (crit ? 2 : 1)
      if (d > 0.01 && d < 80) this.slide(f, (dx / d) * k, (dy / d) * k)
    }
    this.events.push({ type: 'hit', x: f.x, y: f.y - f.r, amt: dealt, crit, color, big: f.kind === 'boss' || f.kind === 'elite', src, boss: f.kind === 'boss' })
    if (f.hp <= 0) this.killFoe(f)
  }

  /** 신앙을 바로 얻는다 (지역·신앙 강화·별 배율) */
  private gainFaith(base: number, region: number, x: number, y: number, big = false) {
    const m = this.meta
    const amt = base * depthFaith(Math.max(1, region)) * (1 + 0.25 * upgradeLevel(m, 'fth')) * starMul(m)
    m.faith += amt
    m.total += amt
    this.lifeFaith += amt
    if (big || this.rand() < 0.35) this.events.push({ type: 'faith', x, y, amt, big })
  }

  private killFoe(f: Foe) {
    f.hp = 0
    this.kills++
    this.lifeKills++
    this.events.push({ type: 'kill', x: f.x, y: f.y, kind: f.kind, id: f.id, region: f.region })
    this.gems.push({ x: f.x, y: f.y, v: f.xp })
    if (f.kind !== 'boss') this.gainFaith((1 + f.xp) * FAITH_PER_KILL, f.region, f.x, f.y)
    if (f.kind === 'elite' && f.relic) {
      this.relicTaken.add(f.pack)
      this.gems.push({ x: f.x + 4, y: f.y, v: 0, relic: 'elite' })
    }
    if (f.kind === 'boss') this.guardianDown(f)
    // 사냥의 승리: 피 흘리던 적을 쓰러뜨리면 체력 2% 회복
    if (this.syn.huntVictory && f.bleedT > 0) this.hero.hp = Math.min(this.hero.max, this.hero.hp + this.hero.max * 0.02)
    const dr = this.relics.draupnir
    if (dr && f.kind !== 'boss' && ((this.syn.goldStone && f.stone > 0) || this.rand() < 0.1 + 0.06 * dr)) this.goldRing(f.x, f.y)
    // 하데스의 투구: 넋이 빠져나와 가장 가까운 다른 적에게 날아간다
    const hd = this.relics.hades
    if (hd && f.kind !== 'boss' && this.rand() < 0.2 + 0.12 * hd) {
      const o = this.nearest(f, 150, new Set([f.id]))
      if (o) {
        this.shots.push(shot('soul', f, Math.atan2(o.y - f.y, o.x - f.x), 170, 4, this.stats().dmg * 1.6, 1, 1.1, false))
        this.events.push({ type: 'throw', kind: 'soul' })
      }
    }
    if (this.sets.norse4 && this.rand() < 0.25) {
      this.events.push({ type: 'bolt', pts: [[f.x, f.y - 70], [f.x, f.y]] })
      const dmg = this.stats().dmg * 1.2
      for (const o of this.foes) if (o !== f && o.hp > 0 && Math.hypot(o.x - f.x, o.y - f.y) < 30) this.hurtFoe(o, dmg, '#8fd3ff', false, 'storm')
    }
  }

  /** 수호자를 쓰러뜨렸다: 둘레의 적이 흩어지고, 처음이면 별과 새 유물, 그리고 다음 지역의 문이 열린다 */
  private guardianDown(f: Foe) {
    const m = this.meta
    const r = f.region
    this.boss = null
    this.teles = []
    const rest: [number, number][] = []
    for (const o of this.foes) {
      if (o === f || o.hp <= 0 || Math.hypot(o.x - f.x, o.y - f.y) > 240) continue
      o.hp = 0
      rest.push([o.x, o.y])
    }
    this.events.push({ type: 'victory', x: f.x, y: f.y, foes: rest })
    this.gainFaith(GUARDIAN_FAITH, r, f.x, f.y, true)
    this.hero.hp = this.hero.max
    this.gems.push({ x: f.x, y: f.y + 4, v: 0, relic: 'guardian' })
    if (r > m.best) {
      m.best = r
      m.stars++
      this.base = baseStats(m)
      this.events.push({ type: 'unlock', title: '별을 얻었다', name: `★ ${m.stars}`, desc: `모든 피해와 신앙이 영구히 ×${starMul(m).toFixed(2)}`, synergy: false })
      const fresh = RELIC_IDS.filter((id) => RELICS[id].unlock === r).map((id) => RELICS[id].name)
      if (fresh.length) this.events.push({ type: 'unlock', title: '새 유물이 나오기 시작한다', name: fresh.join(', '), desc: '이제 얻는 유물 가운데 나올 수 있다', synergy: false })
      const g = this.map.gates[r - 1]
      if (g) this.events.push({ type: 'gate', region: r, x: g.x, y: g.y })
    }
  }

  /** 쓰러졌다: 잠깐 뒤 마지막 성소에서 다시 일어난다 */
  private fall() {
    const h = this.hero
    h.hp = 0
    this.down = 3.4
    this.picking = null
    this.pickQueue = []
    this.reveal = 0
    if (this.trial) for (const f of this.foes) f.trial = false
    this.trial = null
    this.teles = []
    this.bullets = []
    if (this.boss) {
      this.foes = this.foes.filter((f) => f !== this.boss)
      this.boss = null
    }
    // 첫 쓰러짐 선물: 가장 싼 강화 하나는 바로 바칠 수 있게 신앙을 채워 준다
    let gift = 0
    const m = this.meta
    if (!m.gift) {
      m.gift = true
      const cheap = Math.min(...UPGRADES.filter((u) => upgradeLevel(m, u.id) < u.max).map((u) => costOf(m, u)))
      if (Number.isFinite(cheap) && m.faith < cheap) {
        gift = Math.ceil(cheap - m.faith)
        m.faith += gift
        m.total += gift
      }
    }
    this.events.push({ type: 'down', t: this.lifeT, kills: this.lifeKills, faith: Math.floor(this.lifeFaith), level: this.level, region: this.region, gift })
  }

  /**
   * 수호자의 공격: 모두 내리찍기를 하고, 저마다 고유 공격이 하나씩 있다.
   * 체력이 절반 아래로 내려가면 성나서 더 빠르고 잦아진다.
   */
  private bossAct(f: Foe, d: number, mx: number, my: number, dt: number) {
    const h = this.hero
    if (!f.enraged && f.hp < f.max * 0.5) {
      f.enraged = true
      f.speed *= 1.25
      f.skill = Math.min(f.skill, 1)
      f.turn = 2
      this.events.push({ type: 'enrage', x: f.x, y: f.y, region: f.region })
    }
    // 공격 자세: 예고가 터지는 순간까지 기를 모으고, 터지면 잠깐 움찔한다 (그림만 쓰고 규칙엔 관계없다)
    if (f.cast) {
      f.cast -= dt
      if (f.cast <= 0) {
        f.cast = 0
        f.recoil = RECOIL
        this.strike(f)
      }
    }
    if (f.recoil) f.recoil = Math.max(0, f.recoil - dt)
    if (f.defer) f.defer = Math.max(0, f.defer - dt)
    if (f.wind > 0 || f.dashT > 0) return
    f.slam -= dt
    f.skill -= dt
    if (f.skill <= 0 && d < 190) {
      f.skill = (f.enraged ? 3.6 : 5.6) + this.rand()
      f.slam = Math.max(f.slam, 1.4)
      const kind = (['charge', 'ice', 'beam', 'spin', 'fire'] as const)[(f.region - 1) % 5]!
      // 수호자마다 기술 둘을 번갈아 쓰고, 성나면 셋째 기술이 더해진다
      const moves = f.enraged ? 3 : 2
      const move = f.turn++ % moves
      this.events.push({ type: 'bossSkill', x: f.x, y: f.y, kind })
      const n0 = this.teles.length
      const b0 = this.bullets.length
      const l0 = this.later.length
      this.bossMove(f, kind, move, mx, my)
      const deep = ((f.region - 1) % 10) + 1
      // 예고 없이 바로 쏘는 기술도 잠깐 기를 모은 뒤에 쏜다 (기 모으는 자세를 보고 피할 틈)
      if (this.teles.length === n0 && f.wind <= 0) this.defer(f, b0, l0, WINDUP)
      this.pose(f, deep > 5 && move === 0 ? `d${deep}` : kind, n0, mx, my)
      return
    }
    if (f.slam <= 0 && d < 140) {
      f.slam = f.enraged ? 2.6 : 3.4
      this.teles.push({ x: h.x, y: h.y, r: 34, t: 0.9, total: 0.9, dmg: f.dmg * 3 })
      this.pose(f, 'slam', this.teles.length - 1, mx, my)
    }
  }

  /** 수호자의 공격 자세를 정한다: 새 예고가 있으면 가장 먼저 터지는 때까지 기를 모으고, 없으면 바로 내지른다 */
  private pose(f: Foe, kind: string, n0: number, mx: number, my: number) {
    let t = f.wind > 0 ? f.wind : (f.defer ?? 0) > 0 ? f.defer! : Infinity
    for (let i = n0; i < this.teles.length; i++) t = Math.min(t, this.teles[i]!.t)
    f.castKind = kind
    f.lx = mx
    f.ly = my
    if (t === Infinity) {
      f.cast = 0
      f.recoil = RECOIL
      this.strike(f)
    } else {
      f.cast = f.castT = Math.min(1.6, t)
      f.recoil = 0
    }
  }

  /** 내지른 순간을 알린다 */
  private strike(f: Foe) {
    this.events.push({ type: 'bossStrike', x: f.x, y: f.y, region: f.region, kind: f.castKind ?? 'slam', lx: f.lx ?? 0, ly: f.ly ?? 1 })
  }

  /** 방금 쏜 탄과 뒤이을 일을 wait초 미룬다: 탄은 그때의 수호자 자리에서 나간다 */
  private defer(f: Foe, b0: number, l0: number, wait: number) {
    const shots = this.bullets.splice(b0)
    for (let i = l0; i < this.later.length; i++) this.later[i]!.t += wait
    if (shots.length) {
      const ox = f.x
      const oy = f.y
      this.later.push({
        t: wait,
        f: () => {
          if (f.hp <= 0 || this.down > 0) return
          for (const b of shots) {
            b.x += f.x - ox
            b.y += f.y - oy
            this.bullets.push(b)
          }
        },
      })
    }
    f.defer = wait
  }

  /** 수호자 기술 하나: move 0은 고유 기술, 1은 둘째 기술, 2는 성났을 때만 쓰는 기술 */
  private bossMove(f: Foe, kind: 'charge' | 'ice' | 'beam' | 'spin' | 'fire', move: number, mx: number, my: number) {
    const h = this.hero
    const a0 = Math.atan2(my, mx)
    // 새로 더한 기술(둘째·셋째)은 고유 기술보다 약하게: 피하는 법을 익힐 틈
    const soft = move === 0 ? 1 : 0.6
    const orb = (a: number, sp: number, k?: BulletKind) => this.bullets.push({ x: f.x, y: f.y - 10, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 3.4, dmg: f.dmg * 0.8 * soft, kind: k ?? BOSS_SHOT[((f.region - 1) % 10) + 1] })
    const circle = (x: number, y: number, r: number, t: number, k = 2.4) => this.teles.push({ x, y, r, t, total: t, dmg: f.dmg * k * soft })
    // 6~10번째 수호자는 첫 기술이 저마다 새것이다 (앞 다섯의 기술은 둘째·셋째로 물려받는다)
    const deep = ((f.region - 1) % 10) + 1
    if (deep > 5 && move === 0) {
      if (deep === 6) {
        // 밤숲의 사슴뿔 현자: 뿌리 덫이 주인공 자리에서 열십자로 뻗어 나간다
        circle(h.x, h.y, 22, 0.9)
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2 + Math.PI / 4
          for (let i = 1; i <= 3; i++) circle(h.x + Math.cos(a) * 34 * i, h.y + Math.sin(a) * 24 * i, 18, 0.9 + i * 0.2)
        }
      } else if (deep === 7) {
        // 베르겔미르: 얼음 감옥, 한 곳만 트인 고리가 닫히고 가운데가 얼어붙는다
        const gap = Math.floor(this.rand() * 8)
        for (let i = 0; i < 8; i++) {
          if (i === gap) continue
          const a = (i / 8) * Math.PI * 2
          circle(h.x + Math.cos(a) * 52, h.y + Math.sin(a) * 38, 20, 1.0)
        }
        circle(h.x, h.y, 34, 1.5, 2.8)
      } else if (deep === 8) {
        // 트리톤: 해일, 물결 세 줄이 수호자 앞에서 차례로 밀려온다
        const px = -my
        const py = mx
        for (let i = 0; i < 3; i++) {
          const cx = f.x + mx * (40 + i * 50)
          const cy = f.y + my * (40 + i * 50)
          const t = 0.8 + i * 0.3
          this.teles.push({ shape: 'line', x: cx - px * 110, y: cy - py * 110, x2: cx + px * 110, y2: cy + py * 110, r: 14, t, total: t, dmg: f.dmg * 2.6 })
        }
      } else if (deep === 9) {
        // 닉스: 별빛 소용돌이, 구슬이 돌며 퍼져 나간다
        const spin = this.rand() < 0.5 ? -1 : 1
        for (let k = 0; k < 16; k++) this.later.push({ t: k * 0.08, f: () => { orb(a0 + spin * k * 0.8, 72); orb(a0 + spin * k * 0.8 + Math.PI, 72) } })
      } else {
        // 요르문간드: 독 숨결, 세 갈래 띠가 부채처럼 퍼진다
        for (let i = -1; i <= 1; i++) {
          const a = a0 + i * 0.42
          this.teles.push({ shape: 'line', x: f.x, y: f.y - 14, x2: f.x + Math.cos(a) * 210, y2: f.y - 14 + Math.sin(a) * 210, r: 18, t: 1.1, total: 1.1, dmg: f.dmg * 2.8 })
        }
      }
      return
    }
    if (kind === 'charge') {
      if (move === 0) {
        // 트롤 왕: 주인공 쪽으로 띠를 그어 보이고 내달린다 (부딪히면 몸통 피해)
        f.vx = mx
        f.vy = my
        f.wind = 0.8
        this.teles.push({ shape: 'line', x: f.x, y: f.y, x2: f.x + mx * 150, y2: f.y + my * 150, r: 30, t: 0.8, total: 0.8, dmg: 0 })
      } else if (move === 1) {
        // 바위 던지기: 주인공 둘레에 차례로 떨어진다
        for (let i = 0; i < 3; i++) {
          const a = this.rand() * Math.PI * 2
          const rr = i === 0 ? 0 : 30 + this.rand() * 30
          circle(h.x + Math.cos(a) * rr, h.y + Math.sin(a) * rr * 0.7, 22, 1.0 + i * 0.25)
        }
      } else {
        // 땅 구르기: 둘레를 크게 내리치고 돌 조각이 사방으로 튄다
        circle(f.x, f.y, 70, 1.1, 2.6)
        this.later.push({ t: 1.1, f: () => { for (let i = 0; i < 10; i++) orb((i / 10) * Math.PI * 2, 80) } })
      }
    } else if (kind === 'ice') {
      if (move === 0) {
        // 서리 거인: 부채꼴로 얼음 조각을 흩뿌린다
        const n = f.enraged ? 7 : 5
        for (let i = 0; i < n; i++) orb(a0 + (i - (n - 1) / 2) * 0.28, 70, 'ice')
      } else if (move === 1) {
        // 얼음 송곳: 주인공 쪽으로 한 줄로 차례차례 솟는다
        for (let i = 0; i < 5; i++) circle(f.x + mx * (40 + i * 34), f.y + my * (40 + i * 34), 20, 0.7 + i * 0.18)
      } else {
        // 눈보라 고리: 사방으로 얼음 조각 두 겹
        for (let i = 0; i < 12; i++) orb((i / 12) * Math.PI * 2, 60, 'ice')
        this.later.push({ t: 0.6, f: () => { for (let i = 0; i < 12; i++) orb(((i + 0.5) / 12) * Math.PI * 2, 60, 'ice') } })
      }
    } else if (kind === 'beam') {
      const len = 230
      if (move === 0) {
        // 탈로스: 눈에서 곧은 빛줄기를 쏜다 (예고 뒤 한 번에)
        this.teles.push({ shape: 'line', x: f.x, y: f.y - 18, x2: f.x + mx * len, y2: f.y - 18 + my * len, r: 16, t: 1.0, total: 1.0, dmg: f.dmg * 3.2 })
      } else if (move === 1) {
        // 발 구르기: 주인공 자리와 양옆에 땅이 꺼진다
        circle(h.x, h.y, 30, 0.9, 2.8)
        circle(h.x - 50, h.y + 10, 26, 1.2, 2.8)
        circle(h.x + 50, h.y - 10, 26, 1.2, 2.8)
      } else {
        // 쓸어 내리는 빛: 빛줄기 다섯 가닥이 한쪽에서 다른 쪽으로 차례로
        const side = this.rand() < 0.5 ? -1 : 1
        for (let i = 0; i < 5; i++) {
          const a = a0 + side * (i - 2) * 0.32
          const t = 0.9 + i * 0.22
          this.teles.push({ shape: 'line', x: f.x, y: f.y - 18, x2: f.x + Math.cos(a) * len, y2: f.y - 18 + Math.sin(a) * len, r: 14, t, total: t, dmg: f.dmg * 3 * soft })
        }
      }
    } else if (kind === 'spin') {
      if (move === 0) {
        // 타나토스: 낫을 크게 휘둘러 둘레를 베고, 해골 졸개를 부른다
        circle(f.x, f.y, 62, 1.1, 2.6)
        const n = f.enraged ? 5 : 3
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2
          const e = this.addFoe('grunt', f.x + Math.cos(a) * 46, f.y + Math.sin(a) * 30, f.region, 0, 0)
          e.aggro = true
        }
      } else if (move === 1) {
        // 넋 구슬: 세 갈래로 두 번
        for (let k = 0; k < 2; k++) this.later.push({ t: k * 0.5, f: () => { for (let i = -1; i <= 1; i++) orb(Math.atan2(h.y - f.y, h.x - f.x) + i * 0.3, 85) } })
      } else {
        // 큰 낫 돌개: 더 넓게 베고, 베는 순간 넋 구슬이 사방으로 흩어진다
        circle(f.x, f.y, 84, 1.3, 2.4)
        this.later.push({ t: 1.3, f: () => { for (let i = 0; i < 8; i++) orb((i / 8) * Math.PI * 2 + 0.2, 70) } })
      }
    } else {
      if (move === 0) {
        // 수르트: 주인공 둘레 여러 곳에 차례로 불기둥이 솟는다
        const n = f.enraged ? 6 : 4
        for (let i = 0; i < n; i++) {
          const a = this.rand() * Math.PI * 2
          const rr = i === 0 ? 0 : 26 + this.rand() * 40
          circle(h.x + Math.cos(a) * rr, h.y + Math.sin(a) * rr * 0.7, 24, 1.0 + i * 0.15, 2.2)
        }
      } else if (move === 1) {
        // 불칼 내려치기: 주인공 쪽으로 넓은 불길
        this.teles.push({ shape: 'line', x: f.x, y: f.y, x2: f.x + mx * 200, y2: f.y + my * 200, r: 24, t: 1.0, total: 1.0, dmg: f.dmg * 3 * soft })
      } else {
        // 불의 고리: 수르트 둘레 여덟 곳에 불기둥, 가운데는 안전
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2
          circle(f.x + Math.cos(a) * 80, f.y + Math.sin(a) * 56, 26, 1.1, 2.4)
        }
      }
    }
  }

  private applyBleed(f: Foe, dmg: number) {
    const lv = this.relics.fenrir ?? 1
    f.bleed = Math.max(f.bleed, dmg * (0.2 + 0.2 * lv))
    f.bleedT = 3
  }

  nearest(p: { x: number; y: number }, range: number, skip?: Set<number>): Foe | null {
    let best: Foe | null = null
    let bd = range
    for (const f of this.foes) {
      if (f.hp <= 0 || skip?.has(f.id)) continue
      const d = Math.hypot(p.x - f.x, p.y - f.y) - f.r
      if (d < bd) {
        bd = d
        best = f
      }
    }
    return best
  }
}

function shot(kind: Shot['kind'], from: { x: number; y: number }, a: number, speed: number, r: number, dmg: number, pierce: number, life: number, bleed: boolean): Shot {
  return { kind, x: from.x, y: from.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r, dmg, pierce, life, bleed, hit: new Set() }
}

/** 점 (px,py)에서 선분까지의 거리 */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax
  const vy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1)))
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t))
}
