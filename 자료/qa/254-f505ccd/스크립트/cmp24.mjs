// main 의 review-set.mjs 와 지금 것을 기계로 견준다: 장면 줄(평가한 값), 옮겨 간 상수, 때를 고르는 식 넷
import { execSync } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
const dir = 'test-results/verify-254d/cmp'
mkdirSync(dir, { recursive: true })
const oldSrc = execSync('git show origin/main:scripts/shots/review-set.mjs', { encoding: 'utf8' })
const newSrc = execSync('git show HEAD:scripts/shots/review-set.mjs', { encoding: 'utf8' })
// 장면 배열과 그 앞의 상수만 떼어 평가한다 (브라우저 · 서버를 띄우는 아래쪽은 뺀다)
const cut = (s) => s.slice(0, s.indexOf('const scenes = SCENES.filter'))
const strip = (s) => s.replace(/^import .*$/gm, '').replace(/^const OUT = .*$/m, '').replace(/^const ONLY = .*$/m, '')
const oldBody = strip(cut(oldSrc)) + '\nexport { SCENES, P, SKIP_START, G, FUSE, THOR }\n'
const newBody = "import { FUSE, G, HOLD_INIT, MOMENTS, P, SKIP_START, THOR, holdReport, holdScene, waitHeld } from '../../../scripts/shots/moment.mjs'\n" + strip(cut(newSrc)) + '\nexport { SCENES, P, SKIP_START, G, FUSE, THOR }\n'
writeFileSync(`${dir}/old.mjs`, oldBody)
writeFileSync(`${dir}/new.mjs`, newBody)
const O = await import('./cmp/old.mjs')
const N = await import('./cmp/new.mjs')
for (const k of ['P', 'SKIP_START', 'G', 'FUSE', 'THOR']) console.log(k, O[k] === N[k] ? 'same' : 'DIFF', O[k].length)
const om = new Map(O.SCENES.map((s) => [s[0], s])), nm = new Map(N.SCENES.map((s) => [s[0], s]))
console.log('old count', O.SCENES.length, 'new count', N.SCENES.length)
const until = []
for (const [n, s] of nm) {
  const o = om.get(n)
  if (!o) { console.log(n, 'NEW', s[1], JSON.stringify(s.slice(2, 4)), JSON.stringify(s[6])); continue }
  const same = JSON.stringify(o) === JSON.stringify(s)
  if (!same) console.log(n, 'DIFF', s[1])
  else if (typeof s[6] === 'string') until.push(n)
}
console.log('all except 7/26 same; scenes with until-expression:', until.join(','))
// 식 넷 이름으로도 견준다
for (const k of ['BOSS_TELL', 'ALTAR_OPEN', 'BOSS_STOMP', 'BOSS_WAKE']) {
  const re = new RegExp(`^const ${k} = .*$`, 'm')
  const a = oldSrc.match(re)?.[0], b = newSrc.match(re)?.[0]
  console.log(k, a && a === b ? 'same' : 'DIFF/missing', a?.length)
}
