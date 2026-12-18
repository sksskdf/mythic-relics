// 작업 흐름 도구(scripts/flow)의 판정과 명령 막기. 깃허브를 부르지 않는다.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { USER_OK, clean, verdict } from '../scripts/flow/guard.mjs'
import { closes, judge, predecessors, stampLine, stampStates } from '../scripts/flow/judge.mjs'
import { median, parseItems, report, summarize } from '../scripts/flow/rubric.mjs'

const ok = (context) => ({ context, state: 'success', description: '통과', target_url: 'https://example.test/1' })
const ALL = [ok('flow/check'), ok('flow/review'), ok('flow/qa')]
const pr = (over = {}) => ({ number: 7, title: '합성 대가 줄이기', isDraft: true, baseRefName: 'main', headRefName: 'game/6-fuse-cost', headRefOid: 'abc1234', author: { login: 'owner' }, body: 'Closes #6\n\n## 무엇을\n…', labels: [], mergeable: 'MERGEABLE', ...over })
const ctx = (over = {}) => ({ owner: 'owner', base: 'main', statuses: ALL, open: new Set([7]), ...over })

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
    expect(judge(pr({ body: 'Closes #6\n선행: #5' }), ctx({ open: new Set([5, 7]) })).reasons).toEqual(['선행 #5 이 아직 열려 있다'])
    expect(judge(pr({ body: 'Closes #6\n선행: #5' }), ctx()).group).toBe('land')
    expect(judge(pr({ mergeable: 'CONFLICTING' }), ctx()).reasons).toEqual(['충돌'])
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
  })

  it('브랜치에서 하는 커밋 · 푸시는 지나간다', () => {
    expect(blocked('git commit -m "고침"', on('ops/1-x'))).toBe(false)
    expect(blocked('git push -u origin ops/1-x', on('ops/1-x'))).toBe(false)
    expect(blocked('git push', on('ops/1-x'))).toBe(false)
    expect(blocked('git push origin workspace', on('workspace'))).toBe(false)
    expect(blocked('git push --force-with-lease origin ops/1-x', on('ops/1-x'))).toBe(false)
    expect(blocked('git push origin :ops/old', on('ops/1-x'))).toBe(false)
  })

  it('강제 푸시는 막는다', () => {
    expect(blocked('git push --force origin ops/1-x', on('ops/1-x'))).toBe(true)
    expect(blocked('git push -f', on('ops/1-x'))).toBe(true)
    expect(blocked('git push origin +ops/1-x', on('ops/1-x'))).toBe(true)
  })

  it('커밋 메시지 안의 글은 명령으로 읽지 않는다', () => {
    expect(blocked('git commit -m "문서: git push origin main 을 막는다"', on('ops/1-x'))).toBe(false)
    expect(blocked("git commit -m \"$(cat <<'EOF'\n훅 설명\n\ngit push --force 는 막는다\ngh pr merge 도 막는다\nEOF\n)\"", on('ops/1-x'))).toBe(false)
    expect(blocked("git commit -m @'\ngh pr merge 를 막는다\n'@", on('ops/1-x'))).toBe(false)
    expect(clean('git push origin "HEAD:main"')).toBe('git push origin HEAD:main')
  })

  it('병합은 sweep.mjs land 로만: gh pr merge 를 바로 부르지 못한다', () => {
    expect(blocked('gh pr merge 3 --squash', on('main'))).toBe(true)
    expect(blocked('node scripts/flow/gh.mjs pr merge 3 --merge', on('main'))).toBe(true)
    expect(blocked('gh api -X PUT repos/o/r/pulls/3/merge', on('main'))).toBe(true)
    expect(blocked('node scripts/flow/sweep.mjs land', on('main'))).toBe(false)
    expect(blocked(`${USER_OK}=1 node scripts/flow/gh.mjs pr merge 3 --merge`, on('main'))).toBe(false)
    expect(blocked(`$env:${USER_OK} = 1; node scripts/flow/gh.mjs pr merge 3 --merge`, on('main'))).toBe(false)
  })

  it('gh 활성 계정을 바꾸지 못하고, 주인이 아닌 계정으로는 gh 를 바로 부르지 못한다', () => {
    const work = on('ops/1-x', { active: () => 'work-account' })
    expect(blocked('gh auth switch --user owner', work)).toBe(true)
    expect(verdict('gh pr view 3', work)).toContain('node scripts/flow/gh.mjs pr')
    expect(blocked('gh issue create --title x', work)).toBe(true)
    expect(blocked('gh auth status', work)).toBe(false)
    expect(blocked('node scripts/flow/gh.mjs pr view 3', work)).toBe(false)
    expect(blocked('GH_TOKEN=$(gh auth token --user owner) gh pr view 3', work)).toBe(false)
    expect(blocked('$env:GH_TOKEN = (gh auth token --user owner); gh pr view 3', work)).toBe(false)
    expect(blocked('gh pr view 3', on('ops/1-x'))).toBe(false)
    expect(blocked('gh pr view 3', on('ops/1-x', { active: () => null }))).toBe(false)
  })

  it('npm 설정의 os 가 이 컴퓨터와 다르면 그냥 깔지 못한다', () => {
    const linuxConfig = on('ops/1-x', { npmOs: () => 'linux' })
    expect(verdict('npm ci', linuxConfig)).toContain('npm run setup')
    expect(blocked('npm install vite', linuxConfig)).toBe(true)
    expect(blocked('npm ci --os=win32 --cpu=x64', linuxConfig)).toBe(false)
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
