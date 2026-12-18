// 이 저장소의 주인 계정으로 gh 를 부른다.
// 컴퓨터의 gh 활성 계정이 저장소 주인이 아닐 수 있다(다른 프로젝트가 그 계정으로 돌고 있다).
// 활성 계정은 바꾸지 않고(gh auth switch 금지), 부를 때만 주인 계정의 토큰을 넣는다.
// 쓰는 법: node scripts/flow/gh.mjs pr view 12   (gh 와 같은 인자)
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', ...opts })

let repoCache
/** origin 주소에서 읽은 { owner, name, slug } */
export function repo() {
  if (repoCache) return repoCache
  const url = (run('git', ['remote', 'get-url', 'origin']).stdout ?? '').trim()
  const m = url.match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/)
  if (!m) throw new Error(`origin 이 GitHub 주소가 아니다: ${url || '(없음)'}`)
  repoCache = { owner: m[1], name: m[2], slug: `${m[1]}/${m[2]}` }
  return repoCache
}

let envCache
/** gh 를 부를 때 쓸 환경. 토큰이 이미 주어졌으면(CI) 그대로, 아니면 주인 계정의 토큰을 찾아 넣는다 */
export function ghEnv() {
  if (envCache) return envCache
  if (process.env.GH_TOKEN || process.env.GITHUB_TOKEN) return (envCache = process.env)
  const t = run('gh', ['auth', 'token', '--user', repo().owner])
  const token = t.status === 0 ? (t.stdout ?? '').trim() : ''
  envCache = token ? { ...process.env, GH_TOKEN: token } : process.env
  return envCache
}

/** gh 를 불러 stdout 을 돌려준다. 실패하면 던진다 */
export function gh(args, { input } = {}) {
  const r = run('gh', args, { env: ghEnv(), input, maxBuffer: 64 * 1024 * 1024 })
  if (r.error) throw new Error(`gh 를 부르지 못했다: ${r.error.message}`)
  if (r.status !== 0) throw new Error(`gh ${args.slice(0, 3).join(' ')} 실패: ${(r.stderr || r.stdout || '').trim()}`)
  return r.stdout
}

/** gh 의 JSON 출력을 읽는다 */
export const ghJson = (args, opts) => JSON.parse(gh(args, opts) || 'null')

// 바로 부르면 인자를 gh 에 그대로 넘긴다
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const r = spawnSync('gh', process.argv.slice(2), { stdio: 'inherit', env: ghEnv() })
  process.exit(r.status ?? 1)
}
