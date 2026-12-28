import { expect, it } from 'vitest'
import STAGE from '../src/look3d/intro/stage.ts?raw'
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

// 셈은 look3d-last 가 본다. 여기는 그 값이 어디로 가고 어디로 안 가는지다 (#404)
it('책이 신이 된 때에만, 선 지 얼마나 됐는지로 다가가고, 움직임 줄이기를 넘긴다', () => {
  expect(one('if (crowned) usual')).toBe('if (crowned) usual = { ...usual, wide: drawn(FIST_GUESS.calm - rite, plain, CALM) }')
  // 이긴 순간의 장면(goodbye)이 정한 넓이 위에서, 그리는 넓이가 나오기 앞에
  const at = ['usual = goodbye.at(', 'const plain = usual.wide\n', 'if (crowned) usual', 'half = zoom(painter'].map((l) => NIGHT.indexOf(l))
  expect(at).toEqual([...at].sort((a, b) => a - b))
  expect(at[0], '넷이 다 있다').toBeGreaterThan(0)
})
it('그림자는 다가가는 동안에도 평소의 넓이를 덮는다. 인트로가 없는 판과 있는 판이 같다', () => {
  expect(one('const whole =')).toBe('const whole = { x: plain, z: plain / aspect / TILT_SIN }')
  expect(one('if (!stage) half =')).toBe('if (!stage) half = zoom(painter, usual.wide, aspect, reachOf(whole))')
  expect(one(';[cx, cz, half] =')).toBe(';[cx, cz, half] = [sight.x, sight.z, stage.lens(sight, reachOf(whole))]')
  expect(STAGE).toContain('const half = this.free ? zoom(painter, eye.wide, this.aspect, least) : ')
})
it('화면 끝의 표지와 성소와 모닥불의 땅 빛은 다가가지 않은 넓이로 본다', () => {
  expect(one('const open =')).toBe('const open = usual.wide === plain ? half : whole')
  expect(one('hud.draw(')).toBe('hud.draw(run, (px, py) => land.at(px, py), cx, cz, open)')
  expect(one('if (!run.prelude && (cut ||')).toBe('if (!run.prelude && (cut || !near(home.x, home.z, open))) {')
  expect(lines.find((l) => l.includes('campfire((glow'))).toBe('if (stump?.mesh.visible && near(home.x, home.z, open)) campfire((glow += dt))')
  expect(one('const near =')).toContain('by = half) => Math.abs(px - cx) < by.x + 1 && Math.abs(pz - cz) < by.z + 2.5')
})
it('다가가는 동안에는 타격 멎음이 카메라를 세우지 않고, 멎음은 그사이에 흘러 없어진다', () => {
  const code = lines.filter((l) => !l.startsWith('//')).join('\n')
  expect(code).toContain('if (feel.hold > 0) {\nfeel.hold -= dt\nif (!(crowned && rite > 0)) dt = 0\n}')
})
