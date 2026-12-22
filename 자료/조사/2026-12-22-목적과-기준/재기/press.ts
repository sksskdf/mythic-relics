// 주인공이 수호자에게 seconds 초 동안 곧장 파고들 때 닿아서 받는 피해를, 걸음과 속도를 바꿔 가며 잰다
import { freshMeta, powerOf } from '../../src/game/meta'
import { Run } from './out/run-inst'
import { SCREENS, seeded } from './sim'

/** how: 서 있음 = 수호자가 제자리, 다가옴 = 움직이되 기술은 안 씀, 싸움 = 기술까지 그대로 */
export function press(how: '서 있음' | '다가옴' | '싸움', region: number, hz: number, speed: number, seconds = 10, seed = 1) {
  const meta = freshMeta()
  meta.firstPower = powerOf(meta)
  meta.best = region - 1
  meta.reach = meta.shrine = region
  const run = new Run(meta, seeded(seed)) as any
  Object.assign(run, structuredClone(SCREENS['화면']))
  run.step(1 / hz)
  run.pickQueue = []
  run.reveal = 0
  run.picking = null
  run.relics = {}
  run.refreshPower()
  const stats = run.stats.bind(run)
  run.stats = () => ({ ...stats(), speed })
  const lair = run.map.lairs[region - 1]
  const h = run.hero
  h.x = lair.x - 60
  h.y = lair.y
  run.foes = []
  const f = run.addFoe('boss', lair.x, lair.y, region, 1, 0)
  f.aggro = true
  f.hp = f.max = 1e12
  if (how !== '싸움') f.skill = f.slam = 1e9
  if (how === '서 있음') f.speed = 0
  run.boss = f
  let touched = 0, dash = 0, other = 0, frames = 0, n = 0
  run.rec = { deal() {}, take(_r: unknown, amt: number, src: string) { if (src === '닿음:boss') { if (f.dashT > 0) dash += amt; else { touched += amt; frames++ } } else other += amt } }
  // 닿을 때까지 다가간 뒤부터 잰다
  let from = -1
  const full = f.dmg * stats().armor * seconds
  while (from < 0 || n < seconds * hz - 1e-6) {
    run.foes = [f]
    h.hp = h.max = 1e9
    f.hp = 1e12
    run.pickQueue = []
    const d = Math.hypot(f.x - h.x, f.y - h.y) || 1
    run.move = { x: (f.x - h.x) / d, y: (f.y - h.y) / d }
    if (from < 0 && d < 24) { from = run.t; touched = dash = other = frames = 0 }
    run.step(1 / hz)
    if (from >= 0) n++
    run.events.length = 0
    if (run.t > 60) break
  }
  return { how, region, hz, speed, touched, share: (touched / full) * 100, dash: (dash / full) * 100, frames, bossSpeed: f.speed, hp: Math.round(100) }
}
