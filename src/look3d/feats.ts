import { clamp, lerp, smoothstep, type V3 } from './models/clay'
import { angleTo, mixHand, Spring, type Flat, type Hand, type Pose } from './rig'

/**
 * 토르의 남은 유물 셋의 몸짓. 걸음과 베기 위에 겹친다. 길이는 모델의 것이고, 쪽은 모두 세계의 방향이다.
 * 쇠장갑: 마주 오는 것에 두 손바닥을 내밀고 있다가, 받으면 밀렸다가 되민다
 * 염소 수레: 도는 안쪽으로 온몸을 눕힌다. 발은 바깥을 딛고 바깥팔이 들린다
 * 낚싯바늘: 걸린 적을 보며 뒷걸음치다가, 당기는 순간 두 발을 앞뒤로 박고 뒤로 눕는다
 */

/** 고른 유물이 시키는 것. 받은 것과 당긴 것은 그 일이 일어난 그때 한 번만 넣는다 */
export interface Deed {
  /** 쇠장갑: 마주 오는 것이 있는 쪽 */
  guard?: number
  /** 쇠장갑: 지금 받은 쪽과, 벼락까지 불렀나 */
  caught?: { yaw: number; called: boolean }
  /** 염소 수레를 탔다 */
  chariot?: boolean
  /** 낚싯바늘: 걸린 적에게서 물러나는 동안, 그 적이 있는 쪽과 줄이 팽팽한 정도 (0~1) */
  line?: { yaw: number; k: number }
  /** 낚싯바늘: 지금 당기기 시작했다. 그 적이 있는 쪽 */
  haul?: number
}

/** 받은 뒤 두 팔이 돌아올 때까지, 당긴 뒤 다시 돌아설 때까지와 몸을 다 일으킬 때까지 (초) */
const SHOVE = 0.52
const HAUL = { face: 0.27, over: 0.5 }
/** 가장 많이 누운 각. 방향이 이만큼(라디안) 돌면 다 눕고, 곧게 달리면 이만큼(초) 걸려 일어난다 */
const TILT = { most: 0.5, bend: 0.9, rise: 0.55 }
/** 낚싯줄: 손을 지나는 높이(빛 쪽의 calls.ts 가 긋는 줄과 같다)와, 몸을 적에게서 비스듬히 튼 각. 앞뒤로 벌린 두 팔이 어느 쪽에서도 보인다 */
const CORD = { high: 1.06, aslant: 0.8 }

export class Feats {
  private readonly guard = { w: 0, yaw: 0 }
  private readonly shove = { t: 9, yaw: 0, called: false }
  /** 도는 쪽으로 감긴 정도 (-1~1), 그 전에 걷던 쪽 */
  private curl = 0
  private course: number | null = null
  private readonly tilt = new Spring(1.4, 0.85)
  /** side 는 적 쪽에 두는 손과 발 (왼쪽 1, 오른쪽 -1) */
  private readonly line = { on: 0, w: 0, yaw: 0, k: 0, side: 1 }
  private readonly pull = { t: 9 }

  /** 몸이 보아야 할 쪽 (없으면 걷는 쪽) */
  get facing() {
    const { line, pull } = this
    return pull.t < HAUL.face || line.on > 0 ? line.yaw - line.side * CORD.aslant : undefined
  }
  /** 적 쪽에 두는 발 */
  get lead() {
    return this.line.side
  }
  /** 받거나 당기고 있다: 다른 몸짓을 시작하지 않는다 */
  get busy() {
    return this.shove.t < SHOVE || this.pull.t < HAUL.over
  }

  /** v 는 규칙의 빠르기. 걷는 쪽과 다른 것은 모두 규칙이 알려 준 것이다 */
  step(now: Deed & { down?: boolean }, v: Flat, dt: number) {
    const { guard, shove, line, pull } = this
    shove.t += dt
    pull.t += dt
    line.on -= dt
    if (now.down) {
      shove.t = pull.t = 9
      line.on = 0
    }
    if (now.caught) Object.assign(shove, { t: 0, ...now.caught })
    const foe = now.haul ?? now.line?.yaw
    if (now.haul !== undefined) pull.t = 0
    if (now.guard !== undefined) guard.yaw = guard.w < 0.05 ? now.guard : guard.yaw + angleTo(guard.yaw, now.guard) * (1 - Math.exp(-dt * 20))
    guard.w += ((now.guard !== undefined ? 1 : 0) - guard.w) * (1 - Math.exp(-dt * (now.guard !== undefined ? 20 : 7)))
    // 규칙의 줄은 한두 걸음 끊겼다 이어질 수 있다
    if (now.line) line.on = 0.07
    if (foe !== undefined) {
      line.yaw = foe
      // 얼굴이 화면에 보이는 쪽으로 튼다. 적이 곧장 앞이나 뒤에 있으면 틀어 있던 쪽 그대로다
      if (Math.abs(Math.sin(foe)) > (line.w < 0.1 ? 0.02 : 0.3)) line.side = Math.sign(Math.sin(foe))
    }
    line.w += ((line.on > 0 ? 1 : 0) - line.w) * (1 - Math.exp(-dt * (line.on > 0 ? 13 : 9)))
    line.k += ((now.line?.k ?? 0) - line.k) * (1 - Math.exp(-dt * 14))

    // 여덟 쪽으로만 꺾는 걸음도 고르게 눕게, 돈 만큼을 쌓아 두고 천천히 푼다. 되돌아서는 것은 도는 것이 아니다
    const speed = Math.hypot(v.x, v.z)
    const course = speed > 0.3 ? Math.atan2(v.x, v.z) : null
    const turned = course === null || this.course === null ? 0 : angleTo(this.course, course)
    this.course = course
    this.curl = clamp(this.curl * Math.exp(-dt / TILT.rise) + (Math.abs(turned) < 2.4 ? turned / TILT.bend : 0), -1, 1)
    this.tilt.step(now.chariot && course !== null ? this.curl * Math.min(1, speed / 3) : 0, dt)
  }

  /** 규칙의 자리에서 뒤처질 만큼 (세계): 받으면 잠깐 멈칫하고, 버티는 동안에는 덜 간다 */
  lag(v: Flat): Flat {
    const speed = Math.hypot(v.x, v.z)
    if (speed < 0.15) return { x: 0, z: 0 }
    const { shove, pull } = this
    const far = 0.16 * smoothstep(0, 0.03, shove.t) * (1 - smoothstep(0.06, 0.2, shove.t)) + 0.36 * smoothstep(0, 0.05, pull.t) * (1 - smoothstep(0.2, 0.4, pull.t))
    return { x: (v.x / speed) * far, z: (v.z / speed) * far }
  }
  /** 누운 몸 밑에서 발이 딛는 자리 (세계): 도는 바깥쪽 */
  aside(yaw: number): Flat {
    const out = -this.tilt.x * 0.27
    return { x: Math.cos(yaw) * out, z: -Math.sin(yaw) * out }
  }

  /** 자세에 겹친다. busy 는 왼팔과 오른팔이 베느라 바쁜 정도 */
  pose(p: Pose, yaw: number, busy: readonly [number, number]) {
    this.lie(p)
    this.fish(p, yaw, busy)
    this.push(p, yaw, busy)
  }

  private lie(p: Pose) {
    const k = this.tilt.x
    const w = Math.abs(k)
    if (w < 0.01) return
    const out = -Math.sign(k)
    const lean = k * TILT.most
    p.shift[1] -= 0.09 * w
    p.hip[2] -= lean * 0.8
    p.chest[2] -= lean * 0.35
    p.chest[1] += k * 0.22
    p.head[2] += lean * 0.95
    p.head[1] += k * 0.25
    // 머리는 거의 세운다: 화면 쪽으로 누울 때도 얼굴이 보인다. 바깥팔은 날개처럼 들고 안쪽 팔은 땅 쪽으로 내린다. 다리와 엇갈려 흔들리는 것은 조금 남긴다
    for (const [i, s] of [1, -1].entries()) {
      const high = s === out
      p.hands[i] = mixHand(p.hands[i]!, { ...p.hands[i]!, at: high ? [s * 0.62, 1.5, -0.06] : [s * 0.42, 1.02, 0.2], elbow: high ? [0, -0.5, -0.6] : [s * 0.6, 0, -0.7] }, (high ? 0.85 : 0.6) * smoothstep(0.1, 0.8, w))
    }
  }

  private fish(p: Pose, yaw: number, busy: readonly [number, number]) {
    const { line, pull } = this
    const dig = smoothstep(0, 0.05, pull.t) * (1 - smoothstep(0.24, HAUL.over, pull.t))
    const w = Math.max(line.w, dig)
    if (w < 0.004) return
    /** 몸에서 본 적의 쪽 */
    const to = clamp(angleTo(yaw, line.yaw), -1.6, 1.6)
    const [sin, cos] = [Math.sin(to), Math.cos(to)]
    const taut = Math.max(line.k * line.w, dig)
    const yank = pull.t < HAUL.over ? smoothstep(0.02, 0.16, pull.t) : 0
    // 적의 반대쪽으로 눕는다. 당기면서 뒤쪽 어깨를 빼고, 얼굴은 적을 본다. 버티는 동안에는 턱을 든다: 숙이면 어깨 옷에 잠긴다
    const back = lerp(0.08 + 0.2 * taut, 0.82, dig)
    const over = (a: number, b: number) => lerp(a, b, w)
    p.shift[1] -= 0.05 * taut + 0.08 * dig
    p.hip = [over(p.hip[0], -back * 0.6 * cos), over(p.hip[1], 0), over(p.hip[2], back * 0.6 * sin)]
    p.chest = [over(p.chest[0], -back * 0.4 * cos), over(p.chest[1], to * 0.35 - line.side * 0.5 * yank), over(p.chest[2], back * 0.4 * sin)]
    p.head = [over(p.head[0], back * lerp(0.6, 0.2, dig) * cos), over(p.head[1], to * 0.5 + line.side * 0.35 * yank), over(p.head[2], -back * lerp(0.55, 0.2, dig) * sin)]
    // 앞손은 줄을 따라 적에게 뻗고 뒷손은 가슴 앞에서 쥔다. 버티면서 둘 다 뒤로 끌어당겨 뒤쪽 팔꿈치가 등 뒤로 나간다
    p.hands.forEach((h, i) => {
      const s = i ? -1 : 1
      const ahead = s === line.side
      const far = lerp(lerp(0.42, 0.56, taut), 0.4, yank)
      const touch: V3 = ahead ? [sin * far, CORD.high + 0.1 * dig, cos * far] : [-line.side * lerp(-0.04, 0.3, yank), CORD.high + lerp(0.04, 0.2, dig), lerp(0.32, 0.2, yank)]
      const elbow: V3 = ahead ? [s * 0.5, -0.6, -0.3] : [s * 1.2, 0.2 + 0.3 * yank, -0.4 - yank]
      p.hands[i] = mixHand(h, { at: [s * 0.2, 1.25, 0.4], elbow, twist: 0, bend: 0, touch, hold: 1 } satisfies Hand, w * (1 - busy[i as 0 | 1] * (1 - dig)))
    })
  }

  private push(p: Pose, yaw: number, busy: readonly [number, number]) {
    const { guard, shove } = this
    const { t, called } = shove
    const caught = t < SHOVE ? 1 - smoothstep(0.3, SHOVE, t) : 0
    const w = Math.max(guard.w, caught)
    if (w < 0.004) return
    const to = clamp(angleTo(yaw, t < SHOVE ? shove.yaw : guard.yaw), -0.9, 0.9)
    // 윗몸을 세우고 두 팔을 뻗는다: 숙인 채로 내밀면 얼굴을 가린 것으로 보인다. 닿는 순간 밀렸다가, 벼락을 부를 때는 온몸으로 되민다
    const hit = Math.sin(Math.PI * clamp(t / (called ? 0.11 : 0.26))) * caught
    const out = called ? smoothstep(0.06, 0.13, t) * caught : 0
    const over = (a: number, b: number) => lerp(a, b, w)
    p.shift[1] -= 0.04 * out
    p.hip = [over(p.hip[0], 0.02 + 0.12 * out - 0.12 * hit), over(p.hip[1], 0), p.hip[2]]
    p.chest = [over(p.chest[0], 0.02 + 0.2 * out - 0.24 * hit), over(p.chest[1], to * 0.7), p.chest[2] * (1 - w * 0.5)]
    p.head = [over(p.head[0], -0.04 - 0.24 * out + 0.2 * hit), over(p.head[1], to * 0.3), p.head[2]]
    p.hands.forEach((h, i) => {
      const s = i ? -1 : 1
      const far = 0.48 - 0.18 * hit + 0.38 * out
      const wide = s * 0.28
      const touch: V3 = [Math.sin(to) * far + Math.cos(to) * wide, 1.24 - 0.06 * out, Math.cos(to) * far - Math.sin(to) * wide]
      p.hands[i] = mixHand(h, { at: [s * 0.25, 1.35, 0.5], elbow: [s * 0.8, -0.4, 0], twist: s * 1.2, bend: 1.55, touch, hold: 1 } satisfies Hand, Math.max(guard.w * (1 - busy[i as 0 | 1]), caught))
    })
  }
}
