// 도장 찍기: PR 의 마지막 커밋에 깃허브 커밋 상태(flow/check · flow/review · flow/qa)를 남긴다.
// 도장은 커밋에 붙는다. 새 커밋을 올리면 도장이 없는 커밋이 마지막이 되어 관문(sweep.mjs)이 다시 닫힌다.
//
//   node scripts/flow/stamp.mjs check                     지금 체크아웃의 마지막 커밋에서 npm run check 를 돌려 결과를 찍는다
//   node scripts/flow/stamp.mjs review <PR> --pass --url <리뷰 글 주소> [--note 글]
//   node scripts/flow/stamp.mjs review <PR> --fail [--url <주소>] [--note 글]
//   node scripts/flow/stamp.mjs qa <PR> --pass --url <근거 주소> [--note 글]
//   node scripts/flow/stamp.mjs qa <PR> --na "화면과 동작을 바꾸지 않았다"
//
// --url 은 그 커밋을 본 글이어야 한다: PR 댓글이면 글 안에, 장부의 근거면 주소(자료/qa/<PR>-<커밋 앞 7자>/)에 커밋의 앞 7자가 있어야 찍힌다.
// 리뷰 · QA 도장은 그 PR 을 만든 체크아웃에서는 찍히지 않는다: 만든 손과 보는 눈을 가른다.
// 그리고 실제로 본 커밋에만 찍힌다: 본 커밋은 검사대(station/)에 올라 있는 것이고(다르면 --sha <본 커밋>),
// 그것이 PR 의 마지막 커밋이 아니면 거절한다. 보는 사이에 새 커밋이 올라왔다는 뜻이다.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { gh, ghJson, repo } from './gh.mjs'
import { STAMPS, namesCommit, sameCommit } from './judge.mjs'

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
  } catch {
    die(`깃허브에서 커밋 ${sha.slice(0, 7)} 을 찾지 못했다. 먼저 올린다 (git push).`)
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

/** 검사대(본 체크아웃 아래 station/)에 올라 있는 커밋. 검사대가 없거나 워크트리가 아니면 '' */
function stationHead() {
  const common = git('rev-parse', '--path-format=absolute', '--git-common-dir')
  const dir = common ? join(dirname(common), 'station') : ''
  if (!dir || !existsSync(dir)) return ''
  const at = (...args) => (spawnSync('git', args, { encoding: 'utf8', cwd: dir }).stdout ?? '').trim()
  const where = (p) => (process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p))
  // 지우다 만 폴더면 git 이 위로 올라가 본 체크아웃의 커밋을 돌려준다: 그건 검사대에서 본 것이 아니다
  return where(at('rev-parse', '--show-toplevel')) === where(dir) ? at('rev-parse', 'HEAD') : ''
}

/** 근거 주소가 그 커밋을 본 글인가: 주소에 커밋의 앞 7자가 있거나, PR 댓글이면 그 글에 있어야 한다 */
function evidenceNames(url, head) {
  if (namesCommit(url, head)) return true
  const m = url.match(/github\.com\/([^/]+\/[^/]+)\/(?:pull|issues)\/\d+#issuecomment-(\d+)/)
  if (!m) return false
  try {
    return namesCommit(ghJson(['api', `repos/${m[1]}/issues/comments/${m[2]}`]).body, head)
  } catch {
    return false
  }
}

function opinion(id, argv) {
  const name = STAMPS.find((s) => s.id === id).name
  const number = Number(argv[0])
  if (!number) die(`PR 번호를 준다: node scripts/flow/stamp.mjs ${id} <PR> …`)
  const flag = (f) => argv.includes(f)
  const value = (f) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : undefined)
  const pr = ghJson(['pr', 'view', String(number), '-R', repo().slug, '--json', 'number,headRefOid,headRefName'])
  if (git('branch', '--show-current') === pr.headRefName) die(`이 체크아웃은 #${number} 을 만든 자리(${pr.headRefName})다. ${name} 도장은 만든 세션이 찍지 않는다: 지휘나 리뷰 세션이 다른 체크아웃에서 찍는다.`)

  if (flag('--sha') && !/^[0-9a-f]{7,40}$/i.test(value('--sha') ?? '')) die('--sha 뒤에 본 커밋(앞 7자 이상)을 적는다.')
  const seen = value('--sha') ?? stationHead()
  if (!seen) die(`어느 커밋을 봤는지 알 수 없다 (검사대 station/ 이 없다). node scripts/flow/station.mjs ${number} 로 올려서 보거나 --sha <본 커밋> 을 준다.`)
  if (!sameCommit(pr.headRefOid, seen)) die(`본 커밋(${seen.slice(0, 7)})이 #${number} 의 마지막 커밋(${pr.headRefOid.slice(0, 7)})이 아니다. 새 커밋이 올라왔으면 node scripts/flow/station.mjs ${number} 로 다시 올려 다시 본다.`)

  const url = value('--url')
  const note = value('--note')
  const na = value('--na')
  let state, text
  if (flag('--na')) {
    if (id !== 'qa') die('--na 는 QA 에만 쓴다 (화면과 동작을 바꾸지 않은 PR).')
    if (!na || na.startsWith('--')) die('--na 뒤에 까닭을 적는다.')
    ;[state, text] = ['success', `해당 없음: ${na}`]
  } else if (flag('--pass')) {
    if (!url) die(`--pass 에는 --url 로 ${id === 'review' ? '리뷰 글(PR 댓글)' : '근거(PR 댓글이나 장부의 기록)'} 주소를 준다.`)
    ;[state, text] = ['success', `${name} 통과${note ? ` · ${note}` : ''}`]
  } else if (flag('--fail')) {
    ;[state, text] = ['failure', `${name}에서 고칠 것이 나왔다${note ? ` · ${note}` : ''}`]
  } else die('--pass · --fail · --na 가운데 하나를 준다.')

  if (url && !evidenceNames(url, pr.headRefOid)) die(`근거(${url})에 본 커밋 ${pr.headRefOid.slice(0, 7)} 이 적혀 있지 않다. 리뷰 · QA 글의 제목에는 본 커밋의 앞 7자가 들어간다: 이 커밋을 본 글의 주소를 준다.`)
  post(pr.headRefOid, id, state, text, url)
  console.log(`[도장] #${number} ${pr.headRefOid.slice(0, 7)} ${text}`)
}

const [kind, ...rest] = process.argv.slice(2)
if (kind === 'check') check()
else if (kind === 'review' || kind === 'qa') opinion(kind, rest)
else die('쓰는 법: stamp.mjs check | review <PR> --pass --url … | qa <PR> --pass --url … | qa <PR> --na "까닭"   (리뷰 · QA 는 검사대에 올린 커밋에 찍힌다. 다르면 --sha <본 커밋>)')
