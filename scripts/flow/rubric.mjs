// 엄격한 검토의 집계: 검토자 여럿의 점수를 항목마다 중앙값으로 모은다 (검토자 한 명의 점수는 ±0.3 쯤 흔들린다).
// 기준과 항목은 docs/review-rubric.md, 절차는 .claude/skills/quality-round.
//
//   node scripts/flow/rubric.mjs <폴더>    그 폴더의 검토-*.json 을 모아 요약.md 를 쓰고 한 줄로 알린다
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** 통과선: 항목 모두 이 점수 이상이고 평균이 이 점수 이상 */
export const PASS = { each: 6, mean: 7 }

/** 기준 문서의 번호 붙은 줄에서 항목 이름을 읽는다: 「3. 타격감 (…)」 → { id: '3', name: '타격감' } */
export function parseItems(md) {
  return [...md.matchAll(/^(\d+)\.\s+(.+?)(?:\s*\(.*)?$/gm)].map((m) => ({ id: m[1], name: m[2].trim() }))
}

export function median(xs) {
  const s = [...xs].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/**
 * reviews: [{ scores: { '1': 6.5, … }, reasons: { '1': '…' }, top: ['…'] }]
 * 돌려주는 것: { rows: [{ id, name, scores, median }], mean, low: 가장 낮은 줄, pass, missing: 점수가 빠진 것 }
 */
export function summarize(items, reviews) {
  const missing = []
  const rows = items.map(({ id, name }) => {
    const scores = reviews.map((r, i) => {
      const v = Number(r.scores?.[id])
      if (!Number.isFinite(v) || v < 1 || v > 10) missing.push(`검토자 ${i + 1}의 ${id}. ${name}`)
      return v
    })
    return { id, name, scores, median: median(scores) }
  })
  const mean = rows.reduce((a, r) => a + r.median, 0) / (rows.length || 1)
  const low = rows.reduce((a, r) => (r.median < a.median ? r : a), rows[0])
  const pass = !missing.length && rows.every((r) => r.median >= PASS.each) && mean >= PASS.mean
  return { rows, mean, low, pass, missing }
}

/** 요약 글 (장부에 그대로 남긴다) */
export function report({ rows, mean, low, pass }, reviews, commit) {
  const n = reviews.length
  const head = `| 항목 | ${reviews.map((_, i) => `검토자 ${i + 1}`).join(' | ')} | 중앙값 |`
  const rule = `| --- | ${reviews.map(() => '---').join(' | ')} | --- |`
  const body = rows.map((r) => `| ${r.id}. ${r.name} | ${r.scores.join(' | ')} | ${r.median} |`)
  const tops = reviews.map((r, i) => `- 검토자 ${i + 1}: ${(r.top ?? []).join(' / ') || '(없음)'}`)
  return [
    `# 엄격한 검토 ${commit ? commit.slice(0, 7) : ''}`.trim(),
    '',
    `평균 ${mean.toFixed(2)} · 가장 낮은 항목 ${low.id}. ${low.name} ${low.median} · ${pass ? '통과' : `통과 못 함 (모두 ${PASS.each} 이상, 평균 ${PASS.mean} 이상)`} · 검토자 ${n}명의 항목별 중앙값`,
    '',
    head,
    rule,
    ...body,
    '',
    '## 검토자가 꼽은 큰 문제',
    ...tops,
    '',
  ].join('\n')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dir = process.argv[2]
  if (!dir || !existsSync(dir)) {
    console.error('쓰는 법: rubric.mjs <검토-*.json 이 있는 폴더>')
    process.exit(1)
  }
  const files = readdirSync(dir)
    .filter((f) => /^검토-.+\.json$/.test(f))
    .sort()
  if (files.length < 3) {
    console.error(`검토자가 ${files.length}명이다. 셋 이상이어야 중앙값이 뜻이 있다.`)
    process.exit(1)
  }
  const reviews = files.map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')))
  const items = parseItems(readFileSync(new URL('../../docs/review-rubric.md', import.meta.url), 'utf8'))
  const shots = existsSync(join(dir, 'shots.json')) ? JSON.parse(readFileSync(join(dir, 'shots.json'), 'utf8')) : {}
  const sum = summarize(items, reviews)
  if (sum.missing.length) {
    console.error(`점수가 빠졌다: ${sum.missing.join(', ')}`)
    process.exit(1)
  }
  writeFileSync(join(dir, '요약.md'), report(sum, reviews, shots.commit))
  console.log(`평균 ${sum.mean.toFixed(2)} · 가장 낮은 항목 ${sum.low.id}. ${sum.low.name} ${sum.low.median} · ${sum.pass ? '통과' : '통과 못 함'}${shots.dirty ? ' · 주의: 커밋하지 않은 것이 섞인 화면이다' : ''}`)
}
