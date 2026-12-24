import { describe, expect, it, onTestFinished, vi } from 'vitest'
import type { Run, RunEvent } from '../src/game/run'
import type { BookMenu } from '../src/look3d/book-menu'
import type { Land } from '../src/look3d/land'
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
