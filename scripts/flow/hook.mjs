// 훅 진입점 (.claude/settings.json).
// PreToolUse(Bash · PowerShell): 명령을 guard.mjs 로 가려, 막을 것이면 까닭을 돌려주고 종료 코드 2.
// SessionStart: 지금 브랜치와 장부의 「진행 상태」, 이 컴퓨터에서 걸리는 것을 세션에 넣는다.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { verdict } from './guard.mjs'

const TAG = '[작업 흐름]'
/** 진행 상태 장부가 있는 브랜치와 파일 */
const LEDGER = { branch: 'workspace', file: '장부.md' }

const sh = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', cwd })
  return r.status === 0 ? (r.stdout ?? '').trim() : ''
}
/** npm 설정의 os (없으면 null). npm 은 윈도우에서 npm.cmd 라 셸을 거쳐 한 줄로 부른다 */
const npmOs = (cwd) => {
  const r = spawnSync('npm config get os', { encoding: 'utf8', cwd, shell: true })
  const v = r.status === 0 ? (r.stdout ?? '').trim() : ''
  return v && v !== 'null' && v !== 'undefined' ? v : null
}

let input = {}
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}')
} catch {}
const cwd = input.cwd || process.cwd()
const git = (...args) => sh('git', args, cwd)

/** 기본 브랜치: origin/HEAD 가 가리키는 것, 모르면 main */
const baseBranch = () => git('symbolic-ref', '--short', 'refs/remotes/origin/HEAD').replace(/^origin\//, '') || 'main'
const owner = () => git('remote', 'get-url', 'origin').match(/github\.com[:/]([^/]+)\//)?.[1] ?? ''
/** gh 활성 계정 (gh 가 없거나 로그인하지 않았으면 null). 설정에서 읽는다: 네트워크를 타지 않아 빠르고 흔들리지 않는다 */
function activeAccount() {
  const local = sh('gh', ['config', 'get', 'user', '-h', 'github.com'])
  if (local) return local
  // 옛 gh: 설정에 없으면 gh auth status 의 글에서 읽는다
  const out = spawnSync('gh', ['auth', 'status'], { encoding: 'utf8' })
  const lines = `${out.stdout ?? ''}\n${out.stderr ?? ''}`.split('\n')
  const i = lines.findIndex((l) => /Active account:\s*true/.test(l))
  for (let k = i; k >= 0; k--) {
    const m = lines[k].match(/account\s+(\S+)/)
    if (m) return m[1]
  }
  return null
}

/** 명령에 적힌 경로를 이 컴퓨터의 경로로: Git Bash 의 /c/Users/… 와 ~ */
function localPath(p) {
  const drive = process.platform === 'win32' ? p.match(/^\/([a-zA-Z])(\/.*)?$/) : null
  if (drive) return `${drive[1]}:${drive[2] ?? '/'}`
  return /^~(?:[\\/]|$)/.test(p) ? join(homedir(), p.slice(1)) : p
}

if (input.hook_event_name === 'PreToolUse') {
  const why = verdict(input.tool_input?.command ?? '', {
    base: baseBranch(),
    owner: owner(),
    platform: process.platform,
    branchAt: (dir) => sh('git', ['branch', '--show-current'], dir ? resolve(cwd, localPath(dir)) : cwd),
    active: activeAccount,
    npmOs: () => npmOs(cwd),
  })
  if (why) {
    console.error(`${TAG} ${why}`)
    process.exit(2)
  }
}

if (input.hook_event_name === 'SessionStart') {
  const out = []
  const dirty = git('status', '--porcelain').split('\n').filter(Boolean).length
  out.push(`${TAG} 브랜치 ${git('branch', '--show-current') || '(떨어진 HEAD)'}${dirty ? ` · 커밋하지 않은 파일 ${dirty}` : ''}`)

  // 장부: 받아 둔 원격 것을 읽는다 (여기서 fetch 하지 않는다)
  const ledger = git('show', `origin/${LEDGER.branch}:${LEDGER.file}`) || git('show', `${LEDGER.branch}:${LEDGER.file}`)
  if (ledger) {
    const lines = ledger.split('\n')
    const from = lines.findIndex((l) => /^## .*진행 상태/.test(l))
    const rest = lines.slice(from + 1)
    const to = rest.findIndex((l) => /^## /.test(l))
    const part = (to < 0 ? rest : rest.slice(0, to)).join('\n').trim().split('\n')
    out.push(`장부(${LEDGER.branch} 브랜치 ${LEDGER.file})의 「진행 상태」 — 마지막으로 받아 온 것:`, ...part.slice(0, 45), ...(part.length > 45 ? ['… (나머지는 장부에서)'] : []))
  } else out.push(`장부를 읽지 못했다: git fetch origin ${LEDGER.branch} 뒤 git show origin/${LEDGER.branch}:${LEDGER.file}`)

  // 이 컴퓨터에서 걸리는 것
  const warn = []
  const mail = git('config', 'user.email')
  if (mail && !/noreply/.test(mail)) warn.push(`커밋 작성자 메일이 ${mail} 다. 공개 저장소에 남으니 이 저장소 설정(git config --local user.email)을 본다.`)
  const who = activeAccount()
  if (who && owner() && who !== owner()) warn.push(`gh 활성 계정(${who})이 저장소 주인(${owner()})이 아니다. gh 는 \`node scripts/flow/gh.mjs …\` 로 부르고, gh auth switch 는 하지 않는다.`)
  const bindings = join(cwd, 'node_modules', '@rolldown')
  if (!existsSync(join(cwd, 'node_modules'))) warn.push('의존성이 없다: npm run setup')
  else if (existsSync(bindings) && !readdirSync(bindings).some((d) => d.startsWith(`binding-${process.platform}`))) warn.push(`node_modules 에 ${process.platform} 용 바인딩이 없다: npm run setup`)
  if (warn.length) out.push('주의:', ...warn.map((w) => `- ${w}`))
  console.log(out.join('\n'))
}
process.exit(0)
