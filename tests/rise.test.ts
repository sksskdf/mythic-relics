import { expect, it } from 'vitest'

import { FIST_GUESS, RISE_RULE } from '../src/data/fist'
import type { RiseSpot } from '../src/game/fist-cue'
import { CELL, isWalk, MAP_H, regionX0, REGION_W } from '../src/game/map'
import { March } from '../src/game/march'
import { Rise } from '../src/game/rise'
import { SAFE_R, type Run, type RunEvent } from '../src/game/run'
import { REGION } from '../src/look3d/start'
import { body, DT, ground } from './fist-run'
import { seeded } from './sage-run'

/** 땅에 솟는 조각 (#365) */

const IDS = [{ id: 'mjolnir', part: 1 }, { id: 'aegis', part: 0 }, { id: 'hermes', part: 0 }] as const
const LEAD = 'mjolnir'
const UP = FIST_GUESS.rise + 2 * FIST_GUESS.stagger
const DOWN = FIST_GUESS.linger + FIST_GUESS.sink
const SIDE = Math.PI / 4
/** 셈의 끝자리 */
const E = 1e-6
type Way = { x: number; y: number }
type Field = { run: Run; rise: Rise }
const gap = (a: Way, b: Way) => Math.hypot(a.x - b.x, a.y - b.y)
/** 0.01초 걸음: 머문 시간을 초의 백분의 하나까지 본다 */
const FINE = 0.01

function stand(at: Way, map?: Run['map'], seed = 1): Field {
  const run = body(seed, '컴퓨터', {}, undefined, map)
  Object.assign(run.hero, { x: at.x, y: at.y })
  return { run, rise: new Rise(run, seeded(seed)) }
}
const MID = { x: regionX0(REGION) + REGION_W / 2, y: MAP_H / 2 }
/** 가운데를 튼 빈 땅에 선 판. 성소가 없다 */
const open = (seed?: number) => stand(MID, ground(), seed)
const face = (run: Run, a: number) => void (run.move = { x: Math.cos(a), y: Math.sin(a) })
/** 그 자리가 걷던 쪽에서 얼마나 돌았나 */
const turned = (run: Run, s: Way, a: number) => {
  const d = Math.atan2(s.y - run.hero.y, s.x - run.hero.x) - a
  return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)))
}
/** 규칙은 세워 두고 조각만 seconds 동안 돌린다. 그동안의 일과 집힌 것 */
function wait({ run, rise }: Field, seconds: number, dt = FINE) {
  const events: RunEvent[] = []
  let got: RiseSpot | null = null
  for (let i = Math.round(seconds / dt); i > 0; i--) {
    got = rise.step(dt) ?? got
    events.push(...run.events.splice(0))
  }
  return { events, got }
}
/** 솟아 다 선 판 */
function risen(field: Field, a = 0) {
  face(field.run, a)
  field.rise.open(IDS, LEAD)
  const { events } = wait(field, FINE + UP)
  expect(field.rise.phase).toBe('up')
  return events
}
/** 안 집어서 가라앉고 다시 솟는 데까지 */
const again = (field: Field) => wait(field, RISE_RULE.wait + DOWN + RISE_RULE.back + 2 * FINE)
const names = (spots: readonly RiseSpot[]) => spots.map((s) => s.id).sort()

/** 데모의 못 넘는 선 둘 (look3d/start.ts 의 outside 와 같다): 터가 닫힌 때는 body 가 넣은 그대로, 열린 때 */
const LINES = {
  닫힘: (run: Run) => {
    const { barred } = run.blows!
    return (x: number, y: number) => barred(x, y) || x > run.map.lairs[REGION - 1]!.x
  },
  열림: (run: Run) => (x: number) => x < regionX0(REGION) + 30 || x > run.map.lairs[REGION - 1]!.x + 185,
} as const
/** 여섯째 지역의 성소 밖 걸을 수 있는 칸의 가운데를 step 칸마다 하나씩. 데모의 주인공이 못 가는 터의 동쪽은 뺀다 */
function cells(run: Run, step: number) {
  const out: Way[] = []
  for (let y = CELL / 2; y < run.map.h; y += CELL)
    for (let x = (Math.ceil(regionX0(REGION) / CELL) + 0.5) * CELL; x < regionX0(REGION) + REGION_W; x += CELL) if (isWalk(run.map, x, y) && !run.safeAt(x, y) && x < run.map.lairs[REGION - 1]!.x + 185) out.push({ x, y })
  return out.filter((_, i) => i % step === 0)
}

/** 벽 너머로 돌아가야 하는 데가 가까운 칸, 닿는 칸 아무 데나 놓아야 하는 좁은 목 */
const HARD: readonly Way[] = [{ x: 10488, y: 376 }, { x: 9912, y: 536 }]
// 칸 전부의 셈은 PR 에 적었다. 여기서는 열세 칸에 하나씩과, 못 넘는 선의 곁과, 까다로운 두 칸을 본다
it('숲의 어디서 어느 쪽으로 걷던 때든 셋이 걸어서 닿는 자리에 서로 떨어져 솟는다. 못 넘는 선 너머에는 없다', () => {
  for (const line of ['닫힘', '열림'] as const) {
    const count = { all: 0, far: 0, side: 0 }
    const { run } = stand(MID)
    run.blows!.barred = LINES[line](run)
    const near = cells(run, 1).filter((p) => [0, 1, 2, 3].some((k) => run.blows!.barred(p.x + Math.cos(k * 2 * SIDE) * 40, p.y + Math.sin(k * 2 * SIDE) * 40)))
    const way = new March(run)
    for (const at of [...HARD, ...cells(run, 13), ...near.filter((_, i) => i % 5 === 0)]) {
      if (run.blows!.barred(at.x, at.y)) continue
      Object.assign(run.hero, at)
      way.survey(null)
      for (let k = 0; k < 8; k++) {
        const rise = new Rise(run, seeded(k))
        face(run, k * SIDE)
        rise.open(IDS, LEAD)
        rise.step(DT)
        // 성소와 서쪽 끝 사이의 모퉁이에는 셋을 놓을 땅이 없다: 나올 때까지 기다린다
        if (!rise.spots.length && at.x < regionX0(REGION) + 56) continue
        const why = `${line} ${at.x},${at.y} ${k}`
        expect(rise.spots, why).toHaveLength(3)
        for (const [i, s] of rise.spots.entries()) {
          expect(way.steps(s.x, s.y), why).toBeGreaterThan(0)
          expect(way.steps(s.x, s.y), why).toBeLessThanOrEqual(8)
          expect(run.blows!.barred(s.x, s.y), why).toBe(false)
          for (const o of rise.spots.slice(i + 1)) expect(gap(s, o), why).toBeGreaterThan(28.8 - E)
        }
        count.all++
        if (rise.spots.every((s) => gap(s, run.hero) > RISE_RULE.far - E)) count.far++
        if (rise.spots.some((s) => turned(run, s, k * SIDE) < SIDE - E)) count.side++
      }
    }
    expect(count.all).toBeGreaterThan(500)
    // 뽑은 칸에는 선의 곁이 많다. 칸 전부에서는 제 거리가 95%, 걷던 쪽이 0.4% 다
    expect(count.far / count.all, line).toBeGreaterThan(0.8)
    expect(count.side / count.all, line).toBeLessThan(0.05)
  }
}, 60_000)

it('빈 땅에서는 3.2m 밖에 120도로 벌어져 솟고, 걷던 쪽의 좌우 45도가 빈다. 멈춰 서도 걷던 쪽을 기억한다', () => {
  for (let k = 0; k < 12; k++) {
    const field = open()
    const { run, rise } = field
    face(run, 0.3 + k / 2)
    wait(field, DT, DT)
    run.move = { x: 0.03, y: -0.03 }
    run.hero.moving = true
    rise.open(IDS, LEAD)
    const { events } = wait(field, DT, DT)
    expect(events).toEqual([{ type: 'shardRise', again: false, spots: rise.spots }])
    expect(names(rise.spots)).toEqual(names(IDS as unknown as RiseSpot[]))
    expect(rise.spots.map((s) => s.part).sort()).toEqual([0, 0, 1])
    for (const s of rise.spots) {
      expect(gap(s, run.hero)).toBeCloseTo(RISE_RULE.far)
      expect(turned(run, s, 0.3 + k / 2)).toBeGreaterThan(SIDE - E)
      for (const o of rise.spots) if (o !== s) expect(gap(s, o)).toBeCloseTo(RISE_RULE.far * Math.sqrt(3))
    }
  }
})

it('조각을 모르고 곧게 걷기만 해서는 거의 집히지 않는다', () => {
  let took = 0
  let all = 0
  const { run } = stand(MID)
  const { speed } = run.stats()
  for (const at of cells(run, 13))
    for (let k = 0; k < 8 && !run.blows!.barred(at.x, at.y); k++) {
      const h = Object.assign(run.hero, at)
      const rise = new Rise(run, seeded(k))
      face(run, k * SIDE)
      rise.open(IDS, LEAD)
      all++
      for (let i = 0; i < 480 && rise.phase !== 'sink'; i++) {
        if (rise.step(DT)) took++
        const [dx, dy] = [run.move.x * speed * DT, run.move.y * speed * DT]
        if (!run.blows!.barred(h.x + dx, h.y + dy)) run.slide(h, dx, dy)
      }
    }
  expect(all).toBeGreaterThan(500)
  expect(took / all).toBeLessThan(1 / 20)
}, 60_000)

it('안 집으면 6초 뒤 가라앉고, 8초 숨었다가 같은 셋이 다시 솟는다. 고른 유물이 걷던 쪽 앞에 선다', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const field = open(seed)
    const { run, rise } = field
    risen(field, seed)
    expect(rise.left).toBeNull()
    expect(wait(field, RISE_RULE.wait - FINE).events).toEqual([])
    expect(rise.phase).toBe('up')
    const ids = rise.spots.map((s) => s.id)
    // 곁에 서 있어도 가라앉고, 그때부터는 빛나지 않는다
    Object.assign(run.hero, { x: rise.spots[0]!.x - 5, y: rise.spots[0]!.y })
    expect(wait(field, FINE).events).toEqual([{ type: 'shardSink', left: ids }])
    expect(rise.spots.map((s) => [s.near, s.hold])).toEqual([[false, 0], [false, 0], [false, 0]])
    wait(field, DOWN - FINE)
    expect([rise.phase, rise.spots.length]).toEqual(['sink', 3])
    wait(field, FINE)
    expect([rise.phase, rise.spots.length, rise.left]).toEqual(['away', 0, RISE_RULE.back])
    expect(wait(field, RISE_RULE.back - FINE).events).toEqual([])
    expect(rise.left).toBeCloseTo(FINE)
    const { events } = wait(field, FINE)
    expect(events).toEqual([{ type: 'shardRise', again: true, spots: rise.spots }])
    expect(names(rise.spots)).toEqual(ids.sort())
    for (const s of rise.spots) {
      expect(gap(s, run.hero)).toBeCloseTo(RISE_RULE.far)
      if (s.id === LEAD) expect(turned(run, s, seed)).toBeLessThan(SIDE + E)
      else expect(turned(run, s, seed)).toBeGreaterThan(SIDE - E)
    }
  }
})

it('벽을 보고 걷던 때 다시 솟으면, 고른 유물은 그쪽에서 가장 가까운 각에 선다', () => {
  // 튼 땅의 위쪽 벽에 붙어 위를 볼 때, 그리고 숲의 한 자리에서 벽 쪽 셋을 볼 때. 닿는 자리가 있는 가장 가까운 각은 따로 셌다
  for (const [at, map, look, nearest] of [
    [{ x: MID.x, y: CELL + 6 }, ground(), -Math.PI / 2, 6],
    [{ x: 10408, y: 200 }, undefined, 5 * SIDE, 4],
    [{ x: 10408, y: 200 }, undefined, 6 * SIDE, 5],
    [{ x: 10408, y: 200 }, undefined, 7 * SIDE, 3],
  ] as const) {
    const field = stand(at, map)
    risen(field, look)
    again(field)
    const lead = field.rise.spots.find((s) => s.id === LEAD)!
    const angles = field.rise.spots.map((s) => turned(field.run, s, look))
    expect(turned(field.run, lead, look)).toBe(Math.min(...angles))
    expect(Math.min(...angles)).toBeLessThan((nearest * Math.PI) / 12 + E)
  }
})

it('1.5m 씩 떨어진 셋이 안 나오는 좁은 데서는 기다렸다가, 나오면 솟는다', () => {
  // 두 칸 네모의 구석에 선다
  const map = ground()
  const walk = map.walk.slice()
  const [c, r] = [Math.floor(MID.x / CELL), Math.floor(MID.y / CELL)]
  for (let y = r - 2; y <= r + 3; y++) for (let x = c - 2; x <= c + 3; x++) walk[y * map.cols + x] = x === c || x === c + 1 ? (y === r || y === r + 1 ? 1 : 0) : 0
  const field = stand({ x: c * CELL + 2, y: r * CELL + 2 }, { ...map, walk })
  field.rise.open(IDS, LEAD)
  expect(wait(field, 1).events).toEqual([])
  field.run.hero.x += 200
  expect(wait(field, FINE).events).toMatchObject([{ type: 'shardRise', again: false }])
})

it('솟을 때 서 있던 자리에서 6m 멀어지면 가라앉는다', () => {
  const field = open()
  const { run, rise } = field
  risen(field)
  run.hero.x += RISE_RULE.leave - 0.1
  expect(wait(field, 0.1).events).toEqual([])
  run.hero.x += 0.2
  expect(wait(field, FINE).events.map((e) => e.type)).toEqual(['shardSink'])
  expect(rise.phase).toBe('sink')
})

it('6m 는 다 솟은 때가 아니라 솟기 시작한 때 서 있던 자리에서 잰다', () => {
  const field = open()
  const { run, rise } = field
  face(run, 0)
  rise.open(IDS, LEAD)
  wait(field, FINE)
  // 솟는 동안 3m를 걸었다
  run.hero.x += 60
  wait(field, UP)
  expect(rise.phase).toBe('up')
  run.hero.x += RISE_RULE.leave - 60 - 0.1
  expect(wait(field, FINE).events).toEqual([])
  run.hero.x += 0.2
  expect(wait(field, FINE).events.map((e) => e.type)).toEqual(['shardSink'])
})

it('성소의 북동쪽 문 곁으로 나오며 솟은 셋도, 저마다 곧게 걸어가면 가라앉기 앞에 집힌다', () => {
  const door = { x: 9889, y: 417 }
  for (let k = 0; k < 8; k++)
    for (let i = 0; i < 3; i++) {
      const field = stand(door)
      const { run, rise } = field
      face(run, k * SIDE)
      rise.open(IDS, LEAD)
      wait(field, DT, DT)
      const why = `${k} ${i}`
      const goal = { ...rise.spots[i]! }
      const h = run.hero
      expect(gap(goal, h), why).toBeLessThan(100)
      const speed = run.stats().speed * DT
      let got: RiseSpot | null = null
      for (let n = 0; n < 480 && !got && rise.phase !== 'sink'; n++) {
        const d = gap(goal, h)
        if (d > 1) run.slide(h, ((goal.x - h.x) / d) * Math.min(d, speed), ((goal.y - h.y) / d) * Math.min(d, speed))
        got = rise.step(DT)
      }
      expect(got?.id, why).toBe(goal.id)
    }
})

it('주인공이 쓰러져 있는 동안에는 숨은 8초를 세지 않고 솟지도 않는다. 일어서면 남은 만큼 센다', () => {
  const field = open()
  const { run, rise } = field
  run.down = 1
  rise.open(IDS, LEAD)
  expect(wait(field, 3).events).toEqual([])
  run.down = 0
  expect(wait(field, FINE).events).toMatchObject([{ type: 'shardRise', again: false }])
  wait(field, UP + RISE_RULE.wait + DOWN + 3)
  expect(rise.left).toBeCloseTo(5)
  run.down = 1
  expect(wait(field, 20).events).toEqual([])
  expect(rise.left).toBeCloseTo(5)
  run.down = 0
  expect(wait(field, 5 - FINE).events).toEqual([])
  // 다 센 걸음에 쓰러져 있으면 그때도 기다린다
  run.down = 1
  expect(wait(field, 1).events).toEqual([])
  run.down = 0
  expect(wait(field, 2 * FINE).events).toMatchObject([{ type: 'shardRise', again: true }])
})

it('숨어 있던 셋을 다시 솟는 것으로 부르면, 기다리지 않고 고른 유물이 걷던 쪽 앞에 선다', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const field = open(seed)
    const { run, rise } = field
    face(run, seed)
    rise.open(IDS, LEAD, true)
    expect(wait(field, FINE).events).toEqual([{ type: 'shardRise', again: true, spots: rise.spots }])
    for (const s of rise.spots) {
      if (s.id === LEAD) expect(turned(run, s, seed)).toBeLessThan(SIDE + E)
      else expect(turned(run, s, seed)).toBeGreaterThan(SIDE - E)
    }
  }
})

it('0.73m 안에 내리 0.25초 있으면 집힌다. 벗어나면 처음부터 다시 센다. 남은 둘은 가라앉아 없어진다', () => {
  const field = open()
  const { run, rise } = field
  risen(field)
  const [one, ...others] = rise.spots
  const home = { x: run.hero.x, y: run.hero.y }
  const step = (d: number) => Object.assign(run.hero, { x: one!.x + d, y: one!.y })
  step(28.8 + 0.1)
  wait(field, FINE)
  expect(rise.spots.map((s) => s.near)).toEqual([false, false, false])
  step(28.8 - 0.1)
  expect(wait(field, 1).got).toBeNull()
  expect(rise.spots.map((s) => s.near)).toEqual([true, false, false])
  expect(one!.hold).toBe(0)
  step(RISE_RULE.take - 0.1)
  expect(wait(field, 0.24).got).toBeNull()
  expect(one!.hold).toBeCloseTo(0.96)
  Object.assign(run.hero, home)
  wait(field, FINE)
  expect([one!.hold, one!.near]).toEqual([0, false])
  step(0)
  expect(wait(field, 0.24).got).toBeNull()
  const { got, events } = wait(field, FINE)
  expect(got).toMatchObject({ id: one!.id, part: one!.part, x: one!.x, y: one!.y })
  // 부르는 쪽이 shardTake 를 낸 다음 남은 것으로 낸다
  expect(events).toEqual([])
  expect([rise.phase, rise.spots, rise.left]).toEqual(['sink', others, null])
  // 다시 솟지 않는다
  expect(wait(field, DOWN + RISE_RULE.back + 5).events).toEqual([])
  expect([rise.phase, rise.spots]).toEqual(['away', []])
})

it('솟는 데 0.63초가 걸리고, 그동안에는 집히지 않는다', () => {
  const field = open()
  const { run, rise } = field
  rise.open(IDS, LEAD)
  wait(field, FINE)
  Object.assign(run.hero, { x: rise.spots[0]!.x, y: rise.spots[0]!.y })
  wait(field, UP - FINE)
  expect([rise.phase, rise.spots[0]!.hold]).toEqual(['rise', 0])
  wait(field, FINE)
  expect([rise.phase, rise.t]).toEqual(['up', 0])
})

it('떨군 조각은 하나로 솟아 가라앉지 않고, 같은 만큼 머물면 집힌다', () => {
  const field = open()
  const { run, rise } = field
  const at = { x: MID.x + 60, y: MID.y + 7 }
  rise.drop({ id: 'aegis', part: 2 }, at)
  expect(run.events.splice(0)).toEqual([{ type: 'shardRise', again: false, spots: [{ id: 'aegis', part: 2, ...at, near: false, hold: 0 }] }])
  wait(field, FIST_GUESS.rise)
  expect(rise.phase).toBe('up')
  run.hero.x -= 200
  expect(wait(field, 30).events).toEqual([])
  expect(rise.phase).toBe('up')
  Object.assign(run.hero, at)
  expect(wait(field, 0.24).got).toBeNull()
  const { got, events } = wait(field, FINE)
  expect(got).toMatchObject({ id: 'aegis', part: 2 })
  // 남은 것이 없으니 가라앉는 것도 없다
  expect([events, rise.phase, rise.spots]).toEqual([[], 'away', []])
})

it('못 넘는 선 너머 · 벽 속 · 벽 곁에 떨구거나 주인공이 성소 안에 있어도, 걸어서 닿는 가까운 자리에 놓인다', () => {
  const { run } = stand(MID)
  const lair = run.map.lairs[REGION - 1]!
  const shrine = run.map.shrines[REGION]!
  const outside = run.map.route.filter(([x, y]) => x < lair.x && gap({ x, y }, lair) > 230).at(-1)!
  const hero = { x: outside[0], y: outside[1] }
  const wall = { x: hero.x, y: Array.from({ length: 40 }, (_, i) => hero.y - i * 4).find((y) => !isWalk(run.map, hero.x, y))! }
  const beyond = { x: lair.x - 150, y: lair.y }
  const beside = { x: hero.x, y: wall.y + 4.5 }
  const out = run.map.route.find(([x]) => x > shrine.x + 150)!
  for (const [name, at, from, far] of [
    ['선 너머', beyond, hero, 90],
    ['벽 속', { x: wall.x, y: wall.y - 6 }, hero, 30],
    ['벽 곁', beside, hero, 0],
    ['주인공이 성소 안', { x: out[0], y: out[1] }, shrine, 0],
    ['성소 안에 떨굼', shrine, { x: out[0], y: out[1] }, 0],
    ['성소 안에서 벽 쪽에 떨굼', { x: shrine.x + 20, y: Array.from({ length: 60 }, (_, i) => shrine.y - i * 4).find((y) => !isWalk(run.map, shrine.x + 20, y))! - 4 }, { x: out[0], y: out[1] }, 30],
  ] as const) {
    Object.assign(run.hero, { x: from.x, y: from.y })
    const rise = new Rise(run, seeded(1))
    rise.drop({ id: 'aegis', part: 2 }, at)
    const [s] = rise.spots
    expect(isWalk(run.map, s!.x, s!.y), name).toBe(true)
    expect(run.blows!.barred(s!.x, s!.y), name).toBe(false)
    expect(gap(s!, at), name).toBeLessThanOrEqual(far)
    // 걸어서 이어져 있다: 조각의 자리에 선 놈까지 셀 수 있다
    const way = new March(run)
    way.survey(s as never)
    expect(way.steps(s!.x, s!.y), name).toBeGreaterThan(0)
  }
})

it('성소 안에서 부르면 기다렸다가 나온 걸음에 솟는다. 다시 솟을 때도 그렇다', () => {
  const { run, rise } = stand(MID)
  const field = { run, rise }
  const shrine = run.map.shrines[REGION]!
  const out = run.map.route.find(([x]) => x > shrine.x + 150)!
  const leave = () => Object.assign(run.hero, { x: out[0], y: out[1] })
  const enter = () => Object.assign(run.hero, { x: shrine.x, y: shrine.y })
  enter()
  rise.open(IDS, LEAD)
  expect(wait(field, 3).events).toEqual([])
  // 성소의 가장자리 바로 안
  Object.assign(run.hero, { x: shrine.x + SAFE_R - 3, y: shrine.y })
  expect(run.safeAt(run.hero.x, run.hero.y)).toBe(true)
  expect(wait(field, 1).events).toEqual([])
  leave()
  expect(wait(field, FINE).events).toMatchObject([{ type: 'shardRise', again: false }])
  enter()
  wait(field, UP + RISE_RULE.wait + DOWN + RISE_RULE.back + 3)
  expect([rise.phase, rise.left]).toEqual(['away', 0])
  leave()
  expect(wait(field, FINE).events).toMatchObject([{ type: 'shardRise', again: true }])
})

it('성소의 서쪽 모퉁이로 나오면 땅이 모자라 기다리다가, 셋을 놓을 땅이 생긴 걸음에 솟는다. 다시 솟을 때도 그렇다', () => {
  const field = stand(MID)
  const { run, rise } = field
  const shrine = run.map.shrines[REGION]!
  const out = run.map.route.find(([x]) => x > shrine.x + 150)!
  const go = (x: number, y: number) => Object.assign(run.hero, { x, y })
  for (const again of [false, true]) {
    go(shrine.x, shrine.y)
    if (again) wait(field, UP + RISE_RULE.wait + DOWN + RISE_RULE.back + 1)
    else rise.open(IDS, LEAD)
    wait(field, FINE)
    go(9760, 536)
    expect(run.safeAt(9760, 536)).toBe(false)
    expect(wait(field, 1).events).toEqual([])
    expect([rise.phase, rise.left]).toEqual(['away', again ? 0 : null])
    go(out[0], out[1])
    expect(wait(field, FINE).events).toMatchObject([{ type: 'shardRise', again }])
  }
})

/** 둘레에 몬스터 마흔을 뿌리고 솟게 한다. 몬스터는 그동안에도 다가든다 */
function crowded(field: Field, dt: number, seed: number) {
  const { run, rise } = field
  const dice = seeded(seed)
  const home = { x: run.hero.x, y: run.hero.y }
  for (let i = 0; i < 40; i++) {
    const [a, d] = [dice() * 2 * Math.PI, 5 + dice() * 105]
    const at = { x: home.x + Math.cos(a) * d, y: home.y + Math.sin(a) * d }
    if (!run.blocked(at.x, at.y)) run.addFoe((['runner', 'grunt', 'brute', 'shooter'] as const)[i % 4]!, at.x, at.y, REGION, 0, 0).aggro = true
  }
  rise.open(IDS, LEAD)
  rise.step(dt)
  let stuck = 0
  while (rise.phase === 'rise') {
    run.step(dt)
    Object.assign(run.hero, home, { hp: run.hero.max })
    rise.step(dt)
    stuck += run.foes.filter((f) => run.blocked(f.x, f.y)).length
  }
  const inside = run.foes.filter((f) => f.hp > 0 && (gap(f, home) < RISE_RULE.clear.hero - E || rise.spots.some((s) => gap(f, s) < RISE_RULE.clear.shard - E)))
  return { stuck, inside: inside.length, all: run.foes.length }
}

it('다 솟은 때에는 주인공 5.2m, 조각 2.3m 안에 남은 몬스터가 없다. 벽 곁에서도 벽 속으로 밀리지 않는다', () => {
  for (const dt of [1 / 30, DT, 1 / 120])
    for (let seed = 1; seed <= 3; seed++) {
      const { stuck, inside, all } = crowded(open(seed), dt, seed)
      expect(all).toBeGreaterThan(30)
      expect([stuck, inside]).toEqual([0, 0])
    }
  const { run } = stand(MID)
  for (const at of cells(run, 90)) if (!run.blows!.barred(at.x, at.y)) expect(crowded(stand(at), DT, 5).stuck, `${at.x},${at.y}`).toBe(0)
}, 30_000)

it('떨군 하나가 솟는 0.45초에도 둘레의 몬스터를 밀어낸다', () => {
  const field = open()
  const { run, rise } = field
  const at = { x: MID.x + 60, y: MID.y }
  const foes = [[20, 5], [70, 10], [100, 0], [-60, -30]].map(([x, y]) => run.addFoe('grunt', MID.x + x!, MID.y + y!, REGION, 0, 0))
  rise.drop({ id: 'aegis', part: 2 }, at)
  wait(field, FIST_GUESS.rise, DT)
  expect(rise.phase).toBe('up')
  for (const f of foes) {
    expect(gap(f, run.hero)).toBeGreaterThan(RISE_RULE.clear.hero - E)
    expect(gap(f, at)).toBeGreaterThan(RISE_RULE.clear.shard - E)
  }
})

it('밀린 놈이 벼르던 것과 내달리던 것은 끊긴다: 주인공이 선 땅에 떨어지지 않는다', () => {
  /** 밀지 않으면 셋 다 주인공을 친다 */
  const play = (rises: boolean) => {
    const field = open()
    const { run, rise } = field
    const [hop, windy, dashy] = [run.addFoe('grunt', MID.x + 16, MID.y, REGION, 0, 0), run.addFoe('runner', MID.x, MID.y + 40, REGION, 0, 0), run.addFoe('runner', MID.x, MID.y - 40, REGION, 0, 0)]
    for (const f of [hop, windy, dashy]) f.aggro = true
    Object.assign(run, { slash: () => {}, fists: () => {} })
    // 작은 몬스터가 땅에 자리를 박고 벼를 때까지
    for (let i = 0; i < 240 && !run.blows!.aimed(hop); i++) run.step(DT)
    expect(run.blows!.aimed(hop)).toBe(true)
    Object.assign(windy, { x: MID.x, y: MID.y + 40, wind: 0.2, vx: 0, vy: -1, dashT: 0 })
    Object.assign(dashy, { x: MID.x, y: MID.y - 40, wind: 0, vx: 0, vy: 1, dashT: 0.45 })
    run.events.length = 0
    let hurt = 0
    const step = () => {
      run.step(DT)
      if (rises) rise.step(DT)
      hurt += run.events.splice(0).filter((e) => e.type === 'hurt').length
      Object.assign(run.hero, MID, { hp: run.hero.max, hurt: 0 })
    }
    if (rises) {
      rise.open(IDS, LEAD)
      rise.step(DT)
      step()
      expect([run.blows!.aimed(hop), hop.blow, run.teles.length]).toEqual([false, undefined, 0])
      expect([windy.wind, windy.dashT, dashy.wind, dashy.dashT]).toEqual([0, 0, 0, 0])
    }
    for (let i = 0; i < UP / DT; i++) step()
    return hurt
  }
  expect(play(false)).toBeGreaterThan(0)
  expect(play(true)).toBe(0)
})

it('끊긴 한 걸음에 한꺼번에 밀려도 얇은 벽을 넘지 않는다', () => {
  const map = ground()
  const walk = map.walk.slice()
  const c = Math.floor(MID.x / CELL) + 3
  for (let y = 0; y < map.rows; y++) walk[y * map.cols + c] = 0
  const { run, rise } = stand(MID, { ...map, walk })
  const f = run.addFoe('grunt', c * CELL - 4, MID.y, REGION, 0, 0)
  rise.open(IDS, LEAD)
  rise.step(DT)
  rise.step(UP)
  expect(rise.phase).toBe('up')
  expect(f.x).toBeLessThan(c * CELL)
})

it('규칙의 난수를 부르지 않는다. 같은 씨앗이면 같은 자리에 솟고, 씨앗이 다르면 유물의 자리가 섞인다', () => {
  let calls = 0
  const play = (seed: number) => {
    const { run } = open()
    Object.assign(run, { rand: () => (calls++, 0.5) })
    const field = { run, rise: new Rise(run, seeded(seed)) }
    risen(field)
    const first = field.rise.spots.map((s) => ({ ...s }))
    again(field)
    return JSON.stringify([first, field.rise.spots])
  }
  expect(play(7)).toBe(play(7))
  expect(new Set(Array.from({ length: 20 }, (_, i) => play(i * 977 + 3))).size).toBeGreaterThan(6)
  expect(calls).toBe(0)
})

it('거두면 솟던 것도 기다리던 것도 없어진다', () => {
  const field = open()
  risen(field)
  field.rise.clear()
  expect([field.rise.phase, field.rise.spots, field.rise.left]).toEqual(['away', [], null])
  expect(wait(field, 20).events).toEqual([])
})
