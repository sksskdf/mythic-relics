// 셸 명령을 보고 막을 것을 가린다 (훅 hook.mjs 가 부른다). 입출력이 없다 (시험: tests/flow.test.mjs).
// Bash 와 PowerShell 양쪽 글을 본다. 정밀한 해석기가 아니라 흔한 꼴을 잡는 그물이다: 못 읽는 꼴은 지나간다. 규칙의 원본은 CLAUDE.md.

/** 사용자가 그 병합을 직접 허락했을 때만 명령 앞에 붙이는 표시. 병합 막기 하나만 푼다 */
export const USER_OK = 'FLOW_USER_OK'

/** gh 가운데 저장소를 읽고 쓰는 하위 명령 (계정이 맞아야 하는 것) */
const GH_REPO_CMDS = ['pr', 'issue', 'api', 'repo', 'release', 'label', 'run', 'workflow', 'search', 'gist', 'project', 'secret', 'variable', 'ruleset', 'cache', 'browse']

/** 글(커밋 메시지 · here 문서)을 걷어 낸 명령. 낱말 하나를 싼 따옴표는 벗기고, 여러 낱말을 싼 따옴표는 글로 보고 비운다 */
export function clean(command) {
  return String(command ?? '')
    .replace(/<<-?\s*(['"]?)(\w+)\1[\s\S]*?\n\s*\2\b/g, ' ')
    .replace(/@(['"])[\s\S]*?\n\1@/g, ' ')
    .replace(/(["'])((?:(?!\1)[^\n])*)\1/g, (_, _q, inner) => (/\s/.test(inner) ? '""' : inner))
}

/** 명령을 && || ; | 줄바꿈으로 나눈 조각 */
export const pieces = (text) =>
  String(text ?? '')
    .split(/&&|\|\||[;|\n]/)
    .map((s) => s.trim())
    .filter(Boolean)

/**
 * 막을 까닭을 돌려준다. 막을 것이 없으면 null.
 * ctx: {
 *   base: 기본 브랜치, owner: 저장소 주인, platform: process.platform,
 *   branchAt(dir | null): 그 폴더(없으면 지금 폴더)의 브랜치, active(): gh 활성 계정 | null, npmOs(): npm 설정의 os | null
 * }
 */
export function verdict(command, ctx) {
  const text = clean(command)
  for (const piece of pieces(text)) {
    const why = git(piece, ctx) ?? gh(piece, text, ctx) ?? npm(piece, ctx)
    if (why) return why
  }
  return null
}

function git(piece, ctx) {
  const m = piece.match(/(?:^|[\s(&])git(?:\.exe)?((?:\s+-[cC]\s+\S+)*)\s+(push|commit)\b(.*)$/)
  if (!m) return null
  const dir = m[1].match(/-C\s+(\S+)/)?.[1] ?? null
  const args = m[3].trim().split(/\s+/).filter(Boolean)
  const onBase = () => ctx.branchAt(dir) === ctx.base
  if (m[2] === 'commit') return onBase() ? `${ctx.base} 에 직접 커밋하지 않는다. 워크트리의 브랜치에서 커밋하고 PR 로 넣는다.` : null
  const refs = args.filter((a) => !a.startsWith('-')).slice(1)
  if (args.some((a) => a === '-f' || /^--force(?!-with-lease)/.test(a)) || refs.some((r) => r.startsWith('+'))) return '강제 푸시(--force · +ref)는 하지 않는다. 리베이스한 자기 브랜치에만 --force-with-lease 를 쓴다.'
  const toBase = refs.length ? refs.some((r) => r === ctx.base || new RegExp(`:(?:refs/heads/)?${ctx.base}$`).test(r) || (r === 'HEAD' && onBase())) : onBase()
  return toBase ? `${ctx.base} 에 직접 푸시하지 않는다. 브랜치를 올리고 PR 로 넣는다.` : null
}

function gh(piece, text, ctx) {
  const allowed = new RegExp(`\\b${USER_OK}\\s*=`).test(text)
  const merge = /pulls\/\d+\/merge\b/.test(piece) || /gh(?:\.exe|\.mjs)?["']?\s+pr\s+merge\b/.test(piece)
  if (merge && !allowed) return `병합은 지휘 세션이 \`node scripts/flow/sweep.mjs land\` 로만 한다 (도장 셋이 마지막 커밋에 있어야 들어간다). 사용자가 그 병합을 직접 허락했으면 명령 앞에 ${USER_OK}=1 을 둔다.`
  const m = piece.match(/(?:^|[\s(&])gh(?:\.exe)?\s+([a-z-]+)(?:\s+([a-z-]+))?/)
  if (!m) return null
  if (m[1] === 'auth' && m[2] === 'switch') return 'gh 활성 계정은 바꾸지 않는다: 이 컴퓨터의 다른 프로젝트 세션이 그 계정으로 돌고 있다. 이 저장소에서는 `node scripts/flow/gh.mjs <gh 인자>` 로 부른다.'
  if (!GH_REPO_CMDS.includes(m[1]) || /\bGH_TOKEN\s*=/.test(text)) return null
  const active = ctx.active()
  return active && active !== ctx.owner ? `지금 gh 활성 계정은 ${active} 이고 이 저장소의 주인은 ${ctx.owner} 다. 그대로 부르면 남의 이름으로 읽고 쓴다. \`node scripts/flow/gh.mjs ${m[1]} …\` 로 부른다.` : null
}

function npm(piece, ctx) {
  if (!/(?:^|[\s(&])npm(?:\.cmd)?\s+(?:ci|install|i)\b/.test(piece) || /--os[=\s]/.test(piece)) return null
  const os = ctx.npmOs()
  return os && os !== ctx.platform ? `이 컴퓨터의 npm 설정은 os=${os} 라 그대로 깔면 ${ctx.platform} 용 바인딩이 빠져 빌드가 깨진다. \`npm run setup\` 을 쓴다 (패키지를 더할 때는 --os=${ctx.platform} 을 붙인다).` : null
}
