import { RISE_RULE } from '../data/fist'
import { clear, M, way, type Spot } from './bear'
import { routeIndex } from './map'
import { HERO_R, type Foe, type Run } from './run'

/** 화면 밖에서 보낸 무리가 뛰어오는 길: 책을 낀 뒤의 첫 무리(look3d/start.ts)와 떼(horde.ts)가 함께 쓴다. 나무에 막히면 곰(bear.ts)처럼 돌아오는 길을 찾는다 */

/** 이보다 멀면 뛰어오고(가까우면 규칙이 걷게 한다), 뛰는 빠르기 (규칙의 길이, 초속) */
const FAR = 90
const SPEED = 60
/** 길을 다시 찾는 사이와, 이만큼 다가오지 못하면 화면 밖에 다시 세우는 시간 (초) */
const AGAIN = 0.5
const LOST = 3

interface Trip {
  path: Spot[]
  /** 길을 찾은 지 흐른 시간 */
  t: number
  /** 지금까지 가장 짧았던 남은 길과, 그보다 다가오지 못한 시간. 길을 찾기 전에는 세지 않는다: 곧은 거리와 견주면 잘 돌아오는 것도 걸린 것으로 보인다 */
  best: number
  wait: number
  /** 찾아봤는데 길이 없었다 */
  lost: boolean
  /** 지난 걸음에 선 자리와, 그때의 발의 박자 (규칙이 걸린 걸음에만 간다) */
  at: Spot
  beat: number
}

export class Rush {
  private readonly trips = new Map<Foe, Trip>()

  /** many 는 떼: 규칙이 주인공 쪽으로 민 것만 거두고, 서로 밀어낸 것은 남긴다. 다 거두면 같은 길로 오는 것들이 한 점에 겹친다. 아홉뿐인 첫 무리는 겹치지 않아 자리째 되돌린다 */
  constructor(private readonly many = false) {}

  /** 부르는 쪽이 딴 데로 옮겼다: 오던 길을 잊는다 */
  forget(f: Foe) {
    this.trips.delete(f)
  }

  /** place 는 화면 밖의 길 위, seen 은 화면 안에 보이나. hold 면 고르는 동안이다: 둘레(5.2m) 밖의 놈만 끌고, 안에서는 규칙이 늦추어 걷게 둔다 */
  step(run: Run, pack: readonly Foe[], dt: number, place: (i: number) => Spot, seen: (f: Foe) => boolean, hold = false) {
    const { hero } = run
    for (const f of this.trips.keys()) if (!pack.includes(f)) this.trips.delete(f)
    // 한 걸음에 한 마리만 길을 찾는다: 아홉이 한꺼번에 찾으면 그 장이 끊긴다
    let free = true
    pack.forEach((f, i) => {
      if (f.stone > 0) return
      let trip = this.trips.get(f)
      const far = Math.hypot(f.x - hero.x, f.y - hero.y)
      // 칠 자리를 정한 것은 끌지 않는다: 땅에 그려 둔 길이 미끄러진다. 나는 몸과 누운 몸도 끌지 않고, 있던 자리를 따라 적어 일어난 데서 이어 걷게 한다
      if ((run.blows && (f.air || f.dashT > 0 || run.blows.aimed(f))) || (hold && far < RISE_RULE.clear.hero)) {
        if (trip) trip.at = { x: f.x, y: f.y }
        return
      }
      const go = (to: Spot, pace: number) => {
        const d = Math.hypot(to.x - f.x, to.y - f.y) || 1
        run.slide(f, ((to.x - f.x) / d) * pace * dt, ((to.y - f.y) / d) * pace * dt)
      }
      if (clear(run, f, hero)) {
        this.trips.delete(f)
        if (far > FAR) go(hero, SPEED)
        return
      }
      if (!trip) this.trips.set(f, (trip = { path: [], t: AGAIN, best: Infinity, wait: 0, lost: false, at: { x: f.x, y: f.y }, beat: f.phase }))
      // 규칙은 나무가 있어도 주인공 쪽으로 곧게 민다: 내달리는 적은 그 힘이 길로 가는 힘과 비겨 제자리에 선다. 돌아가는 동안은 그만큼을 거둔다
      // 맞아서 밀린 것과, 걸어 들어온 주인공에게 밀린 것은 그대로 둔다
      if (this.many) {
        // 규칙은 늦춘 시간만큼만 밀었다: 온 시간으로 물리면 뒤로 끌린다 (길만 보는 시험의 땅에는 slow 가 없다)
        if (f.phase !== trip.beat) unpush(run, f, trip.at, dt * (run.slow ?? 1))
      } else if (Math.hypot(f.kx, f.ky) < 1 && far > f.r + HERO_R + 1) Object.assign(f, trip.at)
      trip.t += dt
      if (free && trip.t > AGAIN) {
        free = false
        Object.assign(trip, { path: way(run, f, hero), t: 0 })
        trip.lost = !trip.path.length
      }
      // 곧게 갈 수 있는 가장 먼 데로 간다
      const { path } = trip
      let k = path.length - 1
      while (k > 0 && !clear(run, f, path[k]!)) k--
      // 이미 그 자리에 서 있으면 조금 어긋나 막혀 보여도 다음으로 간다
      if (path[k] && Math.hypot(path[k]!.x - f.x, path[k]!.y - f.y) < 0.12 * M) k++
      let left = path[k] ? 0 : far
      for (let n = k; n >= 0 && n < path.length; n++) {
        const from = n === k ? f : path[n - 1]!
        left += Math.hypot(path[n]!.x - from.x, path[n]!.y - from.y)
      }
      if (path.length && left < trip.best - 4) Object.assign(trip, { best: left, wait: 0 })
      else if (path.length || trip.lost) trip.wait += dt
      // 보이는 놈은 옮기지 않는다: 눈앞에서 사라진다
      if (trip.wait > LOST && !seen(f)) {
        Object.assign(f, place(i))
        this.trips.delete(f)
      } else go(path[k] ?? along(run, f) ?? hero, left > FAR ? SPEED : f.speed)
      Object.assign(trip, { at: { x: f.x, y: f.y }, beat: f.phase })
    })
  }
}

/** 규칙(run.ts 의 moveFoes)이 at 에 있던 것을 주인공 쪽으로 민 만큼만 도로 물린다. 쏘는 놈은 가까우면 서거나 물러선다 */
function unpush(run: Run, f: Foe, at: Spot, dt: number) {
  const [dx, dy] = [run.hero.x - at.x, run.hero.y - at.y]
  const d = Math.hypot(dx, dy) || 1
  const pace = f.kind !== 'shooter' || d >= 110 ? f.speed : d < 80 ? -f.speed * 0.6 : 0
  const to = { ...at }
  run.slide(to, (dx / d) * pace * dt, (dy / d) * pace * dt)
  // 규칙은 가로로 먼저 민다: 거꾸로 물려야 나무 모서리에서도 제자리로 돌아온다
  run.slide(f, 0, at.y - to.y)
  run.slide(f, at.x - to.x, 0)
}

/** 길을 아직 못 찾았으면 큰길을 따라 주인공 쪽으로 */
function along(run: Run, f: Spot): Spot | undefined {
  const { route } = run.map
  const [i, j] = [routeIndex(run.map, f.x, f.y), routeIndex(run.map, run.hero.x, run.hero.y)]
  if (Math.abs(j - i) < 8) return
  const [x, y] = route[i + Math.sign(j - i) * 8]!
  return { x, y }
}
