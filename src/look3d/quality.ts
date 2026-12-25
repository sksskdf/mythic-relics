/** 화질 두 단계와, 안쪽 해상도를 기기에 맞추는 일, 빠르기를 재는 일. three 도 화면도 모른다 */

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
/** 올려서 CHECK_UP 동안 그려 보아 한 장이 이 안이면 넉넉한 것이다 (ms). 한 박자씩 세 장까지는 놓쳐도 된다 */
const AMPLE = 18.1
const SCALES = [1, 0.85, 0.7, 0.55, 0.45]
const LAST = SCALES.length - 1
/** 끊긴 장은 아무리 길어도 한 장 놓친 것으로만 친다 (ms) */
const MISS = 33.4
/** SLOW_MS 의 박자에서 밀린 시간이 이만큼이면 (ms) 다 찬 것이다. 늘 22ms 걸리면 1초에 찬다 */
const LATE = 150
/** 이만큼 고르게 그렸으면 (ms) 밀린 것을 잊는다. 늘 느린 기기는 0.14초에 한 장은 놓친다 */
const CALM = 200
/** 밀리기 시작한 지 이만큼 지나도 (ms) 다 찬 채면 내린다. 켜고 2초 안에는 곧바로, 그 뒤에는 잠깐 바쁜 것이 아닌지 더 보고 내린다 */
const SOON = 900
const LASTS = 2000
/** 내린 뒤, 올린 뒤에 이만큼 그려 보고 앞과 견준다 (ms). 내려서 간신히 빨라졌으면 CHECK_MORE 까지 더 보고, 올렸을 때는 쉬는 것까지 1초 안에 가린다 */
const CHECK = 500
const CHECK_MORE = 1000
const CHECK_UP = 650
/** 그린 장들을 이만큼 적어 둔다 (ms). 올리기 앞과, 자리 잡은 크기가 느리지 않은지를 이것으로 본다 */
const KEEP = 2000
/** 내려서 빨라졌으면 이만큼 뒤에 올려 보고, 헛되이 내렸으면 이만큼 뒤에 다시 내려 본다 (ms). 잇달아 헛될 때마다 세 배로, 많아야 LONGEST 까지 길어진다. 다시 내려 볼 때가 되고도 이만큼 더 멀쩡했으면 앞의 것은 잊는다 */
const WAIT = 5000
const LONGEST = 200_000
const wait = (times: number) => Math.min(LONGEST, WAIT * 3 ** times)
/** 올린 지 이 안에 (ms) 또 느려졌으면 그 크기가 버거운 것이다. 이보다 오래 잘 지냈으면 제자리로 보고, 거기서 느려진 것은 다른 일로 보고 처음부터 센다 */
const HELD = 60_000
/** 헛되이 올려 본 것은 칸을 가리지 않고 통틀어 센다: 1분에 두 번까지, 그 뒤로는 이만큼에 한 번씩이라 (ms) 10분에 여섯 번까지다. 제자리로 돌아가는 것은 1분에 두 번만 지키면 된다 */
const AGAIN = 135_000
/** 켠 뒤, 바꾼 뒤, 창 크기가 바뀌거나 가려졌다 돌아온 뒤에 버리는 동안 (ms). 새 크기의 첫 몇 장은 느리다 */
const WARM = 700
const SETTLE = 250
const REST = 1000

/** 한 장에 보통 걸리는 시간 (ms). 끊긴 장은 빠른 쪽 절반보다 한 장 더 놓친 것만큼만 쳐서, 바꾸기 앞뒤에 끊김이 몇 번 섞였든 견줄 수 있다 */
const usual = (list: number[]) => {
  const quick = [...list].sort((a, b) => a - b).slice(0, (list.length + 1) >> 1)
  const cap = quick.reduce((sum, ms) => sum + ms, 0) / quick.length + MISS / 2
  return list.reduce((sum, ms) => sum + Math.min(ms, cap), 0) / list.length
}

/**
 * 안쪽 해상도를 기기에 맞춘다. 내내 느리면 내려 보고, 내려서 빨라졌으면 한동안 뒤에 올려 본다. 바꾼 뒤에는 앞과 견주어, 헛된 것이면 되돌리고 다음에는 더 오래 기다린다.
 * 내릴 때는 끊김에 속지 않아야 한다: 평균을 보면 끊김 하나에도 넘는다. 그래서 박자보다 늦은 만큼 쌓고 이른 만큼 던다. 끊김과 잠깐 바쁜 때는 곧 갚고, 늘 느린 기기만 다 찬 채로 남는다.
 * 넉넉한지는 올려 봐야만 안다: 화면의 박자에 맞춰 그리므로, 남는 시간이 있어도 한 장에 걸린 시간에는 나타나지 않는다. 그래서 헛되이 올려 본 횟수를 통틀어 묶는다
 */
export class Governor {
  private step = 0
  private skip = WARM
  /** 켠 뒤로 그린 시간, 밀린 시간, 고르게 이어진 시간, 밀리기 시작한 뒤로(바꿔 보는 동안에는 바꾼 뒤로) 그린 시간 */
  private age = 0
  private late = 0
  private calm = 0
  private sum = 0
  /** 이 크기로 그린 마지막 장들과 그 합 */
  private list: number[] = []
  private span = 0
  /** 바꿔 보는 동안의 앞 칸(아니면 -1)과, 거기서 한 장이 걸린 시간. broken 은 올려 보던 중에 쉬게 된 것이다 */
  private from = -1
  private before = 0
  private broken = false
  /** 칸마다: 거기서 잇달아 헛되이 내린 횟수와 다시 내려 볼 때, 거기로 잇달아 헛되이 올린 횟수와 다시 올려 볼 때, 마지막으로 거기에 올린 채 두었거나 거기를 지나 올라간 때와 그때 올라간 칸 */
  private readonly sizes = SCALES.map(() => ({ wasted: 0, lowerAt: 0, fell: 0, raiseAt: 0, raised: -HELD, to: -1 }))
  /** 헛되이 올려 본 때와 칸 (가까운 것부터 여섯). 느린 채로 올려 둔 것은 미리 적었다가, 거기서 HELD 를 버티면 지운다 */
  private falls: { at: number; to: number }[] = []
  /** 제자리: 지낼 만한 가장 큰 칸. 2초를 느리지 않게 그렸으면 그 칸이다(올라왔거나 올라가며 지나친 칸은 그때부터 HELD 가 넘어야 한다). 올려 보아 버거웠으면 그 바로 아래 칸이다 */
  private home = LAST
  /** 느린 채로 올라가기 시작한 크기에서 한 장이 걸린 시간. 칸마다 조금씩만 느려지면 바로 앞 칸과 견주어서는 잡히지 않는다 */
  private foot = 0
  get scale() {
    return SCALES[this.step]!
  }
  /** 창 크기가 바뀌었거나 가려졌다 돌아왔다. 내린 것을 확인하던 중이면 쉬고 나서 다시 확인하고, 올려 보던 중이면 다음 장에 되돌린다: 버거울지 모르는 크기로 쉬지 않는다 */
  rest() {
    if (this.from > this.step) this.broken = true
    this.pause(REST)
  }
  /** 이만큼은 재지 않고, 재던 것도 버린다 */
  private pause(ms: number) {
    this.skip = ms
    this.list = []
    this.span = 0
    this.clear()
  }
  private clear() {
    this.late = this.calm = this.sum = 0
  }
  /** 한 장에 걸린 시간을 넣는다. 크기를 바꿔야 하면 true */
  feed(ms: number): boolean {
    if (this.broken) {
      this.broken = false
      return this.fail()
    }
    // 다른 창을 보고 온 틈은 느린 것이 아니다
    if (ms > 250) return false
    this.age += ms
    if (this.skip > 0) {
      this.skip -= ms
      return false
    }
    this.sum += ms
    this.list.push(ms)
    for (this.span += ms; this.span > KEEP; ) this.span -= this.list.shift()!
    if (this.from < 0) return this.watch(ms)
    // 올려 볼 때는 한 장 앞서 가린다: 버거운 크기에 1초 넘게 머물지 않는다
    return (this.step < this.from ? this.sum + ms >= CHECK_UP : this.sum >= CHECK) && this.judge()
  }
  /** 내내 느리면 내려 보고, 올려 볼 때가 되었으면 올려 본다 */
  private watch(ms: number) {
    this.late = Math.min(LATE, Math.max(0, this.late + Math.min(ms, MISS) - SLOW_MS))
    this.calm = ms > SLOW_MS ? 0 : this.calm + ms
    const fine = !this.late || this.calm > CALM
    // 밀리기 시작했으면 늘 느린 것인지 잠깐 그런 것인지 갈릴 때까지 본다
    if (!fine && (this.late < LATE || this.sum < (this.age < LASTS ? SOON : LASTS))) return false
    const since = this.age - this.sum
    this.clear()
    const here = this.sizes[this.step]!
    if (this.age - here.raised >= HELD) this.settle(here.raised, ms)
    if (!fine && this.step < LAST && this.age >= here.lowerAt) {
      // 다 기다리고도 한동안 멀쩡하다가 느려진 것은 다른 일이다. 이어서 느리면 같은 칸은 또 헛되므로, 헛되었던 만큼 더 내려 본다
      if (since - here.lowerAt > WAIT) here.wasted = 0
      return this.lower(this.lately(), here.wasted)
    }
    // 느린 채로도 올려 본다: 크기와 상관없이 느린 기기라면 흐리게 그릴 까닭이 없다
    return this.raise()
  }
  /** 마지막 반 초에 한 장이 걸린 시간. 싸움이 달아오르는 동안에는 더 앞의 빠르던 때를 섞으면, 내린 덕을 못 본 것으로 보인다 */
  private lately() {
    let sum = 0
    let i = this.list.length
    while (i > 0 && sum < CHECK) sum += this.list[--i]!
    return usual(this.list.slice(i))
  }
  /** 여기로 올린 지 HELD 가 넘었으면 그 올림은 헛되지 않았다(여기를 지나 더 크게 올린 것은 그대로 적어 둔다). 느리지도 않으면 제자리로 삼고, 여기나 더 작은 칸으로 올린 것이 헛되었던 일은 잊는다. 잊을 것이 없으면 장마다 셈하지 않는다 */
  private settle(raised: number, ms: number) {
    this.falls = this.falls.filter(({ at, to }) => at !== raised || to !== this.step)
    if (this.home <= this.step && this.falls.every(({ to }) => to < this.step)) return
    if (this.span + ms <= KEEP || usual(this.list) > SLOW_MS) return
    this.home = Math.min(this.home, this.step)
    this.falls = this.falls.filter(({ to }) => to < this.step)
  }
  /** 헛되이 올려 본 것이 한도에 차지 않았다 */
  private spare(to: number) {
    const ago = this.falls.map(({ at }) => this.age - at)
    return (ago[0] ?? AGAIN) >= AGAIN || ago.every((ms, k) => ms >= 60_000 + AGAIN * (k - 1) || (k > 1 && to >= this.home))
  }
  /** 때가 된 칸으로 올려 본다. 버거웠던 적이 없는 칸이면 두 칸을 한 번에. 되돌렸거나 쉰 바로 뒤의 한두 장으로 앞의 빠르기를 재면 올린 것이 모두 느려 보이므로, 반 초는 그려 본 다음에 올린다 */
  private raise() {
    const { step, sizes } = this
    const due = (to: number) => to >= 0 && this.age >= sizes[to]!.raiseAt && this.spare(to)
    if (this.span < CHECK || !due(step - 1)) return false
    return this.tryout(due(step - 2) && !sizes[step - 2]!.fell ? step - 2 : step - 1, usual(this.list))
  }
  /** 바꿔 본 크기를 앞과 견주어, 그대로 두거나 되돌린다 */
  private judge() {
    const { from, before, step } = this
    const now = usual(this.list)
    if (step < from) {
      // 그사이 더 무거워졌으면 새로 잡는다
      if (before > this.foot * 1.1) this.foot = before
      if (now > Math.max(AMPLE, Math.min(before * 1.05, this.foot * 1.1))) return this.fail()
      // 올려도 넉넉하거나 앞보다 느려지지 않았으면 그대로 두고, 때가 된 칸이 더 있으면 이어서 올려 본다
      for (const size of this.sizes.slice(step, from)) {
        size.raised = this.age
        size.to = step
      }
      if (step < this.home ? now > AMPLE : now > SLOW_MS && before <= SLOW_MS) this.count(step)
      this.from = -1
      return false
    }
    const slow = now > SLOW_MS
    if (slow && this.sum < CHECK_MORE && now > before * 0.85 && now <= before * 0.9) return false
    this.from = -1
    const big = this.sizes[from]!
    if (now > before * (slow ? 0.9 : 0.95)) {
      big.lowerAt = this.age + wait(big.wasted++)
      return this.turn(from)
    }
    // 여기로 올린 지 얼마 안 되어 느려졌으면 그 올림은 헛되었다. 지나치거나 건너뛰기만 한 칸은 해 본 것이 아니라 세지 않는다. 올라간 지 HELD 가 넘은 칸이면 이번 것도 앞의 것도 잊는다
    if (big.to === from) big.fell++
    this.foot = 0
    for (const size of this.sizes.slice(from, step)) {
      if (this.age - size.raised >= HELD) size.fell = 0
      size.raiseAt = this.age + wait(size.fell)
    }
    // 빨라졌는데도 아직 느리면 기다리지 않고 또 내린다
    return slow && step < LAST && this.lower(now, 0)
  }
  /** 올려 본 것이 헛되었다: 앞 칸으로 되돌리고, 어느 칸이든 15초는 올려 보지 않는다. 제자리였더라도 이제는 아니다 */
  private fail() {
    const big = this.sizes[this.step]!
    big.fell++
    for (const size of this.sizes) size.raiseAt = Math.max(size.raiseAt, this.age + wait(size === big ? big.fell : 1))
    this.home = Math.max(this.home, this.step + 1)
    this.count(this.step)
    this.turn(this.from, REST)
    this.from = -1
    return true
  }
  private count(to: number) {
    this.falls = [{ at: this.age, to }, ...this.falls.slice(0, 5)]
  }
  /** 많이 느리면 두 칸을 한 번에 내린다 */
  private lower(pace: number, more: number) {
    return this.tryout(Math.min(LAST, this.step + (pace > SLOW_MS * 1.5 ? 2 : 1) + more), pace)
  }
  private tryout(to: number, pace: number) {
    this.from = this.step
    this.before = pace
    return this.turn(to)
  }
  private turn(to: number, rest = SETTLE) {
    this.step = to
    this.pause(rest)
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
