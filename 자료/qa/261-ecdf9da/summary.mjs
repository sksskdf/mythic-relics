// usage: node summary.mjs <dir> : 판마다 버릴 판인지(boss · reveal), 장면 값 요약
import { readFileSync } from 'node:fs'
for (const dir of process.argv.slice(2)) {
  const rows = JSON.parse(readFileSync(`${dir}/rows.json`, 'utf8'))
  const ev = JSON.parse(readFileSync(`${dir}/events.json`, 'utf8'))
  const bad = rows.filter((r) => r.boss !== null || r.reveal > 0).length
  const sum = (k) => rows.reduce((a, r) => a + (r[k] || 0), 0)
  const eliteKills = (ev.log || []).filter((e) => e.kind === 'elite' || e.foe === 'elite' || JSON.stringify(e).includes('"elite"')).map((e) => e.frame ?? e.f ?? '?')
  console.log(dir.split('/').slice(-2).join('/'), '| bad', bad, '| smoke', sum('smoke'), 'halfStar', sum('halfStar'), 'halfBody', sum('halfBody'), '| killAt', JSON.stringify(rows[0].killAt), 'hero', JSON.stringify(rows[0].hero),
    '| elite-in-log', eliteKills.length, '| made', JSON.stringify(ev.made ?? null).slice(0, 120))
  console.log('   ages', rows.map((r) => `${r.file.slice(1, 4)}:${r.age ?? '-'}/b${r.deathBody ?? '-'}/w${r.deathWhite ?? '-'}/arm${r.armMax ?? '-'}/c${r.chunk2 ?? '-'}`).join(' '))
}
