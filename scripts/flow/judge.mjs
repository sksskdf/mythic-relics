// 병합 관문의 판정: 깃허브에서 읽은 PR 과 그 마지막 커밋의 도장으로 「넣어도 되는가」를 가린다.
// 여기에는 입출력이 없다 (시험: tests/flow.test.mjs). 읽고 병합하는 쪽은 sweep.mjs, 도장을 찍는 쪽은 stamp.mjs.

/** 마지막 커밋에 찍혀 있어야 하는 도장 셋 (깃허브 커밋 상태의 context) */
export const STAMPS = [
  { id: 'check', context: 'flow/check', name: '검사' },
  { id: 'review', context: 'flow/review', name: '리뷰' },
  { id: 'qa', context: 'flow/qa', name: 'QA' },
]

/** 도장이 다 찍혔어도 아직 넣지 않을 PR 에 다는 라벨 */
export const HOLD_LABEL = '보류'

const noComments = (text) => (text ?? '').replace(/<!--[\s\S]*?-->/g, '')
const numbers = (text) => [...text.matchAll(/#(\d+)/g)].map((m) => Number(m[1]))

/** 본문의 「Closes #12」 줄들이 닫는 이슈 번호. 주석 안과 번호 없는 「Closes #」는 세지 않는다 */
export function closes(body) {
  return [...noComments(body).matchAll(/^\s*(?:closes|fixes|resolves)\b(.*)$/gim)].flatMap((m) => numbers(m[1]))
}

/** 본문의 「선행: #12」 줄이 가리키는 PR 번호. 「- 선행: #12」 「**선행**: #12」 「선행 PR：#12」 꼴도 읽는다 */
export function predecessors(body) {
  return [...noComments(body).matchAll(/^[\s>*-]*선행\**(?:\s*PR)?\**\s*[:：](.*)$/gm)].flatMap((m) => numbers(m[1]))
}

/**
 * 커밋 상태 목록(새것이 앞) → { check, review, qa }.
 * 값은 { state: 'success' | 'failure' | 'pending' | 'error', note, url } 이고, 찍힌 적이 없으면 null
 */
export function stampStates(statuses) {
  const out = {}
  for (const s of STAMPS) {
    const hit = (statuses ?? []).find((x) => x.context === s.context)
    out[s.id] = hit ? { state: hit.state, note: hit.description ?? '', url: hit.target_url ?? '' } : null
  }
  return out
}

/**
 * PR 하나의 판정.
 * pr: gh pr list --json number,title,isDraft,baseRefName,headRefName,headRefOid,author,body,labels,mergeable
 * ctx: { owner: 저장소 주인, base: 기본 브랜치, statuses: 마지막 커밋의 상태 목록, stateOf(번호): 그 PR 의 'OPEN' | 'MERGED' | 'CLOSED' (모르면 없음) }
 * 돌려주는 것: { group, reasons, stamps }
 *   group: 'land'(넣는다) · 'wait'(무엇이 비었다) · 'hold'(보류 라벨) · 'form'(양식 밖) · 'other'(남의 PR, 건드리지 않음)
 */
export function judge(pr, ctx) {
  const stamps = stampStates(ctx.statuses)
  if (pr.author?.login !== ctx.owner) return { group: 'other', reasons: [`${pr.author?.login ?? '?'} 의 PR`], stamps }
  if (!closes(pr.body).length) return { group: 'form', reasons: ['본문에 「Closes #이슈」 줄이 없다'], stamps }
  if ((pr.labels ?? []).some((l) => l.name === HOLD_LABEL)) return { group: 'hold', reasons: [`라벨 「${HOLD_LABEL}」`], stamps }

  const reasons = []
  for (const s of STAMPS) {
    const st = stamps[s.id]
    if (!st) reasons.push(`${s.name} 도장 없음`)
    else if (st.state !== 'success') reasons.push(`${s.name} ${st.state === 'pending' ? '진행 중' : '실패'}${st.note ? ` (${st.note})` : ''}`)
  }
  // 선행 PR 은 병합돼 있어야 한다: 열려 있거나 병합 없이 닫혔으면, 그 위에 쌓인 이 PR 을 넣을 때 선행의 변경이 함께 들어간다
  for (const n of predecessors(pr.body)) {
    const state = ctx.stateOf(n)
    if (state !== 'MERGED') reasons.push(`선행 #${n} ${state === 'OPEN' ? '이 아직 열려 있다' : state === 'CLOSED' ? '이 병합되지 않고 닫혔다' : '을 읽지 못했다'}`)
  }
  if (pr.baseRefName !== ctx.base) reasons.push(`대상이 ${ctx.base} 가 아니다 (${pr.baseRefName})`)
  if (pr.mergeable === 'CONFLICTING') reasons.push('충돌')
  return { group: reasons.length ? 'wait' : 'land', reasons, stamps }
}

/** 본 커밋(seen: 전체 또는 앞 7자 이상)이 PR 의 마지막 커밋(head)인가. 리뷰 · QA 도장은 본 커밋에만 찍는다 */
export function sameCommit(head, seen) {
  return /^[0-9a-f]{7,40}$/i.test(seen ?? '') && String(head ?? '').toLowerCase().startsWith(seen.toLowerCase())
}

/**
 * 근거 댓글이 그 커밋을 본 리뷰 · QA 글인가: 「## 리뷰: … (<앞 7자>)」 · 「## QA: … (<앞 7자>)」 꼴의 첫 제목 줄에 본 커밋의 앞 7자가 있어야 한다.
 * 맨 첫 줄만 보지 않는다(대리 에이전트가 머리글을 붙일 수 있다). 옛 커밋을 본 글로 새 커밋에 도장을 찍지 못하게 한다
 */
export function titleNames(text, head, id) {
  const short = String(head ?? '').slice(0, 7).toLowerCase()
  if (short.length < 7) return false
  const title = id === 'review' ? /^\s*##\s*리뷰\s*:/ : /^\s*##\s*QA\s*:/i
  const line = String(text ?? '').split(/\r?\n/).find((l) => title.test(l))
  return line !== undefined && line.toLowerCase().includes(short)
}

/** 장부의 QA 근거 주소가 그 PR 의 그 커밋을 본 폴더(qa/<PR>-<앞 7자>)를 가리키는가. 「자료」는 복사한 주소에서 퍼센트 인코딩되므로 견주지 않는다 */
export function qaFolderNames(url, number, head) {
  const short = String(head ?? '').slice(0, 7).toLowerCase()
  return short.length === 7 && String(url ?? '').toLowerCase().includes(`/qa/${number}-${short}`)
}

const VALUE_FLAGS = ['--sha', '--url', '--note', '--na']
const BARE_FLAGS = ['--pass', '--fail']

/**
 * stamp.mjs review · qa 의 인자 → { number, pass, fail, na, sha, url, note, error }. 문제가 없으면 error 는 null.
 * 값을 받는 인자(--sha · --url · --note · --na)는 「--x 값」과 「--x=값」을 둘 다 받는다. 모르는 인자는 거절한다.
 * 값이 없는 것(다음 인자가 없거나 -- 로 시작, 또는 「--x=」)은 값을 undefined 로 두고 있다는 것만 기억한다
 */
export function stampArgs(id, argv) {
  const args = argv ?? []
  const number = Number(args[0])
  const given = {}
  const values = {}
  const unknown = []
  const flags = new Set()
  for (let i = 1; i < args.length; i++) {
    const a = String(args[i])
    const eq = a.indexOf('=')
    const name = eq >= 0 ? a.slice(0, eq) : a
    if (eq < 0 && BARE_FLAGS.includes(a)) flags.add(a)
    else if (VALUE_FLAGS.includes(name)) {
      given[name] = true
      if (eq >= 0) values[name] = a.slice(eq + 1) || undefined
      else if (i + 1 < args.length && !String(args[i + 1]).startsWith('--')) values[name] = String(args[++i])
      else values[name] = undefined
    } else unknown.push(a)
  }
  const out = { number, pass: flags.has('--pass'), fail: flags.has('--fail'), na: values['--na'], sha: values['--sha'], url: values['--url'], note: values['--note'], error: null }
  const error = (() => {
    if (!number) return `PR 번호를 준다: node scripts/flow/stamp.mjs ${id} <PR> …`
    if (unknown.length) return `모르는 인자: ${unknown.join(' ')}`
    if (id === 'review' && given['--na']) return '--na 는 QA 에만 쓴다 (화면과 동작을 바꾸지 않은 PR).'
    if (given['--sha'] && !/^[0-9a-f]{7,40}$/i.test(out.sha ?? '')) return '--sha 뒤에 본 커밋(앞 7자 이상)을 적는다.'
    if (given['--na'] && !out.na) return '--na 뒤에 까닭을 적는다.'
    for (const f of ['--url', '--note']) if (given[f] && !values[f]) return `${f} 뒤에 값을 적는다.`
    const picked = [out.pass, out.fail, !!given['--na']].filter(Boolean).length
    if (picked > 1) return '--pass · --fail · --na 가운데 하나만 준다.'
    if (!picked) return '--pass · --fail · --na 가운데 하나를 준다.'
    if (out.pass && !out.url) return `--pass 에는 --url 로 ${id === 'review' ? '리뷰 글(PR 댓글)' : '근거(PR 댓글이나 장부의 기록)'} 주소를 준다.`
    return null
  })()
  return { ...out, error }
}

/**
 * sweep.mjs land 의 인자 → { dry, all, only: 번호[], error }.
 * 번호를 주거나 --all 을 줘야 넣는다: 「land #251」은 셸이 # 뒤를 주석으로 지워 인자 없이 들어오므로, 그때 다 넣지 않게 한다.
 */
export function landArgs(args) {
  const unknown = args.filter((a) => a !== '--dry-run' && a !== '--all' && !/^\d+$/.test(a))
  const only = args.filter((a) => /^\d+$/.test(a)).map(Number)
  const dry = args.includes('--dry-run')
  const all = args.includes('--all')
  const error = unknown.length ? `모르는 인자: ${unknown.join(' ')}` : all && only.length ? '--all 과 PR 번호를 함께 주지 않는다' : !all && !only.length && !dry ? '넣을 PR 번호를 주거나, 넣을 수 있는 것을 다 넣으려면 --all 을 준다' : null
  return { dry, all, only, error }
}

/** 도장 셋을 한 줄로: 「검사 ✓ 리뷰 – QA ✗」 (✓ 통과 · ✗ 실패 · … 진행 중 · – 없음) */
export function stampLine(stamps) {
  const mark = (st) => (!st ? '–' : st.state === 'success' ? '✓' : st.state === 'pending' ? '…' : '✗')
  return STAMPS.map((s) => `${s.name} ${mark(stamps[s.id])}`).join(' ')
}
