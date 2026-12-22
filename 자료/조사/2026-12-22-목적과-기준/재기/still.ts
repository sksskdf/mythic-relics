// 「보통」 봇의 첫 목숨을 그대로 따라가다가 정한 자리에서부터 움직임만 끈다
import { botMove, botPick } from '../../src/dev/bot'
import { routeIndex } from '../../src/game/map'
import { freshMeta, powerOf } from '../../src/game/meta'
import { Run, type Tag } from './out/run-inst'
import { SCREENS, seeded } from './sim'

const r2 = (x: number) => Math.round(x * 100) / 100
/**
 * where 길: 입구 성소와 터의 가운데(길 위의 걸음으로 절반)를 처음 지난 때부터 60초
 * where 수호자: 싸움이 시작된 때부터 이기거나 쓰러지거나 90초. still 이면 몸 사이가 처음 24 안에 든 때부터 움직임을 끈다
 * still 이 아니면 봇 그대로 (같은 씨앗이라 멈추기 전까지는 똑같다)
 */
export function still(where: '길' | '수호자', region: number, seed: number, off: boolean, hz = 60) {
  const meta = freshMeta()
  meta.firstPower = powerOf(meta)
  const run = new Run(meta, seeded(seed))
  Object.assign(run, structuredClone(SCREENS['화면']))
  let last = '', fight: number | null = null, stop: number | null = null, stopHp = 0, k0 = 0, low = 1, lowT = 0, moved = 0, hpWas = 1
  let taken: Record<string, number> = {}
  run.rec = { deal(_r: unknown, _f: unknown, _e: number, _w: number, _t: Tag) {}, take(_r: unknown, amt: number, src: string) { if (amt > 0) { last = src; if (stop !== null) taken[src] = (taken[src] ?? 0) + amt } } } as never
  const m = run.map
  const s = m.shrines[region]!, l = m.lairs[region - 1]!
  const i0 = routeIndex(m, s.x, s.y), i1 = routeIndex(m, l.x, l.y)
  const mid = Math.round((i0 + i1) / 2)
  const h = run.hero
  const base = () => ({ where, region, seed, off, fight: fight === null ? null : r2(fight), stop: stop === null ? null : r2(stop), stopHp: r2(stopHp * 100), low: r2(low * 100), lowT: r2(lowT), kills: run.kills - k0, hp: r2(Math.max(0, h.hp / h.max) * 100), level: run.level, gods: run.classes.length, relics: Object.keys(run.relics).length, last, taken, moved: r2(moved), pathMid: mid - i0 })
  while (run.t < 1800) {
    if (run.picking) run.choose(botPick(run.picking as never, run as never) as never)
    const held = off && stop !== null
    run.move = held ? { x: 0, y: 0 } : botMove(run as never)
    const x0 = h.x, y0 = h.y
    // 이기면 체력이 찬다: 이기기 바로 앞 걸음의 체력을 남은 체력으로 적는다
    hpWas = h.hp / h.max
    run.step(1 / hz)
    if (held) moved += Math.hypot(h.x - x0, h.y - y0)
    const ev = run.events.splice(0)
    if (stop !== null && h.hp / h.max < low) { low = Math.max(0, h.hp / h.max); lowT = run.t - stop }
    const begin = () => { stop = run.t; stopHp = low = h.hp / h.max; lowT = 0; k0 = run.kills; taken = {} }
    if (ev.some((e) => e.type === 'down')) {
      if (where === '길' ? stop !== null : fight !== null) return { ...base(), end: '쓰러짐', dt: r2(run.t - (where === '길' ? stop! : fight!)) }
      return { ...base(), end: '닿지 못함', dt: 0 }
    }
    if (where === '길') {
      if (stop === null) { if (run.region === region && routeIndex(m, h.x, h.y) >= mid) begin() }
      else if (run.t - stop >= 60) return { ...base(), end: '버팀', dt: 60 }
      continue
    }
    if (fight === null) { if (ev.some((e) => e.type === 'boss' && e.region === region)) { fight = run.t; if (!off) begin() } else continue }
    if (ev.some((e) => e.type === 'victory')) return { ...base(), hp: r2(hpWas * 100), end: '이김', dt: r2(run.t - fight) }
    if (run.t - fight >= 90) return { ...base(), end: '90초 넘음', dt: 90, bossHp: run.boss ? r2((run.boss.hp / run.boss.max) * 100) : null }
    if (off && stop === null && run.boss && Math.hypot(run.boss.x - h.x, run.boss.y - h.y) < run.boss.r + 8) begin()
  }
  return { ...base(), end: '닿지 못함', dt: 0 }
}
