// 작업 흐름 도구(scripts/flow)의 판정과 명령 막기. 깃허브를 부르지 않는다.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { USER_OK, clean, verdict } from '../scripts/flow/guard.mjs'
import { closes, judge, landArgs, predecessors, qaFolderNames, sameCommit, stampArgs, stampLine, stampStates, titleNames } from '../scripts/flow/judge.mjs'
import { median, parseItems, report, summarize } from '../scripts/flow/rubric.mjs'

const ok = (context) => ({ context, state: 'success', description: '통과', target_url: 'https://example.test/1' })
const ALL = [ok('flow/check'), ok('flow/review'), ok('flow/qa')]
const pr = (over = {}) => ({ number: 7, title: '합성 대가 줄이기', isDraft: true, baseRefName: 'main', headRefName: 'game/6-fuse-cost', headRefOid: 'abc1234', author: { login: 'owner' }, body: 'Closes #6\n\n## 무엇을\n…', labels: [], mergeable: 'MERGEABLE', ...over })
/** 선행 PR 의 상태: 따로 주지 않으면 #5 는 병합된 것으로 본다 */
const ctx = (over = {}) => ({ owner: 'owner', base: 'main', statuses: ALL, stateOf: (n) => ({ 5: 'MERGED', 7: 'OPEN' })[n], ...over })

describe('병합 관문 (judge)', () => {
  it('Closes 줄에서 이슈 번호를 읽는다: 주석 안과 번호 없는 줄은 세지 않는다', () => {
    expect(closes('Closes #12')).toEqual([12])
    expect(closes('closes #3, #4\nFixes #5')).toEqual([3, 4, 5])
    expect(closes('<!-- Closes #9 -->\nCloses #')).toEqual([])
    expect(closes('이 PR 은 #12 를 Closes 한다')).toEqual([])
    expect(closes(undefined)).toEqual([])
  })

  it('선행 줄에서 PR 번호를 읽는다', () => {
    expect(predecessors('Closes #1\n선행: #20 · #21')).toEqual([20, 21])
    expect(predecessors('선행 PR 은 없다')).toEqual([])
    // 목록 · 굵은 글씨 · 전각 쌍점으로 적어도 읽는다: 못 읽으면 쌓인 PR 이 앞 PR 의 변경까지 끌고 들어간다
    expect(predecessors('- 선행: #5')).toEqual([5])
    expect(predecessors('**선행**: #5')).toEqual([5])
    expect(predecessors('선행 PR: #5, #6')).toEqual([5, 6])
    expect(predecessors('선행：#5')).toEqual([5])
    expect(predecessors('<!-- 선행: #9 -->')).toEqual([])
  })

  it('도장은 context 마다 가장 새것을 본다', () => {
    const s = stampStates([{ context: 'flow/check', state: 'failure', description: '실패' }, ok('flow/check'), ok('flow/qa')])
    expect(s.check.state).toBe('failure')
    expect(s.review).toBeNull()
    expect(s.qa.state).toBe('success')
    expect(stampLine(s)).toBe('검사 ✗ 리뷰 – QA ✓')
  })

  it('도장 셋이 마지막 커밋에 있고 대상이 기본 브랜치면 넣는다', () => {
    expect(judge(pr(), ctx())).toMatchObject({ group: 'land', reasons: [] })
  })

  it('도장이 비거나 실패면 기다린다', () => {
    const r = judge(pr(), ctx({ statuses: [ok('flow/check'), { context: 'flow/review', state: 'failure', description: '고칠 것 2' }] }))
    expect(r.group).toBe('wait')
    expect(r.reasons).toEqual(['리뷰 실패 (고칠 것 2)', 'QA 도장 없음'])
  })

  it('대상이 기본 브랜치가 아니거나, 선행 PR 이 열려 있거나, 충돌이면 기다린다', () => {
    expect(judge(pr({ baseRefName: 'game/5-x' }), ctx()).reasons).toEqual(['대상이 main 가 아니다 (game/5-x)'])
    const after5 = pr({ body: 'Closes #6\n선행: #5' })
    expect(judge(after5, ctx({ stateOf: () => 'OPEN' })).reasons).toEqual(['선행 #5 이 아직 열려 있다'])
    expect(judge(after5, ctx({ stateOf: () => 'CLOSED' })).reasons).toEqual(['선행 #5 이 병합되지 않고 닫혔다'])
    expect(judge(after5, ctx({ stateOf: () => undefined })).reasons).toEqual(['선행 #5 을 읽지 못했다'])
    expect(judge(after5, ctx()).group).toBe('land')
    expect(judge(pr({ mergeable: 'CONFLICTING' }), ctx()).reasons).toEqual(['충돌'])
  })

  it('리뷰 · QA 도장은 본 커밋이 PR 의 마지막 커밋일 때만 찍는다', () => {
    const head = 'd9037e2f0c1b2a3948576a5b4c3d2e1f00112233'
    expect(sameCommit(head, head)).toBe(true)
    expect(sameCommit(head, 'd9037e2')).toBe(true)
    expect(sameCommit(head, 'D9037E2F')).toBe(true)
    expect(sameCommit(head, 'a1fd11d')).toBe(false)
    expect(sameCommit(head, 'd903')).toBe(false)
    expect(sameCommit(head, '')).toBe(false)
    expect(sameCommit(head, undefined)).toBe(false)
  })

  it('도장의 근거 댓글은 그 커밋을 본 리뷰 · QA 글의 제목 줄이어야 한다', () => {
    const head = 'd9037e2f0c1b2a3948576a5b4c3d2e1f00112233'
    expect(titleNames('## 리뷰: 통과 (d9037e2)\n\n### 막는 것\n없음', head, 'review')).toBe(true)
    expect(titleNames('## 리뷰: 통과 (d9037e2)\n\n### 막는 것\n없음', head, 'qa')).toBe(false)
    // 대리 에이전트가 머리글을 붙여도 제목 줄을 찾는다
    expect(titleNames('대리 에이전트 머리글\n\n## QA: 통과 (D9037E2)', head, 'qa')).toBe(true)
    // 커밋을 말하기만 한 글, 옛 커밋을 본 글은 근거가 아니다
    expect(titleNames('d9037e2 에 반영했다', head, 'review')).toBe(false)
    expect(titleNames('## 리뷰: 통과 (a1fd11d)\n\nd9037e2 에서 고쳤다', head, 'review')).toBe(false)
  })

  it('장부의 QA 근거는 주소가 그 PR 의 그 커밋 폴더(qa/<PR>-<앞 7자>)여야 한다', () => {
    const head = 'd9037e2f0c1b2a3948576a5b4c3d2e1f00112233'
    expect(qaFolderNames('https://github.com/o/r/blob/workspace/%EC%9E%90%EB%A3%8C/qa/7-d9037e2/a.png', 7, head)).toBe(true)
    expect(qaFolderNames('https://github.com/o/r/commit/d9037e2', 7, head)).toBe(false)
    expect(qaFolderNames('https://github.com/o/r/blob/workspace/자료/qa/8-d9037e2/a.png', 7, head)).toBe(false)
  })

  it('도장의 인자: 「--x 값」 · 「--x=값」을 받고, 모르는 인자 · 겹친 판정 · 빈 값을 거절한다', () => {
    expect(stampArgs('review', ['7', '--pass', '--url', 'u'])).toMatchObject({ number: 7, pass: true, url: 'u', error: null })
    expect(stampArgs('review', ['7', '--pass', '--url=https://x/y?a=b'])).toMatchObject({ url: 'https://x/y?a=b', error: null })
    expect(stampArgs('review', ['7', '--pass', '--sha=d9037e2', '--url', 'u'])).toMatchObject({ sha: 'd9037e2', error: null })
    expect(stampArgs('review', ['7', '--pass', '--shaa=1', '--url', 'u']).error).toContain('모르는 인자: --shaa=1')
    expect(stampArgs('review', ['7', '--fail', '--note', '두', '낱말']).error).toContain('모르는 인자: 낱말')
    expect(stampArgs('review', ['7', '--pass', '--fail', '--url', 'u']).error).toContain('하나만 준다')
    expect(stampArgs('review', ['7', '--sha', 'xyz', '--pass', '--url', 'u']).error).toContain('--sha 뒤에 본 커밋')
    expect(stampArgs('review', []).error).toContain('PR 번호를 준다')
    expect(stampArgs('review', ['7', '--pass']).error).toContain('--url')
    expect(stampArgs('review', ['7', '--na', 'x']).error).toContain('QA 에만')
    expect(stampArgs('qa', ['7', '--na']).error).toContain('--na 뒤에 까닭을 적는다')
    expect(stampArgs('qa', ['7', '--na', '--pass']).error).toContain('--na 뒤에 까닭을 적는다')
    expect(stampArgs('qa', ['7', '--na=화면과 동작을 바꾸지 않았다'])).toMatchObject({ na: '화면과 동작을 바꾸지 않았다', error: null })
    expect(stampArgs('review', ['7', '--fail', '--url']).error).toContain('--url 뒤에 값을 적는다')
  })

  it('land 는 번호나 --all 을 줘야 넣는다: 잘못 적은 인자가 「모두 넣기」가 되지 않는다', () => {
    expect(landArgs(['251', '252'])).toMatchObject({ only: [251, 252], all: false, dry: false, error: null })
    expect(landArgs(['--all'])).toMatchObject({ only: [], all: true, error: null })
    expect(landArgs(['--dry-run'])).toMatchObject({ dry: true, error: null })
    // 「land #251」은 셸이 # 뒤를 지워 인자 없이 들어온다
    expect(landArgs([]).error).toContain('--all')
    expect(landArgs(['251,252']).error).toContain('모르는 인자')
    expect(landArgs(['--dryrun']).error).toContain('모르는 인자')
    expect(landArgs(['--all', '251']).error).toContain('함께')
  })

  it('양식 밖 · 보류 · 남의 PR 은 도장이 다 있어도 넣지 않는다', () => {
    expect(judge(pr({ body: '설명만 있다' }), ctx()).group).toBe('form')
    expect(judge(pr({ labels: [{ name: '보류' }] }), ctx()).group).toBe('hold')
    expect(judge(pr({ author: { login: 'someone' } }), ctx()).group).toBe('other')
  })
})

describe('명령 막기 (guard)', () => {
  const on = (branch, over = {}) => ({ base: 'main', owner: 'owner', platform: 'win32', branchAt: () => branch, active: () => 'owner', npmOs: () => null, ...over })
  const blocked = (cmd, c) => verdict(cmd, c) !== null

  it('기본 브랜치에 직접 커밋 · 푸시하지 못한다', () => {
    expect(blocked('git commit -m "고침"', on('main'))).toBe(true)
    expect(blocked('git push', on('main'))).toBe(true)
    expect(blocked('git push origin main', on('ops/1-x'))).toBe(true)
    expect(blocked('git push origin HEAD:main', on('ops/1-x'))).toBe(true)
    expect(blocked('git push origin HEAD', on('main'))).toBe(true)
    expect(blocked('git status; git push origin main', on('ops/1-x'))).toBe(true)
    expect(blocked('git -C ../other push origin HEAD:refs/heads/main', on('ops/1-x'))).toBe(true)
    expect(blocked('git push origin refs/heads/main', on('ops/1-x'))).toBe(true)
    expect(blocked('git push --repo=origin main', on('ops/1-x'))).toBe(true)
    expect(blocked('git push --all', on('ops/1-x'))).toBe(true)
    expect(blocked('git push --follow-tags', on('main'))).toBe(true)
    expect(blocked('git push origin --tags', on('main'))).toBe(false)
    expect(blocked('git --no-pager commit -m 고침', on('main'))).toBe(true)
    expect(blocked('git push > push.log', on('main'))).toBe(true)
    expect(blocked('git push origin main 2>&1', on('ops/1-x'))).toBe(true)
    // PowerShell 의 if 묶음, $(…) 안
    expect(blocked('npm run check; if ($?) { git push origin main }', on('ops/1-x'))).toBe(true)
    expect(blocked('echo $(git push origin main)', on('ops/1-x'))).toBe(true)
  })

  it('cd 와 -C 로 옮겨 간 폴더의 브랜치를 본다', () => {
    // 본 체크아웃은 main, 그 아래 workspace/ 는 장부 브랜치
    const seen = []
    const at = on('main', { branchAt: (dir) => (seen.push(dir), dir === 'workspace' ? 'workspace' : 'main') })
    expect(blocked('cd workspace && git add 장부.md && git commit -m "장부" && git push', at)).toBe(false)
    expect(blocked('Set-Location workspace; git commit -m 장부; git push', at)).toBe(false)
    expect(blocked('git -C workspace commit -m 장부', at)).toBe(false)
    expect(blocked('pushd workspace; git commit -m 장부; popd; git commit -m 코드', at)).toBe(true)
    // 괄호 안에서 옮긴 것은 괄호를 나오면 되돌아온다
    expect(blocked('(cd workspace && git commit -m 장부) && git push', at)).toBe(true)
    expect(blocked('(cd workspace && git commit -m 장부)', at)).toBe(false)
    // 어디인지 모르는 곳으로 옮기면 세션의 폴더로 본다
    expect(blocked('cd "$(git rev-parse --show-toplevel)" && git commit -m x', at)).toBe(true)
    expect(blocked('cd $HOME/x && git commit -m x', at)).toBe(true)
    // 공백이 든 경로, cd 뒤의 상대 경로
    seen.length = 0
    verdict('git -C "C:/My Projects/repo" commit -m x', at)
    verdict('cd ../other && git -C sub push', at)
    expect(seen).toEqual(['C:/My Projects/repo', '../other/sub'])
  })

  it('브랜치에서 하는 커밋 · 푸시는 지나간다', () => {
    expect(blocked('git commit -m "고침"', on('ops/1-x'))).toBe(false)
    expect(blocked('git push -u origin ops/1-x', on('ops/1-x'))).toBe(false)
    expect(blocked('git push', on('ops/1-x'))).toBe(false)
    expect(blocked('git push origin workspace', on('workspace'))).toBe(false)
    expect(blocked('git push --force-with-lease origin ops/1-x', on('ops/1-x'))).toBe(false)
    expect(blocked('git push --force-with-lease --force-if-includes origin ops/1-x', on('ops/1-x'))).toBe(false)
    expect(blocked('git push origin :ops/old', on('ops/1-x'))).toBe(false)
    expect(blocked('git push origin main:ops/copy', on('ops/1-x'))).toBe(false)
    expect(blocked('git push -u origin ops/1-x 2>/dev/null', on('ops/1-x'))).toBe(false)
  })

  it('강제 푸시는 막는다', () => {
    expect(blocked('git push --force origin ops/1-x', on('ops/1-x'))).toBe(true)
    expect(blocked('git push -f', on('ops/1-x'))).toBe(true)
    expect(blocked('git push origin +ops/1-x', on('ops/1-x'))).toBe(true)
    expect(blocked('git push -fu origin ops/1-x', on('ops/1-x'))).toBe(true)
    expect(blocked('git push -uf origin ops/1-x', on('ops/1-x'))).toBe(true)
    expect(blocked('git push --mirror', on('ops/1-x'))).toBe(true)
    expect(blocked('echo $(git push --force)', on('ops/1-x'))).toBe(true)
  })

  it('커밋 메시지 안의 글은 명령으로 읽지 않는다', () => {
    expect(blocked('git commit -m "문서: git push origin main 을 막는다"', on('ops/1-x'))).toBe(false)
    expect(blocked("git commit -m \"$(cat <<'EOF'\n훅 설명\n\ngit push --force 는 막는다\ngh pr merge 도 막는다\nEOF\n)\"", on('ops/1-x'))).toBe(false)
    expect(blocked("git commit -m @'\ngh pr merge 를 막는다\n'@", on('ops/1-x'))).toBe(false)
    expect(clean('git push origin "HEAD:main"')).toBe('git push origin HEAD:main')
    // 따옴표 안에서 줄이 넘어가는 글: 이 컴퓨터처럼 gh 계정이 주인이 아니고 npm 설정이 os=linux 여도 막히지 않는다
    const here = on('ops/1-x', { active: () => 'work-account', npmOs: () => 'linux' })
    expect(blocked('git commit -m "문서 고침\n\n- PR 은 gh pr view 로 본다\n- npm ci 대신 npm run setup 을 쓴다"', here)).toBe(false)
    expect(blocked('node scripts/flow/gh.mjs pr create --draft --title "훅" --body "Closes #243\n\n- gh pr merge 직접 호출을 막는다\n- git push --force 도 막는다"', here)).toBe(false)
    expect(blocked("git commit -m '첫 줄\n\ngit push origin main 을 막는다'", here)).toBe(false)
    // 글 뒤에 이어진 진짜 명령은 그대로 본다
    expect(blocked('git commit -m "첫 줄\n\n둘째 줄" && git push --force', here)).toBe(true)
    // 줄 끝의 주석
    expect(blocked('git push -u origin ops/1-x  # main 이 아니라 브랜치로', on('ops/1-x'))).toBe(false)
    expect(blocked('git status # 그 뒤에 git push --force 는 하지 않는다', on('ops/1-x'))).toBe(false)
    expect(blocked('# 설명\ngit push --force', on('ops/1-x'))).toBe(true)
    // 명령 자리가 아닌 곳의 낱말
    expect(blocked('grep pulls/3/merge notes.md', on('main'))).toBe(false)
    expect(blocked('git log --grep "gh pr merge"', on('main'))).toBe(false)
  })

  it('병합은 sweep.mjs land 로만: gh pr merge 를 바로 부르지 못한다', () => {
    expect(blocked('gh pr merge 3 --squash', on('main'))).toBe(true)
    expect(verdict('gh pr merge 3 --squash', on('main'))).toContain('sweep.mjs land <PR 번호>')
    expect(blocked('node scripts/flow/gh.mjs pr merge 3 --merge', on('main'))).toBe(true)
    expect(blocked('gh api -X PUT repos/o/r/pulls/3/merge', on('main'))).toBe(true)
    expect(blocked('node scripts/flow/sweep.mjs land 3', on('main'))).toBe(false)
    expect(blocked(`${USER_OK}=1 node scripts/flow/gh.mjs pr merge 3 --merge`, on('main'))).toBe(false)
    expect(blocked(`$env:${USER_OK} = 1; node scripts/flow/gh.mjs pr merge 3 --merge`, on('main'))).toBe(false)
    expect(blocked('gh pr -R o/r merge 3', on('main'))).toBe(true)
    expect(blocked('& "C:\\Program Files\\GitHub CLI\\gh.exe" pr merge 3', on('main'))).toBe(true)
    expect(blocked('curl -X PUT https://api.github.com/repos/o/r/pulls/3/merge', on('main'))).toBe(true)
    expect(blocked('node scripts/flow/gh.mjs api --method=PUT repos/o/r/pulls/3/merge', on('main'))).toBe(true)
    expect(blocked('irm -Method:Put -Uri https://api.github.com/repos/o/r/pulls/3/merge', on('main'))).toBe(true)
    // 같은 주소의 GET 은 병합됐는지 묻는 것이다
    expect(blocked('node scripts/flow/gh.mjs api repos/o/r/pulls/3/merge', on('main'))).toBe(false)
    expect(blocked('curl -s https://api.github.com/repos/o/r/pulls/3/merge', on('main'))).toBe(false)
    // 도움말은 본다
    expect(blocked('gh pr merge --help', on('main'))).toBe(false)
    expect(blocked('gh help pr merge', on('main'))).toBe(false)
    expect(blocked('gh pr merge --help', on('main', { active: () => 'work-account' }))).toBe(false)
    expect(blocked('git commit --help', on('main'))).toBe(false)
  })

  it('gh 활성 계정을 바꾸지 못하고, 주인이 아닌 계정으로는 gh 를 바로 부르지 못한다', () => {
    const work = on('ops/1-x', { active: () => 'work-account' })
    expect(blocked('gh auth switch --user owner', work)).toBe(true)
    expect(blocked('node scripts/flow/gh.mjs auth switch --user owner', work)).toBe(true)
    expect(verdict('gh pr view 3', work)).toContain('node scripts/flow/gh.mjs pr')
    expect(blocked('gh issue create --title x', work)).toBe(true)
    expect(blocked('gh auth status', work)).toBe(false)
    expect(blocked('node scripts/flow/gh.mjs pr view 3', work)).toBe(false)
    expect(blocked('GH_TOKEN=$(gh auth token --user owner) gh pr view 3', work)).toBe(false)
    expect(blocked('$env:GH_TOKEN = (gh auth token --user owner); gh pr view 3', work)).toBe(false)
    expect(blocked('gh pr view 3', on('ops/1-x'))).toBe(false)
    expect(blocked('gh pr view 3', on('ops/1-x', { active: () => null }))).toBe(false)
    expect(blocked('gh pr view 3', on('ops/1-x', { active: () => 'Owner' }))).toBe(false)
  })

  it('npm 설정의 os 가 이 컴퓨터와 다르면 그냥 깔지 못한다', () => {
    const linuxConfig = on('ops/1-x', { npmOs: () => 'linux' })
    expect(verdict('npm ci', linuxConfig)).toContain('npm run setup')
    expect(blocked('npm install vite', linuxConfig)).toBe(true)
    expect(blocked('npm ci --os=win32 --cpu=x64', linuxConfig)).toBe(false)
    expect(blocked('npm ci --os=linux', on('ops/1-x'))).toBe(true)
    expect(blocked('npm ci --os linux', on('ops/1-x'))).toBe(true)
    expect(blocked('npm run setup', linuxConfig)).toBe(false)
    expect(blocked('npm ci', on('ops/1-x'))).toBe(false)
    expect(blocked('npm ci', on('ops/1-x', { platform: 'linux', npmOs: () => 'linux' }))).toBe(false)
  })
})

describe('훅 진입점 (hook.mjs)', () => {
  const hook = (input) => spawnSync(process.execPath, ['scripts/flow/hook.mjs'], { input: JSON.stringify(input), encoding: 'utf8' })

  it('막을 명령이면 종료 코드 2 와 까닭을 낸다 (Bash · PowerShell 같은 길)', () => {
    for (const tool_name of ['Bash', 'PowerShell']) {
      const r = hook({ hook_event_name: 'PreToolUse', tool_name, tool_input: { command: 'git push --force origin ops/1-x' } })
      expect(r.status).toBe(2)
      expect(r.stderr).toContain('[작업 흐름]')
    }
  })

  it('막을 것이 없으면 조용히 지나간다', () => {
    const r = hook({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'git status' } })
    expect(r.status).toBe(0)
    expect(r.stderr).toBe('')
  })

  it('세션을 시작하면 지금 브랜치를 알린다', () => {
    const r = hook({ hook_event_name: 'SessionStart', source: 'startup' })
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('[작업 흐름] 브랜치')
  })
})

describe('엄격한 검토 집계 (rubric.mjs)', () => {
  const items = parseItems(readFileSync('docs/review-rubric.md', 'utf8'))
  const all = (v, over = {}) => ({ scores: { ...Object.fromEntries(items.map((i) => [i.id, v])), ...over }, top: ['주인공이 묻힌다'] })

  it('기준 문서에서 항목 열둘을 읽는다', () => {
    expect(items).toHaveLength(12)
    expect(items[0]).toEqual({ id: '1', name: '첫인상' })
    expect(items[7]).toEqual({ id: '8', name: '유물·빌드' })
    expect(items[11]).toEqual({ id: '12', name: '휴대폰' })
  })

  it('중앙값: 튀는 검토자 한 명에 끌려가지 않는다', () => {
    expect(median([6, 9, 6.5])).toBe(6.5)
    expect(median([5, 7])).toBe(6)
    const sum = summarize(items, [all(6.5), all(6.5, { 3: 3 }), all(6.5, { 3: 6 })])
    expect(sum.rows[2].median).toBe(6)
    expect(sum.low.name).toBe('타격감')
  })

  it('통과는 모든 항목 6 이상이고 평균 7 이상일 때뿐이다', () => {
    expect(summarize(items, [all(7), all(7), all(7.5)]).pass).toBe(true)
    expect(summarize(items, [all(6.5), all(6.5), all(7)]).pass).toBe(false)
    expect(summarize(items, [all(8, { 12: 5.5 }), all(8, { 12: 5.5 }), all(8)]).pass).toBe(false)
  })

  it('점수가 빠졌거나 범위를 벗어나면 통과로 치지 않고 알려 준다', () => {
    const broken = all(7)
    delete broken.scores['4']
    const sum = summarize(items, [all(7), all(7, { 9: 11 }), broken])
    expect(sum.pass).toBe(false)
    expect(sum.missing).toEqual(['검토자 3의 4. 화면 읽기', '검토자 2의 9. 성장감'])
  })

  it('요약 글에 평균과 검토자마다의 점수, 꼽은 문제가 들어간다', () => {
    const reviews = [all(6), all(6.5), all(7)]
    const text = report(summarize(items, reviews), reviews, 'abcdef1234')
    expect(text).toContain('# 엄격한 검토 abcdef1')
    expect(text).toContain('평균 6.50')
    expect(text).toContain('| 1. 첫인상 | 6 | 6.5 | 7 | 6.5 |')
    expect(text).toContain('- 검토자 1: 주인공이 묻힌다')
  })
})
