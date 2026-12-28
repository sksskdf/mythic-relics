import { expect, it } from 'vitest'
import { FistLight } from '../src/look3d/fist-light'
import { HERO_NEAR } from '../src/look3d/draw'
import { METER } from '../src/look3d/land'
import { DEEP, RISE, SHAPE, SKY, type Mark, type Marks } from '../src/look3d/marks'

/** 있는 시험은 모두 주인공을 (0, 0)에 세운다. 다른 데 선 주인공에게도 온 화면이 그만큼 옮겨 온 그대로인가 */
const land = { at: (x: number, y: number) => ({ x: x * METER, z: y * METER }), height: () => 0 }
type Drawn = Mark & { on: string }
const play = (god: string, [ox, oy]: readonly [number, number], t: number, away = 0) => {
  const list: Drawn[] = []
  const s = (on: string) => ({ add: (m: Mark) => void list.push({ on, ...m }), send() {}, mesh: {} }) as unknown as Marks
  const [g, a] = [s('g'), s('a')]
  const l = new FistLight({ add() {} }, land, { ground: g, air: a, half: g, body: a, skin: a, dial: g, tell: a })
  const run = { hero: { x: ox, y: oy }, foes: [], fist: null }
  const hits = Array.from({ length: 40 }, (_, i) => ({ id: i, x: ox + Math.cos(i * 0.61) * (24 + i * 2.5), y: oy + Math.sin(i * 0.61) * (24 + i * 2.5), dead: false }))
  l.update(run, [{ type: 'swing', a: -1.2 } as never, { type: 'fistGod', punch: 1, god, x: ox, y: oy, r: 0, whole: true, hits } as never], 1 / 60)
  for (let i = 0; i < Math.round(t * 60); i++) l.update(run, [], 1 / 60)
  const at = land.at(ox, oy)
  l.draw(run, { x: at.x + away, y: 0, z: at.z, yaw: 0 })
  return list.map((m) => ({ ...m, x: m.x - at.x, z: m.z - at.z }))
}
const FAR = [5000, -700] as const
it('아테나와 헤르메스: 주인공이 어디에 서 있든 온 화면의 표시가 그대로 옮겨 온다', () => {
  for (const god of ['athena', 'hermes'])
    for (const t of [0.05, 0.1, 0.2, 0.3]) {
      const [here, there] = [play(god, [0, 0], t), play(god, FAR, t)]
      expect(there.length).toBe(here.length)
      here.forEach((m, i) => {
        const o = there[i]!
        for (const k of ['x', 'y', 'z', 'w', 'h', 'near', 'alpha', 'turn'] as const) expect(Math.abs((o[k] ?? 0) - (m[k] ?? 0)), `${god} ${t} ${i} ${k}`).toBeLessThan(1e-6)
      })
    }
})
it('토르: 멀리 서 있어도 바로 아래에 선 놈의 벼락은 비스듬히 오고, 나머지는 곧게 온다', () => {
  for (const at of [[0, 0], FAR] as const) {
    let below = 0
    for (const m of play('thor', at, 0.22).filter((m) => m.shape[0] === SHAPE.bolt && m.w > 5)) {
      // 줄기의 두 끝: 화면에서 잰 각으로 판의 길이만큼
      const lean = Math.abs(Math.cos(m.turn!) * m.w * 2)
      const foot = m.x - Math.cos(m.turn!) * m.w * (Math.sin(m.turn!) > 0 ? 1 : -1)
      const z = m.z + (SKY * DEEP) / 2
      const under = Math.abs(foot) < 1.3 && z > 0.3
      if (under) below++
      under ? expect(lean).toBeGreaterThan(9) : expect(lean).toBeLessThan(4.6)
    }
    expect(below).toBeGreaterThan(0)
  }
})
it('헤르메스: 그려진 몸이 규칙의 자리에서 비켜 있으면 그 몸의 뒤로 간다', () => {
  let many = 0
  for (const t of [0.02, 0.05, 0.08])
    for (const m of play('hermes', FAR, t, 0.5).filter((m) => m.shape[0] === SHAPE.sickle))
      if (Math.abs(m.x - 0.5) < 0.9 && m.z * DEEP - m.y * RISE < 0.9) (many++, expect(m.z * RISE + m.y * DEEP + m.near!).toBeLessThan(HERO_NEAR - 0.65))
  expect(many).toBeGreaterThan(5)
})
