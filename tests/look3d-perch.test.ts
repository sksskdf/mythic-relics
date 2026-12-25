import { describe, expect, it } from 'vitest'

import { Perch, type Box, type Room } from '../src/look3d/perch'

/** 갈 곳의 표지가 놓이는 자리. 네모들은 빌드한 페이지에서 책 메뉴가 떠 있을 때 잰 것이다 */

const box = (left: number, top: number, right: number, bottom: number): Box => ({ left, top, right, bottom, width: right - left })
/** 안전 자리: 위 · 오른쪽 · 아래 · 왼쪽 */
type Safe = [number, number, number, number]
/** 책과 체력은 화면의 아래 끝에서, 위 가운데의 판은 화면의 가운데에서 잰다. 판은 걸음의 그림이거나, 남은 수이거나, 비어 있다 */
const KINDS = ['걸음', '수', '없음'] as const
/** 책의 위와 아래가 화면의 아래 끝에서 떨어진 거리: 책 메뉴가 떠 있을 때와, 책만 있을 때 */
const BOOKS = { '책 메뉴': [247.1, 147.4], 책: [173.1, 73.4] } as const
type Book = keyof typeof BOOKS
function room(w: number, h: number, [top, right, bottom, left]: Safe = [0, 0, 0, 0], kind: (typeof KINDS)[number] = '걸음', held: Book = '책 메뉴') {
  const low = h <= 540
  const [wide, deep] = { 걸음: low ? [163, 53] : [207, 68], 수: low ? [172.8, 52] : [176.8, 56], 없음: [1, 1] }[kind] as [number, number]
  const high = top + (low ? 8 : 12)
  const lid = box(w / 2 - wide / 2, high, w / 2 + wide / 2, high + deep)
  const [up, down] = BOOKS[held]
  const book = box(18 + left, h - bottom - up, 182 + left, h - bottom - down)
  const life = box(16 + left, h - bottom - 59.4, 16 + left + (w <= 560 ? w * 0.56 : 300), h - bottom - 16)
  const sound = box(w - right - 56, top + 12, w - right - 12, top + 56)
  const at: Room = { w: w / 2, t: h / 2, box: book, safe: box(left, top, w - right, h - bottom), lid }
  return { w, h, life, sound, at }
}
const SIZES: Record<string, [number, number, Safe]> = {
  '740×304': [740, 304, [0, 0, 0, 0]],
  '740×360': [740, 360, [0, 0, 0, 0]],
  '812×325 (좌우 44)': [812, 325, [0, 44, 0, 44]],
  '844×390': [844, 390, [0, 0, 0, 0]],
  '844×390 (좌우 59, 아래 21)': [844, 390, [0, 59, 21, 59]],
  '844×390 (오른쪽 59)': [844, 390, [0, 59, 0, 0]],
  '390×844': [390, 844, [0, 0, 0, 0]],
  '390×844 (위 59, 아래 34)': [390, 844, [59, 0, 34, 0]],
}
const NAMES = Object.keys(SIZES).flatMap((name) => (Object.keys(BOOKS) as Book[]).map((held) => [name, held] as const))
const RAD = Math.PI / 180
const go = (perch: Perch, { at }: { at: Room }, deg: number) => perch.put(Math.cos(deg * RAD) * 4000, Math.sin(deg * RAD) * 4000, at)

describe('갈 곳의 표지', () => {
  it.each(NAMES)('%s, %s: 갈 곳이 양쪽으로 0.5도나 3도씩 흔들리는 동안 오가지 않는다', (name, held) => {
    const bad: string[] = []
    for (const kind of KINDS)
      for (const swing of [0.5, 3])
        for (let deg = 0; deg < 360; deg += 0.5) {
          const r = room(...SIZES[name]!, kind, held)
          const perch = new Perch()
          let was = go(perch, r, deg)
          let jumps = 0
          for (let i = 1; i <= 60; i++) {
            const now = go(perch, r, deg + swing * Math.sin((i * Math.PI) / 4))
            if (Math.hypot(now.x - was.x, now.y - was.y) > 40) jumps++
            was = now
          }
          if (jumps > 1) bad.push(`${kind} ${deg}도에서 ${swing}도씩: ${jumps}번`)
        }
    expect(bad).toEqual([])
  })

  it('크게 돌면 3도 뒤에서 따라가고, 부리는 늘 바로 가리킨다. 꺼졌다 켜지면 바로 그쪽에 뜬다', () => {
    const r = room(1280, 720)
    const perch = new Perch()
    for (let deg = 0; deg < 90; deg++) {
      const { x, y, turn } = go(perch, r, deg)
      expect(turn).toBeCloseTo(deg * RAD, 9)
      const lag = go(new Perch(), r, Math.max(0, deg - 3))
      expect(Math.hypot(x - lag.x, y - lag.y), `${deg}도`).toBeLessThan(0.01)
    }
    perch.rest()
    expect(go(perch, r, 200)).toEqual(go(new Perch(), r, 200))
  })

  it('똑바로 위나 아래로 걷는 동안 5도쯤 휘청여도 비켜 선 쪽에 머문다', () => {
    for (const [name, mid] of [['740×304', 90], ['740×304', 270], ['812×325 (좌우 44)', 270]] as const)
      for (const from of [-5, 5]) {
        const r = room(...SIZES[name]!)
        const perch = new Perch()
        const xs = Array.from({ length: 200 }, (_, i) => go(perch, r, mid + from * Math.cos(i / 10)).x - r.w / 2)
        expect(xs.every((x) => Math.abs(x) > 55 && Math.sign(x) === Math.sign(xs[0]!)), `${name} ${mid}도`).toBe(true)
      }
  })

  it('판 아래에 자리가 있으면 옆으로 비키지 않고 가운데에 선다', () => {
    const r = room(740, 360)
    const { x, y } = go(new Perch(), r, 270)
    expect(Math.abs(x - 370)).toBeLessThan(1)
    expect(y - 50).toBeGreaterThan(r.at.lid.bottom)
  })

  it.each(NAMES)('%s, %s: 위 판 · 책 · 체력 · 소리 단추 · 주인공에 얹히지 않고, 화면 밖이나 노치로 나가지 않는다', (name, held) => {
    const [w, h, safe] = SIZES[name]!
    const bad: string[] = []
    for (const kind of KINDS)
      // 방금 뜬 것과, 양쪽으로 돌아와 뒤처진 것
      for (const back of [0, 4, -4])
        for (let deg = 0; deg < 360; deg++) {
          const r = room(w, h, safe, kind, held)
          const perch = new Perch()
          if (back) go(perch, r, deg - back)
          const { x, y, turn } = go(perch, r, deg)
          // 원판의 둘레와, 가장 멀리 나온 부리 (hud.css 의 .mark)
          const rim = Array.from({ length: 48 }, (_, k): [number, number] => [x + 24 * Math.cos((k * Math.PI) / 24), y + 24 * Math.sin((k * Math.PI) / 24)])
          for (let k = 0; k <= 12; k++)
            for (const s of [-1, 1]) {
              const [px, py] = [15 + (35 * k) / 12, s * 15.5 * (1 - k / 12)]
              rim.push([x + px * Math.cos(turn) - py * Math.sin(turn), y + px * Math.sin(turn) + py * Math.cos(turn)])
            }
          const at = `${kind} ${deg}도(${back})`
          for (const [what, b] of Object.entries({ '위 판': r.at.lid, 책: r.at.box, 체력: r.life, '소리 단추': r.sound })) {
            const deep = Math.max(...rim.map(([px, py]) => Math.min(px - b.left, b.right - px, py - b.top, b.bottom - py)))
            if (deep > 0) bad.push(`${at} ${what} ${deep.toFixed(1)}`)
          }
          const s = r.at.safe
          if (rim.some(([px, py]) => px < s.left || py < s.top || px > s.right || py > s.bottom)) bad.push(`${at} 화면 밖이나 노치`)
          if (Math.hypot(x - w / 2, y - h / 2) < 55) bad.push(`${at} 주인공`)
        }
    expect(bad).toEqual([])
  })
})
