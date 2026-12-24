import type { Audio } from '../audio/audio'
import type { Run, RunEvent } from '../game/run'
import { HERO_NEAR } from './draw'
import { METER, type Land } from './land'
import { GOLD, MOON, PALE, SHAPE, type Hue, type Lights } from './marks'

/** 손맛: 맞은 티, 베기의 빛, 멈춤, 울림, 소리, 구슬과 레벨 오름. 시간은 모두 규칙의 시간으로 흐른다 */

/** 규칙(run.ts slash)이 베는 부채꼴의 한쪽 각 */
export const SWEEP = 1.25
const SWING = 0.2
/** 다 얇아진 날이 흐려지기 시작하는 때. 여기서 거둔다: 흐린 줄로 남으면 배경에 묻힌다 */
const SWUNG = SWING * 0.86
/** 움직임을 줄여 달라는 기기에서는 화면을 울리지 않는다 */
const CALM = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
const STRAW: Hue = [0.75, 0.55, 0.3]
/** 떨 수 있는 기기를 떨게 한다 (떨고 쉬는 시간을 번갈아, 밀리초) */
const buzz = (...beat: number[]) => typeof navigator !== 'undefined' && navigator.vibrate?.(beat)
/** 책을 진 몸의 한가운데가 발에서 등 쪽으로 물러난 거리 (미터) */
const BOOK = 0.14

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

export class Feel {
  /** 세상을 멈춰 둘 남은 시간 (초) */
  hold = 0
  private swings: { x: number; y: number; a: number; r: number; t: number }[] = []
  private sparks: Spark[] = []
  private rings: { x: number; y: number; t: number; life: number; r: number }[] = []
  /** 마지막으로 맞은 것. x · y 는 밀려난 쪽 (길이 1): 때린 쪽의 반대다 */
  private blow = { t: 9, big: false, x: 0, y: 0 }
  /** 한 걸음 앞에서 주인공이 있던 자리 */
  private readonly was = { x: 0, y: 0 }
  private quake = 0
  private t = 0
  private pitch = 0
  private gemAt = -9

  constructor(
    private readonly land: Land,
    private readonly audio: Audio,
  ) {}

  /** 규칙이 dt 초 나아가며 낸 사건을 받는다 */
  update(run: Run, events: readonly RunEvent[], dt: number) {
    this.t += dt
    this.blow.t += dt
    this.quake = Math.max(0, this.quake - dt * 3.2)
    for (const s of this.swings) s.t += dt
    this.swings = this.swings.filter((s) => s.t < SWUNG)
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
    let kills = 0
    for (const e of events) {
      if (e.type === 'kill') kills++
      this.take(run, e)
    }
    if (kills >= 3) this.stop(0.035)
    this.was.x = run.hero.x
    this.was.y = run.hero.y
  }

  private stop(s: number) {
    this.hold = Math.max(this.hold, s)
  }

  private take(run: Run, e: RunEvent) {
    const { audio } = this
    switch (e.type) {
      case 'swing':
        this.swings.push({ x: e.x, y: e.y, a: e.a, r: e.r, t: 0 })
        audio.play('swing')
        break
      case 'hit':
        audio.play(e.crit ? 'crit' : 'hit')
        break
      case 'kill':
        audio.play(e.kind === 'elite' ? 'killBig' : 'kill')
        if (e.kind !== 'elite') break
        this.stop(0.09)
        this.quake = Math.max(this.quake, 0.6)
        this.rings.push({ x: e.x, y: e.y, t: 0, life: 0.45, r: 2.2 })
        break
      case 'hurt':
        audio.play('hurt')
        this.blow = { t: 0, big: e.big, ...this.pushed(run, e) }
        this.quake = Math.max(this.quake, e.big ? 1 : 0.45)
        if (e.big) this.stop(0.06)
        break
      case 'dash':
        audio.play('throw', 0.8)
        break
      case 'spit':
        audio.play('fire')
        break
      case 'gem':
        // 잇달아 주우면 음이 한 칸씩 오른다
        this.pitch = this.t - this.gemAt < 0.6 ? Math.min(12, this.pitch + 1) : 0
        this.gemAt = this.t
        audio.play('gem', Math.pow(2, this.pitch / 12))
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
        this.sparks = []
        this.rings = [{ x: e.x, y: e.y, t: 0, life: 0.9, r: 3 }]
        break
    }
  }

  /** 적이 한꺼번에 솟았다: 발치에서 검불이 튄다 */
  private sprung(foes: Run['foes']) {
    this.audio.play('boss')
    this.quake = Math.max(this.quake, 0.5)
    for (const f of foes) this.scatter(f.x, f.y, 5, STRAW, 0.2, true)
  }

  /** 규칙은 맞은 주인공을 때린 쪽의 반대로 민다. 벽에 막혀 밀리지 못했으면 가장 가까운 적이 때렸다고 본다 */
  private pushed(run: Run, e: { x: number; y: number }) {
    let [x, y] = [e.x - this.was.x, e.y - this.was.y]
    if (Math.hypot(x, y) < 2) {
      const far = (f: { x: number; y: number }) => Math.hypot(f.x - e.x, f.y - e.y)
      const by = run.foes.reduce<(typeof run.foes)[number] | null>((a, f) => (f.hp > 0 && (!a || far(f) < far(a)) ? f : a), null)
      if (by) [x, y] = [e.x - by.x, e.y - by.y]
    }
    const d = Math.hypot(x, y) || 1
    return { x: x / d, y: y / d }
  }

  private scatter(x: number, y: number, n: number, hue: Hue, r: number, long: boolean) {
    const at = this.land.at(x, y)
    const ground = this.land.height(at.x, at.z)
    for (let i = 0; i < n && this.sparks.length < 160; i++) {
      const a = (i / n) * Math.PI * 2 + this.t * 3
      const k = 0.7 + ((i * 0.618 + this.t) % 1) * 0.6
      this.sparks.push({ x: at.x + Math.cos(a) * r, y: ground + 0.15, z: at.z + Math.sin(a) * r, vx: Math.cos(a) * k * (long ? 1.4 : 0.3), vy: (long ? 2.6 : 2.2) * k, vz: Math.sin(a) * k * (long ? 1.4 : 0.3), fall: long ? 7 : 0.8, t: 0, life: (long ? 0.6 : 0.9) * k, size: long ? 0.13 : 0.12, hue, long })
    }
  }

  /** 주인공이 하얗게 번쩍이는 세기 (0~1). 떼에 닿아 깎이는 동안은 0.35초마다 맞으므로, 작은 것은 짧게 끝내 사이사이 붉은 옷이 보인다 */
  flash(run: Run) {
    return run.down > 0 ? 0 : Math.max(0, 1 - this.blow.t / (this.blow.big ? 0.42 : 0.2)) ** 0.6
  }
  /** 화면이 울려 옮겨 가는 거리 (미터) */
  shake() {
    if (CALM) return { x: 0, z: 0 }
    const k = this.quake * this.quake * 0.13
    return { x: Math.sin(this.t * 91) * k, z: Math.cos(this.t * 73) * k }
  }

  draw(to: Lights, run: Run, near: (x: number, z: number) => boolean, body?: Stand) {
    const { land } = this
    // 짙은 그늘을 주인공 바로 뒤에 세워, 밝은 짚 더미 앞에서도 몸의 윤곽이 갈라진다. 등에 진 책까지 덮도록 책 쪽으로 조금 물러선다
    if (body && run.down <= 0) to.shade.add({ x: body.x - Math.sin(body.yaw) * BOOK, y: body.y + 1.05, z: body.z, w: 1, h: 1.4, shape: [SHAPE.shade, 0, 0, 0], hue: [0, 0, 0], alpha: 0.6, near: HERO_NEAR - 0.75 })
    // 토르가 되면 베기도 번개다. 싸우는 내내 가장 자주 보이는 빛이라 토르인지가 여기서 갈린다
    const god = run.hasClass('thor')
    for (const s of this.swings) {
      const at = land.at(s.x, s.y)
      const r = s.r * METER
      const pad = god ? 0.4 : 0.14
      to.ground.add({ x: at.x, y: land.height(at.x, at.z) + 0.08, z: at.z, turn: s.a, w: r + pad, h: r + pad, shape: [god ? SHAPE.slash : SHAPE.sweep, r, SWEEP, s.t / SWING], hue: god ? GOLD : MOON, near: god ? 2.8 : 2 })
    }
    for (const r of this.rings) {
      const at = land.at(r.x, r.y)
      const k = r.t / r.life
      const now = r.r * (1 - (1 - k) ** 3)
      to.ground.add({ x: at.x, y: land.height(at.x, at.z) + 0.07, z: at.z, w: now + 0.2, h: now + 0.2, shape: [SHAPE.ring, now, 0.16 * (1 - k), 0], hue: PALE, alpha: 1 - k * k, near: 0.5 })
    }
    this.gems(to, run, near)
    for (const s of this.sparks) {
      const a = 1 - (s.t / s.life) ** 2
      if (s.long) to.air.add({ x: s.x, y: s.y, z: s.z, turn: Math.atan2(s.vy, s.vx), w: s.size, h: 0.03, shape: [SHAPE.streak, s.size * 2, 0.022, 0], hue: s.hue, alpha: a, near: 0.4 })
      else to.air.add({ x: s.x, y: s.y, z: s.z, w: s.size, h: s.size, shape: [SHAPE.orb, s.size, 0, 0], hue: s.hue, alpha: a, near: 0.6 })
    }
    // 맞은 순간: 때린 쪽의 반 바퀴에서만 가시 같은 빛살이 뻗고, 때린 바로 그쪽이 가장 길다. 적의 떼에 묻히지 않게 앞에 그리되, 가늘고 짧아서 뒤의 적과 예고가 그대로 보인다
    const k = this.blow.t / 0.26
    if (body && k < 1 && run.down <= 0) {
      const n = this.blow.big ? 12 : 9
      const from = Math.atan2(this.blow.y * 0.57, -this.blow.x)
      const out = 0.34 * (1 - (1 - k) ** 2)
      for (let i = 0; i < n; i++) {
        const a = from + ((i + 0.5) / n) * Math.PI * 2
        const long = (this.blow.big ? 0.4 : 0.3) * (1 - k * 0.5) * 1.3 * Math.max(0, Math.cos(a - from)) ** 0.8 * (i % 2 ? 0.75 : 1)
        if (long < 0.08) continue
        // 화면에서는 키가 0.82배로 눌린다
        const [x, y] = [Math.cos(a) * (0.6 + out), Math.sin(a) * (1 + out)]
        const turn = Math.atan2(y * 0.82, x)
        to.air.add({ x: body.x - Math.sin(body.yaw) * BOOK + x + Math.cos(turn) * long, y: body.y + 1.05 + y + (Math.sin(turn) * long) / 0.82, z: body.z, turn, w: long, h: 0.13, shape: [SHAPE.streak, long, 0.09, 1], hue: PALE, alpha: 1 - k * 0.4, near: HERO_NEAR - 0.6 })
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
