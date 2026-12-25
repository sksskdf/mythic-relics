/** 못 받은 뒤 다시 받기까지 쉬는 시간 (초). 처음에는 쉬지 않고, 끝까지 다 쓰면 마지막 것을 되풀이한다 */
export const REST: readonly number[] = [0, 2, 4, 8, 15]

const sleep = (s: number) => new Promise<void>((done) => void setTimeout(done, s * 1000))

/** 될 때까지 다시 한다: 통신이 끊긴 사이에 받다가 만 것도, 이어지면 저절로 온다. 못 할 때마다 missed 에 까닭과 몇 번째인지를 알린다 */
export async function again<T>(work: () => Promise<T>, missed: (why: unknown, times: number) => void = () => {}, wait: (s: number) => Promise<void> = sleep): Promise<T> {
  for (let times = 1; ; times++) {
    try {
      return await work()
    } catch (why) {
      missed(why, times)
      await wait(REST[Math.min(times, REST.length) - 1]!)
    }
  }
}
