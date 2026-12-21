// usage: node bodies.mjs <dir> : 프레임마다 나이 · 처치 자리 · 죽는 몸(크기@화면 자리 행렬 색 수)
import { readFileSync } from 'node:fs'
const rows = JSON.parse(readFileSync(`${process.argv[2]}/rows.json`, 'utf8'))
for (const r of rows) console.log(r.file, r.age, 'hero', r.hero.x + ',' + r.hero.y, 'k', r.killAt ? r.killAt.x + ',' + r.killAt.y : '-', (r.detail?.deathBody || []).map((b) => `${b.size.join('x')}@${b.screen.join(',')} m${b.m.slice(0, 4).join(',')} c${b.cols}`).join(' | '))
