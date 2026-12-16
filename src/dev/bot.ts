import { UPGRADES } from '../data/world'
import { routeIndex } from '../game/map'
import { buyUpgrade, costOf, upgradeLevel, type Meta } from '../game/meta'
import type { PickOption, Run } from '../game/run'

/**
 * 검증용 봇: 길을 따라 앞으로 가며 만나는 적을 베고, 보석을 줍고, 수호자의 예고 원을 피한다.
 * 쓰러지면 성소에서 신앙을 바치고 다시 간다. 사람보다 조금 서툴다 (기준을 사람 쪽으로 잡기 위해).
 */
export function botMove(run: Run): { x: number; y: number } {
  const h = run.hero
  let vx = 0
  let vy = 0
  let fighting = false
  for (const f of run.foes) {
    if (f.kind === 'boss') {
      // 수호자에게는 붙어서 벤다 (체력이 넉넉하면)
      const d = Math.hypot(f.x - h.x, f.y - h.y) || 1
      const toward = h.hp > h.max * 0.35 ? 1 : -1
      if (d > 12 || toward < 0) {
        vx += ((f.x - h.x) / d) * toward * 1.2
        vy += ((f.y - h.y) / d) * toward * 1.2
      }
      fighting = true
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
  // 가까운 적에게 벨 거리까지 다가간다
  const near = run.nearest(h, 90)
  if (near && near.kind !== 'boss') {
    fighting = true
    const d = Math.hypot(near.x - h.x, near.y - h.y) || 1
    if (d > 20) {
      vx += ((near.x - h.x) / d) * 0.8
      vy += ((near.y - h.y) / d) * 0.8
    }
  }
  let best = null as null | { x: number; y: number }
  let bd = 90
  for (const g of run.gems) {
    const d = Math.hypot(g.x - h.x, g.y - h.y)
    if (d < bd && clear(run, h, g)) {
      bd = d
      best = g
    }
  }
  if (best) {
    vx += ((best.x - h.x) / bd) * 0.6
    vy += ((best.y - h.y) / bd) * 0.6
  }
  // 길을 따라 앞으로 (싸우는 중이면 조금만 끌린다)
  const m = run.map
  const i = routeIndex(m, h.x, h.y)
  const [tx, ty] = m.route[Math.min(m.route.length - 1, i + 22)]!
  const td = Math.hypot(tx - h.x, ty - h.y) || 1
  const pull = fighting ? 0.35 : best ? 0.5 : 1
  if (tx < run.limitX) {
    vx += ((tx - h.x) / td) * pull
    vy += ((ty - h.y) / td) * pull
  } else if (!run.boss) {
    // 문 앞: 수호자의 터 가운데로
    const lair = m.lairs[run.meta.best]
    if (lair) {
      const d = Math.hypot(lair.x - h.x, lair.y - h.y) || 1
      vx += ((lair.x - h.x) / d) * pull
      vy += ((lair.y - h.y) / d) * pull
    }
  }
  // 벽에 막히면 옆으로 돌아간다
  const l = Math.hypot(vx, vy)
  if (l > 0.05) {
    for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) {
      const a = Math.atan2(vy, vx) + turn
      if (!run.blocked(h.x + Math.cos(a) * 10, h.y + Math.sin(a) * 10)) return { x: Math.cos(a) * l, y: Math.sin(a) * l }
    }
  }
  return { x: vx, y: vy }
}

/** 둘 사이가 막히지 않았나 */
function clear(run: Run, a: { x: number; y: number }, b: { x: number; y: number }) {
  for (let k = 1; k < 5; k++) if (run.blocked(a.x + ((b.x - a.x) * k) / 5, a.y + ((b.y - a.y) * k) / 5)) return false
  return true
}

/** 시너지 > 새 유물 > 단계 올리기 */
export const botPick = (list: PickOption[]) => list.find((o) => o.synergy) ?? list.find((o) => o.level === 1) ?? list[0]!

/** 제단에서 싼 것부터 산다. 하나라도 샀으면 true */
export function botShop(meta: Meta) {
  let any = false
  for (;;) {
    const u = UPGRADES.filter((x) => upgradeLevel(meta, x.id) < x.max && costOf(meta, x) <= meta.faith).sort((a, b) => costOf(meta, a) - costOf(meta, b))[0]
    if (!u || !buyUpgrade(meta, u.id)) break
    any = true
  }
  return any
}

/** 다시 일어났을 때: 신앙을 바치고, 앞 지역의 성소로 건너가 레벨과 유물을 모으며 다시 걷는다 */
export function botRevive(run: Run) {
  if (botShop(run.meta)) run.refreshBase()
  const back = Math.max(1, run.meta.reach - 2)
  if (run.meta.reach >= 3 && run.meta.shrine > back) run.travel(back)
}

/** 화면 없이 세계를 seconds초 동안 돌린다. 다시 일어날 때마다 제단에서 강화를 산다 */
export function playFor(run: Run, seconds: number, dt = 1 / 30) {
  const end = run.t + seconds
  while (run.t < end) {
    if (run.picking) run.choose(botPick(run.picking))
    run.move = botMove(run)
    run.step(dt)
    for (const e of run.events) if (e.type === 'revive') botRevive(run)
    run.events.length = 0
  }
}
