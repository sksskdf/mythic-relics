import { UPGRADES } from '../data/world'
import { buyUpgrade, costOf, upgradeLevel, type Meta } from '../game/meta'
import type { PickOption, Run } from '../game/run'

/**
 * 검증용 봇: 적에게서 비켜서며 보석 쪽으로 걷고, 수호자의 예고 원을 피한다.
 * 사람보다 조금 서툴다 (기준을 사람 쪽으로 잡기 위해).
 */
export function botMove(run: Run): { x: number; y: number } {
  const h = run.hero
  let vx = 0
  let vy = 0
  for (const f of run.foes) {
    if (f.kind === 'boss') {
      // 수호자에게는 붙어서 벤다 (체력이 넉넉하면)
      const d = Math.hypot(f.x - h.x, f.y - h.y) || 1
      const toward = h.hp > h.max * 0.35 ? 1 : -1
      if (d > 12 || toward < 0) {
        vx += ((f.x - h.x) / d) * toward * 1.2
        vy += ((f.y - h.y) / d) * toward * 1.2
      }
      continue
    }
    const dx = h.x - f.x
    const dy = h.y - f.y
    const d = Math.hypot(dx, dy) || 1
    if (d < 22) {
      const w = ((22 - d) / 22) * (f.r / 5) * 1.5
      vx += (dx / d) * w
      vy += (dy / d) * w
    }
  }
  for (const t of run.teles) {
    const dx = h.x - t.x
    const dy = h.y - t.y
    const d = Math.hypot(dx, dy) || 1
    if (d < t.r + 8) {
      vx += (dx / d) * 4
      vy += (dy / d) * 4
    }
  }
  // 가장 가까운 적에게 벨 거리까지 다가간다
  const near = run.nearest(h, 200)
  if (near && near.kind !== 'boss') {
    const d = Math.hypot(near.x - h.x, near.y - h.y) || 1
    if (d > 20) {
      vx += ((near.x - h.x) / d) * 0.8
      vy += ((near.y - h.y) / d) * 0.8
    }
  }
  // 세계 가운데로 조금 끌림 (벽에 몰리지 않게)
  vx += (600 - h.x) / 600
  vy += (600 - h.y) / 600
  let best = null as null | { x: number; y: number }
  let bd = 90
  for (const g of run.gems) {
    const d = Math.hypot(g.x - h.x, g.y - h.y)
    if (d < bd) {
      bd = d
      best = g
    }
  }
  if (best) {
    vx += ((best.x - h.x) / bd) * 0.6
    vy += ((best.y - h.y) / bd) * 0.6
  }
  return { x: vx, y: vy }
}

/** 시너지 > 새 유물 > 단계 올리기 */
export const botPick = (list: PickOption[]) => list.find((o) => o.synergy) ?? list.find((o) => o.level === 1) ?? list[0]!

/** 제단에서 싼 것부터 산다 */
export function botShop(meta: Meta) {
  for (;;) {
    const u = UPGRADES.filter((x) => upgradeLevel(meta, x.id) < x.max && costOf(meta, x) <= meta.faith).sort((a, b) => costOf(meta, a) - costOf(meta, b))[0]
    if (!u || !buyUpgrade(meta, u.id)) break
  }
}

/** 한 판을 끝까지 돌린다 (화면 없이) */
export function playRun(run: Run, dt = 1 / 30, limit = 400) {
  while (!run.over && run.t < limit) {
    if (run.picking) run.choose(botPick(run.picking))
    run.move = botMove(run)
    run.step(dt)
    run.events.length = 0
  }
}
