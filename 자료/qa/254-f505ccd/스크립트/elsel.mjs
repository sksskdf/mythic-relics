// review-set.mjs 의 shootElectron 줄 고르기(122~125줄)를 소스에서 그대로 떼어 표본 stderr 에 돌린다.
import { readFileSync } from 'node:fs'
const src = readFileSync(new URL('../../scripts/shots/review-set.mjs', import.meta.url), 'utf8').split('\n')
const body = src.slice(121, 125).join('\n')
console.log('--- 뗀 줄\n' + body + '\n---')
const pick = new Function('r', body.replace('const e = new Error(why[0] ?? `종료 코드 ${r.status}`)', 'return why[0] ?? `종료 코드 ${r.status}`'))
const S = {
  uncaught: 'node:internal/modules/run_main:107\n    triggerUncaughtException(\n    ^\n\npage.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:1/?fresh\nCall log:\n  - navigating to "http://127.0.0.1:1/?fresh", waiting until "load"\n\n    at file:///x/shot.mjs:17:14\n\nNode.js v22.0.0\n',
  uncaughtWarn: '(node:1234) ExperimentalWarning: something\n(Use `node --trace-warnings ...` to show where the warning was created)\nnode:internal/modules/run_main:107\n    triggerUncaughtException(\n    ^\n\nError: Process failed to launch!\n    at x\n',
  fileHead: 'file:///x/node_modules/playwright-core/lib/server/electron/electron.js:123\n      throw new Error("Process failed to launch!");\n            ^^^^^\n\nError: Process failed to launch!\n',
  holdTimeout: '사건(thunder)을 30초 안에 잡지 못했다 ({"want":"thunder","armed":false,"ev":null,"frames":2400,"err":null,"lastCover":{},"notice":[]})\n',
  holdTimeoutWarn: '(node:99) DeprecationWarning: x\n(Use `node --trace-deprecation ...` to show where the warning was created)\n사건(thunder)을 30초 안에 잡지 못했다 (null)\n',
  holdBad: 'thunder 뒤 15프레임: 붙잡은 순간의 상태가 다르다 (사건 앞 180프레임 안의 덮는 사건: boss@-120)\n',
  caretLast: 'node:internal/modules/run_main:107\n    triggerUncaughtException(\n    ^\n',
  empty: '',
}
for (const [k, v] of Object.entries(S)) console.log(k.padEnd(16), '→', JSON.stringify(pick({ stderr: v, stdout: k === 'empty' ? 'shot x\n' : '', status: 1 })))
