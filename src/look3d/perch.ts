/** 갈 곳의 표지를 놓을 자리. 화면을 모른다: 재어 둔 네모들만 받는다 (hud.ts 의 draw) */

/** 표지의 가운데가 화면의 옆 끝과 위아래 끝에서 떨어지는 거리. 위에는 남은 수와 걸음의 그림이, 아래에는 지닌 유물이 있다. 가로로 든 휴대폰처럼 낮은 화면에서는 주인공을 가리지 않게 위아래로 덜 떨어진다 (px, 화면 높이의 반에 대한 몫) */
const SIDE = 34
/** 걸음 그림의 판이 위에서 80px까지 내려오고, 부리는 흔들리며 가운데에서 49px까지 나온다: 이만큼 떨어지면 그 둘이 닿지 않는다. 낮은 화면에서는 LOW 가 이것을 줄이므로 판을 따로 비킨다 */
const EDGE = 132
const LOW = 0.6
/** 표지의 반과 바깥의 부리를 더한 길이 */
const REACH = 50
/** 판의 옆으로 비킨 표지가 판의 끝에서 떨어지는 거리: 살짝 기운 부리까지 닿지 않는다 */
const PAST = 30
/** 화면 가운데의 주인공에서 표지의 가운데가 이만큼은 떨어진다 */
const ASIDE = 56
/** 갈 곳이 양쪽으로 이만큼(라디안, 3도) 안에서 흔들리는 동안 표지는 제자리에 있다: 비킬 자리가 갈리는 각도에 걸려도 오가지 않는다. 부리는 늘 바로 가리킨다 */
const SLACK = (3 * Math.PI) / 180

export type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom' | 'width'>
/** 화면의 반(w, t)과, 지닌 유물이나 책 메뉴(box) · 노치와 아래 막대가 차지하지 않은 자리(safe) · 위 가운데의 판(lid) */
export interface Room { w: number; t: number; box: Box; safe: Box; lid: Box }

export class Perch {
  /** 자리를 잡는 데 쓴 쪽 (라디안) */
  private held: number | undefined
  /** 표지가 주인공이나 위 판을 비켜 선 쪽 (-1 왼쪽, 1 오른쪽). 비키는 동안에는 바꾸지 않는다: 바로 아래로 걸으면 갈 곳이 좌우로 조금씩 흔들린다 */
  private side = 0

  /** 표지가 꺼졌다: 다음에는 바로 그쪽에 뜬다 */
  rest() {
    this.held = undefined
  }

  /** 갈 곳은 화면 가운데에서 (dx, dy) 픽셀 떨어져 있다 (화면 밖) */
  put(dx: number, dy: number, { w, t, box, safe, lid }: Room) {
    const turn = Math.atan2(dy, dx)
    const held = this.held ?? turn
    const off = Math.atan2(Math.sin(turn - held), Math.cos(turn - held))
    this.held = Math.abs(off) > SLACK ? turn - Math.sign(off) * SLACK : held
    const far = Math.hypot(dx, dy)
    const [u, v] = [Math.cos(this.held) * far, Math.sin(this.held) * far]
    // 위아래에 놓인 것과 겹치지 않는 안쪽 네모에 붙인다. 네모는 노치와 아래 막대가 차지한 자리만큼 더 들어온다
    const edge = u < 0 ? box.left : 2 * w - safe.right + box.left - safe.left
    const rim = EDGE + (v < 0 ? safe.top : 2 * t - safe.bottom)
    const k = Math.min((w - edge - SIDE) / Math.max(1, Math.abs(u)), (t - Math.min(rim, t * LOW)) / Math.max(1, Math.abs(v)))
    let x = w + u * k
    // 왼쪽 아래에서는 지닌 유물의 칸 위로 비켜 간다
    const above = () => Math.min(t + v * k, box.top - REACH + Math.max(0, x - box.right - REACH))
    let y = above()
    // 위 가운데의 판에 부리가 닿지 않는 높이와, 그 옆으로 벗어나는 거리
    const under = lid.bottom + REACH + 1
    const roof = lid.width / 2 + PAST
    const close = () => y < under && Math.abs(x - w) < roof
    // 칸이 높아 그 위가 모자라면 칸의 오른쪽에 선다
    if (y < t + v * k && (y < safe.top + REACH || close())) {
      x = box.right + REACH + 2
      y = Math.min(t + v * k, box.bottom - REACH / 2)
    }
    // 판에 닿으면 내린다. 낮은 화면이라 그만큼 내리면 주인공을 가릴 때는 판의 옆으로 비킨다
    if (v < 0 && close() && under <= t - ASIDE) y = under
    const lidded = v < 0 && close()
    // 낮은 화면에서 칸이 가운데까지 늘어서면 그 위가 바로 주인공이다: 옆으로 비킨다
    const inway = v > 0 && Math.abs(x - w) < ASIDE && y < t + ASIDE
    // 한쪽으로 비켰으면 거의 똑바로인 동안은 그쪽에 머문다: 갈 곳이 조금 흔들릴 때마다 양쪽을 오가지 않는다
    const stay = inway || Math.abs(u) < 0.18 * Math.abs(v)
    this.side = lidded || inway ? (stay && this.side) || (u < 0 ? -1 : 1) : 0
    if (this.side) x = w + this.side * (inway ? ASIDE : roof)
    if (inway) y = above()
    return { x, y, turn }
  }
}
