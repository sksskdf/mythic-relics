import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const A = await import(pathToFileURL(resolve(process.argv[2])).href)
const B = await import(pathToFileURL(resolve(process.argv[3])).href)
const out = []
const cmp = (name, a, b) => { out.push(`${a === b ? 'same' : 'DIFF'} ${name} len ${a?.length}/${b?.length}`); return a === b }
let all = true
all &= cmp('HOLD_INIT', A.HOLD_INIT, B.HOLD_INIT)
all &= cmp("holdJs('strike',15)", A.holdJs('strike', 15), B.holdJs('strike', 15))
all &= cmp("holdJs('relic',48)", A.holdJs('relic', 48), B.holdJs('relic', 48))
all &= cmp("holdScene('strike')", JSON.stringify(A.holdScene('strike')), JSON.stringify(B.holdScene('strike')))
all &= cmp("holdScene('relic')", JSON.stringify(A.holdScene('relic')), JSON.stringify(B.holdScene('relic')))
all &= cmp('NOTICE', A.NOTICE, B.NOTICE)
for (const k of ['strike', 'relic', 'strike-phone', 'kill', 'kill-snow']) {
  const a = A.MOMENTS[k], b = B.MOMENTS[k]
  for (const f of ['path', 'size', 'js', 'frame', 'timeout', 'wait', 'floor', 'noNotice']) all &= cmp(`MOMENTS.${k}.${f}`, JSON.stringify(a[f]), JSON.stringify(b[f]))
  all &= cmp(`MOMENTS.${k}.expect`, String(a.expect), String(b.expect))
  const ka = Object.keys(a).sort().join(','), kb = Object.keys(b).sort().join(',')
  all &= cmp(`MOMENTS.${k} keys`, ka, kb)
}
const q = (p) => readFileSync(p, 'utf8').split('\n').filter((l) => l.startsWith('const QUIET'))
const qa = q(process.argv[2]), qb = q(process.argv[3])
all &= cmp('const QUIET line(s)', JSON.stringify(qa), JSON.stringify(qb))
out.push(`QUIET lines count ${qa.length}/${qb.length}`)
console.log(out.join('\n'))
console.log(all ? 'ALL SAME' : 'SOME DIFF')
