/**
 * 숲이 서기를 기다리는 동안 차오르는 줄 (night.html 의 #note).
 * 모델을 옮기고 셰이더를 맡기는 동안 화면이 1초 넘게 붙들리므로, 그때그때 너비를 적지 않고 끝까지 가는 움직임을 미리 깔아 둔다:
 * transform 의 움직임은 붙들린 동안에도 브라우저가 이어서 그린다. 붙들리기 직전에 깐 것은 풀린 뒤에야 시작하므로, 언제 깔든 끝까지 간다.
 * 실제로 끝난 만큼보다 뒤처지지 않고, 그 앞은 시간으로 어림해 갈수록 천천히 가되 멎어 보일 만큼 느려지지는 않는다. 다 찼다고 하는 것은 숲이 선 때뿐이다.
 */

/** 몫 1을 하는 데 걸린다고 어림하는 빠르기 (초). 앞은 모델을 빚는 동안, 뒤는 다 빚고 무대에 올리는 동안의 가장 빠른 것이다 */
export const PACE = { bake: 5, last: 0.4 }
/** 무대에 올리는 빠르기는 다 빚기까지 걸린 시간의 이만큼이다: 빚는 데 오래 걸린 기기는 올리는 데도 오래 걸린다 */
const LIKE = 0.2
/** 1초에 적어도 이만큼은 간다: 116픽셀인 줄이 0.2초에 한 픽셀이다. 0.36초 넘게 한 픽셀도 안 가면 멎은 것으로 보인다. 더 빠르면 느린 기기에서 숲이 서기 전에 끝에 닿아 선다 */
export const FLOOR = 0.04
/** 시간으로는 여기까지만 간다 */
export const TOP = 0.985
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

/** 길에서 줄이 한 픽셀씩 가는 때. 처음과 끝은 그대로 둔다 */
export function dots(path: Path): Path {
  const px = (k: number) => Math.floor(k * WIDE + 1e-6)
  const out = [{ at: path[0]!.at, k: px(path[0]!.k) / WIDE }]
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1]!, path[i]!]
    for (let n = px(a.k) + 1; n <= px(b.k); n++) out.push({ at: a.at + ((b.at - a.at) * Math.max(0, n / WIDE - a.k)) / (b.k - a.k), k: n / WIDE })
  }
  return [...out, { at: path.at(-1)!.at, k: out.at(-1)!.k }]
}

/** 줄의 셈. 시각은 부르는 쪽이 초로 준다 */
export class Fill {
  private done = 0
  private pace = PACE.bake
  private began = Infinity
  path: Path = [{ at: 0, k: 0 }]

  /** total 은 할 일의 몫을 모두 더한 것이고, since 는 빚기 시작한 때다 */
  constructor(private readonly total: number, private readonly since = 0) {}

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
  /** 다 빚었다: 남은 것은 무대에 올리는 일뿐이라 빨라진다. 고르는 동안 다 빚었으면 올리는 일도 그동안 거의 끝난다 */
  last(t: number) {
    this.pace = t < this.began ? PACE.last : Math.min(PACE.bake, Math.max(PACE.last, (t - this.since) * LIKE))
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
    // 남은 몫의 제곱으로 느려지다가 FLOOR 부터는 고르게 간다
    const top = Math.max(TOP, from)
    const slow = Math.min(top, Math.max(from, 1 - Math.sqrt(FLOOR * this.pace)))
    const bend = from < 1 ? this.pace * (1 / (1 - slow) - 1 / (1 - from)) : 0
    const stop = bend + (top - slow) / FLOOR
    const at = (s: number) => (s < bend ? 1 - 1 / (1 / (1 - from) + s / this.pace) : Math.min(top, slow + (s - bend) * FLOOR))
    const jump = from > now + 0.005 && t - this.began > FRESH
    const stops = [...new Set([...STOPS, bend, stop])].filter((s) => s > 0 && (!jump || s >= CATCH)).sort((a, b) => a - b)
    const path = [{ at: t, k: jump ? now : from }, ...stops.map((s) => ({ at: t + s, k: at(s) }))]
    // 따라잡는 도중에 다시 깔면 앞의 길이 잠시 앞선다. 붙들려 있는 동안에는 앞의 길이 화면에 나오므로, 그보다 뒤에 놓이지 않게 앞선 데는 앞의 길을 따른다
    const old = this.path
    const ahead = old.filter((p) => p.at > t && p.k > along(path, p.at))
    this.path = [...path.map((p) => ({ at: p.at, k: Math.max(p.k, along(old, p.at)) })), ...ahead].sort((a, b) => a.at - b.at)
  }
}

/** 셈한 길을 화면의 줄에 깐다. 읽어 주는 기기에는 실제로 끝난 만큼을 알린다 (--came: faces.ts 가 옮겨 적는다). 줄은 꾸밈이라, 깔지 못해도 부른 쪽은 그대로 간다 */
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
    await this.anim?.finished.catch(() => {})
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  }

  private go(act: (t: number) => void) {
    try {
      this.show(act)
    } catch (e) {
      console.error(e)
      // 앞에 깐 긴 것이 끝나기를 기다리지 않는다
      this.anim = undefined
    }
  }

  private show(act: (t: number) => void) {
    const now = performance.now()
    act(now / 1000)
    const { path, real } = this.fill
    this.note.style.setProperty('--came', `${real}`)
    const bar = this.note.querySelector('i b')
    if (!bar) return
    // 한 픽셀씩만 움직인다: 그보다 잘게 움직이면 보이지도 않으면서 장마다 새로 그리느라, 빚는 일의 처리기를 빼앗는다
    // 사파리는 steps 가 든 움직임을 본 줄기에서 돌려, 붙들린 동안 줄도 함께 선다: 거기서는 곧게 잇는다
    const smooth = navigator.vendor?.startsWith('Apple')
    const way = path.length > 1 ? (smooth ? path : dots(path)) : [path[0]!, path[0]!]
    const long = way.at(-1)!.at - way[0]!.at
    const old = this.anim
    this.anim = bar.animate(
      way.map((p, i) => ({ transform: `translateX(${((p.k - 1) * 100).toFixed(2)}%)`, offset: long ? Math.min(1, (p.at - way[0]!.at) / long) : i, easing: smooth ? 'linear' : 'steps(1)' })),
      { duration: Math.max(1, long * 1000), fill: 'both' },
    )
    // 붙들려서 늦게 시작해도 제 시각의 자리에서 이어진다: 앞의 길이 그사이 간 데보다 뒤로 가지 않는다
    this.anim.startTime = now
    old?.cancel()
  }
}
