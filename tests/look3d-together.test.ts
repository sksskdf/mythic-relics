import { describe, expect, it } from 'vitest'

const files = import.meta.glob<string>('../src/look3d/*.ts', { query: '?raw', import: 'default', eager: true })
const source = (name: string) => files[`../src/look3d/${name}.ts`]!

// 글은 저절로 합쳐지지만 그대로 두면 어긋나는 데가 있다. 맞춘 줄을 되돌리면 여기서 떨어진다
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
})
