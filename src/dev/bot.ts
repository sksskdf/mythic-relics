
import type { RelicId } from '../data/relics'
import { CLASSES, THOR_RULE, mateIn, type ThorRelicId } from '../data/classes'
import { UPGRADES } from '../data/world'
import { CELL, routeIndex, type WorldMap } from '../game/map'
import { buyUpgrade, costOf, powerOf, upgradeLevel, type Meta } from '../game/meta'
import type { Foe, PickOption, Run } from '../game/run'

/**
 * 검증용 봇: 길을 따라 앞으로 가며 만나는 적을 베고, 보석을 줍고, 수호자의 예고 원을 피한다.
 * 쓰러지면 성소에서 신앙을 바치고 다시 간다. 사람보다 조금 서툴다 (기준을 사람 쪽으로 잡기 위해).
 */
/** 봇이 길에서 마지막으로 앞으로 나간 때 */
const progress = new WeakMap<Run, { i: number; t: number; life: number }>()
/** 봇이 수호자 앞에서 물러선 횟수 (목숨·지역마다) */
const retreats = new WeakMap<Run, { key: string; n: number; on: boolean }>()

export function botMove(run: Run): { x: number; y: number } {
  const own = run.thor?.relic ? thorMove(run, run.thor.relic) : null
  if (own) return own
  const h = run.hero
  let vx = 0
  let vy = 0
  let fighting = false
  for (const f of run.foes) {
    if (f.kind === 'boss') {
      // 수호자에게는 붙어서 벤다. 체력이 낮아도 성소가 멀면 물러서지 않는다
      // (물러서면 수호자가 터로 돌아가 체력을 되찾고, 주인공은 회복하지 못해 끝없이 맴돈다)
      const d = Math.hypot(f.x - h.x, f.y - h.y) || 1
      const home = run.map.shrines[run.region]
      const nearHome = home ? Math.hypot(home.x - h.x, home.y - h.y) < 500 : false
      // 물러서기는 한 목숨에 수호자마다 두 번까지: 그 뒤로는 사람처럼 끝까지 붙는다 (서로 못 쓰러뜨리고 맴돌지 않게)
      const rk = `${run.life}:${run.region}`
      const rs = retreats.get(run) ?? { key: rk, n: 0, on: false }
      if (rs.key !== rk) Object.assign(rs, { key: rk, n: 0, on: false })
      const low = h.hp <= h.max * 0.35 && nearHome && rs.n < 2
      if (low && !rs.on) rs.n++
      rs.on = low
      retreats.set(run, rs)
      if (!low) {
        if (d > 12) {
          vx += ((f.x - h.x) / d) * 1.2
          vy += ((f.y - h.y) / d) * 1.2
        }
      } else {
        // 물러날 때는 사람처럼 왔던 쪽(서쪽 성소)으로: 막힌 문 쪽으로 몰리지 않게
        const s = run.map.shrines[run.region]
        const sx = (s?.x ?? h.x - 200) - h.x
        const sy = (s?.y ?? h.y) - h.y
        const sd = Math.hypot(sx, sy) || 1
        vx += (sx / sd) * 1.4 - ((f.x - h.x) / d) * 0.6
        vy += (sy / sd) * 1.4 - ((f.y - h.y) / d) * 0.6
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
    if (t.shape === 'line' && t.x2 !== undefined && t.y2 !== undefined) {
      // 띠 모양 예고: 띠에서 수직으로 빠져나간다
      const lx = t.x2 - t.x
      const ly = t.y2 - t.y
      const l2 = lx * lx + ly * ly || 1
      const k = Math.max(0, Math.min(1, ((h.x - t.x) * lx + (h.y - t.y) * ly) / l2))
      const px = h.x - (t.x + lx * k)
      const py = h.y - (t.y + ly * k)
      const pd = Math.hypot(px, py)
      if (pd < t.r / 2 + 10) {
        const ll = Math.sqrt(l2)
        const nx = pd > 0.5 ? px / pd : -ly / ll
        const ny = pd > 0.5 ? py / pd : lx / ll
        vx += nx * 4
        vy += ny * 4
      }
      continue
    }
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
    vx += ((best.x - h.x) / bd) * 1.1
    vy += ((best.y - h.y) / bd) * 1.1
  }
  // 길을 따라 앞으로 (싸우는 중이면 조금만 끌린다)
  const m = run.map
  const i = routeIndex(m, h.x, h.y)
  const [tx, ty] = m.route[Math.min(m.route.length - 1, i + 22)]!
  // 길에서 20초 넘게 앞으로 못 나가면 (벽 모서리에서 맴돌면) 싸움을 두고 동쪽 칸으로 빠져나간다
  const pr = progress.get(run)
  // 수호자와 싸우는 동안은 앞으로 못 나가는 게 당연하니 세지 않는다
  if (!pr || i > pr.i || run.life !== pr.life || run.boss) progress.set(run, { i: Math.max(i, pr?.life === run.life ? pr.i : 0), t: run.t, life: run.life })
  // (토르의 유물을 고른 뒤에는 5초: 부르며 걷는 동안은 세지 않으니, 싸울 것도 없이 맴도는 때만 남는다)
  const stuck = !!pr && run.t - pr.t > (run.thor?.relic ? 5 : 20) && run.life === pr.life
  if (stuck && run.t - pr.t > 40 && !run.boss) {
    // 봇만: 벽 모서리에서 40초 넘게 맴돌면 길 위 다음 자리로 옮긴다 (사람은 손으로 빠져나온다)
    const [nx, ny] = m.route[Math.min(m.route.length - 1, i + 4)]!
    if (!run.blocked(nx, ny)) {
      h.x = nx
      h.y = ny
    }
    progress.set(run, { i: i + 4, t: run.t, life: run.life })
  }
  const pull = stuck ? 1.6 : fighting ? 0.35 : best ? 0.3 : 1
  if (tx < run.limitX) {
    // 길이 벽 너머로 보이면 (곁길·숲에 들어와 있으면) 동쪽까지 걸음 수가 줄어드는 칸으로 나간다
    const step = clear(run, h, { x: tx, y: ty }, 8) && !stuck ? null : downhill(m, h.x, h.y)
    const gx = step ? step.x : tx
    const gy = step ? step.y : ty
    const gd = Math.hypot(gx - h.x, gy - h.y) || 1
    vx += ((gx - h.x) / gd) * pull
    vy += ((gy - h.y) / gd) * pull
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

/**
 * 싸움을 두고 떠나지 않는 봇 (재는 판이 쓴다. 판마다 새로 부른다): 맞히고 있는 동안은 길에서 앞으로 못 나가는 것을 세지 않는다.
 * 20초 동안 아무도 못 맞혔으면 (주먹이 안 닿는 놈 앞에 갇히면) botMove 가 하던 대로 빠져나간다
 */
export function botStay(): (run: Run) => { x: number; y: number } {
  let kills = 0
  return (run) => {
    const pr = progress.get(run)
    // 쓰러진 놈은 그 걸음에 foes 에서 빠져 flash 로는 안 보인다
    if (pr && (run.kills > kills || run.foes.some((f) => f.flash > 0))) pr.t = run.t
    kills = run.kills
    return botMove(run)
  }
}

// ===== 토르의 남은 유물 (규칙을 켠 판에서 하나를 고른 뒤에만) =====
type Way = { x: number; y: number }
const gap = (a: Way, b: Way) => Math.hypot(a.x - b.x, a.y - b.y)
const to = (a: Way, b: Way): Way => ({ x: b.x - a.x, y: b.y - a.y })
/** 봇이 벼락을 부르려고 걷는 동안의 기억: 마지막으로 부른 때, 그만두고 하던 대로 걷는 때, 도는 고리, 달아나는 쪽 */
interface Mind {
  charge: number
  at: number
  rest: number
  ring: (Way & { r: number; spin: number; t: number }) | null
  /** 마지막으로 닫은 고리 */
  closed: object | null
  away: Way | null
  /** 조금 앞서 서 있던 자리 */
  was: Way & { t: number }
  /** 걸으려 해도 나아가지 못한 자리와 그쪽: 지도에 없는 벽 (데모의 땅 끝) */
  wall: (Way & { dx: number; dy: number }) | null
}
const minds = new WeakMap<Run, Mind>()
/** 지도의 벽이거나, 걸어 보니 막혀 있던 쪽이다 */
const shut = (run: Run, c: Mind, x: number, y: number) => run.blocked(x, y) || (!!c.wall && (x - c.wall.x) * c.wall.dx + (y - c.wall.y) * c.wall.dy > 4)

/** 고른 유물의 걸음. 곁에 부를 거리가 없으면 null (하던 대로 앞으로 간다) */
function thorMove(run: Run, relic: ThorRelicId): Way | null {
  const h = run.hero
  const { charge } = run.thor!
  const c: Mind = minds.get(run) ?? { charge, at: run.t, rest: 0, ring: null, closed: null, away: null, was: { x: h.x, y: h.y, t: run.t }, wall: null }
  minds.set(run, c)
  if (run.t - c.was.t > 0.3) {
    const m = Math.hypot(run.move.x, run.move.y)
    if (m > 0.5 && gap(h, c.was) < 4) {
      c.wall = { x: h.x, y: h.y, dx: run.move.x / m, dy: run.move.y / m }
      c.ring = c.away = null
    } else if (c.wall && gap(h, c.wall) > 150) c.wall = null
    c.was = { x: h.x, y: h.y, t: run.t }
  }
  if (charge < c.charge) c.at = run.t
  c.charge = charge
  // 10초 동안 한 번도 못 불렀으면 4초는 하던 대로 걷는다 (한자리에서 맴돌지 않게). 예고된 공격도 하던 대로 피한다 (쇠장갑은 내리찍기를 받으러 간다)
  if (run.t < c.rest || run.teles.some((t) => (t.shape === 'line' || gap(h, t) < t.r + 8) && !(relic === 'gloves' && t.by !== undefined))) return null
  const foes = run.foes.filter((f) => f.hp > 0 && f.aggro && f.kind !== 'bat' && gap(f, h) < 150 && clear(run, h, f))
  const v = relic === 'gloves' ? facing(run, foes) : relic === 'chariot' ? circling(run, c, foes) : hooking(run, c, foes)
  if (!v) {
    c.at = run.t
    return null
  }
  if (run.t - c.at > 10) {
    c.rest = run.t + 4
    c.at = c.rest
  }
  // 싸우느라 길에서 앞으로 못 나가는 것은 세지 않는다
  const pr = progress.get(run)
  if (pr) pr.t = run.t
  return v
}
/** 벽에 막히면 옆으로 돌아간다 */
function around(run: Run, v: Way): Way {
  const a = Math.atan2(v.y, v.x)
  for (const turn of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2.2, -2.2]) {
    const x = Math.cos(a + turn)
    const y = Math.sin(a + turn)
    if (!run.blocked(run.hero.x + x * 10, run.hero.y + y * 10)) return { x, y }
  }
  return v
}

/** 쇠장갑: 날아오는 탄과, 달려들거나 치려고 벼르는 놈에게 마주 걸어간다 */
function facing(run: Run, foes: Foe[]): Way | null {
  const h = run.hero
  let soon = 1.6
  let go: Way | null = null
  for (const b of run.bullets) {
    const v2 = b.vx * b.vx + b.vy * b.vy || 1
    const t = ((h.x - b.x) * b.vx + (h.y - 4 - b.y) * b.vy) / v2
    if (t <= 0 || t > soon || gap(h, { x: b.x + b.vx * t, y: b.y + 4 + b.vy * t }) > 40) continue
    soon = t
    go = to(h, { x: b.x, y: b.y + 4 })
  }
  if (go) return go
  // 내리찍기: 원 안에 있다가 떨어질 때 찍는 놈 쪽으로 걸어 들어간다
  const slam = run.teles.find((t) => t.by !== undefined && gap(h, t) < t.r)
  const by = slam && run.foes.find((f) => f.id === slam.by)
  if (by) return to(h, by)
  const rush = foes.filter((f) => (f.wind > 0 || f.dashT > 0 || f.blow) && gap(f, h) < 110)
  return rush.length ? to(h, rush.reduce((a, f) => (gap(f, h) < gap(a, h) ? f : a))) : null
}

/** 염소 수레: 무리 곁을 한 바퀴 돈다. 도는 가운데는 땅에 박아 둔다 (자국도 땅에 남는다) */
function circling(run: Run, c: Mind, foes: Foe[]): Way | null {
  const h = run.hero
  // 닫았으면 다음 고리로. 한 바퀴 넘게 돌아도 못 닫았으면 (벽에 걸렸으면) 다른 자리에서 다시
  const { ring } = run.thor!
  if ((ring && ring !== c.closed) || (c.ring && run.t - c.ring.t > (Math.PI * 2.4 * c.ring.r) / run.stats().speed)) c.ring = null
  c.closed = ring ?? c.closed
  if (!c.ring) {
    if (!foes.length) return null
    // 지금 자리를 지나는 고리 가운데 벽에 안 걸리고 벼락이 많이 닿는 것 (작을수록 빨리 닫히고, 동쪽이면 그만큼 나아간다)
    let best = -Infinity
    for (const r of [28, 36, 44])
      for (let i = 0; i < 16; i++) {
        const a = (i / 8) * Math.PI
        const x = h.x + Math.cos(a) * r
        const y = h.y + Math.sin(a) * r
        let score = foes.filter((f) => gap(f, { x, y }) < r + THOR_RULE.chariot.edge).length - r / 20 + Math.cos(a) * 0.5
        for (let k = 0; k < 16; k++) if (shut(run, c, x + Math.cos((k / 8) * Math.PI) * (r + 3), y + Math.sin((k / 8) * Math.PI) * (r + 3))) score -= 3
        if (score <= best) continue
        best = score
        // 걷던 쪽으로 이어서 돈다
        const spin = run.move.x * (y - h.y) - run.move.y * (x - h.x) < 0 ? -1 : 1
        c.ring = { x, y, r, spin, t: run.t }
      }
  }
  const { x, y, r, spin } = c.ring!
  const a = Math.atan2(h.y - y, h.x - x) + spin * 0.5
  return around(run, to(h, { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r }))
}

/** 낚싯바늘: 큰 놈에게 다가가 걸고, 부를 수 있게 차오르면 트인 쪽으로 달아난다 */
function hooking(run: Run, c: Mind, foes: Foe[]): Way | null {
  const h = run.hero
  const t = run.thor!
  const f = t.hooked
  if (!f) {
    c.away = null
    const worth = (x: Foe) => Math.sqrt(x.max) / (60 + gap(x, h))
    return foes.length ? around(run, to(h, foes.reduce((a, x) => (worth(x) > worth(a) ? x : a)))) : null
  }
  const d = gap(f, h) || 1
  // 아직 덜 찼으면 붙어서 벤다
  if (t.charge < 0.6 && d < 60) return d > f.r + 14 ? around(run, to(h, f)) : { x: 0, y: 0 }
  // 달아날 쪽: 걸린 놈의 반대쪽 가운데 가장 멀리 트인 곳. 한 번 정하면 막힐 때까지 간다
  if (!c.away || shut(run, c, h.x + c.away.x * 12, h.y + c.away.y * 12)) {
    let most = -1
    for (let i = 0; i < 16; i++) {
      const x = Math.cos((i / 16) * Math.PI * 2)
      const y = Math.sin((i / 16) * Math.PI * 2)
      const back = (x * (h.x - f.x) + y * (h.y - f.y)) / d
      if (back < 0.2) continue
      let open = 0
      while (open < 10 && !shut(run, c, h.x + x * (open + 1) * 9, h.y + y * (open + 1) * 9)) open++
      if (open + back * 4 > most) {
        most = open + back * 4
        c.away = { x, y }
      }
    }
  }
  return around(run, c.away ?? to(f, h))
}

/** 지도마다 한 번: 칸마다 동쪽 끝까지 걸음 수 (넓이 우선 찾기) */
const fields = new WeakMap<WorldMap, Int32Array>()
function eastField(m: WorldMap) {
  let f = fields.get(m)
  if (f) return f
  f = new Int32Array(m.cols * m.rows).fill(-1)
  const q: number[] = []
  for (let r = 0; r < m.rows; r++) {
    for (let c = m.cols - 1; c >= 0; c--) {
      const i = r * m.cols + c
      if (m.walk[i]) {
        f[i] = 0
        q.push(i)
        break
      }
    }
  }
  for (let k = 0; k < q.length; k++) {
    const i = q[k]!
    const c = i % m.cols
    for (const j of [i - 1, i + 1, i - m.cols, i + m.cols]) {
      if (j < 0 || j >= f.length || f[j] !== -1 || !m.walk[j]) continue
      if (Math.abs((j % m.cols) - c) > 1) continue
      f[j] = f[i]! + 1
      q.push(j)
    }
  }
  fields.set(m, f)
  return f
}

/** 지금 칸 둘레에서 동쪽까지 가장 가까운 칸의 가운데 */
function downhill(m: WorldMap, x: number, y: number) {
  const f = eastField(m)
  const c0 = Math.floor(x / CELL)
  const r0 = Math.floor(y / CELL)
  let best: { x: number; y: number } | null = null
  let bv = f[r0 * m.cols + c0] ?? -1
  if (bv < 0) bv = Infinity
  for (let dr = -2; dr <= 2; dr++)
    for (let dc = -2; dc <= 2; dc++) {
      const c = c0 + dc
      const r = r0 + dr
      if (c < 0 || r < 0 || c >= m.cols || r >= m.rows) continue
      const v = f[r * m.cols + c]!
      if (v >= 0 && v < bv) {
        bv = v
        best = { x: c * CELL + CELL / 2, y: r * CELL + CELL / 2 }
      }
    }
  return best
}

/** 둘 사이가 막히지 않았나 */
function clear(run: Run, a: { x: number; y: number }, b: { x: number; y: number }, every = 0) {
  const n = every ? Math.max(5, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / every)) : 5
  for (let k = 1; k < n; k++) if (run.blocked(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n)) return false
  return true
}

/**
 * 승천 > 합성 > 합성 짝을 함께 가진 유물 올리기 > 짝 효과 > 짝을 가진 새 유물 > 새 유물 > 단계 올리기.
 * 빌드를 생각하는 사람처럼 합성 짝을 모아 키운다.
 */
export const botPick = (list: PickOption[], run?: Run, thor?: ThorRelicId) => {
  // 토르의 남은 유물: 시킨 것, 안 시켰으면 목숨마다 돌아가며
  if (list[0]?.id === 'thor') return list.find((o) => o.thor === thor) ?? list[((run?.life ?? 1) - 1) % list.length]!
  const mated = (o: PickOption) => !!o.res || (!!run && o.id !== 'heal' && o.level > 0 && (o.id as string) in run.relics && run.resonant(o.id as RelicId))
  // 갈림길: 짝이 더 자란 신 쪽으로 맹세한다
  const vows = list.filter((o) => o.id === 'vow')
  if (run && vows.length) {
    const lv = (o: PickOption) => run.relics[mateIn(CLASSES[o.cls!], o.relic!)] ?? 0
    return vows.reduce((x, y) => (lv(y) > lv(x) ? y : x))
  }
  return (
    list.find((o) => o.id === 'ascend') ??
    list.find((o) => o.id === 'fuse') ??
    list.find((o) => o.id === 'temper') ??
    list.find((o) => o.level > 1 && mated(o)) ??
    list.find((o) => o.synergy) ??
    list.find((o) => o.level === 1 && mated(o)) ??
    list.find((o) => o.level === 1 && o.id !== 'later') ??
    list.find((o) => o.id !== 'later') ??
    list[0]!
  )
}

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

/**
 * 다시 일어났을 때: 신앙을 바치고, 새 목숨이 감당할 만한 지역의 성소로 건너가 레벨과 유물을 모으며 다시 걷는다.
 * 사람처럼: 한 목숨이 빌드로 멀리 갔더라도, 빈손 새 목숨은 제단 강화만큼의 깊이에서 다시 키운다.
 */
export function botRevive(run: Run) {
  const m = run.meta
  if (botShop(m)) run.refreshBase()
  const ratio = m.firstPower ? powerOf(m) / m.firstPower : 1
  const fit = 1 + Math.floor(Math.log(Math.max(1, ratio)) / Math.log(3.5))
  const back = Math.max(1, Math.min(m.reach - 1, fit))
  if (m.reach >= 2 && m.shrine > back) run.travel(back)
}

/** 화면 없이 세계를 seconds초 동안 돌린다. 다시 일어날 때마다 제단에서 강화를 산다 */
export function playFor(run: Run, seconds: number, dt = 1 / 30) {
  const end = run.t + seconds
  while (run.t < end) {
    if (run.picking) run.choose(botPick(run.picking, run))
    run.move = botMove(run)
    run.step(dt)
    for (const e of run.events) if (e.type === 'revive') botRevive(run)
    run.events.length = 0
  }
}
