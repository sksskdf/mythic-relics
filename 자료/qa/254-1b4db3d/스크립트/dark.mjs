// 지휘가 직접 센다: 그림마다 세계 가운데 띠(HUD를 피한 x 100..1180, y 130..590, 주인공 둘레 100x100 빼고)의 짙은 픽셀 수와 가장 어두운 픽셀
import fs from 'node:fs'
import path from 'node:path'
import { readPng } from '../../scripts/shots/png.mjs'
const V = 'test-results/verify-254b'
const heroOf = {}
const take = (file, at, tag) => { if (at && at.hero) heroOf[path.normalize(file)] = { hero: at.hero, tag } }
for (const [d, f] of [['nat07', 'res.json'], ['nat26', 'res.json']]) for (const r of JSON.parse(fs.readFileSync(`${V}/${d}/${f}`, 'utf8'))) take(r.file, r.at, r.result)
for (const d of ['fab', 'fab-unl10b']) for (const n of fs.readdirSync(`${V}/${d}`)) if (n.startsWith('res-')) for (const r of JSON.parse(fs.readFileSync(`${V}/${d}/${n}`, 'utf8'))) if (r.file) take(r.file, r.at, `${r.kind}:${r.result}`)
const st = JSON.parse(fs.readFileSync(`${V}/selftest/selftest.json`, 'utf8'))
for (const k of Object.keys(st)) if (Array.isArray(st[k])) for (const r of st[k]) if (r.shot) take(r.shot, r.at, `self-${k}:${r.result}`)
for (const d of ['set', 'rs1', 'rs2', 'el']) { const j = JSON.parse(fs.readFileSync(`${V}/${d}/shots.json`, 'utf8')); for (const s of j.shots) if (s.hold) take(`${V}/${d}/${s.file ?? s.name + '.png'}`, s.hold.at, `${s.hold.moment}:ok u40=${s.hold.look.under40}`) }
const rows = []
for (const [file, { hero, tag }] of Object.entries(heroOf)) {
  if (!fs.existsSync(file)) { rows.push(`${file} (없음) ${tag}`); continue }
  const img = readPng(file)
  const { width: W, data } = img
  let n = 0, dk = 1e9, dkc = null, total = 0
  for (let y = 130; y < 590; y++) for (let x = 100; x < 1180; x++) {
    if (x >= hero.x - 50 && x < hero.x + 50 && y >= hero.y - 50 && y < hero.y + 50) continue
    const i = (y * W + x) * 4, m = Math.max(data[i], data[i + 1], data[i + 2])
    total++
    if (m < 40) n++
    if (m < dk) { dk = m; dkc = [data[i], data[i + 1], data[i + 2]] }
  }
  rows.push(`${file.replace(/\\/g, '/').replace(V + '/', '').padEnd(34)} dark=${String(n).padStart(6)}  darkest=${String(dkc).padEnd(12)} ${tag}`)
}
rows.sort()
console.log(rows.join('\n'))
