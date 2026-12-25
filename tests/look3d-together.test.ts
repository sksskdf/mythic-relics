import { describe, expect, it, onTestFinished, vi } from 'vitest'
import type { Run, RunEvent } from '../src/game/run'
import type { BookMenu } from '../src/look3d/book-menu'
import type { Land } from '../src/look3d/land'
import { Governor } from '../src/look3d/quality'
import { Relics } from '../src/look3d/relics'

const files = import.meta.glob<string>('../src/look3d/*.ts', { query: '?raw', import: 'default', eager: true })
const source = (name: string) => files[`../src/look3d/${name}.ts`]!

// 글은 저절로 합쳐지지만 그대로 두면 어긋나는 데와, 두 갈래가 같은 자리를 고쳐 손으로 고른 데가 있다. 되돌리면 여기서 떨어진다
describe('갈래를 합치며 맞춘 줄', () => {
  // 내달리는 적은 떼에 파묻히지 않게 카메라 쪽으로 당겨 그리고(#305), 윤곽선은 적마다의 번호로 누가 앞인지 가린다(#303). 번호가 땅의 자리만 보면 뛰어오른 적과 그 몸에 덮인 떼 사이에 선이 서지 않는다
  it('카메라 쪽으로 당겨 그린 적은 윤곽선의 앞뒤 차례도 그만큼 앞선다', () => {
    const rule = /vWho = ([^;]+);/.exec(source('draw'))![1]!
    const js = rule.replaceAll('instanceMatrix[3].z', 'z').replaceAll('instanceMatrix[0][3]', 'ahead').replaceAll('tint.w', 'own').replaceAll('act.w', '0.')
    const who = new Function('z', 'ahead', 'own', 'uMid', 'floor', 'smoothstep', `return ${js}`) as (...x: unknown[]) => number
    const at = (z: number, ahead: number, own: number) => who(z, ahead, own, 0, Math.floor, () => 0)
    for (const z of [-6, 0, 6])
      for (const own of [0, 0.5, 1]) {
        // 1미터 당겨 그리면 반 미터 앞에 선 떼까지 덮는다
        expect(at(z, 1, own), `${z} ${own}`).toBeGreaterThan(at(z + 0.5, 0, own))
        expect(at(z, 0, own), `${z} ${own}`).toBeLessThan(at(z + 0.5, 0, own))
      }
  })

  // 맞음은 날이 적에게 닿아 보일 때까지 미뤄 보인다(#296). 규칙의 사건을 그대로 받으면 이둔의 별과 벼락의 자국(#297)이 칼보다 먼저 뜬다
  it('유물과 신의 빛은 날이 닿아 보일 때의 사건을 받는다', () => {
    const given = [...source('night').matchAll(/\b(gods|relics)\.update\(run, ([\w.]+), /g)].map(([, who, what]) => [who, what])
    expect(given).toEqual([['gods', 'feel.shown'], ['relics', 'feel.shown']])
  })

  // 유물을 줍고 고르는 동안, 책에 새겨지는 동안에는 세상이 멈춰 한 장이 가볍다. 화질 조절기(#285)가 그것까지 재면 넉넉한 줄 알고 크기를 올려 두어, 돌아온 싸움을 버거운 크기로 7초 넘게 한다
  it('세상이 멈춘 동안에는 화질을 재지 않는다: 고르고 돌아온 싸움이 버거운 크기로 이어지지 않는다', () => {
    const lines = source('night').split('\n').filter((l) => l.includes('governor.feed('))
    expect(lines).toHaveLength(1)
    const tick = new Function('night', 'governor', 'painter', 'gap', 'waiting', 'busy', 'gold', lines[0]!)
    const beat = 1000 / 60
    let [worst, apart] = [0, 0]
    // 1배로는 버겁고, 한 칸이나 두 칸 줄이면 넉넉한 기기 (싸움의 한 장에 드는 ms)
    for (const cost of [(s: number) => 9 + 10 * s * s, (s: number) => 6 + 18 * s * s])
      for (let fight = 6; fight <= 60; fight += 6)
        for (let stop = 1; stop <= 40; stop += 3) {
          const governor = new Governor()
          const painter = { scale: 1, rescale: (s: number) => void (painter.scale = s) }
          let debt = 0
          /** secs 초를 그리고, 그 가운데 버거운 크기로 그린 시간을 돌려준다 (초) */
          const play = (secs: number, still: boolean) => {
            let hard = 0
            for (let t = 0; t < secs; ) {
              const load = cost(painter.scale) * (still ? 0.55 : 1)
              debt = Math.max(0, debt + load - beat)
              const missed = Math.floor(debt / beat)
              debt -= missed * beat
              t += (beat * (1 + missed)) / 1000
              if (load > 18.5) hard += (beat * (1 + missed)) / 1000
              tick({ still }, governor, painter, beat * (1 + missed), false, false, 'yes')
              // 멈춘 동안 조절기만 크기를 바꾸고 그림은 그대로 두면, 그 뒤로는 그리지 않는 크기를 잰다
              if (painter.scale !== governor.scale) apart++
            }
            return hard
          }
          play(fight, false)
          play(stop, true)
          worst = Math.max(worst, play(12, false))
        }
    expect(apart).toBe(0)
    // 가끔 올려 보는 것은 남는다: 줄이 없으면 7초를 넘는다
    expect(worst).toBeLessThan(1.5)
  })

  // 힘의 빛을 powers.ts 로 옮기며 여러 줄을 지운 바로 그 자리에(#297) 책에 앉히는 줄이 있다(#302). 함께 지워지면 새겨지는 순간에 칸이 아직 없어 번쩍이지 않는다
  it('책에 새로 새겨지는 유물은 그 순간에 번쩍인다', () => {
    let lit = 0
    // 문양의 칸은 문서에 놓인다: 무엇을 시켜도 받아 주는 빈 문서를 준다
    const blank: unknown = new Proxy(() => {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'animate' ? () => lit++ : blank), set: () => true, apply: () => blank })
    vi.stubGlobal('document', { createElement: () => blank })
    vi.stubGlobal('devicePixelRatio', 1)
    onTestFinished(() => void vi.unstubAllGlobals())
    const relics = new Relics({} as Land, blank as HTMLElement, { put() {} } as unknown as BookMenu)
    const run = { classes: [], slotted: () => ['mjolnir'], relics: { mjolnir: 1 } } as unknown as Run
    relics.update(run, [{ type: 'relic', id: 'mjolnir', level: 1 } as RunEvent], 1 / 60)
    expect(lit).toBe(1)
  })
})
