import type { Run, RunEvent } from '../game/run'
import { EMBLEM_COLOR, type EmblemId } from './emblem'
import type { Ground, Storm } from './gods'
import { METER } from './land'
import { SHAPE, type Hue } from './marks'

/**
 * 유물의 힘이 나오는 순간의 빛. 누구의 힘인지는 빛깔(emblem.ts 의 EMBLEM_COLOR)과 꼴로 갈린다.
 * 규칙이 정한 일(충격파가 미는 데, 달빛이 떨어지는 데)은 규칙의 자리와 크기 그대로 그리고, 걸음과 치명타를 돕는 유물은 달리고 때릴 때 그 빛깔이 따라붙는다.
 * 묠니르의 번개는 토르의 것과 꼴이 같아 gods.ts 가 그린다. gods.ts 의 판에 담으므로 주인공과 적의 예고를 덮지 않는다.
 */

/** 문양의 빛깔을 스스로 빛나는 빛으로 푼다. 화면의 셈(draw.ts 의 tone)은 옅은 빛일수록 짙게 만들므로, 번진 빛이 문양과 같아 보이게 조금 옅게 잡는다 */
const shine = (id: EmblemId): Hue => {
  const line = [1, 3, 5].map((i) => {
    const c = parseInt(EMBLEM_COLOR[id].slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const top = Math.max(...line)
  return line.map((c) => 2.3 * (c / top) ** 0.9) as unknown as Hue
}
export const SHINE = Object.fromEntries((Object.keys(EMBLEM_COLOR) as EmblemId[]).map((id) => [id, shine(id)])) as Readonly<Record<EmblemId, Hue>>

/** 달빛 여럿이 한꺼번에 떨어질 때 다음 줄기가 늦는 시간 (초). 규칙은 모두 한 걸음에 친다 */
const NEXT = 0.035

export class Powers {
  constructor(
    private readonly land: Ground,
    private readonly storm: Storm,
  ) {}

  /** 규칙이 dt 초 나아가며 낸 사건을 받는다 */
  update(run: Run, events: readonly RunEvent[], _dt: number) {
    let moons = 0
    for (const e of events) {
      if (e.type === 'ring') this.aegis(run, e)
      else if (e.type === 'moon') this.artemis(e, moons++ * NEXT)
    }
  }

  /** 아이기스: 규칙이 미는 데까지 파란 충격파가 밀고 나가고, 발밑에 올빼미가 켜진다. 토르가 되면 발밑은 토르의 것이다 */
  private aegis(run: Run, e: { x: number; y: number; r: number }) {
    const { x, z } = this.land.at(e.x, e.y)
    this.storm.shock(x, z, e.r * METER, 0.36, 0.55, SHINE.aegis)
    if (!run.hasClass('thor')) this.storm.sign('aegis', x, z, 1.3, 0.7, SHINE.aegis)
  }

  /** 아르테미스: 규칙이 치는 넓이만큼 달빛이 내리꽂히고, 그 땅에 보름달이 뜬다 */
  private artemis(e: { x: number; y: number; r: number }, wait: number) {
    const { x, z } = this.land.at(e.x, e.y)
    const r = e.r * METER
    this.storm.pillar(x, z, r * 0.62, 0.62, SHINE.artemis, wait)
    const at = this.storm.on(x, z, 0.06)
    this.storm.add(0.8, (to, k) => {
      const gone = 1 - k ** 3
      to.ground.add({ ...at, w: r * 1.9, h: r * 1.9, shape: [SHAPE.glow, 1.5, r * 1.9, 0], hue: SHINE.artemis, alpha: 0.75 * gone, near: 0.35 })
      to.ground.add({ ...at, w: r + 0.2, h: r + 0.2, shape: [SHAPE.ring, r * (1 - 0.4 * (1 - Math.min(1, k * 5)) ** 2), 0.12 * (1 - k * 0.7), 0], hue: SHINE.artemis, alpha: gone, near: 0.45 })
    }, wait)
  }
}
