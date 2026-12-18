// 이 체크아웃(워크트리)을 일할 수 있게 채비한다: npm run setup [-- --electron]
//
// 1) 의존성을 이 컴퓨터에 맞게 깐다. npm 설정에 os=linux 같은 값이 있으면 그냥 깐 node_modules 에는 다른 플랫폼의
//    네이티브 바인딩이 들어가 빌드가 깨진다. 그래서 지금 플랫폼을 --os · --cpu 로 준다.
//    Electron 실행 파일(100MB 남짓)은 --electron 을 줄 때만 받는다: 검사와 스크린숏은 깔린 크롬으로 돈다.
// 2) 저장소의 본 체크아웃이면 장부(workspace 브랜치)를 workspace/ 워크트리로 꺼내 둔다.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const git = (cwd, ...args) => {
  const r = spawnSync('git', args, { encoding: 'utf8', cwd })
  return r.status === 0 ? (r.stdout ?? '').trim() : ''
}

/** package-lock.json 의 지문. 깔아 둔 것이 지금 잠금 파일과 같은지 볼 때 쓴다 */
const lockHash = (dir) => createHash('sha256').update(readFileSync(join(dir, 'package-lock.json'))).digest('hex')
const MARK = join('node_modules', '.flow-lock')

/** dir 의 node_modules 가 지금 잠금 파일로 깐 것인가 */
export function installed(dir) {
  const mark = join(dir, MARK)
  return existsSync(mark) && readFileSync(mark, 'utf8').trim() === `${process.platform}-${process.arch}-${lockHash(dir)}`
}

/** dir 에 의존성을 깐다. 돌려주는 것: 성공했는가 */
export function install(dir, { electron = false } = {}) {
  const env = electron ? process.env : { ...process.env, ELECTRON_SKIP_BINARY_DOWNLOAD: '1' }
  const run = spawnSync('npm', ['ci', `--os=${process.platform}`, `--cpu=${process.arch}`], { stdio: 'inherit', shell: true, env, cwd: dir })
  if (run.status !== 0) return false
  writeFileSync(join(dir, MARK), `${process.platform}-${process.arch}-${lockHash(dir)}\n`)
  return true
}

/** 본 체크아웃이면 장부 워크트리(workspace/)를 꺼낸다. 돌려주는 것: 한 일을 적은 한 줄 (없으면 '') */
export function ledgerWorktree(dir) {
  const top = git(dir, 'rev-parse', '--show-toplevel')
  const linked = git(dir, 'rev-parse', '--path-format=absolute', '--git-dir') !== git(dir, 'rev-parse', '--path-format=absolute', '--git-common-dir')
  if (!top || linked || existsSync(join(top, 'workspace'))) return ''
  if (!git(top, 'rev-parse', '--verify', '--quiet', 'refs/remotes/origin/workspace')) return ''
  const local = git(top, 'rev-parse', '--verify', '--quiet', 'refs/heads/workspace')
  const args = local ? ['worktree', 'add', 'workspace', 'workspace'] : ['worktree', 'add', '--track', '-b', 'workspace', 'workspace', 'origin/workspace']
  const r = spawnSync('git', args, { encoding: 'utf8', cwd: top })
  return r.status === 0 ? '장부를 workspace/ 에 꺼냈다 (workspace 브랜치).' : `장부 워크트리를 만들지 못했다: ${(r.stderr ?? '').trim()}`
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const electron = process.argv.includes('--electron')
  const ok = install(process.cwd(), { electron })
  if (ok) console.log(`의존성을 ${process.platform}/${process.arch} 용으로 깔았다${electron ? '' : ' (Electron 창이 필요하면 npm run setup -- --electron)'}.`)
  const note = ok ? ledgerWorktree(process.cwd()) : ''
  if (note) console.log(note)
  process.exit(ok ? 0 : 1)
}
