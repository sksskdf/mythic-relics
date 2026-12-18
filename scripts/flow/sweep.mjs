// 열린 PR 을 한 번에 훑는다. 정기 점검과 병합이 이 하나로 간다.
//
//   node scripts/flow/sweep.mjs                  판정만 찍는다 (누구나)
//   node scripts/flow/sweep.mjs land [--dry-run] [PR 번호 …]   관문을 넘은 우리 PR 을 ready 로 바꾸고 squash 병합한다 (지휘 세션만)
//
// 관문: 본문에 Closes #이슈, 대상이 기본 브랜치, 마지막 커밋에 도장 셋(검사 · 리뷰 · QA), 선행 PR 없음, 충돌 없음, 라벨 「보류」 없음.
// 판정은 judge.mjs, 도장은 stamp.mjs.
import { gh, ghJson, repo } from './gh.mjs'
import { judge, stampLine } from './judge.mjs'

const FIELDS = 'number,title,isDraft,baseRefName,headRefName,headRefOid,author,body,labels,mergeable'
const GROUPS = [
  ['land', '넣을 수 있다'],
  ['wait', '기다린다'],
  ['hold', '보류'],
  ['form', '양식 밖 (손대지 않는다)'],
  ['other', '남의 PR (손대지 않는다)'],
]

const USAGE = '쓰는 법: sweep.mjs [report] | land [--dry-run] [PR 번호 …]   (번호는 251 252 처럼 띄어 쓴다)'
const [mode = 'report', ...args] = process.argv.slice(2)
// 모르는 인자는 거절한다: 번호를 잘못 적었을 때(251,252 · --dryrun) 조용히 「모두 넣기」가 되지 않게
const unknown = mode === 'land' ? args.filter((a) => a !== '--dry-run' && !/^\d+$/.test(a)) : mode === 'report' ? args : []
if (unknown.length || !['report', 'land'].includes(mode)) {
  console.error(`${unknown.length ? `모르는 인자: ${unknown.join(' ')}\n` : ''}${USAGE}`)
  process.exit(1)
}
const dry = args.includes('--dry-run')
const only = new Set(args.filter((a) => /^\d+$/.test(a)).map(Number))

const { slug, owner } = repo()
const base = ghJson(['repo', 'view', slug, '--json', 'defaultBranchRef']).defaultBranchRef.name
const prs = ghJson(['pr', 'list', '-R', slug, '--state', 'open', '--limit', '100', '--json', FIELDS]).sort((a, b) => a.number - b.number)
/** PR 번호 → 'OPEN' | 'MERGED' | 'CLOSED'. 열린 것은 받아 둔 목록에서, 그 밖은 한 번씩 물어 둔다 (PR 이 아니면 없음) */
const states = new Map(prs.map((p) => [p.number, 'OPEN']))
function stateOf(n) {
  if (!states.has(n)) {
    try {
      states.set(n, ghJson(['pr', 'view', String(n), '-R', slug, '--json', 'state']).state)
    } catch {
      states.set(n, undefined)
    }
  }
  return states.get(n)
}
const rows = prs.map((pr) => ({ pr, ...judge(pr, { owner, base, stateOf, statuses: ghJson(['api', `repos/${slug}/commits/${pr.headRefOid}/statuses?per_page=100`]) }) }))

if (mode === 'report') {
  console.log(`열린 PR ${prs.length} (기본 브랜치 ${base})`)
  for (const [group, title] of GROUPS) {
    const list = rows.filter((r) => r.group === group)
    if (!list.length) continue
    console.log(`\n${title}:`)
    for (const { pr, reasons, stamps } of list) {
      console.log(`  #${pr.number} ${pr.title}`)
      console.log(`      ${pr.headRefName} → ${pr.baseRefName} · ${pr.headRefOid.slice(0, 7)}${pr.isDraft ? ' · draft' : ''} · ${stampLine(stamps)}${reasons.length ? `\n      ${reasons.join(' / ')}` : ''}`)
    }
  }
  if (!prs.length) console.log('열린 PR 이 없다.')
} else if (mode === 'land') {
  const list = rows.filter((r) => r.group === 'land' && (!only.size || only.has(r.pr.number)))
  for (const n of only) if (!list.some((r) => r.pr.number === n)) console.log(`#${n}: 넣지 않는다 — ${rows.find((r) => r.pr.number === n)?.reasons.join(' / ') ?? '열린 PR 이 아니다'}`)
  if (!list.length) console.log('넣을 PR 이 없다.')
  let failed = 0
  for (const { pr } of list) {
    if (dry) {
      console.log(`#${pr.number} ${pr.title}: 넣을 차례 (--dry-run 이라 그대로 둔다)`)
      continue
    }
    try {
      if (pr.isDraft) gh(['pr', 'ready', String(pr.number), '-R', slug])
      // 도장이 찍힌 그 커밋만 넣는다: 판정 뒤에 새 커밋이 올라왔으면 깃허브가 거절한다
      gh(['pr', 'merge', String(pr.number), '-R', slug, '--squash', '--match-head-commit', pr.headRefOid, '--subject', `${pr.title} (#${pr.number})`])
      console.log(`#${pr.number} ${pr.title}: 병합했다. 그 워크트리와 로컬 브랜치를 지운다.`)
    } catch (e) {
      failed++
      console.log(`#${pr.number} ${pr.title}: 병합하지 못했다 — ${e.message}`)
      // draft 였던 것은 draft 로 되돌린다 (ready 로만 바뀐 채 남지 않게)
      if (pr.isDraft) {
        try {
          gh(['pr', 'ready', String(pr.number), '-R', slug, '--undo'])
        } catch {}
      }
    }
  }
  process.exit(failed ? 1 : 0)
}
