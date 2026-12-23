/** 화질 두 단계와, 느린 기기에서 안쪽 해상도를 내리는 일, 빠르기를 재는 일. three 도 화면도 모른다 */

export interface Quality {
  name: '높음' | '낮음'
  /** 안쪽에서 그리는 화소의 위쪽 한도. 넘으면 작게 그려 늘린다 */
  pixels: number
  shadow: number
  shadowTaps: number
  samples: number
  bloomSteps: number
  /** 적의 점을 모으는 칸을 몇 배로 */
  coarse: number
  /** 풀 · 지푸라기를 얼마나 남기나 */
  litter: number
}
export const HIGH: Quality = { name: '높음', pixels: 2_100_000, shadow: 2048, shadowTaps: 10, samples: 4, bloomSteps: 5, coarse: 1, litter: 1 }
export const LOW: Quality = { name: '낮음', pixels: 800_000, shadow: 1024, shadowTaps: 4, samples: 2, bloomSteps: 4, coarse: 2, litter: 0.65 }

/** 손가락으로 만지는 기기와 내장 그래픽은 낮음에서 시작한다. ?q=high · ?q=low 로 고를 수 있다 */
export const pickQuality = (asked: string | null, touch: boolean, graphics: string) =>
  asked === 'high' ? HIGH : asked === 'low' ? LOW : touch || /intel(?!.*arc)|swiftshader|basic render|radeon\(tm\) graphics/i.test(graphics) ? LOW : HIGH

/** 한 장에 이보다 오래 걸리면 느린 것이다 (ms). 60장 화면에서 열 장에 한 장쯤 놓치는 때다 */
const SLOW_MS = 18.5
const SCALES = [1, 0.85, 0.7, 0.55, 0.45]
/** 재는 동안과, 켠 뒤 · 바꾼 뒤에 버리는 동안 (ms). 새 크기의 첫 몇 장은 느리다 */
const WINDOW = 500
const WARM = 700
const SETTLE = 250

/** 느리면 안쪽 해상도를 한 칸씩 내린다. 내려도 빨라지지 않으면 되돌리고 조금 뒤에 다시 해 본다. 세 번 헛되면 해상도 탓이 아니므로 그만둔다 */
export class Governor {
  private step = 0
  private skip = WARM
  private sum = 0
  private count = 0
  private before = 0
  private from = 0
  private tries = 3
  get scale() {
    return SCALES[this.step]!
  }
  /** 한 장에 걸린 시간을 넣는다. 크기를 바꿔야 하면 true */
  feed(ms: number): boolean {
    // 다른 창을 보고 온 틈은 느린 것이 아니다
    if (!this.tries || ms > 250) return false
    if (this.skip > 0) {
      this.skip -= ms
      return false
    }
    this.sum += ms
    this.count++
    if (this.sum < WINDOW) return false
    const mean = this.sum / this.count
    this.sum = this.count = 0
    if (this.before && mean > this.before * 0.95) {
      this.tries--
      this.before = 0
      this.skip = 3000
      this.step = this.from
      return true
    }
    this.before = 0
    if (mean < SLOW_MS || this.step === SCALES.length - 1) return false
    this.before = mean
    this.from = this.step
    // 많이 느리면 두 칸을 한 번에 내린다
    this.step = Math.min(SCALES.length - 1, this.step + (mean > SLOW_MS * 1.5 ? 2 : 1))
    this.skip = SETTLE
    return true
  }
}

const slowest5 = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length * 0.95)] ?? 0

/** 1초마다 그린 장수와 느린 5% (ms) */
export class Meter {
  private from = -1
  private last = 0
  private list: number[] = []
  /** 끝난 1초마다의 장수 */
  readonly seconds: number[] = []
  readonly all: number[] = []
  /** 한 장을 그렸다 (now 는 ms). 1초가 찼으면 그 1초의 값을 돌려준다 */
  tick(now: number): { fps: number; slow: number } | null {
    if (this.from < 0) {
      this.from = this.last = now
      return null
    }
    this.list.push(now - this.last)
    this.all.push(now - this.last)
    this.last = now
    if (now - this.from < 1000) return null
    const fps = (this.list.length * 1000) / (now - this.from)
    const out = { fps, slow: slowest5(this.list) }
    this.seconds.push(fps)
    this.list = []
    this.from = now
    return out
  }
  /** 다 돌린 뒤 한 줄로 남길 값 */
  report() {
    const total = this.all.reduce((a, b) => a + b, 0)
    return {
      fps: (this.all.length * 1000) / Math.max(1, total),
      slow: slowest5(this.all),
      worst: Math.min(...this.seconds),
      /** 30장 아래로 떨어진 1초의 수. 30장 화면의 떨림은 봐준다 */
      under: this.seconds.filter((v) => v < 29.5).length,
    }
  }
}
