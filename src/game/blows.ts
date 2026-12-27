import { FOES, type FoeKind } from '../data/world'
import { HERO_R, type Foe, type Run, type Telegraph } from './run'

/**
 * 닿기만 해서는 다치지 않고, 눈에 보이게 칠 때만 다친다. 스위치를 켠 판에만 있다 (Rules.blows, 안 켜면 run.blows 는 null).
 * 작은 것은 젖혔다가 뛰어들며 들이받고, 큰 것과 유물을 지닌 것은 젖혔다가 내리치고, 내달리는 것은 부딪힐 때, 나는 것은 스칠 때 한 번 친다.
 * 겨눈 자리는 벼르기 시작할 때 박혀 움직이지 않는다: 선 주인공은 발밑이라 걸어 나오면 맞지 않는다.
 * 큰 것은 걷고 있는 주인공이 그대로 걸으면 닿을 데를 겨눈다: 예고를 보고 옆으로 꺾으면 맞지 않고, 못 본 듯 곧장 가거나 자리 안에 멈춰 서면 맞는다.
 * 그림은 Foe.blow (벼르는 동안)와 blow 사건 (친 순간)을 읽는다. 수호자와 곰은 여기 들지 않는다.
 * 나는 것은 떼로 와서 주인공 쪽으로 함께 방향을 고치다가, 비킬 틈을 두고 방향을 박아 훑고 지나간다.
 */

/**
 * 벼르기와 쉬기(초), 한 대(Foe.dmg 의 몇 배), 맞는 자리의 반지름, 몸이 이만큼 안에 들면 벼르기 시작한다, 한꺼번에 벼르는 수,
 * 걷는 주인공의 앞을 겨눌 때 그 자리가 제 몸에서 가장 멀 수 있는 거리 (0 이면 늘 주인공의 발밑이다)
 */
export const BLOW = {
  small: { wind: 0.4, rest: 1, dmg: 0.8, r: 6.5, near: 18, most: 2, reach: 0 },
  big: { wind: 0.8, rest: 1.6, dmg: 1.25, r: 24, near: 12, most: 1, reach: 40 },
}
/** 작은 것이 뛰어드는 시간: 벼르기의 끝에 든다 (초) */
export const HOP = 0.12
/** 뛰어들어 멈추는 자리: 몸과 몸 사이에 이만큼 남긴다. 숙인 머리가 겨눈 자리에 닿는다 */
const BEFORE = 4
/** 내달리다 부딪힌 한 대, 날다 스친 한 대 */
export const RAM = 0.25
export const GRAZE = 0.3
/**
 * 떼의 가운데가 주인공에게서 lock 만큼 떨어진 데에 오면 방향을 박는다. 선 주인공에게 가운데는 2초 뒤에, 맨 앞의 잎은 1.2~1.7초 뒤에 닿으므로 보고 옆으로 비키면 지나간다.
 * 주인공은 잎보다 빨라 뒤에서 쫓으면 끝이 없으므로, 부른 지 last 초가 지나면 어디서든 박는다.
 * 박은 잎은 부르는 거리보다 past 만큼 더 멀어지면 없앤다: 휴대폰은 화면의 모서리가 부르는 거리와 거의 같고, 멀어지는 잎은 꼬리가 화면 쪽에 남는다
 */
export const FLOCK = { lock: 130, last: 6, past: 40 }
/** 겨눈 몸이 밀려났을 때 다시 벼르기까지 (초) */
const SHAKEN = 0.3
/** 걸어 들어온 주인공에게 밀려나는 가장 큰 빠르기: 주인공의 걸음보다 빨라 막히지 않는다 */
const YIELD = 130
/** 큰 것은 한 번 닿아서 이만큼 밀리고 나면 옆으로 비켜서서 주인공을 지나 보낸다. 끝없이 밀리면, 그놈만 보고 걷는 사람이 자는 무리들 속으로 길 끝까지 밀고 간다 */
const SHOVE = 60
/** 비켜설 때 옆으로 빠지는 빠르기 (밀리는 빠르기의 몇 배). 빠르면 쫓는 주인공의 둘레를 미끄러지듯 돌고, 느리면 비켜서기 전에 멀리 밀려간다 */
const ASIDE = 0.6
/** 벼르는 동안에는 덜 빠진다. 제 빠르기로 빠지면 그놈만 보고 걷는 사람이 덩달아 돌아, 예고를 못 보고도 자리에서 벗어난다 */
const BRACED = 0.3
/** 몸과 몸 사이가 이만큼 안이면 붙어 있는 것이다 */
const PRESS = 2
/** 이만큼 벌어지면 떨어진 것이다: 밀린 거리를 처음부터 다시 센다. 아이기스의 충격파는 쫓기던 큰 것을 2초마다 40 가까이 튕겨 내는데, 그때마다 처음부터 세면 비켜설 새 없이 끝없이 밀려간다 */
const APART = 45
/** 멈추거나 돌아섰다가 다시 밀 때, 비켜서던 쪽의 반대로 이만큼 (11도쯤) 넘게 비껴 있으면 쪽을 바꾼다. 작으면 섰다 걷거나 찌르고 빠지며 쫓는 흔들리는 손 앞에서 뒤집히며 밀려간다 */
const ACROSS = 0.2

const SIZE: Partial<Record<FoeKind, keyof typeof BLOW>> = { grunt: 'small', brute: 'big', elite: 'big' }

/** 아직 주인공을 쫓는 떼: 가운데의 자리, 쫓은 시간 (초), 잎마다 떼의 방향에서 비껴 나는 각도 */
interface Flock {
  x: number
  y: number
  t: number
  leaves: ReadonlyMap<Foe, number>
}

export class Blows {
  /**
   * 떼에 붙어 있다: 그동안은 탄이 어느 쪽에서 오든 맞지 않는다. 떼에 파묻히면 날아오는 탄이 몸들에 가려 보이지 않는다.
   * 닿은 피해가 있는 판에서도 닿아서 다친 틈이 탄을 삼켰다. 나는 몸과 누운 몸에 붙어 있어도 그렇다: 떠 있는 몸도 가린다
   */
  pressed = false
  /** 벽은 아니지만 주인공이 넘지 못하는 자리: 거기는 겨누지 않는다. 판을 연 쪽이 알려 준다 (지금 게임에는 없다) */
  barred: (x: number, y: number) => boolean = () => false
  /** 이번 걸음에 여기서 맞아 밀리기 전의 주인공 */
  private stood: { x: number; y: number } | null = null
  /** 지금 벼르는 것들 */
  private readonly winding = new Set<Foe>()
  /** 큰 것이 이번에 닿아서 밀린 거리와 비켜서는 쪽 (1 · -1, 아직이면 0). APART 만큼 떨어질 때까지 이어진다: 걸음마다 다시 고르면, 사람처럼 조금씩 흔들리며 쫓는 걸음 앞에서 이쪽저쪽 뒤집히며 곧장 밀려간다. paused 는 주인공이 밀기를 멈췄던 것이다 */
  private readonly shoved = new WeakMap<Foe, { far: number; side: number; paused: boolean }>()
  /** 방향을 아직 박지 않은 떼. 떼는 30초 넘게 사이를 두고 와서 둘이 함께 쫓는 일이 없다 */
  private flock: Flock | null = null

  constructor(private readonly run: Run) {}

  /** 칠 자리를 정했다: 벼르는 것과 웅크린 것은 떼에 떠밀리지 않는다 */
  aimed(f: Foe) {
    return !!f.blow || (f.kind === 'runner' && f.wind > 0)
  }
  /** 버티고 선 몸: 벼르는 큰 것과 웅크린 것은 맞아도 밀려나지 않는다 (걸어 들어온 주인공에게는 비켜 준다) */
  firm(f: Foe) {
    return this.aimed(f) && SIZE[f.kind] !== 'small'
  }
  /** 이 예고를 여기서 셈하나 */
  owns(t: Telegraph) {
    for (const f of this.winding) if (f.blow === t) return true
    return false
  }
  /** 벼르던 것을 그만둔다: 땅의 자리도 바로 사라진다 */
  cut(f: Foe) {
    const { run } = this
    if (!this.winding.delete(f)) return
    run.teles = run.teles.filter((t) => t !== f.blow)
    f.blow = undefined
  }
  /** 벼르던 것과 웅크린 것이 모두 그만둔다. 주인공이 쓰러졌으면 내달리던 것도 멈춘다: 그때부터는 돌진이 흐르지 않아 뛰어오른 채로 물러난다 */
  clear(fallen = false) {
    for (const f of this.winding) this.cut(f)
    for (const f of this.run.foes) {
      if (f.kind !== 'runner') continue
      f.wind = 0
      if (fallen) f.dashT = 0
    }
  }
  /** 맞아서 밀려났다: 작은 것은 처음부터 다시 벼른다 */
  shake(f: Foe) {
    if (SIZE[f.kind] !== 'small') return
    this.cut(f)
    f.cd = Math.max(f.cd, SHAKEN)
  }

  /** (x, y)를 가운데로 줄지어 부른 잎들을 떼로 묶는다 */
  gather(x: number, y: number, leaves: ReadonlyMap<Foe, number>) {
    this.flock = { x, y, t: 0, leaves }
  }
  /** 적들이 움직이기 전에 한 번: 쫓는 떼가 함께 주인공 쪽으로 방향을 고친다. 잎마다 따로 겨누면 줄이 한 점으로 모여, 선 사람은 스무 번 스치고 걷는 사람은 만나지 못한다 */
  steer(dt: number) {
    const k = this.flock
    if (!k) return
    const { hero: h } = this.run
    const [dx, dy] = [h.x - k.x, h.y - k.y]
    const a = Math.atan2(dy, dx)
    for (const [f, stray] of k.leaves) {
      f.vx = Math.cos(a + stray) * f.speed
      f.vy = Math.sin(a + stray) * f.speed
    }
    k.x += Math.cos(a) * FOES.bat.speed * dt
    k.y += Math.sin(a) * FOES.bat.speed * dt
    k.t += dt
    if (Math.hypot(dx, dy) < FLOCK.lock || k.t > FLOCK.last) this.flock = null
  }
  /** 방향을 박은 잎이 화면 밖으로 멀어졌나. d 는 주인공까지의 거리 */
  passed(f: Foe, d: number) {
    return d > this.run.spawnRadius + FLOCK.past && !this.flock?.leaves.has(f)
  }

  /** 닿았다: 내달리던 것과 나는 것만 한 번 친다 */
  touch(f: Foe) {
    const { run } = this
    const k = f.kind === 'bat' ? GRAZE : f.dashT > 0 ? RAM : 0
    if (!k || f.spent || this.safe(run.hero.x, run.hero.y)) return
    f.spent = true
    // 돌진은 닿기 전에 쇠장갑이 받지만 (thor.ts), 붙어 선 채로 내닫는 것은 여기서 받는다
    if (run.thor?.parry(f, 'dash')) f.dashT = 0
    else this.hurt(f.dmg * k, f, false)
  }

  /** 적들이 움직인 뒤에 한 번. pace 는 주인공이 1초에 걷는 거리 */
  step(dt: number, foes: readonly Foe[], pace: number) {
    const { run } = this
    for (const f of this.winding) if (f.hp <= 0 || f.stone > 0 || f.air || run.thor?.pulls(f) || !run.foes.includes(f)) this.cut(f)
    if (run.down > 0) return
    this.bodies(dt, foes)
    for (const f of this.winding) {
      if (SIZE[f.kind] === 'small') this.hop(f, dt)
      if ((f.blow!.t -= dt) <= 0) this.land(f)
    }
    this.turns(dt, foes, pace)
    this.stood = null
  }

  /** 주인공이 걸어 들어가면 몬스터가 밀려난다. 내달리는 것과 나는 것은 지나간다. 쇠장갑이면 벼르는 몸에 닿는 순간 받아 낸다 */
  private bodies(dt: number, foes: readonly Foe[]) {
    const { run } = this
    const { hero: h, move } = run
    this.pressed = false
    for (const f of foes) {
      if (f.hp <= 0 || f.kind === 'bat' || f.kind === 'boss') continue
      const [dx, dy] = [f.x - h.x, f.y - h.y]
      const d = Math.hypot(dx, dy) || 1
      const deep = f.r + HERO_R - d
      if (deep > -PRESS) this.pressed = true
      if (deep < -APART) this.shoved.delete(f)
      const into = h.moving && move.x * dx + move.y * dy > 0
      const s = this.shoved.get(f)
      if (s && !into) s.paused = true
      if (deep <= 0 || f.stone > 0 || f.air || f.dashT > 0) continue
      if (f.wind > 0) {
        if (into && run.thor?.parry(f, 'dash')) f.wind = 0
        continue
      }
      const gives = Math.min(deep, YIELD * dt)
      if (into && SIZE[f.kind] === 'big') this.shove(f, dx / d, dy / d, gives)
      else run.slide(f, (dx / d) * gives, (dy / d) * gives)
      if (!into || !f.blow) continue
      const size = SIZE[f.kind]!
      // 작은 것은 걸어 들어가면 끊긴다. 큰 것은 받아 냈을 때만 끊긴다: 칠 때까지 두면 비켜 주느라 옆으로 돌아가 있어 마주 걷고도 못 받는다
      if (run.thor?.parry(f, size === 'big' ? 'slam' : 'dash')) {
        this.cut(f)
        f.cd = BLOW[size].rest
      } else this.shake(f)
    }
  }

  /** 큰 것이 (ux, uy) 쪽으로 밀린다. SHOVE 까지는 곧장, 그다음에는 비스듬히 옆으로 빠진다 */
  private shove(f: Foe, ux: number, uy: number, gives: number) {
    const { run } = this
    const { move } = run
    const s = this.shoved.get(f) ?? { far: 0, side: 0, paused: false }
    this.shoved.set(f, s)
    if ((s.far += gives) < SHOVE) return run.slide(f, ux * gives, uy * gives)
    // 이미 비껴 있는 쪽으로 간다. 똑바로 앞이면 번호로 정한다
    const off = (move.x * uy - move.y * ux) / Math.hypot(move.x, move.y)
    // 멈추거나 돌아섰다가 반대쪽으로 비껴 다시 붙었으면 쪽을 새로 고른다: 앞서 고른 쪽으로 가면 코앞을 가로지른다. 튕겨 난 것을 줄곧 쫓는 동안에는 바꾸지 않는다
    if (s.paused && off * s.side < -ACROSS) s.side = 0
    s.paused = false
    s.side ||= (Math.abs(off) < 0.03 ? f.id % 2 : off > 0) ? 1 : -1
    const [tx, ty] = [-uy * s.side, ux * s.side]
    const { x, y } = f
    const aside = gives * (f.blow ? BRACED : ASIDE)
    run.slide(f, ux * gives + tx * aside, uy * gives + ty * aside)
    // 그쪽이 벽이면 반대쪽으로 돈다
    if ((f.x - x) * tx + (f.y - y) * ty < aside / 2) s.side = -s.side
  }

  /** 작은 것은 겨눈 자리의 바로 앞까지 뛰어든다 */
  private hop(f: Foe, dt: number) {
    const b = f.blow!
    if (b.t > HOP) return
    const [dx, dy] = [b.x - f.x, b.y - f.y]
    const d = Math.hypot(dx, dy)
    const go = Math.max(0, d - f.r - HERO_R - BEFORE) * Math.min(1, dt / b.t)
    if (go > 0) this.run.slide(f, (dx / d) * go, (dy / d) * go)
  }

  /** 다 별렀다: 겨눈 자리를 친다 */
  private land(f: Foe) {
    const { run } = this
    const { hero: h, thor } = run
    const b = f.blow!
    const big = SIZE[f.kind] === 'big'
    this.cut(f)
    f.cd = BLOW[big ? 'big' : 'small'].rest
    const inside = Math.hypot(h.x - b.x, h.y - b.y) < b.r && !this.safe(h.x, h.y)
    const caught = (inside || thor?.reaches(f)) && thor?.parry(f, big ? 'slam' : 'dash')
    // 받아 내며 부른 벼락을 먼저 알린다: 쿵 소리는 이름이 같아 먼저 온 것만 난다
    run.events.push({ type: 'blow', id: f.id, x: b.x, y: b.y, r: b.r, big })
    if (inside && !caught) this.hurt(b.dmg, f, big)
  }

  private hurt(dmg: number, f: Foe, big: boolean) {
    const { x, y } = this.run.hero
    this.stood ??= { x, y }
    this.run.hurtHero(dmg, f, big)
  }

  /** 성소가 지켜 주는 자리인가. 책을 막 끼고 첫 무리와 싸우는 동안에는 지키지 않는다 */
  private safe(x: number, y: number) {
    return !this.run.first && this.run.safeAt(x, y)
  }
  /** 거기까지 벽이 없나 */
  private open(f: Foe, to: { x: number; y: number }) {
    const [dx, dy] = [to.x - f.x, to.y - f.y]
    const n = Math.ceil(Math.hypot(dx, dy) / 6)
    for (let i = 1; i < n; i++) if (this.run.blocked(f.x + (dx * i) / n, f.y + (dy * i) / n)) return false
    return true
  }

  /** 겨누는 자리: 선 주인공은 발밑, 걷는 주인공은 이대로 걸으면 칠 때 닿을 데다. 벽과 넘지 못하는 선은 주인공처럼 미끄러지고, 팔이 닿고 벽에 가리지 않는 데까지만, 성소의 밖까지만 간다 */
  private aim(f: Foe, size: keyof typeof BLOW, pace: number, dt: number) {
    const { run } = this
    const { hero: h, move } = run
    const { wind, reach } = BLOW[size]
    const at = { x: h.x, y: h.y }
    pace /= Math.max(1, Math.hypot(move.x, move.y))
    // 넘지 못하는 선은 규칙이 한 걸음을 다 셈한 다음에 막는다: 지금은 걷거나 맞아 밀려서 넘어가 있을 수 있다
    const { x, y } = this.stood ?? h
    this.keep(at, { x: x - move.x * pace * dt, y: y - move.y * pace * dt })
    const step = (pace * wind) / 10
    for (let i = 0; i < 10; i++) {
      const next = { ...at }
      run.slide(next, move.x * step, move.y * step)
      this.keep(next, at)
      if (Math.hypot(next.x - f.x, next.y - f.y) > reach || this.safe(next.x, next.y) || !this.open(f, next)) break
      Object.assign(at, next)
    }
    return at
  }

  /** at 에서 걷다 넘지 못하는 선에 걸렸으면 선을 따라 미끄러지고, 그것도 안 되면 그 자리에 선다 (look3d/start.ts 의 hold 와 같다) */
  private keep(next: { x: number; y: number }, at: { x: number; y: number }) {
    const { run } = this
    const free = (x: number, y: number) => !this.barred(x, y) && !run.blocked(x, y)
    if (!this.barred(next.x, next.y)) return
    if (free(next.x, at.y)) next.y = at.y
    else if (free(at.x, next.y)) next.x = at.x
    else Object.assign(next, at)
  }

  /** 가까운 것부터 벼를 차례를 얻는다. 벽 너머에서는, 그리고 주인공이 성소 안에 있으면 벼르지 않는다 */
  private turns(dt: number, foes: readonly Foe[], pace: number) {
    const { run } = this
    const h = run.hero
    const safe = this.safe(h.x, h.y)
    const ready: { f: Foe; d: number }[] = []
    for (const f of foes) {
      const size = SIZE[f.kind]
      if (!size || f.hp <= 0 || f.blow || (f.cd -= dt) > 0 || !f.aggro || f.stone > 0 || f.air || run.thor?.pulls(f)) continue
      const d = Math.hypot(f.x - h.x, f.y - h.y) - f.r - HERO_R
      if (d < BLOW[size].near && !safe && this.open(f, h)) ready.push({ f, d })
    }
    ready.sort((a, b) => a.d - b.d)
    for (const { f } of ready) {
      const size = SIZE[f.kind]!
      const n = BLOW[size]
      let busy = 0
      for (const o of this.winding) if (SIZE[o.kind] === size) busy++
      if (busy >= n.most) continue
      f.blow = { ...this.aim(f, size, pace, dt), r: n.r, t: n.wind, total: n.wind, dmg: f.dmg * n.dmg, by: f.id }
      this.winding.add(f)
      if (size === 'big') run.teles.push(f.blow)
    }
  }
}
