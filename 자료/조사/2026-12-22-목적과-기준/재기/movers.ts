// 더 잰 봇의 움직임. 둘 다 저장소의 botMove 를 그대로 부르고, 보는 것 하나만 바꿔 끼운다
import { botMove } from '../../src/dev/bot'
import { CELL, type WorldMap } from '../../src/game/map'
import type { Run } from './out/run-inst'

/** 돌던 쪽 (벽에 막히면 뒤집는다) */
const spin = new WeakMap<Run, number>()
/**
 * 「거리」: 수호자와 싸울 때만 다르다. 수호자의 자리를 「베기가 닿는 끝(베기 거리 + 수호자 반지름 − 6)에서 조금 돌아간 점」으로 바꿔 botMove 에 보인다.
 * 그래서 몸으로 다가가지 않고 그 둘레를 돈다. 예고 피하기 · 체력이 낮을 때 물러서기 · 다른 적과 보석은 「보통」과 같다.
 */
export function ringMove(run: Run) {
  const b = run.boss
  if (!b || b.hp <= 0) return botMove(run as never)
  const h = run.hero
  const R = run.stats().reach + b.r - 6
  const a = Math.atan2(h.y - b.y, h.x - b.x)
  let s = spin.get(run) ?? 1
  const at = (k: number) => ({ x: b.x + Math.cos(a + k) * R, y: b.y + Math.sin(a + k) * R })
  const step = Math.min(0.9, 20 / R)
  let p = at(s * step)
  if (run.blocked(p.x, p.y)) {
    s = -s
    spin.set(run, s)
    p = at(s * step)
  }
  for (let k = 2; k < 7 && run.blocked(p.x, p.y); k++) p = at((k % 2 ? 1 : -1) * k * 0.45)
  const { x, y } = b
  b.x = p.x
  b.y = p.y
  const v = botMove(run as never)
  b.x = x
  b.y = y
  return v
}

/** 칸마다 목표까지 걸음 수 (목표마다 한 번) */
const fields = new Map<string, Int32Array>()
function field(m: WorldMap, x: number, y: number) {
  const key = `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`
  let f = fields.get(key)
  if (f) return f
  f = new Int32Array(m.cols * m.rows).fill(-1)
  const q = [Math.floor(y / CELL) * m.cols + Math.floor(x / CELL)]
  f[q[0]!] = 0
  for (let k = 0; k < q.length; k++) {
    const i = q[k]!
    for (const j of [i - 1, i + 1, i - m.cols, i + m.cols]) {
      if (j < 0 || j >= f.length || f[j] !== -1 || !m.walk[j] || Math.abs((j % m.cols) - (i % m.cols)) > 1) continue
      f[j] = f[i]! + 1
      q.push(j)
    }
  }
  fields.set(key, f)
  return f
}
/** 목표까지 가는 길 위에서, 지금 자리에서 곧게 갈 수 있는 가장 먼 점 */
function ahead(run: Run, m: WorldMap, x: number, y: number): [number, number] | null {
  const f = field(m, x, y)
  const h = run.hero
  let i = Math.floor(h.y / CELL) * m.cols + Math.floor(h.x / CELL)
  if (f[i]! < 0) return null
  let best: [number, number] | null = null
  const clear = (px: number, py: number) => {
    const n = Math.max(2, Math.ceil(Math.hypot(px - h.x, py - h.y) / 4))
    for (let k = 1; k <= n; k++) if (run.blocked(h.x + ((px - h.x) * k) / n, h.y + ((py - h.y) * k) / n)) return false
    return true
  }
  for (let k = 0; k < 14 && f[i]! > 0; k++) {
    i = [i - 1, i + 1, i - m.cols, i + m.cols].reduce((a, j) => (j >= 0 && j < f.length && f[j]! >= 0 && f[j]! < f[a]! ? j : a), i)
    const p: [number, number] = [(i % m.cols) * CELL + CELL / 2, Math.floor(i / m.cols) * CELL + CELL / 2]
    if (!clear(...p) && best) break
    best = p
  }
  return f[i] === 0 && clear(x, y) ? [x, y] : best
}

interface Side { life: number; cur: { id: number; x: number; y: number; kind: string; t0: number } | null; gaveUp: Set<number>; back: boolean; log: { t: number; life: number; region: number; kind: string; end: string; dt: number }[] }
const sides = new WeakMap<Run, Side>()
export const sideLog = (run: Run) => sides.get(run)?.log ?? []
/** 한 곳에 이보다 오래 매달리면 그 목숨에는 그만둔다 (초) */
const GIVE_UP = 90
/** 「곁길」: 목숨마다 지금 지역의 숨은 유적 · 보물 숲 · 비밀 신단을 가까운 것부터 모두 들른 뒤 길로 돌아간다 */
export function sideMove(run: Run) {
  const m = run.map
  const h = run.hero
  let s = sides.get(run)
  if (!s) sides.set(run, (s = { life: run.life, cur: null, gaveUp: new Set(), back: false, log: [] }))
  const end = (how: string) => {
    s.log.push({ t: Math.round(run.t), life: s.life, region: 1 + Math.floor((s.cur!.x - 720) / 1800), kind: s.cur!.kind, end: how, dt: Math.round(run.t - s.cur!.t0) })
    s.cur = null
    s.back = true
  }
  if (s.life !== run.life) {
    if (s.cur) end('쓰러짐')
    s.life = run.life
    s.gaveUp.clear()
    s.back = false
  }
  if (run.down > 0 || run.boss || run.region < 1) return botMove(run as never)
  const done = (o: { id: number }, kind: string) => (kind === '보물 숲' ? run.chestOpen(o.id) : run.ruinWon(o.id))
  if (s.cur) {
    const c = s.cur
    if (done(c, c.kind) && !run.gems.some((g) => g.relic && Math.hypot(g.x - c.x, g.y - c.y) < 90)) end('마침')
    else if (run.t - c.t0 > GIVE_UP) {
      s.gaveUp.add(c.id)
      end('그만둠')
    }
  }
  if (!s.cur) {
    const list = [...m.ruins.map((o) => ({ ...o, kind: '숨은 유적' })), ...m.secrets.map((o) => ({ ...o, kind: '비밀 신단' })), ...m.chests.map((o) => ({ ...o, kind: '보물 숲' }))]
      .filter((o) => o.region === run.region && !done(o, o.kind) && !s.gaveUp.has(o.id))
    const cell = Math.floor(h.y / CELL) * m.cols + Math.floor(h.x / CELL)
    const next = list.map((o) => ({ o, d: field(m, o.x, o.y)[cell]! })).filter((x) => x.d >= 0).sort((a, b) => a.d - b.d)[0]
    if (next) {
      s.cur = { id: next.o.id, x: next.o.x, y: next.o.y, kind: next.o.kind, t0: run.t }
      s.back = false
    }
  }
  let goal: { x: number; y: number } | null = s.cur
  if (!goal && s.back) {
    // 길로 돌아간다: 길 위의 가장 가까운 점이 30 안에 들면 다시 길을 따라간다
    const f = m.route.reduce((a, p) => (Math.hypot(p[0] - h.x, p[1] - h.y) < Math.hypot(a[0] - h.x, a[1] - h.y) ? p : a))
    if (Math.hypot(f[0] - h.x, f[1] - h.y) < 30) s.back = false
    else goal = { x: f[0], y: f[1] }
  }
  const p = goal && ahead(run, m, goal.x, goal.y)
  if (!p) return botMove(run as never)
  // 길을 「다음에 갈 점 하나」로 바꾼 지도를 보인다. 싸움 · 피하기 · 보석 줍기는 그대로다
  const view = Object.create(run, { map: { value: { ...m, route: [p] } } })
  return botMove(view as never)
}
