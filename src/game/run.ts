import { MAX_RELIC_LEVEL, MAX_RELICS, RELIC_IDS, RELICS, SETS, SYNERGIES, type RelicId, type SynergyDef, type SynergyKey } from '../data/relics'
import { FAITH_PER_KILL, FOES, GUARDIAN_FAITH, bossHp, depthDef, depthDmg, depthFaith, depthHp, type FoeKind } from '../data/world'
import { buildMap, isWalk, regionName, regionOf, regionX0, REGION_W, type Lair, type Pack, type WorldMap } from './map'
import { baseStats, relicUnlocked, starMul, upgradeLevel, type Meta } from './meta'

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
  /** 돌진·쏘기 대기, 돌진 준비(>0이면 멈칫), 한 방향으로 움직일 때의 속도 */
  cd: number
  wind: number
  dashT: number
  vx: number
  vy: number
}

/** 적이 쏜 것 */
export interface Bullet {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  dmg: number
}

export interface Shot {
  kind: 'spear' | 'arrow' | 'wave'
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
  chest?: boolean
  got?: boolean
}

/** 수호자의 내리찍기 예고: 시간이 다 되면 그 원 안에 있으면 맞는다 */
export interface Telegraph {
  x: number
  y: number
  r: number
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
  | { type: 'hurt' }
  | { type: 'gem' }
  | { type: 'chest' }
  | { type: 'levelUp' }
  | { type: 'relic'; id: RelicId; level: number }
  | { type: 'unlock'; title: string; name: string; desc: string; synergy: boolean }
  | { type: 'boss'; name: string; region: number; x: number; y: number }
  | { type: 'bossLeave' }
  | { type: 'victory'; x: number; y: number; foes: [number, number][] }
  | { type: 'slam'; x: number; y: number; r: number }
  | { type: 'spit'; x: number; y: number }
  | { type: 'dash'; id: number }
  | { type: 'shrine'; region: number; first: boolean; x: number; y: number }
  | { type: 'region'; region: number; name: string }
  | { type: 'gate'; region: number; x: number; y: number }
  | { type: 'faith'; x: number; y: number; amt: number; big: boolean }
  | { type: 'ambush'; x: number; y: number }
  | { type: 'down' }
  | { type: 'revive'; x: number; y: number }
  | { type: 'travel'; x: number; y: number }

/** 무엇에 맞았나 (맞은 자리 연출을 고르는 데 쓴다) */
export type HitSrc = 'slash' | 'bolt' | 'ring' | 'spear' | 'arrow' | 'wave' | 'bleed' | 'storm'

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
  foes: Foe[] = []
  gems: Gem[] = []
  shots: Shot[] = []
  bullets: Bullet[] = []
  teles: Telegraph[] = []
  relics: Partial<Record<RelicId, number>> = {}
  sets: Record<string, boolean> = {}
  syn: Partial<Record<SynergyKey, boolean>> = {}
  events: RunEvent[] = []
  level = 1
  xp = 0
  need = 6
  pendingPicks = 0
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
  /** 바깥에서 매 걸음 넣는 이동 방향 */
  move = { x: 0, y: 0 }
  /** 떠도는 적이 나타나는 거리: 화면 대각선의 반보다 조금 멀리 (바깥에서 화면 크기로 맞춘다) */
  spawnRadius = 210
  /** 수호자가 나타날 거리 (화면 안) */
  bossSpot = { r: 110 }
  readonly map: WorldMap

  private cds: Partial<Record<string, number>> = {}
  private atk = 0
  /** 이번 목숨에 깨어난 무리, 남은 수 */
  private woke = new Set<number>()
  private left = new Map<number, number>()
  private ambushed = new Set<number>()
  /** 달아났다 돌아와도 수호자의 깎인 체력은 남는다 (이번 목숨 동안) */
  private bossHp = new Map<number, number>()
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
    h.face = 0
    this.region = regionOf(h.x)
    this.relics = {}
    this.sets = {}
    this.syn = {}
    this.cds = {}
    this.level = 1
    this.xp = 0
    this.need = 6
    this.pendingPicks = 0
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
    this.wanderT = 4
    this.swarmT = 30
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
    this.hero.max = this.base.hp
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
    const dmg = this.base.dmg * (1 + 0.3 * (r.megingjord ?? 0))
    const aspd = this.base.aspd * (1 + 0.15 * (r.hermes ?? 0)) * (this.sets.norse2 ? 1.2 : 1)
    return {
      dmg,
      interval: 0.75 / aspd,
      speed: 68 * (1 + 0.15 * (r.hermes ?? 0)),
      reach: 26 * (1 + 0.1 * (r.megingjord ?? 0)),
      armor: Math.max(0.35, 1 - 0.12 * (r.aegis ?? 0)),
      cdMul: this.sets.greek4 ? 0.7 : 1,
      regen: this.sets.greek2 ? 0.015 : 0,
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
        if (!quiet) this.events.push({ type: 'unlock', title: '시너지 발현', name: s.name, desc: s.desc, synergy: true })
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

  choose(o: PickOption) {
    if (o.id === 'heal') this.hero.hp = Math.min(this.hero.max, this.hero.hp + this.hero.max * 0.4)
    else this.addRelic(o.id)
    this.picking = null
  }

  // ===== 한 걸음 =====
  step(dt: number) {
    if (this.picking) return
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
    if (this.pendingPicks > 0) {
      this.pendingPicks--
      this.picking = this.options()
      this.events.push({ type: 'levelUp' })
    }
  }

  /** 막힌 곳인가: 걸을 수 없는 땅, 또는 닫힌 문 너머 */
  blocked(x: number, y: number) {
    return x > this.limitX || !isWalk(this.map, x, y)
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
        this.bossHp.set(r, this.boss.hp)
        this.foes = this.foes.filter((f) => f !== this.boss)
        this.boss = null
        this.teles = []
        this.events.push({ type: 'bossLeave' })
      }
    }
    // 에워싸는 싸움터
    for (const a of this.map.ambushes) {
      if (a.region !== r || this.ambushed.has(a.id) || Math.hypot(a.x - h.x, a.y - h.y) > a.r) continue
      this.ambushed.add(a.id)
      this.events.push({ type: 'ambush', x: h.x, y: h.y })
      this.ring(r > 2 ? 'runner' : 'grunt', 14 + r * 2, 0.6)
    }
  }

  private wakeBoss(lair: Lair) {
    const h = this.hero
    // 주인공과 터 가운데 사이, 화면 안 가까운 곳에서 땅을 뚫고 나온다
    const a = Math.atan2(lair.y - h.y, lair.x - h.x)
    let x = h.x + Math.cos(a) * this.bossSpot.r
    let y = h.y + Math.sin(a) * this.bossSpot.r
    if (this.blocked(x, y)) {
      x = lair.x
      y = lair.y
    }
    const b = this.addFoe('boss', x, y, lair.region, 1, 0)
    b.hp = this.bossHp.get(lair.region) ?? b.hp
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
      this.addFoe(p.kinds[i]!, x, y, p.region, p.p, p.id)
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
    const hp = kind === 'boss' ? def.hp * bossHp(d) : def.hp * depthHp(d) * (1 + 0.9 * p)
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
          const k = 3 / Math.max(1, Math.hypot(o.x - h.x, o.y - h.y))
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
    if (r.mjolnir && ready('mjolnir', 2.0)) this.chain(h, 2 + r.mjolnir, S.dmg * 1.4)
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
        this.shots.push(shot('spear', h, a, 230, 4, S.dmg * (1.6 + 0.6 * r.gungnir), 99, 1.1, false))
        this.events.push({ type: 'throw', kind: 'spear' })
      }
    }
    if (r.apollo && ready('apollo', 1.1)) {
      const sun = !!this.syn.sunSpear
      const near = this.foes.filter((f) => f.hp > 0 && Math.hypot(f.x - h.x, f.y - h.y) < 160)
      for (let i = 0; i < r.apollo && near.length; i++) {
        const f = near[Math.floor(this.rand() * near.length)]!
        const a = Math.atan2(f.y - h.y, f.x - h.x)
        this.shots.push(shot('arrow', h, a, 200, 2, S.dmg * 1.1 * (sun ? 1.5 : 1), sun ? 4 : 1, 1.0, false))
      }
      if (near.length) this.events.push({ type: 'throw', kind: 'arrow' })
    }
    if (r.trident && ready('trident', 2.8)) {
      const n = 2 + r.trident
      const off = this.rand() * Math.PI
      for (let i = 0; i < n; i++) this.shots.push(shot('wave', h, off + (i * Math.PI * 2) / n, 110, 6, S.dmg * 1.5, 99, 1.4, !!this.syn.bloodTide))
      this.events.push({ type: 'throw', kind: 'wave' })
    }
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
        this.hurtFoe(f, s.dmg, s.kind === 'wave' ? '#5ad1c6' : s.kind === 'spear' ? '#8fd3ff' : '#ffe08a', false, s.kind)
        if (--s.pierce <= 0) {
          s.life = 0
          break
        }
      }
    }
    this.shots = this.shots.filter((s) => s.life > 0)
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
        if (h.hurt <= 0) this.events.push({ type: 'hurt' })
        h.hurt = 0.25
      }
      if (f.kind === 'boss' && alive) {
        f.slam -= dt
        if (f.slam <= 0 && d < 140) {
          f.slam = 3.4
          this.teles.push({ x: h.x, y: h.y, r: 34, t: 0.9, total: 0.9, dmg: f.dmg * 3 })
        }
      }
    }
    for (const tg of this.teles) {
      tg.t -= dt
      if (tg.t <= 0) {
        this.events.push({ type: 'slam', x: tg.x, y: tg.y, r: tg.r })
        if (alive && Math.hypot(h.x - tg.x, h.y - tg.y) < tg.r) {
          h.hp -= tg.dmg * S.armor
          h.hurt = 0.4
          this.events.push({ type: 'hurt' })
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
        h.hp -= b.dmg * S.armor
        h.hurt = 0.3
        this.events.push({ type: 'hurt' })
      }
    }
    this.bullets = this.bullets.filter((b) => b.life > 0)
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
      if (d < 46) {
        const k = Math.min(1, dt * 9)
        g.x += (h.x - g.x) * k
        g.y += (h.y - g.y) * k
      }
      if (d < 7) {
        g.got = true
        if (g.chest) {
          this.pendingPicks++
          this.events.push({ type: 'chest' })
        } else {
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
      this.pendingPicks++
    }
  }

  hurtFoe(f: Foe, amt: number, color: string, canCrit: boolean, src: HitSrc = 'slash') {
    if (f.hp <= 0) return
    this.alert(f)
    const crit = canCrit && this.rand() < 0.12
    const dealt = crit ? amt * 2 : amt
    f.hp -= dealt
    f.flash = 0.08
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
    this.events.push({ type: 'kill', x: f.x, y: f.y, kind: f.kind, id: f.id, region: f.region })
    this.gems.push({ x: f.x, y: f.y, v: f.xp })
    if (f.kind !== 'boss') this.gainFaith((1 + f.xp) * FAITH_PER_KILL, f.region, f.x, f.y)
    if (f.kind === 'elite') this.gems.push({ x: f.x + 4, y: f.y, v: 0, chest: true })
    if (f.kind === 'boss') this.guardianDown(f)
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
    for (let i = 0; i < 2; i++) this.gems.push({ x: f.x + (i ? 8 : -8), y: f.y + 4, v: 0, chest: true })
    if (r > m.best) {
      m.best = r
      m.stars++
      this.base = baseStats(m)
      this.events.push({ type: 'unlock', title: '별을 얻었다', name: `★ ${m.stars}`, desc: `모든 피해와 신앙이 영구히 ×${starMul(m).toFixed(2)}`, synergy: false })
      const fresh = RELIC_IDS.filter((id) => RELICS[id].unlock === r).map((id) => RELICS[id].name)
      if (fresh.length) this.events.push({ type: 'unlock', title: '새 유물이 나오기 시작한다', name: fresh.join(', '), desc: '레벨이 오를 때 고를 수 있다', synergy: false })
      const g = this.map.gates[r - 1]
      if (g) this.events.push({ type: 'gate', region: r, x: g.x, y: g.y })
    }
  }

  /** 쓰러졌다: 잠깐 뒤 마지막 성소에서 다시 일어난다 */
  private fall() {
    const h = this.hero
    h.hp = 0
    this.down = 2.6
    this.picking = null
    this.pendingPicks = 0
    this.teles = []
    this.bullets = []
    if (this.boss) {
      this.foes = this.foes.filter((f) => f !== this.boss)
      this.boss = null
    }
    this.events.push({ type: 'down' })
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

