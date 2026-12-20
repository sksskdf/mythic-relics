// 5b037d1 의 moment.mjs (old/, git show 로 꺼낸 사본) 와 이 커밋의 것을 함께 불러 글자열을 견준다.
import { writeFileSync } from 'node:fs'
const O = await import('./old/moment.mjs')
const N = await import('../../scripts/shots/moment.mjs')
const eq = (a, b) => (a === b ? 'same' : 'DIFF')
const out = []
const say = (...a) => { const s = a.join(' '); out.push(s); console.log(s) }
say("holdJs('strike',15)", eq(O.holdJs('strike', 15), N.holdJs('strike', 15)), N.holdJs('strike', 15).length)
say("holdJs('relic',48)", eq(O.holdJs('relic', 48), N.holdJs('relic', 48)), N.holdJs('relic', 48).length)
say("holdScene('strike')", eq(JSON.stringify(O.holdScene('strike')), JSON.stringify(N.holdScene('strike'))))
say("holdScene('relic')", eq(JSON.stringify(O.holdScene('relic')), JSON.stringify(N.holdScene('relic'))))
say('NOTICE', eq(O.NOTICE, N.NOTICE), JSON.stringify(N.NOTICE))
for (const m of ['strike', 'relic']) {
  const a = O.MOMENTS[m], b = N.MOMENTS[m]
  for (const k of ['path', 'size', 'js', 'frame', 'timeout', 'wait', 'noNotice']) say(`MOMENTS.${m}.${k}`, eq(a[k], b[k]), JSON.stringify(k === 'js' ? b[k].length : b[k]))
  say(`MOMENTS.${m}.floor`, eq(JSON.stringify(a.floor), JSON.stringify(b.floor)), JSON.stringify(b.floor))
  say(`MOMENTS.${m}.expect`, eq(String(a.expect), String(b.expect)))
  say(`MOMENTS.${m}.why`, eq(String(a.why), String(b.why)))
  say(`MOMENTS.${m} keys`, JSON.stringify(Object.keys(b)), eq(JSON.stringify(Object.keys(a)), JSON.stringify(Object.keys(b))))
}
for (const k of ['P', 'SKIP_START', 'G', 'FUSE', 'THOR', 'HOLD_READY', 'HOLD_POLL']) say(k, eq(O[k], N[k]))
// QUIET 는 내보내지 않는다: holdJs 글자열 안의 값
const q = (s) => s.match(/H\.frames-lc\.frame>=(\d+)/)?.[1]
say('QUIET in holdJs strike', q(O.holdJs('strike', 15)), q(N.holdJs('strike', 15)))
say('MOMENTS other keys', JSON.stringify(Object.keys(N.MOMENTS)))
for (const m of Object.keys(N.MOMENTS)) say(`MOMENTS.${m}.js`, eq(O.MOMENTS[m]?.js, N.MOMENTS[m].js))
// HOLD_INIT 줄 차이
const ol = O.HOLD_INIT.split('\n'), nl = N.HOLD_INIT.split('\n')
say('HOLD_INIT lines', ol.length, nl.length)
const diffs = []
for (let i = 0; i < Math.max(ol.length, nl.length); i++) if (ol[i] !== nl[i]) diffs.push(`line ${i + 1}\n- ${ol[i]}\n+ ${nl[i]}`)
say('HOLD_INIT diffs', diffs.length)
for (const d of diffs) say(d)
// 다른 두 줄이 'boss' 만 더한 것인지: 새 줄에서 , 'boss' 를 지우면 옛 줄과 같은가
for (const d of diffs) {
  const [, a, b] = d.split('\n')
  say('removing ", \'boss\'" gives old:', a.slice(2) === b.slice(2).replace(", 'boss'", ''))
}
writeFileSync(new URL('./cmpstr.txt', import.meta.url), out.join('\n') + '\n')
