import { lerp, smoothstep } from '../models/clay'

/** 인트로의 시각표와 자리. 그림을 모른다: 대본(film.ts)도, 규칙에 넘겨주는 일(begin.ts)도 여기서 읽는다 */

// ===== 시각 (초) =====
export const T = {
  light: 0.7, wake: 3.3, stood: 5.9, look: 6.1, thud: [8.1, 8.9], bang: 9.05, meet: 10.0, roar: 11.0, walk: 12.3, hud: 15.2, over: 15.95, near: 16.3,
  touch: 16.6, rear: 18.0, dodge: 18.75, slam: 19.45, punch: 19.95, rear2: 21.9, fall: 23.1, drop: 23.7, land: 24.45, go: 25.5, pick: 26.4, wear: 27.35, home: 27.95, foes: 28.9, end: 32.5,
}

// ===== 길 위의 자리 (지역의 서쪽 끝에서 x미터, 길 한가운데에서 z미터) =====
/** 주인공은 왼쪽에 누워 있고 곰은 오른쪽 어둠에서 온다 */
export const BED = { x: 15, z: -0.35, yaw: 1.05 }
const LAIR = { x: 28.4, z: -0.9 }
const MEET = { x: 24.2, z: -0.6 }
const FIGHT = { x: 18.9, z: -0.1 }
/** 책이 떨어진 자리 */
export const BOOK = { x: 15.6, z: 0.5 }
/** 내려칠 때 곰이 보는 쪽 */
export const AIM = -0.95

export type Key = readonly [t: number, ...v: number[]]
/** 열쇠 사이를 부드럽게 잇는다 */
export function track(keys: readonly Key[], t: number, soft = true): number[] {
  const i = keys.findIndex(([at]) => at > t)
  if (i < 0) return keys[keys.length - 1]!.slice(1)
  if (i === 0) return keys[0]!.slice(1)
  const [a, b] = [keys[i - 1]!, keys[i]!]
  const k = (t - a[0]) / (b[0] - a[0])
  return a.slice(1).map((v, j) => lerp(v, b[j + 1]!, soft ? smoothstep(0, 1, k) : k))
}

/** 곰이 어둠에서 걸어 나오기 시작하는 때 */
export const COMES = T.meet - 1.4
const BEAR: Key[] = [[COMES, LAIR.x, LAIR.z], [T.roar - 0.3, MEET.x, MEET.z], [T.walk, MEET.x, MEET.z], [T.touch, FIGHT.x + 1.6, FIGHT.z], [T.touch + 1.1, FIGHT.x, FIGHT.z]]
const FACES: Key[] = [[T.walk, -1.32], [T.touch, -1.22], [T.rear, -1.22], [T.rear + 0.6, AIM], [T.fall, AIM]]
/** 곰의 자리와 보는 쪽 (yaw 는 그림의 각: 0이 이쪽, 오른쪽이 +) */
export function bearAt(t: number) {
  const [x, z] = track(BEAR, t, false) as [number, number]
  return { x, z, yaw: track(FACES, t)[0]! }
}

/** 주인공이 걷는 길 */
export const HERO: Key[] = [
  [0, BED.x, BED.z], [T.near - 0.35, BED.x, BED.z], [T.touch, 17.1, 0.65], [T.touch + 1.15, 15.4, 0.95], [T.dodge, 15.5, 0.95], [T.dodge + 0.6, 14.7, 2.6], [T.slam + 0.1, 14.7, 2.6], [T.punch, 15.35, 1.95],
  [T.rear2 + 0.15, 15.5, 1.95], [T.rear2 + 0.65, 16.9, 1.2], [T.fall, 17, 1.15], [T.fall + 0.25, 16.7, 1.1], [T.fall + 0.8, 14, 0.7], [T.go, 14, 0.7], [T.pick - 0.1, BOOK.x - 0.72, BOOK.z + 0.1], [T.foes + 0.35, BOOK.x - 0.72, BOOK.z + 0.1], [T.foes + 1.5, 17.3, 0.6], [T.end, 18, 0.55],
]
/** 조작이 넘어오는 순간 두 몸이 선 자리. 여기까지 대본이 움직이고, 여기서부터 규칙이 움직인다 */
export const HANDOVER = { hero: { x: BED.x, z: BED.z }, bear: bearAt(T.over) }

// ===== 카메라 =====
/** 보는 자리와, 보이는 넓이의 반(가로 미터). 노는 화면은 12.5다 */
const CAMERA: Key[] = [
  [0, 15.6, -1.75, 4.5], [T.wake, 15.5, -1.8, 4.7], [T.stood, 15.1, -1.95, 4.5], [T.bang, 15.1, -1.95, 4.4], [T.bang + 0.35, 15.0, -1.9, 3.9], [T.meet - 0.1, 15.1, -1.9, 4.1],
  [T.roar - 0.15, 20.4, -1.9, 7.4], [T.walk, 20.3, -1.9, 7.2], [T.walk + 1.6, 19.2, -1.6, 8.2], [T.hud + 0.4, 18.3, -1.5, 10], [T.near + 0.5, 17.6, -1.7, 10], [T.rear + 0.4, 17.3, -2.2, 9.6], [T.slam + 0.5, 17.3, -1.9, 9.2],
  [T.rear2 + 0.3, 17.4, -2.2, 9.6], [T.fall + 0.4, 17.3, -2.1, 9], [T.land, 16.4, -1.2, 6.6], [T.go, 15.9, -1.0, 5.8], [T.pick, 15.6, -1.0, 4.9], [T.home + 0.8, 15.3, -1.1, 4.5], [T.foes + 0.9, 17.6, -1.0, 8.2], [T.end, 18.6, -0.9, 9],
]

/** 세로로 긴 화면(휴대폰)의 카메라. 혼자 있을 때는 더 다가가고, 곰이 나오면 둘이 다 들어올 만큼만 물러난다. 조작이 넘어올 때까지만 쓴다 */
const TALL: Key[] = [
  [0, 15.3, -1.1, 2.7], [T.wake, 15.2, -1.2, 2.8], [T.stood, 15.1, -1.4, 2.7], [T.bang, 15.1, -1.5, 2.7], [T.bang + 0.35, 15.1, -1.5, 2.4], [T.meet - 0.1, 15.1, -1.5, 2.5],
  [T.roar - 0.15, 20.6, -2.2, 7.1], [T.walk, 20.5, -2.2, 7], [T.walk + 1.6, 19.9, -2, 6.4], [T.over, 19.1, -1.8, 5.4],
]
/** 그때 대본이 보는 자리. aspect 는 화면의 가로 나누기 세로 */
export function eyeAt(t: number, aspect: number): Eye {
  const tall = 1 - smoothstep(0.7, 1.2, aspect)
  const [a, b] = [track(CAMERA, t), track(TALL, t)] as [number, number, number][]
  const [x, z, wide] = a!.map((v, i) => lerp(v, b![i]!, tall)) as [number, number, number]
  return { x, z, wide }
}

/** 화면을 땅에서 35도로 내려다본다 */
const PITCH = (35 * Math.PI) / 180
export const [TILT_SIN, TILT_COS] = [Math.sin(PITCH), Math.cos(PITCH)]
/** 두 몸이 화면에서 차지하는 크기 (미터): 곁으로, 발치에서 아래로, 위로 */
const HERO_BOX = { side: 0.8, low: 0.5, high: 2 }
const BEAR_BOX = { side: 3.1, low: 1.1, high: 3.4, rear: 5.8 }
/** 화면 둘레에 비워 두는 몫: 위에는 곰의 체력 막대가, 아래에는 내 체력이 있다 */
const EDGE = { side: 0.94, top: 0.8, low: 0.8 }
/** 넓이의 반이 이보다 좁아지지 않는다 (미터) */
const CLOSEST = { side: 4.6, tall: 5.2 }

export interface Eye { x: number; z: number; wide: number }
/** 세계의 자리(미터)를 w×h 화면의 픽셀로 옮기는 셈 */
export const onScreen = (eye: Eye, w: number, h: number) => (x: number, y: number, z: number) => ({
  x: ((x - eye.x) / eye.wide) * (w / 2) + w / 2,
  y: h / 2 - (((y * TILT_COS - (z - eye.z) * TILT_SIN) / eye.wide) * w) / 2,
})
/**
 * 싸움 카메라: 주인공과 곰 사이를 보고, 둘이 다 들어올 만큼 물러난다. 세로로 긴 화면에서는 저절로 더 물러난다.
 * up 은 곰이 일어선 정도, aspect 는 화면의 가로 나누기 세로. zone 은 내려칠 원: k 만큼(0~1) 그것까지 온전히 담는다
 */
export function fightEye(hero: { x: number; z: number }, bear: { x: number; z: number }, up: number, aspect: number, zone?: { x: number; z: number; r: number; k: number }): Eye {
  // 땅의 자리를 화면의 세로로: 멀수록(z가 작을수록) 위다
  const v = (z: number) => -z * TILT_SIN
  const tall = lerp(BEAR_BOX.high, BEAR_BOX.rear, up) * TILT_COS
  let left = Math.min(hero.x - HERO_BOX.side, bear.x - BEAR_BOX.side)
  let right = Math.max(hero.x + HERO_BOX.side, bear.x + BEAR_BOX.side)
  let low = Math.min(v(hero.z) - HERO_BOX.low, v(bear.z) - BEAR_BOX.low)
  if (zone) {
    left = lerp(left, Math.min(left, zone.x - zone.r), zone.k)
    right = lerp(right, Math.max(right, zone.x + zone.r), zone.k)
    low = lerp(low, Math.min(low, v(zone.z + zone.r)), zone.k)
  }
  const high = Math.max(v(hero.z) + HERO_BOX.high * TILT_COS, v(bear.z) + tall)
  const side = (right - left) / 2 / EDGE.side
  const half = Math.max((high - low) / (EDGE.top + EDGE.low), CLOSEST.tall)
  const wide = Math.max(side, half * aspect, CLOSEST.side)
  // 위아래로 비워 둔 몫이 다르면 그만큼 가운데를 옮긴다
  const middle = (high + low) / 2 + ((EDGE.low - EDGE.top) / 2) * (wide / aspect)
  return { x: (left + right) / 2, z: -middle / TILT_SIN, wide }
}
