import { readFileSync } from 'node:fs'
const src = readFileSync(new URL('../../scripts/shots/review-set.mjs', import.meta.url), 'utf8').split('\n')
const body = src.slice(121, 124).join('\n') + '\nreturn why[0] ?? `종료 코드 ${r.status}`'
const pick = new Function('r', body)
const old = (r) => (r.stderr || r.stdout || '').split('\n').map((l) => l.trim()).filter((l) => l && !/^\((node:\d+|Use `node)/.test(l))[0]
for (const f of process.argv.slice(2)) { const r = { stderr: readFileSync(f, 'utf8'), stdout: '', status: 1 }; console.log(f, '\n  new →', JSON.stringify(pick(r)), '\n  old →', JSON.stringify(old(r)).replace(/C:\\\\Users\\\\[^\\\\]+/, '<HOME>')) }
