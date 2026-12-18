// 고치려는 파일을 이미 고치고 있는 열린 PR 을 찾는다. 같은 파일을 고치는 일은 나란히 두지 않고 차례로 하거나 그 PR 위에 쌓는다.
//
//   node scripts/flow/overlap.mjs src/game/run.ts src/main.ts    그 파일들
//   node scripts/flow/overlap.mjs                                 이 브랜치가 기본 브랜치에서 바꾼 파일들
import { spawnSync } from 'node:child_process'
import { ghJson, repo } from './gh.mjs'

const git = (...args) => (spawnSync('git', args, { encoding: 'utf8' }).stdout ?? '').trim()
const { slug } = repo()
const base = ghJson(['repo', 'view', slug, '--json', 'defaultBranchRef']).defaultBranchRef.name
const mine = git('branch', '--show-current')
const given = process.argv.slice(2).map((f) => f.replaceAll('\\', '/'))
const files = new Set(given.length ? given : git('diff', '--name-only', `origin/${base}...HEAD`).split('\n').filter(Boolean))
if (!files.size) {
  console.log('견줄 파일이 없다. 파일을 인자로 주거나, 바꾼 것을 커밋한 뒤 돌린다.')
  process.exit(0)
}

let hits = 0
for (const pr of ghJson(['pr', 'list', '-R', slug, '--state', 'open', '--limit', '100', '--json', 'number,title,headRefName,files'])) {
  if (pr.headRefName === mine) continue
  const same = (pr.files ?? []).map((f) => f.path).filter((p) => files.has(p))
  if (!same.length) continue
  hits++
  console.log(`#${pr.number} ${pr.title} (${pr.headRefName})\n  ${same.join('\n  ')}`)
}
console.log(hits ? `\n겹치는 열린 PR ${hits}개: 그 PR 이 들어간 뒤에 하거나 그 브랜치 위에 쌓는다 (본문에 「선행: #번호」).` : `열린 PR 과 겹치는 파일이 없다 (본 파일 ${files.size}개).`)
