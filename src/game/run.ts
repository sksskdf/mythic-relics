import { MAX_RELIC_LEVEL, MAX_RELICS, RELIC_IDS, RELICS, SETS, SYNERGIES, type RelicId, type SynergyDef, type SynergyKey } from '../data/relics'
import { BOSS_AT, ELITE_EVERY, FOES, depthDmg, depthFaith, depthHp, type FoeKind } from '../data/world'
import { baseStats, relicUnlocked, starMul, upgradeLevel, type Meta } from './meta'

/**
 * 원정 한 판. 그림·소리·DOM을 모른다: `step(dt)`로 흐르고, 보여 줄 일은 `events`에 쌓는다.
 * 그래서 봇과 테스트가 화면 없이 그대로 돌린다.
 */

export const WORLD = 1200
export const HERO_R = 5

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
  | { type: 'kill'; x: number; y: number; kind: FoeKind; id: number }
  | { type: 'bolt'; pts: [number, number][] }
  | { type: 'ring'; x: number; y: number; r: number }
  | { type: 'throw'; kind: Shot['kind'] }
  | { type: 'hurt' }
  | { type: 'gem' }
  | { type: 'chest' }
  | { type: 'levelUp' }
  | { type: 'relic'; id: RelicId; level: number }
  | { type: 'unlock'; title: string; name: string; desc: string; synergy: boolean }
  | { type: 'boss'; name: string; x: number; y: number }
  | { type: 'victory'; x: number; y: number; foes: [number, number][] }
  | { type: 'slam'; x: number; y: number; r: number }
  | { type: 'spit'; x: number; y: number }
  | { type: 'dash'; id: number }
  | { type: 'end'; win: boolean }

/** 무엇에 맞았나 (맞은 자리 연출을 고르는 데 쓴다) */
export type HitSrc = 'slash' | 'bolt' | 'ring' | 'spear' | 'arrow' | 'wave' | 'bleed' | 'storm'

export interface PickOption {
  id: RelicId | 'heal'
  level: number
  synergy: SynergyDef | null
}

export interface RunResult {
  win: boolean
  gain: number
  time: number
  kills: number
  relics: number
  notes: string[]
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
  t = 0
  kills = 0
  hero = { x: WORLD / 2, y: WORLD / 2, hp: 100, max: 100, face: 0, moving: false, walk: 0, hurt: 0 }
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
  /** 지금 고르는 중인 유물 (있으면 원정이 멈춘다) */
  picking: PickOption[] | null = null
  boss: Foe | null = null
  bossDown = false
  over = false
  result: RunResult | null = null
  /** 바깥에서 매 걸음 넣는 이동 방향 */
  move = { x: 0, y: 0 }
  /** 바깥에서 넣는 "멈춰 있는 동안 둘레를 넓게 본다" 같은 시야 반경: 적이 나오는 거리 */
  spawnRadius = 210
  /** 수호자가 나타날 거리와 방향 (화면 안, 위쪽 알림 띠를 피해 옆이나 아래) */
  bossSpot = { r: 120, side: true }

  private cds: Partial<Record<string, number>> = {}
  private atk = 0
  private spawnT = 0
  private nextElite = ELITE_EVERY
  private nextRing = 10
  private nextSwarm = 16
  private opened = false
  private later: { t: number; f: () => void }[] = []
  private nextId = 1
  private readonly base: ReturnType<typeof baseStats>

  constructor(
    readonly meta: Meta,
    readonly depth: number,
    private readonly rand: () => number = Math.random,
  ) {
    this.base = baseStats(meta)
    this.hero.hp = this.hero.max = this.base.hp
    const pool = RELIC_IDS.filter((id) => relicUnlocked(meta, id))
    for (let i = 0; i < upgradeLevel(meta, 'start'); i++) {
      const free = pool.filter((id) => !this.relics[id])
      if (free.length) this.addRelic(free[Math.floor(this.rand() * free.length)]!, true)
    }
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
    if (this.over || this.picking) return
    const h = this.hero
    const S = this.stats()
    this.t += dt

    // 이동
    const ml = Math.hypot(this.move.x, this.move.y)
    h.moving = ml > 0.05
    if (h.moving) {
      const k = Math.min(1, ml)
      h.x += (this.move.x / ml) * S.speed * k * dt
      h.y += (this.move.y / ml) * S.speed * k * dt
      h.walk += dt * 8
    }
    h.x = clamp(h.x, 20, WORLD - 20)
    h.y = clamp(h.y, 20, WORLD - 20)
    if (S.regen) h.hp = Math.min(h.max, h.hp + h.max * S.regen * dt)
    h.hurt = Math.max(0, h.hurt - dt)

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
      h.hp = 0
      this.finish(false)
      return
    }
    if (this.pendingPicks > 0 && !this.over) {
      this.pendingPicks--
      this.picking = this.options()
      this.events.push({ type: 'levelUp' })
    }
  }

  private spawn(dt: number) {
    // 시작하자마자 둘레를 에워싼다
    if (!this.opened) {
      this.opened = true
      this.ring('grunt', 18)
    }
    this.spawnT -= dt
    if (this.spawnT <= 0) {
      this.spawnT = Math.max(0.16, 0.42 - this.t / 300)
      const n = 1 + Math.floor(this.t / 24)
      for (let i = 0; i < n; i++) {
        const roll = this.rand()
        this.addFoe(this.t > 25 && roll < 0.1 ? 'brute' : this.t > 12 && roll < 0.16 ? 'shooter' : roll < 0.42 ? 'runner' : 'grunt')
      }
    }
    // 잠깐씩 사방에서 한꺼번에 몰려온다
    if (this.t >= this.nextRing && this.t < BOSS_AT) {
      this.ring(this.t > 60 ? 'runner' : 'grunt', 14 + Math.floor(this.t / 10))
      this.nextRing += this.t < 60 ? 13 : 25
    }
    // 박쥐 떼가 한쪽에서 몰려와 훑고 지나간다
    if (this.t >= this.nextSwarm && this.t < BOSS_AT) {
      this.swarm(9 + Math.floor(this.t / 12))
      this.nextSwarm += 30
    }
    if (this.t >= this.nextElite && this.t < BOSS_AT) {
      this.addFoe('elite')
      this.nextElite += ELITE_EVERY
    }
    if (this.t >= BOSS_AT && !this.boss && !this.bossDown) {
      // 화면 안 가까운 곳에 나타나고, 둘레의 졸개를 밀어낸다
      const r0 = this.spawnRadius
      this.spawnRadius = this.bossSpot.r
      const b = this.addFoe('boss', this.bossSpot.side ? (this.rand() < 0.5 ? 0 : Math.PI) : Math.PI / 2)
      this.spawnRadius = r0
      this.boss = b
      for (const f of this.foes) {
        if (f === b) continue
        const dx = f.x - b.x
        const dy = f.y - b.y
        const d = Math.hypot(dx, dy)
        if (d < 80) {
          const k = (80 - d) / Math.max(d, 1)
          f.x = clamp(f.x + dx * k, 4, WORLD - 4)
          f.y = clamp(f.y + dy * k, 4, WORLD - 4)
        }
      }
      this.events.push({ type: 'boss', name: '', x: b.x, y: b.y })
    }
  }

  /** 주인공을 빙 둘러 n마리를 한꺼번에 놓는다 */
  private ring(kind: FoeKind, n: number) {
    const off = this.rand() * Math.PI * 2
    for (let i = 0; i < n; i++) this.addFoe(kind, off + (i / n) * Math.PI * 2)
  }

  private swarm(n: number) {
    const h = this.hero
    const a = this.rand() * Math.PI * 2
    const dir = a + Math.PI
    for (let i = 0; i < n; i++) {
      const f = this.addFoe('bat', a)
      const side = (i - n / 2) * 7
      f.x = clamp(f.x + Math.cos(a + Math.PI / 2) * side + (this.rand() - 0.5) * 16, 4, WORLD - 4)
      f.y = clamp(f.y + Math.sin(a + Math.PI / 2) * side + (this.rand() - 0.5) * 16, 4, WORLD - 4)
      // 주인공 쪽을 겨냥하되 살짝 흩어진다
      const aim = Math.atan2(h.y - f.y, h.x - f.x) * 0.5 + dir * 0.5 + (this.rand() - 0.5) * 0.2
      f.vx = Math.cos(aim) * f.speed
      f.vy = Math.sin(aim) * f.speed
      f.cd = 7
    }
  }

  addFoe(kind: FoeKind, angle?: number): Foe {
    const d = this.depth
    const def = FOES[kind]
    const a = angle ?? this.rand() * Math.PI * 2
    const h = this.hero
    const x = clamp(h.x + Math.cos(a) * this.spawnRadius, 4, WORLD - 4)
    const y = clamp(h.y + Math.sin(a) * this.spawnRadius, 4, WORLD - 4)
    const grow = 1 + this.t / 45
    const hp = def.hp * depthHp(d) * (kind === 'boss' ? 1 : grow)
    const f: Foe = {
      id: this.nextId++,
      kind,
      x,
      y,
      hp,
      max: hp,
      speed: def.speed * (0.9 + this.rand() * 0.2),
      r: def.r,
      dmg: def.dmg * depthDmg(d) * (1 + this.t / 60),
      xp: def.xp,
      bleed: 0,
      bleedT: 0,
      flash: 0,
      kx: 0,
      ky: 0,
      phase: this.rand() * 10,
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
    for (const f of this.foes) {
      if (f.hp <= 0) continue
      if (f.bleedT > 0) {
        f.bleedT -= dt
        f.hp -= f.bleed * dt
        if (f.hp <= 0) {
          this.killFoe(f)
          continue
        }
      }
      const dx = h.x - f.x
      const dy = h.y - f.y
      const d = Math.hypot(dx, dy) || 1
      let mx = dx / d
      let my = dy / d
      let sp = f.speed
      if (f.kind === 'bat') {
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
      f.x += mx * sp * dt + f.kx * dt * 6
      f.y += my * sp * dt + f.ky * dt * 6
      f.kx *= Math.pow(0.02, dt)
      f.ky *= Math.pow(0.02, dt)
      f.flash = Math.max(0, f.flash - dt)
      f.phase += dt * f.speed * 0.25
      if (d < f.r + HERO_R) {
        h.hp -= f.dmg * S.armor * dt
        if (h.hurt <= 0) this.events.push({ type: 'hurt' })
        h.hurt = 0.25
      }
      if (f.kind === 'boss') {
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
        if (Math.hypot(h.x - tg.x, h.y - tg.y) < tg.r) {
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
      if (Math.hypot(h.x - b.x, h.y - 4 - b.y) < HERO_R + 3) {
        b.life = 0
        h.hp -= b.dmg * S.armor
        h.hurt = 0.3
        this.events.push({ type: 'hurt' })
      }
    }
    this.bullets = this.bullets.filter((b) => b.life > 0)
    // 겹침 풀기: 가까운 것끼리만 가볍게
    const live = this.foes.filter((f) => f.hp > 0)
    for (let i = 0; i < live.length; i++) {
      const a = live[i]!
      for (let j = i + 1; j < Math.min(live.length, i + 14); j++) {
        const b = live[j]!
        const dx = b.x - a.x
        const dy = b.y - a.y
        const d = Math.hypot(dx, dy)
        const m = a.r + b.r
        if (d > 0 && d < m) {
          const p = (m - d) / 2 / d
          const wa = a.kind === 'boss' ? 0.1 : 1
          const wb = b.kind === 'boss' ? 0.1 : 1
          a.x -= dx * p * wa
          a.y -= dy * p * wa
          b.x += dx * p * wb
          b.y += dy * p * wb
        }
      }
    }
    this.foes = live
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
    this.gems = this.gems.filter((g) => !g.got)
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
    const crit = canCrit && this.rand() < 0.12
    const dealt = crit ? amt * 2 : amt
    f.hp -= dealt
    f.flash = 0.08
    this.events.push({ type: 'hit', x: f.x, y: f.y - f.r, amt: dealt, crit, color, big: f.kind === 'boss' || f.kind === 'elite', src, boss: f.kind === 'boss' })
    if (f.hp <= 0) this.killFoe(f)
  }

  private killFoe(f: Foe) {
    f.hp = 0
    this.kills++
    this.events.push({ type: 'kill', x: f.x, y: f.y, kind: f.kind, id: f.id })
    this.gems.push({ x: f.x, y: f.y, v: f.xp })
    if (f.kind === 'elite') this.gems.push({ x: f.x + 4, y: f.y, v: 0, chest: true })
    if (f.kind === 'boss') {
      this.bossDown = true
      this.boss = null
      // 남은 졸개는 함께 쓰러진다 (점수에는 넣지 않는다)
      const rest: [number, number][] = []
      for (const o of this.foes) {
        if (o === f || o.hp <= 0) continue
        o.hp = 0
        rest.push([o.x, o.y])
      }
      this.foes = this.foes.filter((o) => o.hp > 0 || o === f)
      this.events.push({ type: 'victory', x: f.x, y: f.y, foes: rest })
      this.finish(true)
    }
    if (this.sets.norse4 && this.rand() < 0.25) {
      this.events.push({ type: 'bolt', pts: [[f.x, f.y - 70], [f.x, f.y]] })
      const dmg = this.stats().dmg * 1.2
      for (const o of this.foes) if (o !== f && o.hp > 0 && Math.hypot(o.x - f.x, o.y - f.y) < 30) this.hurtFoe(o, dmg, '#8fd3ff', false, 'storm')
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

  // ===== 끝 =====
  private finish(win: boolean) {
    if (this.over) return
    this.over = true
    if (!win) {
      // 쓰러지는 모습이 보이게 둘레의 적을 물린다
      const h = this.hero
      for (const f of this.foes) {
        const dx = f.x - h.x
        const dy = f.y - h.y
        const d = Math.hypot(dx, dy) || 1
        if (d < 44) {
          f.x = h.x + (dx / d) * 44
          f.y = h.y + (dy / d) * 44
        }
      }
    }
    const m = this.meta
    const d = this.depth
    const base = this.kills + Math.floor(this.t) * 0.5 + (win ? 60 : 0)
    const gain = Math.round(base * depthFaith(d) * (1 + 0.25 * upgradeLevel(m, 'fth')) * starMul(m))
    m.faith += gain
    m.total += gain
    m.runs++
    const notes: string[] = []
    if (win && d > m.best) {
      m.best = d
      m.stars++
      notes.push(`별을 얻었습니다. 모든 피해와 신앙이 영구히 ×1.25 (지금 ×${starMul(m).toFixed(2)})`)
      const fresh = RELIC_IDS.filter((id) => RELICS[id].unlock === d).map((id) => RELICS[id].name)
      if (fresh.length) notes.push(`새 유물이 원정에 나옵니다: ${fresh.join(', ')}`)
      notes.push('더 깊은 곳이 열렸습니다')
      m.depth = d + 1
    }
    this.result = { win, gain, time: this.t, kills: this.kills, relics: Object.keys(this.relics).length, notes }
    this.events.push({ type: 'end', win })
  }

  /** 포기하고 돌아가기 (쓰러진 것과 같게 셈) */
  giveUp() {
    this.finish(false)
  }
}

function shot(kind: Shot['kind'], from: { x: number; y: number }, a: number, speed: number, r: number, dmg: number, pierce: number, life: number, bleed: boolean): Shot {
  return { kind, x: from.x, y: from.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r, dmg, pierce, life, bleed, hit: new Set() }
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
