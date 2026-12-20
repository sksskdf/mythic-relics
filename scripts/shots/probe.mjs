// 프레임 찍기: 정해진 꾸밈에서 사건을 일으킨 뒤 화면을 붙잡고 한 프레임(1/60초)씩 넘기며 정한 프레임들을 찍는다.
// 사용법: node scripts/shots/probe.mjs <이름> [--out <폴더>] [--frames 0,3,6,…]
//   이름: strike(화면 07과 같은 꾸밈 · 같은 사건) · strike-phone(같은 것을 390x844 배율 2로) · relic(화면 26과 같은 꾸밈 · 같은 사건)
//         kill(화면 06의 꾸밈에서 주인공 220px 안의 보통 적이 쓰러지는 순간부터) · kill-snow(화면 07의 지역 · 유물 꾸밈에서 강타 없이 같은 것)
//   남기는 것(기본 test-results/probe/<이름>/): 프레임마다 f<사건 뒤 프레임 수>.png, 잰 값 rows.json, 사건 기록 events.json
// 꾸밈과 사건은 review-set.mjs 의 화면 07 · 26 과 같은 moment.mjs 의 MOMENTS 를 쓴다. 화면 한 장은 사건 뒤 MOMENTS[이름].frame 프레임째에 붙잡고,
// 여기서는 사건이 난 프레임(0)에 붙잡은 뒤 __hold.step 으로 넘긴다. 사건 뒤 프레임은 둘 다 1/60초씩 가상 시각으로 돌므로 strike 의 15째 · relic 의 48째는 화면 07 · 26 과 같은 순간이다.
// 빌드는 하지 않는다: 있는 dist/ 를 쓴다 (먼저 npm run build). 크롬(없으면 엣지)으로 찍는다.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from '../lib/local.mjs'
import { HOLD_INIT, MOMENTS, heroStats, holdJs, waitHeld } from './moment.mjs'
import { readPng } from './png.mjs'

const fail = (msg) => {
  console.error(msg)
  process.exit(1)
}
const USAGE = `사용법: node scripts/shots/probe.mjs <${Object.keys(MOMENTS).join(' | ')}> [--out <폴더>] [--frames 0,3,6,…]`
// 인자: 이름 하나와 --out · --frames (값이 꼭 따라와야 한다). 그 밖의 것이 오면 사용법을 내고 끝 코드 1
const opts = {}
let NAME
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i]
  if (a === '--out' || a === '--frames') {
    const v = process.argv[++i]
    if (v === undefined || v.startsWith('--')) fail(`${a} 에 값이 없다\n${USAGE}`)
    opts[a] = v
  } else if (!a.startsWith('--') && NAME === undefined) NAME = a
  else fail(`모르는 인자: ${a}\n${USAGE}`)
}
if (!NAME || !MOMENTS[NAME]) fail(USAGE)
const M = MOMENTS[NAME]
const OUT = opts['--out'] ?? `test-results/probe/${NAME}`
const FRAMES = [...new Set((opts['--frames'] ?? `0,1,2,3,4,6,8,10,12,15,20,25,30,36,42,48,54,60`).split(',').map((v) => (v.trim() === '' ? NaN : Number(v))))].sort((a, b) => a - b)
if (FRAMES.some((f) => !Number.isInteger(f) || f < 0)) fail(`--frames 는 0 이상의 정수를 쉼표로 잇는다: ${opts['--frames']}\n${USAGE}`)
if (!existsSync('dist/index.html')) fail('dist/index.html 이 없다: probe 는 빌드하지 않으므로 먼저 npm run build 를 돌린다')
const exe = findBrowser()
if (!exe) fail('크롬이나 엣지를 찾지 못했다 (CHROMIUM_PATH 로 알려 줄 수 있다)')
mkdirSync(OUT, { recursive: true })

const PORT = await freePort()
const { url, stop } = startPreview(PORT)
let browser = null
const rows = []
try {
  if (!(await waitForServer(`${url}/`))) throw new Error(`미리보기 서버가 뜨지 않음 (포트 ${PORT})`)
  browser = await chromium.launch({ executablePath: exe })
  const [w, h] = M.size.split('x').map(Number)
  const phone = M.size === '390x844'
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(phone ? { deviceScaleFactor: 2, hasTouch: true, isMobile: true } : {}) })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  // review-set.mjs 의 shootChrome 과 같은 차례: 넣을 스크립트 → 열기 → 1.5초 → 꾸밈 JS → 기다림 → 붙잡힘
  await page.addInitScript(HOLD_INIT)
  await page.goto(url + M.path)
  await page.waitForTimeout(1500)
  await page.evaluate(holdJs(NAME, 0))
  await page.waitForTimeout(M.wait)
  let s = await waitHeld(page, M.timeout)
  const ev = await page.evaluate('__hold.ev')
  const kill = ev.type === 'kill'
  // 사건이 난 프레임에 붙잡혔어야 한다 (사건 뒤 0프레임). 아니면 뒤의 프레임 수가 모두 어긋난다
  if (s.since !== 0 || s.frames !== ev.frame) throw new Error(`사건이 난 프레임(${ev.frame})이 아니라 ${s.frames}(사건 뒤 ${s.since})에 붙잡혔다`)
  if (s.err) throw new Error(`장치 안에서 던졌다: ${s.err}`)
  console.log(`${ev.type} 사건 (게임 시각 ${ev.t}) 에서 붙잡음: 프레임 ${FRAMES.join(',')} 을 찍는다`)
  for (let f = 0; f <= FRAMES[FRAMES.length - 1]; f++) {
    if (f) s = await page.evaluate('__hold.step(1)')
    if (!FRAMES.includes(f)) continue
    const file = `${OUT}/f${String(f).padStart(3, '0')}.png`
    await page.screenshot({ path: file })
    const st = heroStats(readPng(file), s.hero)
    rows.push({ file: file.split('/').pop(), since: s.since, t: s.t, gameDt: s.gameDt, stopped: s.stopped, reveal: s.reveal, level: s.level, hero: s.hero, ...st, ...(kill ? { killAt: s.eventAt } : {}) })
  }
  const err = await page.evaluate('__hold.err')
  const log = await page.evaluate('__hold.log')
  writeFileSync(`${OUT}/rows.json`, JSON.stringify(rows, null, 1))
  writeFileSync(`${OUT}/events.json`, JSON.stringify({ moment: NAME, size: M.size, path: M.path, event: ev, shotFrame: M.frame, holdErr: err, errors, log: log.filter((e) => e.frame >= ev.frame - 120) }, null, 1))
  for (const r of rows) console.log([r.file, `+${r.since}`, `t=${r.t}`, `gameDt=${r.gameDt}`, `reveal=${r.reveal}`, `hero=${r.hero ? `${r.hero.x},${r.hero.y}` : '-'}`, `white=${r.white}`, `dark=${r.dark}`, `lum150=${r.lum150}`, kill && r.killAt ? `kill=${r.killAt.x},${r.killAt.y}` : ''].join(' ').trim())
  if (errors.length) console.log(`페이지 오류: ${errors.join(' | ')}`)
  console.log(`남김: ${OUT}/ (그림 ${rows.length}장, rows.json, events.json)`)
  await ctx.close()
  if (err) throw new Error(`장치 안에서 던졌다: ${err}`)
} catch (e) {
  console.error(String(e?.stack ?? e))
  process.exitCode = 1
} finally {
  await browser?.close().catch(() => {})
  stop()
}
process.exit(process.exitCode ?? 0)
