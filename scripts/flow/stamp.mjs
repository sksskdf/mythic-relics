// 도장 찍기: PR 의 마지막 커밋에 깃허브 커밋 상태(flow/check · flow/review · flow/qa)를 남긴다.
// 도장은 커밋에 붙는다. 새 커밋을 올리면 도장이 없는 커밋이 마지막이 되어 관문(sweep.mjs)이 다시 닫힌다.
//
//   node scripts/flow/stamp.mjs check                     지금 체크아웃의 마지막 커밋에서 npm run check 를 돌려 결과를 찍는다
//   node scripts/flow/stamp.mjs review <PR> --pass --url <리뷰 글 주소> [--note 글]
//   node scripts/flow/stamp.mjs review <PR> --fail [--url <주소>] [--note 글]
//   node scripts/flow/stamp.mjs qa <PR> --pass --url <근거 주소> [--note 글]
//   node scripts/flow/stamp.mjs qa <PR> --na "화면과 동작을 바꾸지 않았다"
//
// --url 은 그 커밋을 본 글이어야 한다: PR 댓글이면 「## 리뷰: … (<커밋 앞 7자>)」 · 「## QA: … (<커밋 앞 7자>)」 꼴의 제목 줄이 있어야 하고(리뷰 도장은 리뷰 글, QA 도장은 QA 글), 장부의 근거(QA 만)면 주소에 qa/<PR>-<커밋 앞 7자> 가 있어야 찍힌다.
// 값을 받는 인자(--sha · --url · --note · --na)는 「--url 값」과 「--url=값」을 둘 다 받는다. 모르는 인자는 거절한다.
// 리뷰 · QA 도장은 그 PR 을 만든 체크아웃에서는 찍히지 않는다: 만든 손과 보는 눈을 가른다.
// 그리고 실제로 본 커밋에만 찍힌다: 본 커밋은 검사대(station/)에 올라 있는 것이고(다르면 --sha <본 커밋>),
// 그것이 PR 의 마지막 커밋이 아니면 거절한다. 보는 사이에 새 커밋이 올라왔다는 뜻이다.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { gh, ghJson, repo } from './gh.mjs'
import { STAMPS, qaFolderNames, sameCommit, stampArgs, titleNames } from './judge.mjs'

const git = (...args) => (spawnSync('git', args, { encoding: 'utf8' }).stdout ?? '').trim()
const die = (msg) => {
  console.error(`[도장] ${msg}`)
  process.exit(1)
}
const when = () => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 16)

function post(sha, id, state, note, url) {
  const { context } = STAMPS.find((s) => s.id === id)
  const fields = ['-f', `state=${state}`, '-f', `context=${context}`, '-f', `description=${note.slice(0, 140)}`]
  if (url) fields.push('-f', `target_url=${url}`)
  gh(['api', '-X', 'POST', `repos/${repo().slug}/statuses/${sha}`, ...fields])
}

function check() {
  if (git('status', '--porcelain')) die('커밋하지 않은 것이 있다. 커밋하고 올린 뒤 다시 돌린다 (도장은 커밋에 찍힌다).')
  const sha = git('rev-parse', 'HEAD')
  // 도장은 깃허브에 있는 커밋에만 붙는다: 무거운 검사를 돌리기 전에 올라가 있는지 깃허브에 묻는다
  try {
    gh(['api', `repos/${repo().slug}/commits/${sha}`, '--silent'])
  } catch (e) {
    die(`깃허브에 커밋 ${sha.slice(0, 7)} 이 있는지 확인하지 못했다. 아직 올리지 않았으면 먼저 올린다 (git push). 올렸는데도 이러면 아래 까닭을 본다 (토큰 · 네트워크):\n${e.message}`)
  }
  const run = spawnSync('npm run check', { stdio: 'inherit', shell: true })
  if (git('rev-parse', 'HEAD') !== sha || git('status', '--porcelain')) die('검사하는 동안 커밋이나 파일이 바뀌었다. 다시 돌린다.')
  const ok = run.status === 0
  try {
    post(sha, 'check', ok ? 'success' : 'failure', `npm run check ${ok ? '통과' : '실패'} · ${process.platform} · ${when()}`)
  } catch (e) {
    die(`도장을 찍지 못했다. 이 커밋을 올렸는지 본다 (${sha.slice(0, 7)}): ${e.message}`)
  }
  console.log(`[도장] ${sha.slice(0, 7)} 검사 ${ok ? '통과' : '실패'}`)
  process.exit(ok ? 0 : 1)
}

/** 검사대(본 체크아웃 아래 station/)에 올라 있는 커밋: { sha, broken }. 검사대가 없으면 sha 는 '', 있는데 워크트리가 아니면 broken 도 true */
function stationHead() {
  const common = git('rev-parse', '--path-format=absolute', '--git-common-dir')
  const dir = common ? join(dirname(common), 'station') : ''
  if (!dir || !existsSync(dir)) return { sha: '', broken: false }
  const at = (...args) => (spawnSync('git', args, { encoding: 'utf8', cwd: dir }).stdout ?? '').trim()
  const where = (p) => (process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p))
  // 지우다 만 폴더면 git 이 위로 올라가 본 체크아웃의 커밋을 돌려준다: 그건 검사대에서 본 것이 아니다
  return where(at('rev-parse', '--show-toplevel')) === where(dir) ? { sha: at('rev-parse', 'HEAD'), broken: false } : { sha: '', broken: true }
}

/**
 * 근거 주소가 그 커밋을 본 글인가.
 * PR 댓글이면 그 글의 「## 리뷰: … (<앞 7자>)」 · 「## QA: … (<앞 7자>)」 제목 줄로만 가린다(주소 글자는 견주지 않는다).
 * 댓글이 아니면 QA 도장만, 장부의 근거 폴더(qa/<PR>-<앞 7자>)를 가리키는지로 가린다
 */
function evidenceNames(url, head, id, number) {
  const m = url.match(/github\.com\/([^/]+\/[^/]+)\/(?:pull|issues)\/\d+#issuecomment-(\d+)/)
  if (m) {
    let body
    try {
      body = ghJson(['api', `repos/${m[1]}/issues/comments/${m[2]}`]).body
    } catch (e) {
      die(`근거 댓글을 읽지 못했다 (${url}): ${e.message}`)
    }
    return titleNames(body, head, id)
  }
  return id === 'qa' && qaFolderNames(url, number, head)
}

function opinion(id, argv) {
  const a = stampArgs(id, argv)
  if (a.error) die(a.error)
  const name = STAMPS.find((s) => s.id === id).name
  const { number, url, note, na } = a
  const pr = ghJson(['pr', 'view', String(number), '-R', repo().slug, '--json', 'number,headRefOid,headRefName'])
  if (git('branch', '--show-current') === pr.headRefName) die(`이 체크아웃은 #${number} 을 만든 자리(${pr.headRefName})다. ${name} 도장은 만든 세션이 찍지 않는다: 지휘나 리뷰 세션이 다른 체크아웃에서 찍는다.`)

  let seen = a.sha
  if (!seen) {
    const station = stationHead()
    if (station.broken) die(`검사대 station/ 이 워크트리가 아니다 (지우다 만 폴더일 수 있다). 그 폴더를 치우고 git worktree prune 뒤 node scripts/flow/station.mjs ${number} 로 다시 올리거나 --sha <본 커밋> 을 준다.`)
    seen = station.sha
  }
  if (!seen) die(`어느 커밋을 봤는지 알 수 없다 (검사대 station/ 이 없다). node scripts/flow/station.mjs ${number} 로 올려서 보거나 --sha <본 커밋> 을 준다.`)
  if (!sameCommit(pr.headRefOid, seen)) die(`본 커밋(${seen.slice(0, 7)})이 #${number} 의 마지막 커밋(${pr.headRefOid.slice(0, 7)})이 아니다. 새 커밋이 올라왔으면 node scripts/flow/station.mjs ${number} 로 다시 올려 다시 본다.`)

  let state, text
  if (na) [state, text] = ['success', `해당 없음: ${na}`]
  else if (a.pass) [state, text] = ['success', `${name} 통과${note ? ` · ${note}` : ''}`]
  else if (a.fail) [state, text] = ['failure', `${name}에서 고칠 것이 나왔다${note ? ` · ${note}` : ''}`]
  else die('--pass · --fail · --na 가운데 하나를 준다.')

  const short = pr.headRefOid.slice(0, 7)
  if (url && !evidenceNames(url, pr.headRefOid, id, number)) die(`근거(${url})가 본 커밋 ${short} 을 본 글이 아니다. PR 댓글이면 「## ${name}: … (${short})」 꼴의 제목 줄이 있어야 하고, 장부의 근거(QA 만)면 주소에 qa/${number}-${short} 가 있어야 한다.`)
  post(pr.headRefOid, id, state, text, url)
  console.log(`[도장] #${number} ${pr.headRefOid.slice(0, 7)} ${text}`)
}

const [kind, ...rest] = process.argv.slice(2)
if (kind === 'check') check()
else if (kind === 'review' || kind === 'qa') opinion(kind, rest)
else die('쓰는 법: stamp.mjs check | review <PR> --pass --url … | qa <PR> --pass --url … | qa <PR> --na "까닭"   (리뷰 · QA 는 검사대에 올린 커밋에 찍힌다. 다르면 --sha <본 커밋> · 값은 --url 값 · --url=값 둘 다)')
