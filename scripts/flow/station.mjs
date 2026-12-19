// 검사대: PR 의 마지막 커밋을 깨끗한 체크아웃(station/, 떨어진 HEAD)에 올려 둔다.
// 리뷰와 QA 는 만든 세션의 워크트리가 아니라 여기서 한다: 올라간 커밋 그대로를 보고, 도장도 여기서 찍는다.
//
//   node scripts/flow/station.mjs <PR 번호>      그 PR 의 마지막 커밋
//   node scripts/flow/station.mjs <브랜치 | 커밋>  origin 에서 받아 온 그 커밋
//
// 검사대는 하나다. 무거운 검사(npm run check · npm run shots)가 겹치지 않게 한 번에 PR 하나만 올린다.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { findBrowser } from '../lib/local.mjs'
import { ghJson, repo } from './gh.mjs'
import { install, installed } from './setup.mjs'

const run = (cwd, cmd, args) => spawnSync(cmd, args, { encoding: 'utf8', cwd })
const git = (cwd, ...args) => {
  const r = run(cwd, 'git', args)
  return r.status === 0 ? (r.stdout ?? '').trim() : ''
}
const die = (msg) => {
  console.error(`[검사대] ${msg}`)
  process.exit(1)
}

const target = process.argv[2]
if (!target) die('쓰는 법: station.mjs <PR 번호 | 브랜치 | 커밋>')

// 본 체크아웃의 자리: 어느 워크트리에서 불러도 검사대는 그 아래 station/ 하나다
const main = dirname(git(process.cwd(), 'rev-parse', '--path-format=absolute', '--git-common-dir'))
const DIR = join(main, 'station')

let sha
let label
if (/^\d+$/.test(target)) {
  const pr = ghJson(['pr', 'view', target, '-R', repo().slug, '--json', 'number,title,headRefOid,headRefName'])
  if (run(main, 'git', ['fetch', '--quiet', 'origin', `pull/${target}/head`]).status !== 0) die(`#${target} 을 받아 오지 못했다`)
  sha = pr.headRefOid
  label = `#${pr.number} ${pr.title} (${pr.headRefName})`
} else {
  run(main, 'git', ['fetch', '--quiet', 'origin'])
  sha = git(main, 'rev-parse', '--verify', '--quiet', `origin/${target}^{commit}`) || git(main, 'rev-parse', '--verify', '--quiet', `${target}^{commit}`)
  label = target
}
if (!sha || !git(main, 'cat-file', '-t', sha)) die(`커밋을 찾지 못했다: ${target}`)

if (!existsSync(DIR)) {
  const r = run(main, 'git', ['worktree', 'add', '--detach', DIR, sha])
  if (r.status !== 0) die(`검사대를 만들지 못했다: ${(r.stderr ?? '').trim()}`)
} else {
  // station/ 이 워크트리가 아니면(지우다 만 폴더 등) git 이 위로 올라가 본 체크아웃을 옮겨 버린다
  const where = (p) => (process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p))
  if (where(git(DIR, 'rev-parse', '--show-toplevel')) !== where(DIR)) die('station/ 이 검사대 워크트리가 아니다 (지우다 만 폴더일 수 있다). 그 폴더를 치우고 git worktree prune 뒤 다시 부른다.')
  if (git(DIR, 'status', '--porcelain')) die('검사대에 커밋하지 않은 것이 있다. 검사대에서는 파일을 고치지 않는다: station/ 에서 git status 를 보고 치운 뒤 다시 부른다.')
  const r = run(DIR, 'git', ['checkout', '--quiet', '--detach', sha])
  if (r.status !== 0) die(`검사대를 ${sha.slice(0, 7)} 로 옮기지 못했다: ${(r.stderr ?? '').trim()}`)
}

if (!installed(DIR)) {
  console.log('[검사대] 의존성을 깐다 (잠금 파일이 바뀌었거나 처음이다)')
  if (!install(DIR, { electron: !findBrowser() })) die('의존성을 깔지 못했다')
}
console.log(`[검사대] station/ ← ${sha.slice(0, 7)} · ${label}`)
