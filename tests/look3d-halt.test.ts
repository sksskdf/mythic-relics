import { expect, it } from 'vitest'
import NIGHT from '../src/look3d/night.ts?raw'

/** 책이 신이 되면 세상이 선다 (#396). 서는 것과 흐르는 것을 가르는 줄들이다: night.ts 는 시험에서 불러올 수 없어 글자로 본다 */
const lines = NIGHT.split('\n').map((l) => l.trim())
const one = (start: string) => {
  const found = lines.filter((l) => l.startsWith(start))
  expect(found, start).toHaveLength(1)
  return found[0]!
}
it('서 있는 동안 규칙은 한 걸음도 안 돌고, 몬스터와 현자의 몸은 0을 받는다', () => {
  expect(one('const events =')).toBe('const events = waiting || rite > 0 ? [] : night.step(h, auto ? night.botMove() : moveInput())')
  expect(one('troupe.update(')).toContain('rite > 0 || night.still ? 0 : h * run.slow')
  expect(one('sage.update(')).toContain('rite > 0 || night.still ? 0 : h, h)')
})
it('그동안에도 주인공과 등의 책, 맞은 티, 신의 빛, 땅의 어둠은 걸음의 시간을 그대로 받는다', () => {
  expect(one('if (!stage?.filming) hero?.update(')).toBe('if (!stage?.filming) hero?.update(readHero(run, events, land), h)')
  expect(one('feel.update(')).toBe('feel.update(run, all, h)')
  expect(one('gods.update(')).toBe('gods.update(run, feel.shown, h)')
  expect(one('fists?.update(')).toBe('fists?.update(run, feel.shown, h)')
  expect(one('grow.show(')).toBe('grow.show(feel.shown, h)')
})
it('그 걸음의 모든 사건을 보고 세운다: 책이 신이 됐다는 말은 꽂혔다는 말 뒤에 온다', () => {
  expect(NIGHT).toContain('for (const e of events) {\n          const stop = crowd ? 0 : riteOf(e, RITE)')
})
