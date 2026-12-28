import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { FIST_GUESS } from '../src/data/fist'
import { again, REST } from '../src/look3d/again'
import { type Eye, TILT_COS, TILT_SIN } from '../src/look3d/intro/script'
import { viewOf } from '../src/look3d/land'
import { SIZE } from '../src/look3d/hero'
import { drawn, gone, LastLook, TURN } from '../src/look3d/last'
import { bakePart } from '../src/look3d/models/hero'
import { bakeSage } from '../src/look3d/models/sage'
import { Mover } from '../src/look3d/moves'
import { PACKS } from '../src/look3d/pack'
import { FALL, Motion } from '../src/look3d/sage'
import { LAID } from '../src/look3d/start'

/** 이긴 순간의 카메라(last.ts)와, 될 때까지 다시 받는 것(again.ts) */

const DT = 1 / 60
const [PHONE, WIDE] = [[390, 844], [1280, 720]] as const
type Size = readonly [number, number]
const flat = { at: (x: number, y: number) => ({ x, z: y }), height: () => 0 }

/** 주인공은 (0, 0)에, 현자는 (x, z)에서 yaw 를 보고 서 있다가 졌다. 진짜 몸짓으로 쓰러뜨린다 */
function fall(x: number, z: number, yaw: number) {
  const run = { hero: { x: 0, y: 0 }, boss: { x, y: z, hp: 1, max: 1, teles: [] }, teles: [] as never[] }
  const m = new Motion(flat as never)
  m.update(run as never, [{ type: 'boss' }] as never, DT)
  while (m.act !== 'walk') m.update(run as never, [], DT)
  Object.assign(m.root, { x, z, yaw })
  Object.assign(run, { boss: null })
  m.update(run as never, [{ type: 'victory' }] as never, 0, DT)
  return { m, step: () => m.update(run as never, [], 0, DT) }
}
interface Point {
  x: number
  y: number
  z: number
}
const MODEL = bakeSage(1)
/** 다 누운 몸의 점들. 셰이더(sage.ts 의 SKIN)가 다 떨어진 다발을 옮기는 셈과 같다. 속의 어둠은 뺀다 */
function lain(m: Motion) {
  const { pos, bone, piece, mat } = MODEL
  const { x, y, z, yaw } = m.root
  const list: Vector3[] = []
  for (let i = 0; i < pos.length / 3; i++) {
    const [px, py, pz, id] = [0, 1, 2, 3].map((k) => piece[i * 4 + k]!) as [number, number, number, number]
    const [one, two, share] = [0, 1, 2].map((k) => bone[i * 4 + k]!) as [number, number, number]
    const skin = (v: Vector3) => v.clone().applyMatrix4(m.bones[one]!).lerp(v.clone().applyMatrix4(m.bones[two]!), share)
    const p = skin(new Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]))
    if (id < 0) continue
    if (id > 0) {
      const [a, b, layer] = [(id * 0.618) % 1, (id * 0.377) % 1, mat[i * 4 + 3]!]
      const side = new Vector3(px + 1e-3, 0, pz + 1e-3).normalize().applyAxisAngle(new Vector3(0, 1, 0), yaw + 0.9 * (b - 0.5))
      p.sub(skin(new Vector3(px, py, pz))).applyAxisAngle(new Vector3(side.z, 0, -side.x), -1.1)
      p.addScaledVector(side, Math.hypot(px, pz) * 0.9 + 0.15 + 0.4 * a)
      p.add(new Vector3(x + Math.sin(yaw) * 0.08 * layer, y + 0.13 + 0.1 * layer + 0.05 * b, z + Math.cos(yaw) * 0.08 * layer))
      p.y = Math.max(p.y, y + 0.03 + 0.04 * b)
    }
    list.push(p)
  }
  return list
}
/** 화면에서 덮는 자리 (평소의 카메라에서 옆과 앞뒤로, 미터) */
const seen = (p: Point) => [p.x, p.z - (p.y * TILT_COS) / TILT_SIN] as const
const box = (list: readonly (readonly [number, number])[]) => [Math.min(...list.map((p) => p[0])), Math.max(...list.map((p) => p[0])), Math.min(...list.map((p) => p[1])), Math.max(...list.map((p) => p[1]))] as const
const span = (list: readonly Point[]) => box(list.map(seen))
/** 평소의 카메라: 발이 아니라 몸이 가운데에 온다 */
const usual = ([w, h]: Size): Eye => ({ x: 0, z: -0.9, wide: viewOf(w, h).half.x })
const HERO = { x: 0, y: 0, z: 0 }
const look = (t: number, size: Size, lies: readonly Point[], hero = HERO) => {
  const last = new LastLook()
  if (t > FALL.fly) last.at(FALL.fly, usual(size), hero, lies, size[0] / size[1])
  return last.at(t, usual(size), hero, lies, size[0] / size[1])
}
/** 멈춘 동안은 서 있다가, 세상이 다시 돌면 x 쪽으로 1초에 speed 미터씩 걷는다. 장마다 평소의 카메라와 견줘 준다 */
function stroll(speed: number, lies: readonly Point[], each: (t: number, eye: Eye, base: Eye, x: number) => void) {
  const last = new LastLook()
  let eye = 0
  for (let t = 0; t < 2.4; t += DT) {
    const x = speed * Math.max(0, t - FALL.fly)
    // 평소의 카메라는 걷는 주인공을 조금 늦게 따라온다 (night.ts)
    eye += (x - eye) * (1 - Math.exp(-DT * 9))
    const base = { ...usual(PHONE), x: eye }
    each(t, last.at(t, base, { ...HERO, x }, lies, PHONE[0] / PHONE[1]), base, x)
  }
}
/** 그 자리들이 화면 안에 다 드나 */
const holds = (eye: Eye, [w, h]: Size, [left, right, top, low]: readonly number[]) => {
  const deep = (eye.wide * h) / w / TILT_SIN
  return left! >= eye.x - eye.wide - 1e-6 && right! <= eye.x + eye.wide + 1e-6 && top! >= eye.z - deep - 1e-6 && low! <= eye.z + deep + 1e-6
}
/** 어디를 보고 서 있든 머리 뒤에 펼쳐 뜬 책이 화면에서 덮는 자리. 진짜 모델과 몸짓으로 잰다 */
const BOOK = (() => {
  const book = bakePart('book')
  const list: Point[] = []
  for (let a = 0; a < 8; a++) {
    const m = new Mover(() => 0, PACKS.book)
    m.face((a * Math.PI) / 4)
    for (let i = 0; i < 180; i++) {
      m.update({ x: 0, z: 0, thor: true }, DT)
      // 다 펼쳐져 자리를 잡은 뒤로 1초 동안
      if (i < 120 || i % 12) continue
      const { yaw } = m.root
      const [c, s] = [Math.cos(yaw), Math.sin(yaw)]
      // 책의 점은 저마다 뼈 하나만 따른다
      for (let k = 0; k < book.pos.length / 3; k += 5) {
        const bone = m.bones[book.joint[k * 4]!]!
        const [x, y, z] = [0, 1, 2].map((r) => SIZE * (bone.t[r]! + [0, 1, 2].reduce((sum, n) => sum + bone.m[r * 3 + n]! * book.pos[k * 3 + n]!, 0))) as [number, number, number]
        list.push({ x: c * x + s * z, y, z: c * z - s * x })
      }
    }
  }
  return span(list)
})()
/** 주인공: 몸과, 머리 뒤에 펼쳐 뜬 책 */
const hero = (x = 0) => [x + Math.min(BOOK[0], -0.45), x + Math.max(BOOK[1], 0.45), BOOK[2], 0.1] as const

describe('누운 몸이 덮을 자리', () => {
  it('이긴 바로 그 걸음에 아는 끝점들이, 어디서 어느 쪽을 보고 쓰러져도 다 누운 몸과 맞는다', () => {
    // 뒤의 둘은 주인공에게 가려질 자리라, 탈이 옆으로 비켜 떨어진다
    const spots: [number, number, number][] = [...Array.from({ length: 12 }, (_, i) => [Math.cos(i * 2.4) * (2.5 + (i % 4)), Math.sin(i * 2.4) * (2.5 + (i % 4)), i * 1.7] as [number, number, number]), [0, -3.5, 0], [0.6, -4, -0.2]]
    for (const [i, spot] of spots.entries()) {
      const { m, step } = fall(...spot)
      const told = m.lies(HERO)
      while (m.t < 1.4) step()
      expect(m.lies(HERO), `${i}`).toEqual(told)
      const [real, said] = [span(lain(m)), span(told)]
      // 옆은 20센티미터, 비스듬히 보는 앞뒤는 화면에서도 20센티미터 안이다
      real.forEach((v, k) => expect(Math.abs(v - said[k]!), `${i}번째, 끝 ${k}`).toBeLessThan(k < 2 ? 0.2 : 0.35))
    }
  })
})

describe('이긴 순간의 카메라', () => {
  it('펼쳐 뜬 책은 몸보다 넓고 높다: 몸만 재면 화면 밖으로 잘린다', () => {
    expect([BOOK[0], BOOK[1]].map((v) => Math.abs(v) > 0.6 && Math.abs(v) < 0.85)).toEqual([true, true])
    expect(BOOK[2]).toBeLessThan(seen({ x: 0, y: 2.3, z: 0 })[1])
  })

  const far = (x: number, z = 0) => fall(x, z, Math.atan2(-x, -z)).m.lies(HERO)

  it('쿵 하고 누울 때까지 다 옮기고, 금빛이 날아갈 때 돌아오기 시작해 끝 화면이 뜨기 전에 제자리다', () => {
    expect([gone(0), gone(FALL.thud), gone(FALL.fly), gone(TURN.home)]).toEqual([0, 1, 1, 0])
    expect(TURN.home).toBeLessThan(FALL.fly + LAID)
    // 허물어지기 시작할 때 벌써 가고 있고, 어느 장에서도 홱 돌지 않는다
    expect(gone(FALL.drop)).toBeGreaterThan(0.3)
    for (let t = 0; t < 2.4; t += DT) expect(Math.abs(gone(t + DT) - gone(t))).toBeLessThan(0.045)
    // 금빛 알갱이의 자리(sage.ts 의 gold)와 나란히 간다: 눈이 빛을 따라 주인공에게 돌아온다
    for (let t = FALL.fly; t < TURN.home; t += 0.05) {
      let flown = 0
      for (let i = 0; i < 18; i++) flown += Math.max(0, Math.min(1, (t - FALL.fly - ((i * 0.618) % 1) * 0.35) / 0.45)) ** 2 / 18
      expect(Math.abs(1 - gone(t) - flown), `${t.toFixed(2)}초`).toBeLessThan(0.3)
    }
  })

  it('이미 다 보이면 평소의 카메라 그대로다', () => {
    for (const [size, x] of [[PHONE, 1.5], [WIDE, 7], [WIDE, -7]] as const) for (let t = 0; t < 2.4; t += 0.1) expect(look(t, size, far(x))).toEqual(usual(size))
  })

  it.each([4, 5, 6, -4, -5, -6])('휴대폰에서 현자가 옆으로 %d미터: 넓히지 않고 옮겨서, 누운 몸도 주인공도 다 들어온다', (x) => {
    for (const z of [-3, 0, 3]) {
      const lies = far(x, z)
      expect(holds(usual(PHONE), PHONE, span(lies))).toBe(false)
      for (let t: number = TURN.there; t <= TURN.back; t += 0.05) {
        const eye = look(t, PHONE, lies)
        expect(eye.wide).toBe(usual(PHONE).wide)
        expect([holds(eye, PHONE, span(lies)), holds(eye, PHONE, hero())]).toEqual([true, true])
        // 가장 작은 만큼: 반 미터 덜 옮기면 벗어난다
        expect(holds({ ...eye, x: eye.x - Math.sign(x) * 0.5 }, PHONE, span(lies))).toBe(false)
      }
    }
  })

  it.each([7.3, -7.3])('옆으로 %d미터(위로 0.8): 옮겨도 다 안 들어오니 모자란 만큼만 넓힌다', (x) => {
    const lies = far(x, -0.8)
    const eye = look(1.2, PHONE, lies)
    expect([holds(eye, PHONE, span(lies)), holds(eye, PHONE, hero())]).toEqual([true, true])
    expect(eye.wide / usual(PHONE).wide).toBeGreaterThan(1)
    expect(eye.wide / usual(PHONE).wide).toBeLessThan(1.15)
    // 넓이도 자리와 함께 천천히 갔다가 돌아온다
    let was = usual(PHONE).wide
    for (let t = 0; t < 2.4; t += DT) {
      const { wide } = look(t, PHONE, lies)
      expect(Math.abs(wide - was)).toBeLessThan(0.05)
      was = wide
    }
    expect(look(TURN.home, PHONE, lies)).toEqual(usual(PHONE))
  })

  it('조금 벗어났으면 조금만 옮긴다: 현자가 조금 더 멀다고 화면이 훌쩍 가지 않는다', () => {
    const { m } = fall(2, 0, -Math.PI / 2)
    let was = usual(PHONE).x
    for (let x = 1; x < 6; x += 0.02) {
      m.root.x = x
      const eye = look(1.2, PHONE, m.lies({ ...HERO, x: x - 2 }))
      expect(eye.x - was).toBeLessThan(0.05)
      was = eye.x
    }
    expect(was).toBeGreaterThan(2)
  })

  it('화면의 위아래로 벗어나도 옮긴다', () => {
    for (const z of [-11, 13, 20]) {
      const lies = far(1, z)
      expect(holds(usual(WIDE), WIDE, span(lies))).toBe(false)
      expect([holds(look(1.2, WIDE, lies), WIDE, span(lies)), holds(look(1.2, WIDE, lies), WIDE, hero())]).toEqual([true, true])
    }
  })

  it('언덕에 서 있어도 평지에서와 똑같이 옮긴다: 주인공이 선 땅의 높이도 셈한다', () => {
    const up = 1.4
    // 높이 있는 것은 화면에서 그만큼 뒤에 겹쳐 보인다: 카메라도 그만큼 뒤를 본다
    const back = (up * TILT_COS) / TILT_SIN
    for (const [size, z] of [[WIDE, -11], [WIDE, -20], [WIDE, 13], [WIDE, 20], [PHONE, 25]] as const) {
      const lies = far(1, z)
      const base = usual(size)
      const plain = look(1.2, size, lies)
      expect(Math.abs(plain.z - base.z), `${size} ${z}`).toBeGreaterThan(0.3)
      const hill = new LastLook().at(1.2, { ...base, z: base.z - back }, { ...HERO, y: up }, lies.map((p) => ({ x: p.x, y: p.y + up, z: p.z })), size[0] / size[1])
      expect([hill.x, hill.z + back, hill.wide].map((v) => +v.toFixed(6))).toEqual([plain.x, plain.z, plain.wide].map((v) => +v.toFixed(6)))
    }
  })

  it('돌아오는 동안 주인공이 걸어도 화면이 튀지 않는다', () => {
    for (const speed of [-5, 5]) {
      let was: Eye | undefined
      stroll(speed, far(6), (t, eye, _, x) => {
        if (was) expect(Math.abs(eye.x - was.x), `${t.toFixed(2)}초`).toBeLessThan(0.3)
        expect(holds(eye, PHONE, hero(x)), `${t.toFixed(2)}초, 주인공`).toBe(true)
        was = eye
      })
    }
  })

  it('다 보이는 채로 이겼으면, 그 뒤에 주인공이 걸어가도 누운 몸을 붙잡으러 가지 않는다', () => {
    for (const speed of [-5, 5]) stroll(speed, far(1.5), (_, eye, base) => expect(eye).toEqual(base))
    // 벗어나서 옮긴 때에도, 돌아오는 동안 더 멀리 가지는 않는다
    let most = 9
    stroll(-5, far(5), (t, eye, base) => {
      if (t > FALL.fly) expect(eye.x - base.x).toBeLessThanOrEqual(most + 1e-9)
      most = eye.x - base.x
    })
  })
})

describe('될 때까지 다시 받기', () => {
  it('다 쉰 뒤에야 다시 받는다: 쉬지 않으면 끊긴 동안 일꾼을 쉴 새 없이 새로 띄운다', async () => {
    let times = 0
    let rested = () => {}
    const got = again(async () => {
      if (++times < 2) throw new Error('끊김')
      return '현자'
    }, undefined, () => new Promise<void>((done) => (rested = done)))
    for (let i = 0; i < 20; i++) await Promise.resolve()
    expect(times).toBe(1)
    rested()
    expect([await got, times]).toEqual(['현자', 2])
  })

  it('세 번 못 받고 네 번째에 받는다. 처음에는 바로, 그 뒤로는 점점 오래 쉰다', async () => {
    const [waits, missed]: [number[], number[]] = [[], []]
    let times = 0
    const got = await again(async () => {
      if (++times < 4) throw new Error('끊김')
      return '현자'
    }, (_, n) => missed.push(n), async (s) => void waits.push(s))
    expect([got, times, missed, waits]).toEqual(['현자', 4, [1, 2, 3], [0, 2, 4]])
  })

  it('오래 끊겨 있어도 그만두지 않고, 쉬는 시간은 더 길어지지 않는다', async () => {
    const waits: number[] = []
    let times = 0
    await again(async () => {
      if (++times < 40) throw new Error('끊김')
    }, undefined, async (s) => void waits.push(s))
    expect([waits.length, waits.at(-1), Math.max(...waits)]).toEqual([39, REST.at(-1), REST.at(-1)])
  })
})

describe('책이 신이 되는 순간의 카메라 (#404)', () => {
  it.each([[1280, 720, 5.6], [390, 844, 3], [844, 390, 5.6]] as const)('%i×%i: 0.4초에 반 너비 %f미터까지 다가가 있다가, 세상이 다시 돌 때 평소의 넓이로 돌아와 있다. 한 걸음에 크게 뛰지 않는다', (w, h, near) => {
    const usual = viewOf(w, h).half.x
    expect(Math.min(5.6, usual * 0.6)).toBeCloseTo(near, 1)
    const close = Math.min(5.6, usual * 0.6)
    expect(FIST_GUESS.calm).toBe(1.6)
    for (const t of [-1, 0, 1.6, 1.7, 9]) expect(drawn(t, usual, false), `${t}초`).toBe(usual)
    for (const t of [0.4, 0.7, 1, 1.35]) expect(drawn(t, usual, false), `${t}초`).toBeCloseTo(close, 9)
    // 다가갈 때는 처음이 가장 빠르고, 넓어질 때는 부드럽게 떠나 부드럽게 닿는다
    const step = (t: number) => drawn(t + DT, usual, false) - drawn(t, usual, false)
    for (let i = 0; i < 23; i++) expect(step(i * DT)).toBeLessThan(step((i + 1) * DT))
    expect(step(1.35)).toBeLessThan(step(1.475 - DT / 2) / 3)
    expect(step(1.6 - DT)).toBeLessThan(step(1.475 - DT / 2) / 3)
    for (let t = -0.1; t < 1.8; t += DT / 4) expect(Math.abs(step(t)) / usual, `${t.toFixed(3)}초`).toBeLessThan(0.12)
  })
  it('움직임 줄이기를 켰으면 늘 평소의 넓이다', () => {
    for (const [w, h] of [WIDE, PHONE]) for (let t = 0; t < 2; t += DT) expect(drawn(t, viewOf(w, h).half.x, true)).toBe(viewOf(w, h).half.x)
  })
})
