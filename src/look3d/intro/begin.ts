import { M } from '../../game/bear'
import { MAP_H, regionX0 } from '../../game/map'
import type { Run } from '../../game/run'

/** 책을 끼기 전의 판을 여는 일: 빈손의 주인공과 곰을 싸움이 열리는 자리에 세운다. 그림을 모른다 */

/** 대본이 끝나고 조작이 넘어오는 순간의 자리 (지역의 서쪽 끝에서 x미터, 길 한가운데에서 z미터). 곰은 주인공 쪽으로 걸어오던 참이다 */
export const HANDOVER = { hero: { x: 15, z: -0.35 }, bear: { x: 21.4, z: -0.25 } }

/** 지역의 자리(미터)를 규칙의 자리로 */
export const ruleAt = (region: number, x: number, z: number) => ({ x: regionX0(region) + x * M, y: MAP_H / 2 + z * M })

/** 유물 없이 그 레벨의 몸으로 싸움 자리에 선다 */
export function openBear(run: Run, region: number, level: number) {
  const h = run.hero
  run.pickQueue.length = 0
  run.level = level
  // 레벨이 오를 때 규칙이 매기는 값과 같다 (run.ts 의 levelUp)
  run.need = Math.round(6 + level * 3.2)
  run.refreshBase()
  Object.assign(h, ruleAt(region, HANDOVER.hero.x, HANDOVER.hero.z), { hp: h.max, face: 0 })
  const at = ruleAt(region, HANDOVER.bear.x, HANDOVER.bear.z)
  run.meetBear(at.x, at.y, Math.atan2(h.y - at.y, h.x - at.x))
  run.events.length = 0
}
