import type { Pack } from '../game/map'
import type { Run, RunEvent } from '../game/run'
import { REGION } from './start'

/** 다음에 갈 곳: 유물을 삼킨 정예가 남아 있으면 가까운 쪽, 다 쓰러뜨렸으면 수호자의 터 앞 */
export class Guide {
  /** 이번 목숨에 쓰러뜨린 정예 무리 */
  private readonly done = new Set<number>()
  private readonly packOf = new Map<number, number>()
  private relics?: Pack[]

  update(run: Run, events: readonly RunEvent[]) {
    for (const e of events) {
      if (e.type === 'revive') {
        this.done.clear()
        this.packOf.clear()
      } else if (e.type === 'kill' && this.packOf.has(e.id)) this.done.add(this.packOf.get(e.id)!)
    }
    for (const f of run.foes) if (f.relic && f.pack) this.packOf.set(f.id, f.pack)
  }

  goal(run: Run): { text: string; x: number; y: number } {
    const h = run.hero
    const far = (p: { x: number; y: number }) => Math.hypot(p.x - h.x, p.y - h.y)
    this.relics ??= run.map.packs.filter((p) => p.region === REGION && p.relic)
    const next = this.relics.filter((p) => !this.done.has(p.id)).sort((a, b) => far(a) - far(b))[0]
    if (next) {
      // 깨어난 정예는 돌아다닌다: 무리의 자리가 아니라 그 적을 가리킨다
      const up = run.foes.find((f) => f.relic && f.pack === next.id && f.hp > 0)
      return { text: '유물을 삼킨 짚탈을 쓰러뜨린다', x: up?.x ?? next.x, y: up?.y ?? next.y }
    }
    const lair = run.map.lairs[REGION - 1]!
    return { text: '숲의 끝, 수호자의 터로 간다', x: lair.x, y: lair.y }
  }
}
