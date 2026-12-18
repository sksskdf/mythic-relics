// 도장 찍기: PR 의 마지막 커밋에 깃허브 커밋 상태(flow/check · flow/review · flow/qa)를 남긴다.
// 도장은 커밋에 붙는다. 새 커밋을 올리면 도장이 없는 커밋이 마지막이 되어 관문(sweep.mjs)이 다시 닫힌다.
//
//   node scripts/flow/stamp.mjs check                     지금 체크아웃의 마지막 커밋에서 npm run check 를 돌려 결과를 찍는다
//   node scripts/flow/stamp.mjs review <PR> --pass --url <리뷰 글 주소> [--note 글]
//   node scripts/flow/stamp.mjs review <PR> --fail [--url <주소>] [--note 글]
//   node scripts/flow/stamp.mjs qa <PR> --pass --url <근거 주소> [--note 글]
//   node scripts/flow/stamp.mjs qa <PR> --na "화면과 동작을 바꾸지 않았다"
//
// 리뷰 · QA 도장은 그 PR 을 만든 체크아웃에서는 찍히지 않는다: 만든 손과 보는 눈을 가른다.
import { spawnSync } from 'node:child_process'
import { gh, ghJson, repo } from './gh.mjs'
import { STAMPS } from './judge.mjs'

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
  const run = spawnSync('npm', ['run', 'check'], { stdio: 'inherit', shell: true })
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

function opinion(id, argv) {
  const name = STAMPS.find((s) => s.id === id).name
  const number = Number(argv[0])
  if (!number) die(`PR 번호를 준다: node scripts/flow/stamp.mjs ${id} <PR> …`)
  const flag = (f) => argv.includes(f)
  const value = (f) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : undefined)
  const pr = ghJson(['pr', 'view', String(number), '-R', repo().slug, '--json', 'number,headRefOid,headRefName'])
  if (git('branch', '--show-current') === pr.headRefName) die(`이 체크아웃은 #${number} 을 만든 자리(${pr.headRefName})다. ${name} 도장은 만든 세션이 찍지 않는다: 지휘나 리뷰 세션이 다른 체크아웃에서 찍는다.`)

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

  post(pr.headRefOid, id, state, text, url)
  console.log(`[도장] #${number} ${pr.headRefOid.slice(0, 7)} ${text}`)
}

const [kind, ...rest] = process.argv.slice(2)
if (kind === 'check') check()
else if (kind === 'review' || kind === 'qa') opinion(kind, rest)
else die('쓰는 법: stamp.mjs check | review <PR> --pass --url … | qa <PR> --pass --url … | qa <PR> --na "까닭"')
