// 영구히 남는 것(강화 · 별 · 장비)만의 힘: 저장마다 똑같이 레벨 1, 이어 가는 유물 · 수호신 없이 region 지역 성소에서 시작한다 (salt 는 난수 줄기를 바꾼다)
import { botMove, botPick } from '../../src/dev/bot'
import { powerOf, type Meta } from '../../src/game/meta'
import { Run } from '../../src/game/run'
import { SCREENS, seeded } from './sim'

export function hold(save: Meta, seed: number, seconds: number, hz: number, region = 3, salt = 0) {
  const meta: Meta = structuredClone(save)
  const keep = structuredClone({ bag: save.bag ?? [], eq: save.eq ?? {}, stars: save.stars })
  // 땅과 카드를 넷 다 같게: 바로 앞 지역까지의 수호자만 이긴 것으로 둔다 (이 지역의 수호자를 이겨야 다음 지역이 열린다)
  Object.assign(meta, { best: region - 1, reach: region, shrine: region, gift: true, patron: undefined, carry: undefined, faith: 0 })
  const run = new Run(meta, seeded(seed + salt * 1000))
  Object.assign(run, structuredClone(SCREENS['화면']))
  let downs = 0, downsBefore = 0, killsBefore = 0, crossed: number | null = null, guardian: number | null = null, level = 1
  const start = { region: run.region, level: run.level, relics: Object.keys(run.relics).length }
  while (run.t < seconds) {
    if (run.picking) run.choose(botPick(run.picking, run))
    run.move = botMove(run)
    run.step(1 / hz)
    for (const e of run.events) {
      if (e.type === 'down') {
        downs++
        if (crossed === null) downsBefore++
        Object.assign(meta, { patron: undefined, carry: undefined, shrine: region })
      }
      if (e.type === 'victory') guardian ??= Math.round(run.t * 10) / 10
      // 3분 동안 새로 얻은 장비와 별은 치운다: 저장에 있던 것만 남긴다
      if (e.type === 'gear' || e.type === 'victory') {
        Object.assign(meta, structuredClone(keep))
        run.refreshBase()
      }
    }
    run.events.length = 0
    level = Math.max(level, run.level)
    if (crossed === null) killsBefore = run.kills
    if (run.region > region) crossed ??= Math.round(run.t * 10) / 10
  }
  return { seed, region, salt, downsBefore, killsBefore, start, kills: run.kills, downs, crossed, guardian, level, power: powerOf(meta) / save.firstPower, stars: keep.stars, upg: Object.values(save.upg).reduce((a, b) => a + (b ?? 0), 0), gear: Object.values(keep.eq).filter(Boolean).length }
}
