/**
 * 숲이 서기를 기다리는 동안 차오르는 줄 (night.html 의 #note).
 * 모델을 옮기고 셰이더를 맡기는 동안 화면이 1초 넘게 붙들리므로, 그때그때 너비를 적지 않고 끝까지 가는 움직임을 미리 깔아 둔다:
 * transform 의 움직임은 붙들린 동안에도 브라우저가 이어서 그린다. 붙들리기 직전에 깐 것은 풀린 뒤에야 시작하므로, 언제 깔든 끝까지 간다.
 * 실제로 끝난 만큼보다 뒤처지지 않고, 그 앞은 시간으로 어림해 갈수록 천천히 간다. 다 찼다고 하는 것은 숲이 선 때뿐이다.
 */

/** 몫 1을 하는 데 걸린다고 어림하는 빠르기 (초). 앞은 모델을 빚는 동안, 뒤는 다 빚고 무대에 올리는 동안이다 */
export const PACE = { bake: 2.6, last: 0.4 }
/** 실제로 끝난 만큼을 따라잡는 데 드는 시간과, 다 찰 때의 시간 (초) */
const CATCH = 0.35
export const FULL = 0.18
/** 고르자마자 끝난 것은 그 전에 된 일이다: 이만큼(초) 안에는 따라잡지 않고 바로 거기서 시작한다 */
const FRESH = 0.15
/** 미리 깔아 두는 길이 (초) */
const LONG = 90
/** 길을 이 자리들에서 꺾는다 (초) */
const STOPS = [0.1, 0.2, 0.35, 0.5, 0.75, 1, 1.4, 1.9, 2.5, 3.2, 4, 5, 6.5, 8, 10, 13, 17, 22, 30, 40, 60, LONG]

/** 줄의 너비 (픽셀, night.html). 고르는 화면이 없을 때의 것이고, 다른 때도 비슷하다 */
const WIDE = 116

/** 줄이 앞으로 갈 길: at(초)에 k(0~1) 만큼 차 있다 */
export type Path = { at: number; k: number }[]

/** 길의 그때 값 */
export function along(path: Path, t: number): number {
  const i = path.findIndex((p) => p.at > t)
  if (i < 0) return path.at(-1)!.k
  if (!i) return path[0]!.k
  const [a, b] = [path[i - 1]!, path[i]!]
  return a.k + ((b.k - a.k) * (t - a.at)) / (b.at - a.at)
}

/** 줄의 셈. 시각은 부르는 쪽이 초로 준다 */
export class Fill {
  private done = 0
  private pace = PACE.bake
  private began = Infinity
  path: Path = [{ at: 0, k: 0 }]

  /** total 은 할 일의 몫을 모두 더한 것이다 */
  constructor(private readonly total: number) {}

  /** 실제로 끝난 만큼 (0~1) */
  get real() {
    return Math.min(1, this.done / this.total)
  }
  /** 할 일 하나가 끝났다 */
  add(share: number, t: number) {
    this.done += share
    this.lay(t)
  }
  /** 얼굴을 골랐다: 여기서부터 줄이 보이고, 시간으로도 나아간다. 고르는 동안에는 실제로 끝난 만큼에 서 있다 */
  begin(t: number) {
    this.began = t
    this.lay(t)
  }
  /** 다 빚었다: 남은 것은 무대에 올리는 일뿐이라 빨라진다 */
  last(t: number) {
    this.pace = PACE.last
    this.lay(t)
  }
  /** 숲이 섰다 */
  end(t: number) {
    this.done = this.total
    this.path = [{ at: t, k: along(this.path, t) }, { at: t + FULL, k: 1 }]
  }

  private lay(t: number) {
    const now = along(this.path, t)
    const from = Math.max(now, this.real)
    if (t < this.began) return void (this.path = [{ at: t, k: from }])
    // 남은 몫의 제곱으로 느려진다: 빠르기가 지금 찬 만큼에만 달려 있어, 새로 깐 길이 앞의 길보다 뒤에 놓이는 일이 없다
    const at = (s: number) => (from >= 1 ? 1 : 1 - 1 / (1 / (1 - from) + s / this.pace))
    const jump = from > now + 0.005 && t - this.began > FRESH
    this.path = [{ at: t, k: jump ? now : from }, ...STOPS.filter((s) => !jump || s >= CATCH).map((s) => ({ at: t + s, k: at(s) }))]
  }
}

/** 셈한 길을 화면의 줄에 깐다. 읽어 주는 기기에는 실제로 끝난 만큼을 알린다 (--came: faces.ts 가 옮겨 적는다) */
export class FillBar {
  private anim?: Animation
  constructor(private readonly note: HTMLElement, private readonly fill: Fill) {}

  add(share: number) {
    this.go((t) => this.fill.add(share, t))
  }
  begin() {
    this.go((t) => this.fill.begin(t))
  }
  last() {
    this.go((t) => this.fill.last(t))
  }
  /** 숲이 섰다. 다 찬 줄이 화면에 한 번 나온 다음에 끝난다 */
  async end() {
    this.go((t) => this.fill.end(t))
    await this.anim?.finished
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  }

  private go(act: (t: number) => void) {
    const now = performance.now()
    act(now / 1000)
    const { path, real } = this.fill
    this.note.style.setProperty('--came', `${real}`)
    const bar = this.note.querySelector('i b')
    if (!bar) return
    const long = path.at(-1)!.at - path[0]!.at
    const slide = (k: number) => `translateX(${((k - 1) * 100).toFixed(2)}%)`
    // 한 점씩만 움직인다: 그보다 잘게 움직이면 보이지도 않으면서 장마다 새로 그리느라, 빚는 일의 처리기를 빼앗는다
    // 사파리는 steps 가 든 움직임을 본 줄기에서 돌려, 붙들린 동안 줄도 함께 선다: 거기서는 곧게 잇는다
    const steps = (k: number, next = k) => (navigator.vendor?.startsWith('Apple') ? 'linear' : `steps(${Math.max(1, Math.ceil((next - k) * WIDE))})`)
    const old = this.anim
    this.anim = bar.animate(long ? path.map((p, i) => ({ transform: slide(p.k), offset: (p.at - path[0]!.at) / long, easing: steps(p.k, path[i + 1]?.k) })) : [{ transform: slide(path[0]!.k) }, { transform: slide(path[0]!.k) }], { duration: Math.max(1, long * 1000), fill: 'both' })
    // 붙들려서 늦게 시작해도 제 시각의 자리에서 이어진다: 앞의 길이 그사이 간 데보다 뒤로 가지 않는다
    this.anim.startTime = now
    old?.cancel()
  }
}
