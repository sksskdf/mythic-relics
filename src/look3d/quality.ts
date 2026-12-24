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

/** 손가락으로 만지는 기기와 내장 그래픽, 그래픽이 제때 켜지지 않은(null, card.ts) 느린 기기는 낮음에서 시작한다. ?q=high · ?q=low 로 고를 수 있다 */
export const pickQuality = (asked: string | null, touch: boolean, graphics: string | null) =>
  asked === 'high' ? HIGH : asked === 'low' ? LOW : touch || graphics === null || /intel(?!.*arc)|swiftshader|basic render|radeon\(tm\) graphics/i.test(graphics) ? LOW : HIGH

/** 한 장에 이보다 오래 걸리면 느린 것이다 (ms). 60장 화면에서 열 장에 한 장쯤 놓치는 때다 */
const SLOW_MS = 18.5
const SCALES = [1, 0.85, 0.7, 0.55, 0.45]
/** 끊긴 장은 아무리 길어도 한 장 놓친 것으로만 친다 (ms) */
const MISS = 33.4
/** SLOW_MS 의 박자에서 밀린 시간이 이만큼이면 (ms) 다 찬 것이다. 늘 22ms 걸리면 1초에 찬다 */
const LATE = 150
/** 이만큼 고르게 그렸으면 (ms) 밀린 것을 잊는다. 늘 느린 기기는 0.14초에 한 장은 놓친다 */
const CALM = 200
/** 밀리기 시작한 지 이만큼 지나도 (ms) 다 찬 채면 내린다. 켜고 2초 안에는 곧바로, 그 뒤에는 잠깐 바쁜 것이 아닌지 더 보고 내린다 */
const SOON = 900
const LASTS = 2000
/** 내린 뒤 이만큼 그려 보고 빨라졌는지 본다 (ms) */
const CHECK = 500
/** 되돌리고 이 안에 (ms) 또 느리면 늘 느린 것이다. 더 뒤에 느려진 것은 다른 일로 본다 */
const AGAIN = 10_000
/** 켠 뒤, 바꾼 뒤, 창 크기가 바뀌거나 가려졌다 돌아온 뒤에 버리는 동안 (ms). 새 크기의 첫 몇 장은 느리다 */
const WARM = 700
const SETTLE = 250
const REST = 1000

const middle = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1]!
/** 한 장에 보통 걸리는 시간 (ms). 끊긴 장은 한 장 놓친 것만큼만 쳐서, 내리기 앞뒤에 끊김이 몇 번 섞였든 견줄 수 있다 */
const usual = (list: number[]) => {
  const cap = 2 * middle(list)
  return list.reduce((sum, ms) => sum + Math.min(ms, cap), 0) / list.length
}

/**
 * 느리면 안쪽 해상도를 내린다. 내려도 빨라지지 않으면 되돌리고, 그래도 느리면 조금 뒤에 한 칸 더 내려 본다. 세 번 헛되면 해상도 탓이 아니므로 그만둔다.
 * 다시 올리지는 않으므로 끊김에 속지 않아야 한다: 평균을 보면 끊김 하나에도 넘고, 지나가서 빨라진 것이 내려서 빨라진 것으로 보인다.
 * 그래서 박자보다 늦은 만큼 쌓고 이른 만큼 던다. 끊김과 잠깐 바쁜 때는 곧 갚고, 늘 느린 기기만 다 찬 채로 남는다
 */
export class Governor {
  private step = 0
  private skip = WARM
  /** 켠 뒤로 그린 시간, 밀린 시간, 고르게 이어진 시간 */
  private age = 0
  private late = 0
  private calm = 0
  /** 밀리기 시작한 때부터(확인하는 동안에는 내린 때부터) 그린 장들과 그 합 */
  private list: number[] = []
  private sum = 0
  /** 내리기 전에 한 장이 걸린 시간. 0이면 확인할 것이 없다 */
  private before = 0
  private from = 0
  /** 헛되이 내린 횟수와, 마지막으로 되돌린 때 */
  private wasted = 0
  private back = 0
  get scale() {
    return SCALES[this.step]!
  }
  /** 창 크기가 바뀌었거나 가려졌다 돌아왔다: 잠깐 재지 않고, 재던 것은 버린다. 내린 것을 확인하던 중이면 쉬고 나서 다시 확인한다 */
  rest() {
    this.skip = Math.max(this.skip, REST)
    this.clear()
  }
  private clear() {
    this.late = this.calm = this.sum = 0
    this.list = []
  }
  /** 한 장에 걸린 시간을 넣는다. 크기를 바꿔야 하면 true */
  feed(ms: number): boolean {
    // 다른 창을 보고 온 틈은 느린 것이 아니다
    if (this.wasted === 3 || ms > 250) return false
    this.age += ms
    if (this.skip > 0) {
      this.skip -= ms
      return false
    }
    this.list.push(ms)
    this.sum += ms
    return this.before ? this.check() : this.watch(ms)
  }
  /** 늘 느리면 내린다 */
  private watch(ms: number) {
    this.late = Math.min(LATE, Math.max(0, this.late + Math.min(ms, MISS) - SLOW_MS))
    this.calm = ms > SLOW_MS ? 0 : this.calm + ms
    if (!this.late || this.calm > CALM) this.clear()
    return this.late === LATE && this.sum >= (this.age < LASTS ? SOON : LASTS) && this.lower()
  }
  private lower() {
    const last = SCALES.length - 1
    this.before = this.step < last ? usual(this.list) : 0
    this.clear()
    if (!this.before) return false
    this.from = this.step
    // 많이 느리면 두 칸을 한 번에 내린다. 되돌리고도 이어서 느리면 같은 칸은 또 헛되므로, 헛되었던 만큼 더 내려 본다
    const more = this.age - this.back < AGAIN ? this.wasted : 0
    this.step = Math.min(last, this.step + (this.before > SLOW_MS * 1.5 ? 2 : 1) + more)
    this.skip = SETTLE
    return true
  }
  /** 내려서 빨라졌나. 빨라졌는데도 아직 느리면 기다리지 않고 또 내린다 */
  private check() {
    if (this.sum < CHECK) return false
    const now = usual(this.list)
    const slow = now > SLOW_MS
    const enough = this.before * (slow ? 0.9 : 0.95)
    // 내린 바로 뒤에는 그대로였다가 풀렸으면, 바쁜 때가 지나간 것이지 내려서 빨라진 것이 아니다.
    // 가운데 값은 끊김 하나에 흔들리지 않지만, 90장 화면에서는 11과 22ms 둘뿐이라 평균도 함께 본다
    const first = this.list.slice(0, 6)
    const passed = middle(first) > enough && usual(first) > now * 1.1
    const useless = now > enough || passed
    if (slow && !useless) return this.lower()
    this.before = 0
    this.clear()
    if (!useless) return false
    this.wasted++
    this.back = this.age
    this.skip = 3000
    this.step = this.from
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
