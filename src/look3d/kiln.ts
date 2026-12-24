import type { Baked } from './models/clay'

/**
 * 켤 때 모델을 빚는 일꾼들과 그 차례. 걷는 데 꼭 있어야 하는 것만 먼저 빚고, 나머지는 걷기 시작한 뒤에 빚는다:
 * 처리기가 적은 기기에서 모두를 한꺼번에 시작하면, 가장 오래 걸리는 주인공이 맨 나중에 와서 끌어도 한참 움직이지 않는다.
 */

const many = (name: string, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `${name}${from + i}`)
/** 숲을 이루는 것 */
export const WOODS: readonly string[] = [...many('tree', 0, 7), ...many('grass', 0, 3), ...many('stone', 1, 4), ...many('leaf', 0, 2), 'straw']
/** 시작하는 자리 곁의 첫 무리. 넓은 화면에서는 걷자마자 보인다 */
export const PACK: readonly string[] = ['goat', 'wolf', 'birch']
/** 걷기 시작한 뒤에 이 차례로 빚는다. 적은 저마다 화면에 들기 전에 온다 */
export const LATER: readonly string[] = ['shrine', 'crouch', 'troll', 'eliteGoat', 'eliteTroll', 'leafMask']

/** 인트로의 곰. 인트로로 열 때만 숲보다 먼저 빚고, 그때는 첫 무리를 뒤로 미룬다 */
export const BEAR = 'bear'

interface Job {
  name: string
  give: (b: Baked) => void
  fail: (e: Error) => void
}
type Hand = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>

export class Kiln {
  private readonly made = new Map<string, Promise<Baked>>()
  private readonly queue: Job[] = []
  private held: Job[] = []
  private readonly idle: Hand[] = []

  /** 일꾼은 하나면 넉넉하다: 주인공이 그보다 오래 걸리고, 일꾼마다 같은 셈을 처음부터 다시 데우느라 늘릴수록 주인공의 처리기를 빼앗는다 */
  constructor(private readonly coarse: number, hands = 1, hire: () => Hand = () => new Worker(new URL('./bake.ts', import.meta.url), { type: 'module' }), intro = false) {
    const order = (list: readonly string[], to: Job[]) => list.forEach((name) => this.made.set(name, new Promise((give, fail) => to.push({ name, give, fail }))))
    order(intro ? [BEAR, ...WOODS] : [PACK[0]!, ...WOODS, ...PACK.slice(1)], this.queue)
    order(intro ? [...PACK, ...LATER] : LATER, this.held)
    // 기다리는 데가 없어도 콘솔에 두 번 적히지 않게 한다. 실패는 take 로 받은 쪽이 다룬다
    for (const p of this.made.values()) p.catch(() => {})
    for (let i = 0; i < hands; i++) this.next(hire())
  }
  private next(hand: Hand) {
    const job = this.queue.shift()
    if (!job) {
      // 미뤄 둔 것이 남았으면 기다렸다 이어서 빚는다
      if (this.held.length) this.idle.push(hand)
      else hand.terminate()
      return
    }
    hand.onerror = (e) => {
      job.fail(new Error(`모델을 빚지 못함: ${job.name} ${e.message}`))
      this.next(hand)
    }
    hand.onmessage = (e: MessageEvent<{ baked: Baked }>) => {
      job.give(e.data.baked)
      this.next(hand)
    }
    hand.postMessage({ name: job.name, coarse: this.coarse })
  }
  /** 미뤄 둔 것을 마저 빚는다 */
  go() {
    this.queue.push(...this.held)
    this.held = []
    for (const hand of this.idle.splice(0)) this.next(hand)
  }
  /** 다 빚은 것들을 이름으로 꺼낸다 */
  async take(names: readonly string[]) {
    const list = await Promise.all(names.map((n) => this.made.get(n)!))
    return new Map(names.map((n, i) => [n, list[i]!]))
  }
}
