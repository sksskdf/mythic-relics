import { FIST_GUESS } from '../data/fist'
import { TILT_COS, TILT_SIN, type Eye } from './intro/script'
import { FALL } from './sage'

/**
 * 세상이 선 동안의 카메라 둘: 신이 되는 순간(drawn)과 이긴 순간(LastLook).
 * 이긴 순간의 카메라: 멀리서 벼락으로 이겨도 현자가 허물어져 눕는 것이 화면에 보이게, 세상이 멈춘 동안 그쪽으로 옮겼다가 돌아온다.
 * 평소의 카메라는 주인공만 따라가서, 길쭉한 휴대폰에서는 6미터만 떨어져도 현자가 화면 밖에서 쓰러졌다. 그림도 규칙도 모르고 자리만 셈한다
 */

/** 몸이 땅에 닿을 때까지 다 옮긴다: 누운 것만이 아니라 허물어지는 것도 보인다. 돌아오는 것은 금빛이 주인공에게 날아가는 빠르기에 맞추고, 끝 화면이 뜨기 전에 마친다 (이긴 뒤의 초) */
export const TURN = { there: FALL.thud, back: 1.55, home: 2.25 } as const

/** 조금이라도 벗어났으면 벗어난 만큼에 이만큼까지 더 옮긴다 (미터): 몸의 끝이 화면의 끝에 꼭 붙지 않게 */
const SPARE = 0.3
interface Point {
  x: number
  y: number
  z: number
}
/** 주인공이 차지하는 크기 (미터): 발에서 왼쪽 · 오른쪽 · 위로. 몸보다 머리 뒤에 펼쳐 뜬 책(pack.ts 의 loft)이 크다. 흔들리고 짙은 테가 둘린 만큼까지 넣는다 */
const BODY = { left: 0.75, right: 0.85, high: 2.6 }

const ease = (t: number) => {
  const k = Math.max(0, Math.min(1, t))
  return k * k * (3 - 2 * k)
}
/** 이긴 지 t 초에 얼마나 옮겨 가 있나 (0~1) */
export const gone = (t: number) => ease(t / TURN.there) * (1 - ease((t - TURN.back) / (TURN.home - TURN.back)))

/** 신이 되는 순간의 카메라: 당겼을 때의 반 너비(미터와, 평소의 몫 가운데 작은 것), 당기는 시간, 세상이 다시 돌기 앞에 넓히는 시간 (초) */
export const CLOSE = { wide: 5.6, share: 0.6, into: 0.4, out: 0.25 } as const
/**
 * 신이 된 뒤 t 초에 그릴 반 너비 (미터). usual 은 평소의 것이고, 세상이 서 있는 동안(FIST_GUESS.calm)만 좁다: 펼쳐진 책이 크게 보이고, 온 화면의 힘은 다 넓어진 화면을 친다.
 * calm 은 움직임 줄이기다: 켜져 있으면 늘 평소의 것이다
 */
export function drawn(t: number, usual: number, calm: boolean) {
  const long = FIST_GUESS.calm
  if (calm || t <= 0 || t >= long) return usual
  const near = Math.min(CLOSE.wide, usual * CLOSE.share)
  const k = Math.min(1 - Math.max(0, 1 - t / CLOSE.into) ** 2, ease((long - t) / CLOSE.out))
  return usual + (near - usual) * k
}

/** 화면의 반이 half 일 때 lo 에서 hi 까지 다 들어오게 옮길 만큼. 가운데가 0이다. 이미 다 들어와 있으면 0이다 */
function slide(lo: number, hi: number, half: number) {
  const over = hi - half
  if (over > 0) return over + Math.min(over, SPARE)
  const under = -half - lo
  return under > 0 ? -under - Math.min(under, SPARE) : 0
}

/**
 * 이긴 뒤의 카메라. 옮기는 것은 주인공과 누운 몸이 함께 들어오는 가장 작은 만큼이고, 그래도 다 안 들어올 때만 넓힌다.
 * 얼마나 옮길지는 세상이 멈춘 동안에만 정한다: 그 뒤에 주인공이 걸어가도 누운 몸을 붙잡으러 가지 않고 돌아오기만 한다
 */
export class LastLook {
  private x = 0
  private z = 0
  private more = 1

  /** 이긴 지 t 초인 장에 볼 자리와 넓이. base 는 평소의 카메라(주인공을 따라가는 것), lies 는 다 누운 몸의 끝점들(Motion.lies)이다. 이미 다 보였으면 base 를 그대로 돌려준다 */
  at(t: number, base: Eye, hero: Point, lies: readonly Point[], aspect: number): Eye {
    // 높이 있는 것은 화면에서 그만큼 뒤쪽 땅에 겹쳐 보인다
    const lift = TILT_COS / TILT_SIN
    const v = (y: number, z: number) => z - y * lift - base.z
    const [west, east, north, south] = [hero.x - base.x - BODY.left, hero.x - base.x + BODY.right, v(hero.y + BODY.high, hero.z), v(hero.y, hero.z)]
    const deep = base.wide / aspect / TILT_SIN
    if (t <= FALL.fly) {
      const [x, z] = [lies.map((p) => p.x - base.x), lies.map((p) => v(p.y, p.z))]
      const [left, right, top, low] = [Math.min(west, ...x), Math.max(east, ...x), Math.min(north, ...z), Math.max(south, ...z)]
      this.more = Math.max(1, (right - left) / 2 / base.wide, (low - top) / 2 / deep)
      this.x = slide(left, right, base.wide * this.more)
      this.z = slide(top, low, deep * this.more)
    }
    const k = gone(t)
    if (k <= 0 || (!this.x && !this.z && this.more === 1)) return base
    const more = 1 + (this.more - 1) * k
    // 끝에 여유를 더하느라, 또 돌아오는 동안 주인공이 반대쪽으로 걸어서 주인공이 화면 밖으로 나가는 일은 없다
    const keep = (shift: number, lo: number, hi: number, half: number) => Math.max(Math.min(0, hi - half), Math.min(Math.max(0, lo + half), shift * k))
    return { x: base.x + keep(this.x, west, east, base.wide * more), z: base.z + keep(this.z, north, south, deep * more), wide: base.wide * more }
  }
}
