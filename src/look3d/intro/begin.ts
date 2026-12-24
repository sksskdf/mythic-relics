import { M } from '../../game/bear'
import { MAP_H, regionX0 } from '../../game/map'
import type { Run } from '../../game/run'
import { HANDOVER } from './script'

/** 책을 끼기 전의 판을 여는 일: 빈손의 주인공과 곰을 싸움이 열리는 자리에 세운다. 그림을 모른다 */

/** 지역의 자리(미터)를 규칙의 자리로 */
export const ruleAt = (region: number, x: number, z: number) => ({ x: regionX0(region) + x * M, y: MAP_H / 2 + z * M })

/** 유물 없이 그 레벨의 몸으로, 대본이 두 몸을 세워 둔 자리에 그대로 선다 */
export function openBear(run: Run, region: number, level: number) {
  const h = run.hero
  run.pickQueue.length = 0
  run.level = level
  // 레벨이 오를 때 규칙이 매기는 값과 같다 (run.ts 의 levelUp)
  run.need = Math.round(6 + level * 3.2)
  run.refreshBase()
  Object.assign(h, ruleAt(region, HANDOVER.hero.x, HANDOVER.hero.z), { hp: h.max, face: 0 })
  const at = ruleAt(region, HANDOVER.bear.x, HANDOVER.bear.z)
  run.meetBear(at.x, at.y, Math.PI / 2 - HANDOVER.bear.yaw)
  run.events.length = 0
}
