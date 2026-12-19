// 셸 명령을 보고 막을 것을 가린다 (훅 hook.mjs 가 부른다). 입출력이 없다 (시험: tests/flow.test.mjs).
// Bash 와 PowerShell 양쪽 글을 본다. 실수를 잡는 그물이지 뚫지 못할 벽이 아니다: 못 읽는 꼴은 지나간다
// (sh -c "…" 안, 변수에 담아 부르는 명령, graphql 로 하는 병합처럼 일부러 돌아가는 꼴은 잡지 않는다). 규칙의 원본은 CLAUDE.md.

/** 사용자가 그 병합을 직접 허락했을 때만 명령 앞에 붙이는 표시. 병합 막기 하나만 푼다 */
export const USER_OK = 'FLOW_USER_OK'

/** gh 가운데 저장소를 읽고 쓰는 하위 명령 (계정이 맞아야 하는 것) */
const GH_REPO_CMDS = ['pr', 'issue', 'api', 'repo', 'release', 'label', 'run', 'workflow', 'search', 'gist', 'project', 'secret', 'variable', 'ruleset', 'cache', 'browse']

/** 여러 낱말을 싼 따옴표 글이 있던 자리 (\u0001번호\u0001) */
const HOLE = /\u0001(\d+)\u0001/g

/**
 * 글(커밋 메시지 · here 문서)을 걷어 낸 명령과, 걷어 낸 글의 목록.
 * 낱말 하나를 싼 따옴표는 벗기고, 여러 낱말을 싼 따옴표는(줄이 넘어가도) 글로 보고 자리만 남긴다.
 */
function strip(command) {
  const src = String(command ?? '')
    .replace(/<<-?\s*(['"]?)(\w+)\1[\s\S]*?\n\s*\2\b/g, ' ') // bash here 문서
    .replace(/@(['"])[\s\S]*?\n\1@/g, ' ') // PowerShell here 문자열
    .replace(/[`\\]\r?\n/g, ' ') // 줄 잇기
  const quoted = []
  let text = ''
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (ch === '\\' && (src[i + 1] === '"' || src[i + 1] === "'")) {
      text += src[++i]
      continue
    }
    // 낱말 머리의 # 부터 줄 끝까지는 주석이다 (주소 안의 #issuecomment 는 낱말 가운데라 남는다)
    if (ch === '#' && (i === 0 || /\s/.test(src[i - 1]))) {
      while (i + 1 < src.length && src[i + 1] !== '\n') i++
      continue
    }
    if (ch !== '"' && ch !== "'") {
      text += ch
      continue
    }
    let j = i + 1
    while (j < src.length && src[j] !== ch) j += ch === '"' && (src[j] === '\\' || src[j] === '`') ? 2 : 1
    if (j >= src.length) {
      text += ch // 닫는 따옴표가 없다: 글자로 둔다
      continue
    }
    const inner = src.slice(i + 1, j)
    if (/\s/.test(inner)) text += `\u0001${quoted.push(inner) - 1}\u0001`
    else text += inner
    i = j
  }
  return { text, quoted }
}

/** 글을 걷어 낸 명령 (걷어 낸 자리는 "") */
export const clean = (command) => strip(command).text.replace(HOLE, '""')

/** 명령을 && || ; | & 줄바꿈으로 나눈 조각 */
export const pieces = (text) =>
  String(text ?? '')
    .split(/&&|\|\||[;|&\n]/)
    .map((s) => s.trim())
    .filter(Boolean)

const isAbs = (p) => /^(?:[\\/~]|[A-Za-z]:)/.test(p)
const under = (base, p) => (!base || isAbs(p) ? p : `${base}/${p}`)
/** 이름이 name 인 실행 파일을 부르는 낱말인가 (경로와 .exe 를 허용) */
const calls = (word, name) => new RegExp(`(?:^|[\\\\/])${name}$`, 'i').test(word ?? '')

/**
 * 막을 까닭을 돌려준다. 막을 것이 없으면 null.
 * ctx: {
 *   base: 기본 브랜치, owner: 저장소 주인, platform: process.platform,
 *   branchAt(dir | null): 그 폴더(없으면 세션의 폴더)의 브랜치, active(): gh 활성 계정 | null, npmOs(): npm 설정의 os | null
 * }
 */
export function verdict(command, ctx) {
  const { text, quoted } = strip(command)
  const flat = text.replace(HOLE, '""')
  /** 따옴표 글 하나로 된 낱말이면 그 글을 돌려준다 (경로를 읽을 때만 쓴다) */
  const real = (word) => {
    const m = (word ?? '').match(/^\u0001(\d+)\u0001$/)
    return m ? quoted[Number(m[1])] : (word ?? '')
  }
  // 명령 안에서 cd 로 옮겨 간 폴더를 따라간다 (null 은 세션의 폴더). 괄호 안에서 옮긴 것은 괄호를 나오면 되돌린다
  let dir = null
  const stack = []
  for (const piece of pieces(text)) {
    const all = piece.replace(/[(){}`]/g, ' $& ').split(/\s+/).filter(Boolean)
    for (const w of all) if (w === '(') stack.push(dir)
    const words = plain(all)
    if (words.length) words[0] = real(words[0])

    const go = move(all, real)
    if (go === 'back') dir = stack.pop() ?? null
    else if (go) {
      if (go.push) stack.push(dir)
      if (go.to) dir = under(dir, go.to)
    } else {
      const why = git(words, dir, real, ctx) ?? gh(words, piece, flat, ctx) ?? npm(words, ctx)
      if (why) return why
    }
    for (const w of all) if (w === ')') dir = stack.pop() ?? null
  }
  return null
}

const MARK = /^[(){}`$]$/
/** 괄호 같은 기호와 방향 바꾸기(> 파일 · 2>/dev/null)를 뺀 낱말 */
function plain(all) {
  const out = []
  for (let i = 0; i < all.length; i++) {
    if (/^\d*[<>]{1,2}$/.test(all[i])) i++
    else if (!MARK.test(all[i]) && !/^\d*[<>]/.test(all[i])) out.push(all[i])
  }
  return out
}

/** cd · pushd · Set-Location 이면 { to: 옮겨 갈 폴더(못 읽으면 없음), push }, popd 면 'back', 그 밖에는 null */
function move(all, real) {
  const at = all.findIndex((w) => !MARK.test(w))
  const cmd = (all[at] ?? '').toLowerCase()
  if (cmd === 'popd' || cmd === 'pop-location') return 'back'
  if (!['cd', 'chdir', 'pushd', 'sl', 'set-location', 'push-location'].includes(cmd)) return null
  const rest = all.slice(at + 1).filter((w) => w !== ')' && w !== '}')
  const target = real(rest.find((w) => !/^-\w/.test(w) && w !== '--') ?? '')
  // 변수 · $(…) · 「-」처럼 어디인지 모르는 곳이면 옮기지 않은 것으로 본다
  const known = target && !rest.some((w) => MARK.test(w)) && !/[$%]|^-$/.test(target)
  return { to: known ? target : undefined, push: cmd.startsWith('push') }
}

/** 값을 따로 받는 git 공통 옵션과 push 옵션 */
const GIT_VALUE_OPTS = ['-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--super-prefix', '--config-env']
const PUSH_VALUE_OPTS = ['-o', '--push-option', '--receive-pack', '--exec', '--repo']

function git(words, cwd, real, ctx) {
  for (let i = 0; i < words.length; i++) {
    if (!calls(words[i], 'git(?:\\.exe)?')) continue
    let dir = cwd
    let k = i + 1
    for (; k < words.length && words[k].startsWith('-'); k++) {
      if (words[k] === '-C') dir = under(dir, real(words[++k]))
      else if (GIT_VALUE_OPTS.includes(words[k])) k++
    }
    const sub = words[k]
    if (sub !== 'push' && sub !== 'commit') continue
    if (words.slice(k + 1).some((w) => w === '--help' || w === '-h')) continue // 도움말
    const onBase = () => ctx.branchAt(dir) === ctx.base
    if (sub === 'commit') {
      if (onBase()) return `${ctx.base} 에 직접 커밋하지 않는다. 워크트리의 브랜치에서 커밋하고 PR 로 넣는다.`
      continue
    }

    const flags = []
    const plain = []
    for (let a = k + 1; a < words.length; a++) {
      const w = words[a]
      if (!w.startsWith('-')) plain.push(w)
      else {
        flags.push(w)
        if (PUSH_VALUE_OPTS.includes(w)) a++
      }
    }
    // -f 는 -fu 처럼 다른 짧은 옵션과 붙여 쓸 수 있다. --force-with-lease 와 --force-if-includes 는 지나간다
    const forced = flags.some((f) => f === '--force' || f === '--mirror' || /^-[unvqd46]*f[unvqd46f]*$/.test(f)) || plain.some((r) => r.startsWith('+'))
    if (forced) return '강제 푸시(--force · -f · --mirror · +ref)는 하지 않는다. 리베이스한 자기 브랜치에만 --force-with-lease 를 쓴다.'
    // 첫 낱말은 원격 이름이다 (--repo 로 원격을 줬으면 처음부터 ref)
    const refs = plain.slice(flags.some((f) => f.startsWith('--repo')) ? 0 : 1)
    const toBase = (r) => {
      const dst = r.split(':').pop()
      return dst === ctx.base || dst === `refs/heads/${ctx.base}` || (dst === 'HEAD' && onBase())
    }
    const all = flags.some((f) => f === '--all' || f === '--branches')
    // ref 없이 --tags 만 주면 태그만 올라간다
    if (all || (refs.length ? refs.some(toBase) : !flags.includes('--tags') && onBase())) return `${ctx.base} 에 직접 푸시하지 않는다${all ? ' (--all 은 로컬의 것을 다 올린다)' : ''}. 브랜치를 올리고 PR 로 넣는다.`
  }
  return null
}

/** 옵션(과 -R · --repo 의 값)을 건너뛴 앞의 두 낱말: gh pr -R o/r merge 3 → ['pr', 'merge'] */
function ghPath(words) {
  const out = []
  for (let i = 0; i < words.length && out.length < 2; i++) {
    if (words[i] === '-R' || words[i] === '--repo') i++
    else if (!words[i].startsWith('-')) out.push(words[i].toLowerCase())
  }
  return out
}

function gh(words, piece, flat, ctx) {
  const allowed = new RegExp(`\\b${USER_OK}\\s*=`).test(flat)
  const refuse = `병합은 지휘 세션이 \`node scripts/flow/sweep.mjs land <PR 번호>\` 로만 한다 (도장 셋이 마지막 커밋에 있어야 들어간다). 사용자가 그 병합을 직접 허락했으면 명령 앞에 ${USER_OK}=1 을 둔다.`
  // API 로 하는 병합은 PUT 이다 (같은 주소의 GET 은 병합됐는지 묻는 것이라 지나간다)
  const apiMerge = /pulls\/\d+\/merge\b/.test(piece) && words.some((w) => /^(?:-X|--method=|--request=|-method:)?put$/i.test(w))
  // gh 를 거치지 않고 API 를 바로 부르는 병합
  if (!allowed && apiMerge && words.some((w) => /^(?:curl(?:\.exe)?|irm|iwr|invoke-restmethod|invoke-webrequest)$/i.test(w))) return refuse
  for (let i = 0; i < words.length; i++) {
    const wrapper = calls(words[i], 'gh\\.mjs')
    if (!wrapper && !calls(words[i], 'gh(?:\\.exe)?')) continue
    const rest = words.slice(i + 1)
    const [cmd, sub] = ghPath(rest)
    const help = rest.includes('--help') || rest.includes('-h')
    if (((cmd === 'pr' && sub === 'merge') || apiMerge) && !help && !allowed) return refuse
    if (cmd === 'auth' && sub === 'switch') return 'gh 활성 계정은 바꾸지 않는다: 이 컴퓨터의 다른 프로젝트 세션이 그 계정으로 돌고 있다. 이 저장소에서는 `node scripts/flow/gh.mjs <gh 인자>` 로 부른다.'
    if (wrapper || help || !GH_REPO_CMDS.includes(cmd) || /\bGH_TOKEN\s*=/.test(flat)) continue
    const active = ctx.active()
    if (active && active.toLowerCase() !== String(ctx.owner).toLowerCase()) return `지금 gh 활성 계정은 ${active} 이고 이 저장소의 주인은 ${ctx.owner} 다. 그대로 부르면 남의 이름으로 읽고 쓴다. \`node scripts/flow/gh.mjs ${cmd} …\` 로 부른다.`
  }
  return null
}

function npm(words, ctx) {
  const i = words.findIndex((w) => calls(w, 'npm(?:\\.cmd)?'))
  if (i < 0 || !['ci', 'install', 'i', 'add'].includes(words[i + 1])) return null
  const at = words.findIndex((w) => /^--os(?:=|$)/.test(w))
  const given = at < 0 ? null : words[at].includes('=') ? words[at].split('=')[1] : words[at + 1]
  const os = given ?? ctx.npmOs()
  if (!os || os === ctx.platform) return null
  return `${given ? `--os=${given} 로` : `이 컴퓨터의 npm 설정은 os=${os} 라 그대로`} 깔면 ${ctx.platform} 용 바인딩이 빠져 빌드가 깨진다. \`npm run setup\` 을 쓴다 (패키지를 더할 때는 --os=${ctx.platform} 을 붙인다).`
}
