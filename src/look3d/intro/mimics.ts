import { FIST, HERO_BODY, M } from '../../game/bear'
import type { Run } from '../../game/run'
import { FALL, type Found } from './found'

/** 곰과 싸우고 책을 줍는 사람 흉내 넷 (이슈 #302의 표). 씨앗마다 반응 시간과 비키는 쪽과 달아나는 쪽이 다르다. 규칙의 난수는 건드리지 않는다 */

export type Go = (run: Run, found?: Found) => { x: number; y: number }
const still = { x: 0, y: 0 }
const turned = (v: { x: number; y: number }, a: number) => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) })
const toBear: Go = ({ bear, hero }) => (bear ? { x: bear.foe.x - hero.x, y: bear.foe.y - hero.y } : still)
const toBook: Go = ({ hero }, found) => (found?.spot ? { x: found.spot.x - hero.x, y: found.spot.y - hero.y } : still)

export const MIMICS = {
  /** 몸에 붙어 때리다가, 원이 뜨면 늦게 알아채고 옆으로 비켜난다. 책이 떨어지면 이름표를 보고 나서 주우러 간다 */
  봇: (seed: number): Go => {
    const late = 0.25 + 0.3 * ((seed * 0.618034) % 1)
    const likes = seed % 2 ? 1 : -1
    let side = 0
    return (run, found) => {
      const { bear, hero: h } = run
      if (!bear) return found && found.t > FALL.ready - 0.4 ? toBook(run, found) : still
      const { mind } = bear
      const t = run.teles[0]
      if (!t) side = 0
      else if (t.total - t.t > late) {
        const [dx, dy] = [h.x - t.x, h.y - t.y]
        if (Math.hypot(dx, dy) >= t.r + HERO_BODY * 2) return still
        // 곰에게서 옆으로, 조금 멀어지며. 막힌 쪽이면 반대로. 한 번 정한 쪽은 그대로 간다
        const [bx, by] = [mind.body.x - h.x, mind.body.y - h.y]
        const b = Math.hypot(bx, by) || 1
        const way = (s: number) => ({ x: (-by / b) * s - (bx / b) * 0.35, y: (bx / b) * s - (by / b) * 0.35 })
        const open = (s: number) => {
          const v = way(s)
          return !run.blocked(h.x + v.x * 40, h.y + v.y * 40)
        }
        if (!side) side = open(likes) ? likes : -likes
        return way(side)
      }
      if (mind.phase === 'shove') return still
      return mind.nearest(h).gap - HERO_BODY > FIST * M * 0.6 ? toBear(run) : still
    }
  },
  /** 예고를 보지 않고 곰 쪽으로만, 그 뒤에는 책 쪽으로만 간다 */
  '곧게 걷기': (seed: number): Go => {
    const off = 0.5 * (((seed * 0.618034) % 1) - 0.5)
    return (run, found) => turned(run.bear ? toBear(run) : toBook(run, found), off)
  },
  '가만히 서기': (): Go => () => still,
  /** 곰에게서 멀어지는 쪽으로만 간다 */
  달아나기: (seed: number): Go => {
    const off = 1.6 * (((seed * 0.618034) % 1) - 0.5)
    return (run) => {
      const v = toBear(run)
      return turned({ x: -v.x, y: -v.y }, off)
    }
  },
} as const
export type Mimic = keyof typeof MIMICS
