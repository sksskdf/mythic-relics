// 프레임 찍기: 정해진 꾸밈에서 사건을 일으킨 뒤 화면을 붙잡고 한 프레임(1/60초)씩 넘기며 정한 프레임들을 찍고 잰다.
// 사용법: node scripts/shots/probe.mjs <이름> [--out <폴더>] [--frames 0,3,6,…] [--dist <빌드 폴더>]
//   이름(순간): strike(화면 07과 같은 꾸밈 · 같은 사건) · strike-phone(같은 것을 390x844 배율 2로) · relic(화면 26과 같은 꾸밈 · 같은 사건)
//         kill(화면 06의 꾸밈에서 주인공 220px 안의 보통 적이 쓰러지는 순간부터) · kill-snow(화면 07의 지역 · 유물 꾸밈에서 강타 없이 같은 것)
//         kill-dark(화면 15의 어두운 바닥에서 kill 과 같은 것) · kill-near(kill 의 꾸밈에서 주인공 바로 곁, 세계 칸 hypot(dx, dy×1.6) < 12)
//         kill-crowd(2지역 토르 합성, 주인공 72칸 안에 산 적 8마리 이상일 때 부른 강타) · kill-elite(kill 의 꾸밈에서 정예) · kill-hades(화면 13의 꾸밈에서 해골 · 파랑해골)
//   이름(그 밖): shake · shake-phone(창이 떠 있는 동안의 흔들림을 1280x720 · 390x844 배율 2로 잰다) · selftest(그리기 호출 세기가 맞게 세는지 스스로 확인)
//   남기는 것(기본 test-results/probe/<이름>/): 순간은 프레임마다 f<사건 뒤 프레임 수>.png, 잰 값 rows.json, 사건 기록 events.json.
//     shake 는 경우마다 창이 뜬 첫 프레임의 그림과 rows.json(프레임마다 주인공 발밑 고리의 낮은 해상도 좌표 · 축마다 범위). selftest 는 rows.json.
//     시작할 때 결과 폴더에 남은 앞 판의 것(f*.png · rows.json · events.json · *-open.png)을 지운다: 여러 번 재거나 앞 · 뒤 빌드를 견줄 때는 --out 으로 판마다 폴더를 따로 준다.
//   --dist: 그 폴더의 빌드를 띄워 잰다(기본 dist/). 고치기 전 빌드와 고친 빌드를 같은 명령으로 잴 때.
//   --frames 는 순간에만 쓴다 (shake · shake-phone · selftest 는 받지 않는다).
// 꾸밈과 사건은 review-set.mjs 의 화면 07 · 26 과 같은 moment.mjs 의 MOMENTS 를 쓴다. 화면 한 장은 사건 뒤 MOMENTS[이름].frame 프레임째에 붙잡고,
// 여기서는 사건이 난 프레임(0)에 붙잡은 뒤 __hold.step 으로 넘긴다. 사건 뒤 프레임은 둘 다 1/60초씩 가상 시각으로 돌므로 strike 의 15째 · relic 의 48째는 화면 07 · 26 과 같은 순간이다.
// 값에 통과 · 실패를 매기지 않는다(문턱은 그 일감의 이슈에 둔다). 끝 코드 1은 장치 · 인자 오류와 selftest 의 틀린 줄뿐이다.
// 빌드는 하지 않는다: 있는 빌드를 쓴다 (먼저 npm run build). 크롬(없으면 엣지)으로 찍는다.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from '../lib/local.mjs'
import { HOLD_INIT, MOMENTS, heroStats, holdJs, waitHeld } from './moment.mjs'
import { readPng } from './png.mjs'

const fail = (msg) => {
  console.error(msg)
  process.exit(1)
}
const OTHER = ['shake', 'shake-phone', 'selftest']
const USAGE = `사용법: node scripts/shots/probe.mjs <${[...Object.keys(MOMENTS), ...OTHER].join(' | ')}> [--out <폴더>] [--frames 0,3,6,…] [--dist <빌드 폴더>]`
// 인자: 이름 하나와 --out · --frames · --dist (값이 꼭 따라와야 한다). 그 밖의 것이 오면 사용법을 내고 끝 코드 1
const opts = {}
let NAME
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i]
  if (a === '--out' || a === '--frames' || a === '--dist') {
    const v = process.argv[++i]
    if (v === undefined || v.startsWith('--')) fail(`${a} 에 값이 없다\n${USAGE}`)
    opts[a] = v
  } else if (!a.startsWith('--') && NAME === undefined) NAME = a
  else fail(`모르는 인자: ${a}\n${USAGE}`)
}
if (!NAME || !(Object.hasOwn(MOMENTS, NAME) || OTHER.includes(NAME))) fail(USAGE)
if (OTHER.includes(NAME) && opts['--frames'] !== undefined) fail(`${NAME} 는 --frames 를 받지 않는다\n${USAGE}`)
if (opts['--dist'] === '' || opts['--out'] === '') fail(`--dist · --out 에 빈 값을 줄 수 없다\n${USAGE}`)
const OUT = opts['--out'] ?? `test-results/probe/${NAME}`
const FRAMES = [...new Set((opts['--frames'] ?? `0,1,2,3,4,5,6,8,10,12,15,20,25,30,36,42,48,54,60`).split(',').map((v) => (v.trim() === '' ? NaN : Number(v))))].sort((a, b) => a - b)
if (FRAMES.some((f) => !Number.isInteger(f) || f < 0)) fail(`--frames 는 0 이상의 정수를 쉼표로 잇는다: ${opts['--frames']}\n${USAGE}`)
const DIST = opts['--dist'] ?? 'dist'
if (!existsSync(`${DIST}/index.html`)) fail(opts['--dist'] ? `--dist 로 준 ${DIST}/index.html 이 없다 (빌드 폴더를 다시 본다)` : `${DIST}/index.html 이 없다: probe 는 빌드하지 않으므로 먼저 npm run build 를 돌린다`)
const exe = findBrowser()
if (!exe) fail('크롬이나 엣지를 찾지 못했다 (CHROMIUM_PATH 로 알려 줄 수 있다)')
mkdirSync(OUT, { recursive: true })
// 앞 판의 것을 지운다 (프레임 목록이 다른 두 판을 같은 폴더에 찍어도 앞 판의 그림이 남지 않게)
for (const f of readdirSync(OUT)) if (/^f\d+\.png$/.test(f) || /-open\.png$/.test(f) || f === 'rows.json' || f === 'events.json') rmSync(`${OUT}/${f}`)

// 처치 연기 그림: 1.4KB 라 빌드에 data URL 로 들어간다. 그 data URL 과 견주어 알아본다 (data URL 이 아니면 파일 이름으로)
const SMOKE_PNG = 'src/assets/img/fx_smoke_smoke.png'
const dataUrl = (file) => `data:image/png;base64,${readFileSync(file).toString('base64')}`
const SMOKE = dataUrl(SMOKE_PNG)
/** 띄운 빌드가 연기 그림을 그 data URL 그대로 품었는지, 이름 붙은 파일로 냈는지 (판정 없이 남긴다: smoke 0 이 「알아보지 못했다」가 아니라는 근거) */
const smokeInBuild = () => {
  const dir = `${DIST}/assets`
  if (!existsSync(dir)) return { inlined: false, named: false }
  const files = readdirSync(dir)
  return { inlined: files.filter((f) => f.endsWith('.js')).some((f) => readFileSync(`${dir}/${f}`, 'utf8').includes(SMOKE)), named: files.some((f) => f.startsWith('fx_smoke_smoke')) }
}

// ===== 그리기 호출 세기 (probe 만 넣는다. 검토용 화면 07 · 26 에 넣는 HOLD_INIT 은 건드리지 않는다) =====
// CanvasRenderingContext2D.prototype 의 drawImage · fillRect 를 감싸 원래 것을 그대로 부르고 세기만 한다(그림은 달라지지 않는다).
// 장면을 그리는 낮은 해상도 캔버스(폭이 __hold.hero.vw 와 같은 캔버스)에 그린 호출만 센다.
// 프레임 가르기: 호출 때마다 __hold.frames 를 읽어 값이 바뀌면 새로 센다 (붙잡힌 동안에는 그리기가 없으므로 마지막 프레임의 값이 남는다).
// 모아 두는 것 (자리는 그때의 getTransform() 을 적용한 낮은 해상도 칸 좌표, 읽을 때 __hold.scale() 을 곱한 화면 px 도 붙인다):
//   smoke: 처치 연기 그림(fx_smoke_smoke)을 그린 drawImage (자리 · 불투명도도. 수호자 등장 · 내지르기 · 승리의 연기도 같은 그림이라 화면 밖에서도 세어진다: 프레임마다 boss 를 함께 남긴다)
//   star: 0 < globalAlpha < 1, fillStyle #12081a, 높이 5 · 폭 9 이상 또는 폭 5 · 높이 9 이상인 fillRect (옅어지는 십자별의 짙은 테)
//   body: 원본이 18x18 또는 12x18 캔버스이고 변환이 단위 행렬이 아닌 drawImage (쓰러지는 몸), small: 같은 조건의 16x16 캔버스
//   white: globalAlpha 1, #ffffff, 높이 3 인 fillRect, chunk: globalAlpha 1, #2a1a22, 2x2 인 fillRect
//   halfBody: 0 < globalAlpha < 1 인 body · small (16x16 도 센다: 옅게 그린 흰 낱장이 어느 값에도 안 걸리고 지나가지 않게)
// 같은 폭의 캔버스(어두운 지역의 어둠 막)도 같은 통에 들어가지만 큰 fillRect 둘뿐이라 값은 틀어지지 않는다.
// 로키의 허수아비는 깜빡일 때 불투명한 #ffffff 16x3 띠를 그려 arms · armMax 에 걸린다 (지금 꾸밈들은 허수아비를 쓰지 않는다).
// 원본 캔버스의 색 가짓수(cols)는 알파 128 이상인 픽셀의 RGB 로 세고 캔버스마다 한 번만 읽는다.
// __count.read(K): 지금 프레임의 값. K(화면 px 의 { x, y }, 처치 자리)가 있으면 그 둘레로 재는 값(deathBody · bodyNear · armMax · chunk2 · deathWhite · deathTint)도 낸다.
const COUNT_INIT = `(() => {
  const SMOKE = ${JSON.stringify(SMOKE)}
  const P = CanvasRenderingContext2D.prototype, DI = P.drawImage, FR = P.fillRect
  const C = (window.__count = { frame: -1, canvas: null, cur: null })
  const empty = () => ({ smoke: [], star: [], body: [], small: [], white: [], chunk: [] })
  const ident = (m) => m.a === 1 && m.b === 0 && m.c === 0 && m.d === 1 && m.e === 0 && m.f === 0
  const mat = (m) => [m.a, m.b, m.c, m.d, m.e, m.f].map((v) => +v.toFixed(4))
  const at = (m, x, y) => [+(m.a * x + m.c * y + m.e).toFixed(3), +(m.b * x + m.d * y + m.f).toFixed(3)]
  const bucket = (g) => {
    const H = window.__hold
    if (!H || !H.hero || !g.canvas || g.canvas.width !== H.hero.vw) return null
    if (C.frame !== H.frames) { C.frame = H.frames; C.cur = empty() }
    C.canvas = g.canvas
    return C.cur
  }
  P.drawImage = function (im, ...a) {
    const c = bucket(this)
    if (c) {
      if (im instanceof HTMLImageElement) {
        if (im.src === SMOKE || im.src.includes('fx_smoke_smoke')) {
          const m = this.getTransform()
          const [dx, dy, dw, dh] = a.length >= 8 ? a.slice(4, 8) : a.length >= 4 ? a.slice(0, 4) : [a[0], a[1], im.width, im.height]
          c.smoke.push({ at: at(m, dx + dw / 2, dy + dh / 2), alpha: +this.globalAlpha.toFixed(4) })
        }
      } else if (im instanceof HTMLCanvasElement && (((im.width === 18 || im.width === 12) && im.height === 18) || (im.width === 16 && im.height === 16))) {
        const m = this.getTransform()
        if (!ident(m)) {
          const [dx, dy, dw, dh] = a.length >= 8 ? a.slice(4, 8) : a.length >= 4 ? a.slice(0, 4) : [a[0], a[1], im.width, im.height]
          ;(im.width === 16 ? c.small : c.body).push({ at: at(m, dx + dw / 2, dy + dh / 2), alpha: this.globalAlpha, m: mat(m), size: [im.width, im.height], src: im })
        }
      }
    }
    return DI.call(this, im, ...a)
  }
  P.fillRect = function (x, y, w, h) {
    const c = bucket(this)
    if (c) {
      const aw = Math.abs(w), ah = Math.abs(h), al = this.globalAlpha
      const star = (ah === 5 && aw >= 9) || (aw === 5 && ah >= 9)
      if (star || ah === 3 || (aw === 2 && ah === 2)) {
        const fs = this.fillStyle
        if (star && al > 0 && al < 1 && fs === '#12081a') { const m = this.getTransform(); c.star.push({ size: [aw, ah], color: fs, alpha: al, at: at(m, x + w / 2, y + h / 2), m: mat(m) }) }
        else if (ah === 3 && al === 1 && fs === '#ffffff') c.white.push({ w: aw, at: at(this.getTransform(), x + w / 2, y + h / 2) })
        else if (aw === 2 && ah === 2 && al === 1 && fs === '#2a1a22') c.chunk.push({ at: at(this.getTransform(), x + w / 2, y + h / 2) })
      }
    }
    return FR.call(this, x, y, w, h)
  }
  const colsOf = new WeakMap()
  const colors = (cv) => {
    let v = colsOf.get(cv)
    if (v) return v
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, set = new Set()
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 128) set.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2])
    v = { cols: set.size, color: set.size === 1 ? '#' + [...set][0].toString(16).padStart(6, '0') : null }
    colsOf.set(cv, v)
    return v
  }
  C.read = (K, raw) => {
    const H = window.__hold, px = H.scale() || 1, c = C.cur && C.frame === H.frames ? C.cur : empty()
    const sp = (p) => [+(p[0] * px).toFixed(1), +(p[1] * px).toFixed(1)]
    // 세계 좌표 (HOLD_INIT 의 toScreen 을 거꾸로, 반올림 때문에 ±1칸): 걸린 호출을 처치 기록(__hold.log 의 x · y)과 맞춰 보게
    const r = window.__game && window.__game.run, hp = H.hero
    const wo = (p) => (r && hp ? [+(p[0] + r.hero.x - hp.x + 0.5).toFixed(1), +(p[1] + r.hero.y - hp.y + 0.5).toFixed(1)] : null)
    const dist = (p) => (K ? Math.hypot(p[0] * px - K.x, p[1] * px - K.y) : Infinity)
    const show = (b) => ({ at: b.at, screen: sp(b.at), world: wo(b.at), alpha: +b.alpha.toFixed(4), m: b.m, size: b.size, ...colors(b.src) })
    const half = [...c.body, ...c.small].filter((b) => b.alpha > 0 && b.alpha < 1)
    // 수호자: 있는지, 화면 안인지 (없으면 null)
    const bo = r && r.boss, bs = bo ? H.toScreen(bo.x, bo.y) : null, VW = innerWidth * Math.min(2, devicePixelRatio || 1), VH = innerHeight * Math.min(2, devicePixelRatio || 1)
    const boss = bo ? { x: +bo.x.toFixed(1), y: +bo.y.toFixed(1), hp: +bo.hp.toFixed(1), onScreen: !!bs && bs.x >= 0 && bs.x < VW && bs.y >= 0 && bs.y < VH } : null
    const out = { frame: C.frame === H.frames ? H.frames : null, px, smoke: c.smoke.length, halfStar: c.star.length, halfBody: half.length, arms: c.white.filter((w) => w.w >= 5).length, boss }
    out.detail = { smoke: c.smoke.map((s) => ({ ...s, screen: sp(s.at), world: wo(s.at) })), halfStar: c.star.map((s) => ({ ...s, screen: sp(s.at), world: wo(s.at) })), halfBody: half.map(show) }
    if (K) {
      const body = c.body.filter((b) => b.alpha === 1 && dist(b.at) < 200).map(show)
      const small = c.small.filter((b) => b.alpha === 1 && dist(b.at) < 200).map(show)
      const white = small.filter((b) => b.cols === 1 && b.color === '#ffffff')
      const tint = [...small.filter((b) => b.cols === 1 && b.color !== '#ffffff'), ...body.filter((b) => b.cols === 1 && b.color !== '#ffffff')]
      const hero = H.hero
      const near = c.body.filter((b) => dist(b.at) < 200).sort((p, q) => dist(p.at) - dist(q.at))
      Object.assign(out, {
        deathWhite: white.length, deathTint: tint.length, deathTintColors: tint.map((b) => b.color), deathBody: body.length,
        bodyNear: near.map((b) => ({ at: b.at, screen: sp(b.at), world: wo(b.at), kDist: +dist(b.at).toFixed(1), alpha: +b.alpha.toFixed(4), m: b.m, scale: +Math.hypot(b.m[0], b.m[1]).toFixed(3), size: b.size,
          heroDist: hero ? +Math.hypot(b.at[0] - hero.x, (b.at[1] + 9 - hero.y) * 1.6).toFixed(2) : null })),
        armMax: Math.max(0, ...c.white.filter((w) => dist(w.at) < 160).map((w) => w.w)),
        chunk2: c.chunk.filter((p) => dist(p.at) < 300).length,
      })
      out.detail.deathBody = body
      out.detail.deathWhite = white
      out.detail.deathTint = tint
    }
    if (raw) out.raw = { smoke: c.smoke.map((s) => s.at), star: c.star.map((s) => s.at), body: c.body.map((b) => b.at), small: c.small.map((b) => b.at), white: c.white.map((w) => w.at), chunk: c.chunk.map((p) => p.at) }
    return out
  }
})()`

/** 쓰러진 자리 둘레의 회색 픽셀 (참고 값): K 를 가운데로 둔 120x120px 에서 세 채널 차 ≤ 24, 밝기 100~225, 순백 아님. 주인공 가운데 100x100px 은 뺀다 */
function grayAround(img, K, hero) {
  if (!K) return null
  const { width: W, height: Hh, data } = img
  let n = 0
  for (let y = Math.round(K.y) - 60; y < Math.round(K.y) + 60; y++)
    for (let x = Math.round(K.x) - 60; x < Math.round(K.x) + 60; x++) {
      if (x < 0 || y < 0 || x >= W || y >= Hh) continue
      if (hero && x >= hero.x - 50 && x < hero.x + 50 && y >= hero.y - 50 && y < hero.y + 50) continue
      const o = (y * W + x) * 4, r = data[o], g = data[o + 1], b = data[o + 2]
      const lum = 0.299 * r + 0.587 * g + 0.114 * b
      if (Math.max(r, g, b) - Math.min(r, g, b) <= 24 && lum >= 100 && lum <= 225 && !(r === 255 && g === 255 && b === 255)) n++
    }
  return n
}

async function newPage(browser, size) {
  const [w, h] = size.split('x').map(Number)
  const phone = size === '390x844'
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(phone ? { deviceScaleFactor: 2, hasTouch: true, isMobile: true } : {}) })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(HOLD_INIT)
  await page.addInitScript(COUNT_INIT)
  return { ctx, page, errors }
}

// ===== 순간: MOMENTS 의 사건이 난 프레임에 붙잡고 정한 프레임들을 찍는다 =====
async function runMoment(browser, url) {
  const M = MOMENTS[NAME]
  const rows = []
  const { ctx, page, errors } = await newPage(browser, M.size)
  // review-set.mjs 의 shootChrome 과 같은 차례: 넣을 스크립트 → 열기 → 1.5초 → 꾸밈 JS → 기다림 → 붙잡힘
  await page.goto(url + M.path)
  await page.waitForTimeout(1500)
  await page.evaluate(holdJs(NAME, 0))
  await page.waitForTimeout(M.wait)
  // 꾸밈이 남긴 것 (kill-near 가 붙든 적 __hold.made, kill-crowd 의 모인 수)
  const made = () => page.evaluate('({ made: __hold.made ?? null, crowdNear: __hold.crowdNear ?? null, crowdHit: __hold.crowdHit ?? null, crowdMax: __hold.crowdMax ?? null })')
  let s
  try {
    s = await waitHeld(page, M.timeout)
  } catch (e) {
    // 사건을 못 잡았다: 왜인지 볼 수 있게 그때까지의 것을 남기고 끝 코드 1
    const left = await page.evaluate('({ log: __hold.log.slice(-400), frames: __hold.frames, t: __game.run ? +__game.run.t.toFixed(4) : null, hero: __game.run ? { x: +__game.run.hero.x.toFixed(1), y: +__game.run.hero.y.toFixed(1) } : null, err: __hold.err })').catch(() => null)
    const mk = await made().catch(() => null)
    writeFileSync(`${OUT}/events.json`, JSON.stringify({ moment: NAME, size: M.size, path: M.path, dist: DIST, smokeInBuild: smokeInBuild(), failed: String(e?.message ?? e), ...mk, ...left, errors }, null, 1))
    await ctx.close()
    throw e
  }
  const ev = await page.evaluate('__hold.ev')
  const kill = ev.type === 'kill'
  // 세는 자리: kill 사건이면 쓰러진 자리, kill-crowd(사건이 thunder)면 주인공 가운데, 그 밖에는 없다 (화면 전체로 세는 값만)
  const center = kill ? 'event' : NAME === 'kill-crowd' ? 'hero' : null
  // 사건이 난 프레임에 붙잡혔어야 한다 (사건 뒤 0프레임). 아니면 뒤의 프레임 수가 모두 어긋난다
  if (s.since !== 0 || s.frames !== ev.frame) throw new Error(`사건이 난 프레임(${ev.frame})이 아니라 ${s.frames}(사건 뒤 ${s.since})에 붙잡혔다`)
  if (s.err) throw new Error(`장치 안에서 던졌다: ${s.err}`)
  console.log(`${ev.type} 사건 (게임 시각 ${ev.t}) 에서 붙잡음: 프레임 ${FRAMES.join(',')} 을 찍는다`)
  for (let f = 0; f <= FRAMES[FRAMES.length - 1]; f++) {
    if (f) s = await page.evaluate('__hold.step(1)')
    if (!FRAMES.includes(f)) continue
    const file = `${OUT}/f${String(f).padStart(3, '0')}.png`
    await page.screenshot({ path: file })
    const img = readPng(file)
    const st = heroStats(img, s.hero)
    const K = center === 'event' ? s.eventAt : center === 'hero' ? s.hero : null
    const cnt = await page.evaluate(`__count.read(${JSON.stringify(K)})`)
    if (cnt.frame !== s.frames) throw new Error(`그리기 호출을 센 프레임(${cnt.frame})이 찍은 프레임(${s.frames})과 다르다`)
    const { detail, frame: _f, px: _px, ...counts } = cnt
    rows.push({
      file: file.split('/').pop(), since: s.since, t: s.t, gameDt: s.gameDt, stopped: s.stopped, reveal: s.reveal, level: s.level, hero: s.hero, ...st,
      ...(kill ? { killAt: s.eventAt } : center === 'hero' ? { killAt: s.hero, killAtFrom: 'hero' } : {}),
      age: s.gameDt == null ? null : +(s.gameDt + 1 / 60).toFixed(4), ...(s.reveal > 0 ? { revealHold: true } : {}),
      ...counts, ...(K ? { kGray: grayAround(img, K, s.hero) } : {}), detail,
    })
  }
  const err = await page.evaluate('__hold.err')
  const log = await page.evaluate('__hold.log')
  const mk = await made()
  const crowdNear = mk.crowdNear
  // f0 전 90프레임부터 마지막 프레임까지 난 정예 처치 (kill 의 f60 chunk2 를 볼 때 버릴 판인지 가린다. 기록만 한다)
  const eliteKills = log.filter((e) => e.type === 'kill' && e.kind === 'elite' && e.frame >= ev.frame - 90 && e.frame <= ev.frame + FRAMES[FRAMES.length - 1]).map((e) => ({ after: e.frame - ev.frame, x: e.x, y: e.y }))
  writeFileSync(`${OUT}/rows.json`, JSON.stringify(rows, null, 1))
  writeFileSync(`${OUT}/events.json`, JSON.stringify({ moment: NAME, size: M.size, path: M.path, dist: DIST, event: ev, shotFrame: M.frame, countAt: center, smokeInBuild: smokeInBuild(), ...(mk.made ? { made: mk.made } : {}), ...(crowdNear != null ? { crowdNear, crowdHit: mk.crowdHit, crowdMax: mk.crowdMax } : {}), eliteKills, holdErr: err, errors, log: log.filter((e) => e.frame >= ev.frame - 120) }, null, 1))
  const v = (x) => (x === undefined ? '' : x)
  for (const r of rows)
    console.log(
      [r.file, `+${r.since}`, `t=${r.t}`, `gameDt=${r.gameDt}`, `age=${r.age}`, r.revealHold ? 'reveal' : '', `hero=${r.hero ? `${r.hero.x},${r.hero.y}` : '-'}`, `white=${r.white}`, `dark=${r.dark}`, `lum150=${r.lum150}`, r.killAt ? `kill=${r.killAt.x},${r.killAt.y}` : '',
        `smoke=${r.smoke}`, `halfStar=${r.halfStar}`, `halfBody=${r.halfBody}`, `arms=${r.arms}`,
        ...(r.killAt ? [`deathBody=${v(r.deathBody)}`, `deathWhite=${v(r.deathWhite)}`, `deathTint=${v(r.deathTint)}`, `armMax=${v(r.armMax)}`, `chunk2=${v(r.chunk2)}`, `kGray=${v(r.kGray)}`, `heroDist=${r.bodyNear?.length ? r.bodyNear[0].heroDist : '-'}`] : []),
      ].filter(Boolean).join(' '),
    )
  if (crowdNear != null) console.log(`강타를 부른 프레임의 주인공 72칸 안 산 적: ${crowdNear} (사건을 고른 순간 ${mk.crowdHit}, 가장 많이 모였던 수 ${mk.crowdMax})`)
  if (mk.made) console.log(`만들어 낸 처치: 붙든 쪽 ${mk.made.side}, 붙든 프레임 ${mk.made.held}, 고른 적 ${mk.made.picks.map((g) => `${g.kind}#${g.id}`).join(' ')}, 잡힌 처치가 붙든 적: ${mk.made.caught}`)
  if (eliteKills.length) console.log(`f0 전 90프레임 ~ 마지막 프레임의 정예 처치: ${eliteKills.map((e) => `${e.after >= 0 ? '+' : ''}${e.after}`).join(', ')}`)
  if (errors.length) console.log(`페이지 오류: ${errors.join(' | ')}`)
  console.log(`남김: ${OUT}/ (그림 ${rows.length}장, rows.json, events.json)`)
  await ctx.close()
  if (err) throw new Error(`장치 안에서 던졌다: ${err}`)
}

// ===== shake · selftest 의 붙잡기 =====
// /?fresh&world&at=1 (autoplay 없이). 적 · 주인공이 쏜 것 · 적 탄을 프레임마다 지워 맞음 같은 다른 흔들림 사건이 끼지 않게 한다.
// 사건을 기다리지 않는다: __hold.ev 를 직접 세워 다음 프레임에 붙잡는다 (HOLD_INIT 은 __hold.ev 가 서 있고 since ≥ after 면 붙잡는다).
// 붙잡은 뒤 run.events 에 들어오는 사건은 모두 __probeEv 에 프레임 번호와 함께 남긴다 (다른 흔들림 사건이 끼었는지 본다).
const FREE_PATH = '/?fresh&world&at=1'
const FREE_HOLD = `{const H=__hold,r=__game.run; H.tick=(r)=>{r.foes.length=0; r.shots.length=0; r.bullets.length=0}; window.__probeEv=[]; const push=r.events.push; r.events.push=function(...a){for(const e of a) __probeEv.push({type:e.type,frame:H.frames}); return push.apply(this,a)}; H.after=0; H.ev={type:"probe",t:+r.t.toFixed(4),frame:H.frames}}`
const STEP_REC = (n) =>
  `(() => { const out = []; for (let i = 0; i < ${n}; i++) { __hold.step(1); const h = __hold.hero, r = __game.run; out.push({ f: __hold.frames, x: h ? h.x : null, y: h ? h.y : null, screen: __game.screen, t: +r.t.toFixed(4), left: r.events.length }) } return out })()`

async function freePage(browser, size) {
  const p = await newPage(browser, size)
  await p.page.goto(url0 + FREE_PATH)
  await p.page.waitForTimeout(1500)
  await p.page.evaluate(FREE_HOLD)
  await waitHeld(p.page, 10000)
  // 붙잡은 직후 첫 걸음은 dt 가 0.05 로 잘릴 수 있다: 세 프레임 흘려보낸다
  await p.page.evaluate('__hold.step(3)')
  return p
}

/** 축마다 범위 (가장 큰 값 − 가장 작은 값, 낮은 해상도 칸) */
const range = (rec) => {
  const xs = rec.map((r) => r.x).filter((v) => v != null), ys = rec.map((r) => r.y).filter((v) => v != null)
  return { n: rec.length, x: xs.length ? +(Math.max(...xs) - Math.min(...xs)).toFixed(2) : null, y: ys.length ? +(Math.max(...ys) - Math.min(...ys)).toFixed(2) : null }
}

// ===== 흔들림 재기 =====
// 경우마다 새 페이지에서: 붙잡기 → 세계 프레임 600개를 흘려 카메라를 다 붙임 → 카메라가 자리를 잡았는지(흔들기 바로 앞 30프레임 범위 0) →
// 흔들기(slam, scene.ts 의 shake(6)) → 창 열기 → 프레임마다 좌표. 600개를 먼저 흘리는 까닭: 세로 화면의 카메라 앞당김은 프레임마다 남은 거리의
// 2.7% 씩만 다가가서 「30프레임 범위 0」이 마지막 한 칸 걸음보다 먼저 참이 된다(그 걸음이 창을 닫은 뒤 30프레임 안에 떨어진다).
// 재는 동안 우리가 넣은 것(slam, relic 경우의 relicFound) 밖의 사건이 들어오면 그 판은 버리고 다시 잰다 (세 번까지).
// still 은 흔들지 않는 대조 경우다: 흔들림이 없으면 이 도구가 0 을 읽는다(카메라가 흐르지 않는다)는 것을 보인다.
const SHAKE_CASES = ['pause', 'pick', 'build', 'hitstop', 'relic', 'still']
const FLOW = 600
async function shakeCase(browser, size, kase, attempt) {
  const { ctx, page, errors } = await freePage(browser, size)
  const rec = (n) => page.evaluate(STEP_REC(n))
  const out = { case: kase, attempt, flowFrames: FLOW, settleFrames: 0 }
  const shots = []
  try {
    await page.evaluate(`__hold.step(${FLOW})`)
    // 카메라가 자리를 잡았는지: 흔들기 바로 앞 30프레임의 범위가 두 축 모두 0
    let win = []
    for (;;) {
      win = [...win, ...(await rec(5))].slice(-30)
      out.settleFrames += 5
      const rg = range(win)
      if (win.length === 30 && rg.x === 0 && rg.y === 0) break
      if (out.settleFrames > 2400) throw new Error(`카메라가 ${out.settleFrames}프레임 안에 자리를 잡지 않았다`)
    }
    out.before = win
    const mark = await page.evaluate('__hold.frames')
    const shot = async (tag) => {
      const file = `${OUT}/${kase}-${tag}.png`
      // 창은 진짜 시계로 0.2초에 걸쳐 나타난다(CSS): 붙잡은 채 잠깐 기다려 다 뜬 창을 찍는다 (프레임은 넘어가지 않는다)
      await page.waitForTimeout(400)
      await page.screenshot({ path: file })
      shots.push(file.split('/').pop())
    }
    const screenIs = async (want, what) => {
      const sc = await page.evaluate('__game.screen')
      if (sc !== want) throw new Error(`${what} 뒤 화면이 ${sc} (${want} 이어야)`)
    }
    if (kase === 'relic') {
      await page.evaluate(`__game.run.pickQueue.push('elite')`)
      const frames = []
      let rf = null
      for (let i = 0; i < 10 && rf == null; i++) {
        frames.push(...(await rec(1)))
        rf = await page.evaluate(`(() => { const e = __hold.log.filter((e) => e.type === 'relicFound' && e.frame > ${mark}).pop(); return e ? e.frame : null })()`)
      }
      if (rf == null) throw new Error('relicFound 가 나지 않았다')
      // relicFound 가 난 프레임부터 60프레임
      frames.push(...(await rec(rf + 60 - frames[frames.length - 1].f)))
      const rel = (a, b) => frames.filter((r) => r.f - rf >= a && r.f - rf <= b)
      out.relicFrame = rf
      out.frames = frames.map((r) => ({ ...r, rel: r.f - rf }))
      out.ranges = { '1-10': range(rel(1, 10)), '20-60': range(rel(20, 60)) }
      // 이어서 고르기 창이 뜰 때까지 넘기고, 뜬 뒤 30프레임
      let wait = 0
      for (;;) {
        const r = await rec(1)
        out.frames.push({ ...r[0], rel: r[0].f - rf })
        if (r[0].screen === 'pick') break
        if (++wait > 240) throw new Error('유물 줍기 뒤 240프레임 안에 고르기 창이 뜨지 않았다')
      }
      out.pickOpenRel = out.frames[out.frames.length - 1].rel
      const after = await rec(30)
      await shot('open')
      out.pick = after.map((r) => ({ ...r, rel: r.f - rf }))
      out.ranges.pick30 = range(after)
    } else {
      if (kase !== 'still') {
        await page.evaluate(`{__game.freeze=0; const r=__game.run,h=r.hero; r.events.push({type:'slam',x:h.x+40,y:h.y,r:20}); ${kase === 'pick' ? `r.pickFrom='elite'; r.picking=r.options('elite');` : ''}}`)
        const s0 = (await rec(1))[0]
        out.shakeFrame = s0
        if (s0.left !== 0) throw new Error(`흔들기 사건이 먹히지 않았다 (남은 사건 ${s0.left})`)
      }
      if (kase === 'pause' || kase === 'still') {
        await page.keyboard.press('Escape')
        await screenIs('pause', 'Esc')
      } else if (kase === 'build') {
        await page.keyboard.press('b')
        await screenIs('build', 'B')
      } else if (kase === 'pick') await screenIs('pick', '고르기 창 열기')
      else if (kase === 'hitstop') await page.evaluate('__game.freeze = 0.5')
      const open = await rec(30)
      await shot('open')
      out.open = open
      out.ranges = { open30: range(open) }
      if (kase === 'hitstop') out.allStopped = open.every((r) => r.t === out.shakeFrame.t)
      if (kase === 'pause' || kase === 'build' || kase === 'still') {
        // 30프레임 뒤 창을 닫고(Esc · B 다시) 닫은 뒤를 잰다
        await page.keyboard.press(kase === 'build' ? 'b' : 'Escape')
        await screenIs('world', '창 닫기')
        const closed = await rec(30)
        out.closed = closed
        out.ranges.closed10 = range(closed.slice(0, 10))
        out.ranges.closed30 = range(closed)
        // 카메라가 흘렀는지: 흔들기 앞 마지막 자리와 닫은 뒤 20~29프레임 자리의 가장 큰 차
        const b = win[29], tail = closed.slice(20)
        out.camDrift = { x: Math.max(...tail.map((r) => Math.abs(r.x - b.x))), y: Math.max(...tail.map((r) => Math.abs(r.y - b.y))) }
      }
    }
    // 재는 동안 들어온 다른 사건. 우리가 넣은 slam 은 붙잡힌 사이(mark 프레임)에 들어가므로 mark 뒤의 사건은 relic 경우의 relicFound 말고는 모두 다른 것이다
    out.otherEvents = (await page.evaluate(`__probeEv.filter((e) => e.frame > ${mark})`)).filter((e) => !(kase === 'relic' && e.type === 'relicFound'))
    out.errors = errors
    out.shots = shots
    return out
  } finally {
    await ctx.close()
  }
}

async function runShake(browser) {
  const size = NAME === 'shake-phone' ? '390x844' : '1280x720'
  const cases = []
  const method = [
    `${FREE_PATH} (autoplay 없이), ${size}${size === '390x844' ? ' 배율 2' : ''}, HOLD_INIT 으로 붙잡고 __hold.step 으로 한 프레임씩 넘긴다. 좌표는 주인공 발밑 고리(__hold.hero)의 낮은 해상도 칸.`,
    '경우마다 새 페이지. 프레임마다 적(r.foes) · 주인공이 쏜 것(r.shots) · 적 탄(r.bullets)을 지워 맞음 같은 다른 흔들림 사건이 끼지 않게 한다. 그래도 우리가 넣은 것 밖의 사건이 재는 동안 들어오면 그 판은 버리고 다시 잰다(세 번까지, dropped 에 남긴다. 세 번 모두 끼면 셋째 판의 값을 interfered 로 남긴다).',
    `붙잡은 뒤 세계 프레임 ${FLOW}개를 흘려 카메라를 다 붙이고, 흔들기 전 30프레임의 범위가 두 축 모두 0 이 될 때까지 넘긴 뒤 흔든다(settleFrames). 흔들기: __game.freeze = 0 → run.events 에 slam(hero.x + 40, r 20) → 한 프레임 → run.events 가 비었는지 확인.`,
    'pause: Esc → 30프레임, 닫은 뒤(Esc) 첫 10 · 30프레임. build: B 로 같게. pick: 흔들기와 같은 evaluate 에서 r.picking = r.options("elite"). hitstop: 흔든 다음 __game.freeze = 0.5 → 30프레임. still: 흔들지 않고 pause 와 같게.',
    'relic: r.pickQueue.push("elite") → relicFound 가 난 프레임(rel 0)부터 1~10 · 20~60프레임, 고르기 창이 뜬 뒤 30프레임.',
    'camDrift: 흔들기 바로 앞 자리와 닫은 뒤 20~29프레임 자리의 축마다 가장 큰 차 (카메라가 흘렀는지).',
  ]
  const write = () => writeFileSync(`${OUT}/rows.json`, JSON.stringify({ mode: NAME, size, path: FREE_PATH, dist: DIST, method, cases }, null, 1))
  for (const kase of SHAKE_CASES) {
    const dropped = []
    let got = null
    for (let attempt = 1; attempt <= 3 && !got; attempt++) {
      try {
        const c = await shakeCase(browser, size, kase, attempt)
        if (!c.otherEvents.length) got = c
        else if (attempt === 3) got = { ...c, interfered: true }
        else dropped.push({ attempt, why: `다른 사건이 끼었다: ${c.otherEvents.map((e) => `${e.type}@${e.frame}`).join(', ')}` })
      } catch (e) {
        if (attempt === 3) got = { case: kase, attempt, error: String(e?.message ?? e) }
        else dropped.push({ attempt, why: `장치 오류: ${String(e?.message ?? e)}` })
      }
    }
    cases.push({ ...got, dropped })
    // 한 경우에서 던져도 앞서 잰 경우의 값은 남는다
    write()
  }
  console.log(`흔들림 (${size}, 범위는 낮은 해상도 칸 x / y)`)
  const fmt = (r) => (r ? `${r.x} / ${r.y}` : '-')
  for (const c of cases) {
    const extra = `${c.dropped.length ? ` (버린 판 ${c.dropped.length})` : ''}${c.interfered ? ' [세 번 모두 다른 사건이 끼었다: 셋째 판의 값]' : ''}`
    if (c.error) console.log(`${c.case.padEnd(8)} 오류: ${c.error}${extra}`)
    else if (c.case === 'relic') console.log(`relic    1~10: ${fmt(c.ranges['1-10'])}  20~60: ${fmt(c.ranges['20-60'])}  고르기 창 30: ${fmt(c.ranges.pick30)}  (창은 rel ${c.pickOpenRel}에 뜸)  자리 잡기 ${c.settleFrames}프레임${extra}`)
    else
      console.log(
        `${c.case.padEnd(8)} 창 30: ${fmt(c.ranges.open30)}${c.ranges.closed10 ? `  닫은 뒤 10: ${fmt(c.ranges.closed10)}  닫은 뒤 30: ${fmt(c.ranges.closed30)}  카메라 흐름: ${fmt(c.camDrift)}` : ''}${c.case === 'hitstop' ? `  (모두 멈춤: ${c.allStopped})` : ''}  자리 잡기 ${c.settleFrames}프레임${extra}`,
      )
  }
  console.log(`남김: ${OUT}/ (rows.json, 경우마다 창이 뜬 첫 30프레임 뒤 그림)`)
  if (cases.some((c) => c.error)) process.exitCode = 1
}

// ===== 스스로 확인: 흉내 낸 그리기를 장면 캔버스에 직접 넣어 세기가 잡는지 =====
async function runSelftest(browser) {
  const { ctx, page, errors } = await freePage(browser, '1280x720')
  const lines = []
  const check = (name, ok, got) => {
    lines.push({ name, ok: !!ok, got })
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  (받은 값: ${JSON.stringify(got)})`}`)
  }
  try {
    // 가짜 처치 자리: 화면 가운데 (화면 px). 흉내 낸 그리기는 그 둘레 낮은 해상도 칸에 넣는다
    const env = await page.evaluate(`(() => { const px = __hold.scale(), W = innerWidth * Math.min(2, devicePixelRatio || 1), H = innerHeight * Math.min(2, devicePixelRatio || 1); return { px, K: { x: Math.round(W / 2), y: Math.round(H / 2) }, hasCanvas: !!__count.canvas } })()`)
    if (!env.hasCanvas || !env.px) throw new Error('장면 캔버스를 찾지 못했다')
    const K = env.K
    const kl = { x: K.x / env.px, y: K.y / env.px }
    const slashArc = dataUrl('src/assets/img/fx_slasharc.png')
    // 흉내 낸 그리기 한 묶음: 그 프레임 안에서 넣기 전 · 뒤에 read 해 늘어난 값을 본다
    const draw = (body, KK = K) =>
      page.evaluate(
        `(async () => {
        const K = ${JSON.stringify(KK)}, kl = { x: K.x / ${env.px}, y: K.y / ${env.px} }
        const g = __count.canvas.getContext('2d')
        const mk = (w, h, cols) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); cols.forEach((col, i) => { x.fillStyle = col; x.fillRect(0, Math.floor((i * h) / cols.length), w, Math.ceil(h / cols.length)) }); return c }
        const before = __count.read(K, true)
        g.save()
        ${body}
        g.restore()
        const after = __count.read(K, true)
        return { before, after }
      })()`,
      )
    const inc = (r, k) => r.after[k] - r.before[k]
    const base = await page.evaluate(`__count.read(${JSON.stringify(K)}, true)`)
    const fakes = []
    const note = (r) => fakes.push(r)

    // 16x16 순백 캔버스를 옮기기만 한 변환으로
    let r = await draw(`g.globalAlpha = 1; g.setTransform(1, 0, 0, 1, kl.x + 3.25, kl.y - 2.25); g.drawImage(mk(16, 16, ['#ffffff']), -8, -8)`)
    note(r)
    let d = r.after.detail.deathWhite.at(-1)
    check('16x16 순백 · 옮기기만 → deathWhite 1, b = c = 0', inc(r, 'deathWhite') === 1 && d && d.m[1] === 0 && d.m[2] === 0, { deathWhite: inc(r, 'deathWhite'), m: d?.m })
    // 16x16 한 색을 90° 돌려
    r = await draw(`g.globalAlpha = 1; g.setTransform(0, 1, -1, 0, kl.x - 4.25, kl.y + 3.25); g.drawImage(mk(16, 16, ['#3366cc']), -8, -8)`)
    note(r)
    d = r.after.detail.deathTint.at(-1)
    check('16x16 한 색(#3366cc) · (0,1,-1,0) → deathTint 1, 색 #3366cc, a = d = 0, |b| = |c| = 1', inc(r, 'deathTint') === 1 && d?.color === '#3366cc' && d.m[0] === 0 && d.m[3] === 0 && Math.abs(d.m[1]) === 1 && Math.abs(d.m[2]) === 1, { deathTint: inc(r, 'deathTint'), color: d?.color, m: d?.m })
    // 세 색 18x18 을 불투명도 1 · 단위 행렬 아닌 변환으로
    const c3 = (w) => `mk(${w}, 18, ['#203040', '#a05030', '#f0e0c0'])`
    const ex = +(kl.x + 6.25).toFixed(3), ey = +(kl.y - 5.25).toFixed(3)
    r = await draw(`g.globalAlpha = 1; g.setTransform(0.8, 0.3, -0.3, 0.8, ${ex}, ${ey}); g.drawImage(${c3(18)}, -9, -9)`)
    note(r)
    d = r.after.detail.deathBody.at(-1)
    check(`18x18 세 색 · 불투명도 1 · 돌린 변환 → deathBody 1, 가운데 (${ex}, ${ey}), cols ≥ 3, deathTint 늘지 않음`, inc(r, 'deathBody') === 1 && d && Math.abs(d.at[0] - ex) < 1e-6 && Math.abs(d.at[1] - ey) < 1e-6 && d.cols >= 3 && inc(r, 'deathTint') === 0, { deathBody: inc(r, 'deathBody'), at: d?.at, cols: d?.cols, deathTint: inc(r, 'deathTint') })
    // 18x18 한 색을 90° 돌려
    r = await draw(`g.globalAlpha = 1; g.setTransform(0, 1, -1, 0, kl.x + 9.25, kl.y + 1.25); g.drawImage(mk(18, 18, ['#3366cc']), -9, -9)`)
    note(r)
    d = r.after.detail.deathBody.at(-1)
    check('18x18 한 색(#3366cc) · (0,1,-1,0) → deathBody 1, cols 1, deathTint 1', inc(r, 'deathBody') === 1 && d?.cols === 1 && inc(r, 'deathTint') === 1, { deathBody: inc(r, 'deathBody'), cols: d?.cols, deathTint: inc(r, 'deathTint') })
    // 같은 것을 불투명도 0.5 로
    r = await draw(`g.globalAlpha = 0.5; g.setTransform(0, 1, -1, 0, kl.x + 9.25, kl.y + 1.25); g.drawImage(mk(18, 18, ['#3366cc']), -9, -9)`)
    note(r)
    check('같은 것을 불투명도 0.5 → halfBody 1, deathBody 늘지 않음', inc(r, 'halfBody') === 1 && inc(r, 'deathBody') === 0, { halfBody: inc(r, 'halfBody'), deathBody: inc(r, 'deathBody') })
    // 단위 행렬로
    r = await draw(`g.globalAlpha = 1; g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(mk(18, 18, ['#3366cc']), Math.round(kl.x) - 9, Math.round(kl.y) - 9)`)
    note(r)
    check('같은 것을 단위 행렬로 → 어느 것도 늘지 않음', ['deathBody', 'halfBody', 'deathTint', 'deathWhite'].every((k) => inc(r, k) === 0) && r.after.bodyNear.length === r.before.bodyNear.length, { deathBody: inc(r, 'deathBody'), halfBody: inc(r, 'halfBody'), deathTint: inc(r, 'deathTint'), bodyNear: r.after.bodyNear.length - r.before.bodyNear.length })
    // 세 색 12x18 을 90° 돌려
    r = await draw(`g.globalAlpha = 1; g.setTransform(0, 1, -1, 0, kl.x - 8.25, kl.y - 6.25); g.drawImage(${c3(12)}, -6, -9)`)
    note(r)
    d = r.after.detail.deathBody.at(-1)
    check('12x18 세 색 · (0,1,-1,0) → deathBody 1, 원본 크기 [12, 18], a = d = 0, |b| = |c| = 1', inc(r, 'deathBody') === 1 && d?.size[0] === 12 && d.size[1] === 18 && d.m[0] === 0 && d.m[3] === 0 && Math.abs(d.m[1]) === 1 && Math.abs(d.m[2]) === 1, { deathBody: inc(r, 'deathBody'), size: d?.size, m: d?.m })
    // 16x16 한 색을 옅게 (흰 낱장을 옅게 그리는 구현이 어느 값에도 안 걸리고 지나가지 않게)
    r = await draw(`g.globalAlpha = 0.5; g.setTransform(0, 1, -1, 0, kl.x + 4.25, kl.y + 7.25); g.drawImage(mk(16, 16, ['#3366cc']), -8, -8)`)
    note(r)
    check('16x16 한 색 · 불투명도 0.5 · 돌린 변환 → halfBody +1, deathWhite · deathTint 늘지 않음', inc(r, 'halfBody') === 1 && inc(r, 'deathWhite') === 0 && inc(r, 'deathTint') === 0, { halfBody: inc(r, 'halfBody'), deathWhite: inc(r, 'deathWhite'), deathTint: inc(r, 'deathTint') })
    // 거리 문 밖: 200 · 160 · 300px 문이 깨지면 늘어난다
    const px = env.px
    r = await draw(`g.globalAlpha = 1; g.setTransform(0.8, 0.3, -0.3, 0.8, kl.x + ${250 / px}, kl.y); g.drawImage(${c3(18)}, -9, -9)`)
    note(r)
    check('세 색 18x18 을 killAt 에서 250px 에 → deathBody · bodyNear 늘지 않음', inc(r, 'deathBody') === 0 && r.after.bodyNear.length === r.before.bodyNear.length, { deathBody: inc(r, 'deathBody'), bodyNear: r.after.bodyNear.length - r.before.bodyNear.length })
    r = await draw(`g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#ffffff'; g.fillRect(kl.x + ${170 / px} - 10.5, kl.y - 1.5, 21, 3)`)
    note(r)
    check('#ffffff 높이 3 폭 21 을 170px 에 → armMax 그대로', r.after.armMax === r.before.armMax, { before: r.before.armMax, after: r.after.armMax })
    r = await draw(`g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#2a1a22'; g.fillRect(kl.x + ${320 / px} - 1, kl.y - 1, 2, 2)`)
    note(r)
    check('#2a1a22 2x2 를 320px 에 → chunk2 늘지 않음', inc(r, 'chunk2') === 0, { chunk2: inc(r, 'chunk2') })
    // 별의 흰 팔과 짙은 테
    r = await draw(`g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#ffffff'; g.fillRect(kl.x - 10.25, kl.y + 0.25, 21, 3)`)
    note(r)
    check('#ffffff 높이 3 폭 21 · 불투명도 1 → armMax 21(넣기 전 21 아래), arms +1', r.before.armMax < 21 && r.after.armMax === 21 && inc(r, 'arms') === 1, { before: r.before.armMax, armMax: r.after.armMax, arms: inc(r, 'arms') })
    r = await draw(`g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 0.5; g.fillStyle = '#12081a'; g.fillRect(kl.x - 5.25, kl.y - 2.25, 11, 5)`)
    note(r)
    check('#12081a 11x5 · 불투명도 0.5 → halfStar +1', inc(r, 'halfStar') === 1, { halfStar: inc(r, 'halfStar') })
    r = await draw(`g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 0.5; g.fillStyle = '#ffffff'; g.fillRect(kl.x + 0.25, kl.y + 0.25, 5, 5); g.fillStyle = '#12081a'; g.fillRect(kl.x + 7.25, kl.y + 0.25, 5, 5); g.fillStyle = '#ffffff'; g.fillRect(kl.x - 14.25, kl.y + 0.25, 11, 5)`)
    note(r)
    check('#ffffff 5x5 · #12081a 5x5 · #ffffff 11x5 · 불투명도 0.5 → halfStar 늘지 않음', inc(r, 'halfStar') === 0, { halfStar: inc(r, 'halfStar') })
    // 조각
    r = await draw(`g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#2a1a22'; g.fillRect(kl.x + 12.25, kl.y + 4.25, 2, 2)`)
    note(r)
    check('#2a1a22 2x2 · 불투명도 1 → chunk2 +1', inc(r, 'chunk2') === 1, { chunk2: inc(r, 'chunk2') })
    r = await draw(`g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#2a1a22'; g.fillRect(kl.x + 15.25, kl.y + 4.25, 1, 1)`)
    note(r)
    check('#2a1a22 1x1 → chunk2 늘지 않음', inc(r, 'chunk2') === 0, { chunk2: inc(r, 'chunk2') })
    // 처치 연기: 게임이 그리는 길(HTMLImageElement, 9인자 drawImage, 옮긴 · 뒤집은 변환과 불투명도)
    const img = (src) => `await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = ${JSON.stringify(src)} })`
    r = await draw(`const im = ${img(SMOKE)}; g.setTransform(1, 0, 0, 1, Math.round(kl.x), Math.round(kl.y)); g.scale(-1, 1); g.globalAlpha = 0.55; g.drawImage(im, 2 * 32, 0, 32, 32, -16, -16, 32, 32)`)
    note(r)
    check('처치 연기 그림 한 번 → smoke +1', inc(r, 'smoke') === 1, { smoke: inc(r, 'smoke') })
    d = r.after.detail.smoke.at(-1)
    const sx = Math.round(kl.x), sy = Math.round(kl.y)
    check(`그 연기의 detail.smoke 에 자리 (${sx}, ${sy}) 와 불투명도 0.55`, r.after.detail.smoke.length === r.before.detail.smoke.length + 1 && d && d.at[0] === sx && d.at[1] === sy && d.alpha === 0.55 && !!d.world, { smoke: d })
    r = await draw(`const im = ${img(slashArc)}; g.setTransform(1, 0, 0, 1, Math.round(kl.x), Math.round(kl.y)); g.globalAlpha = 1; g.drawImage(im, 0, 0, 16, 16, -8, -8, 16, 16)`)
    note(r)
    check('다른 그림(fx_slasharc) 한 번 → smoke 늘지 않음', inc(r, 'smoke') === 0, { smoke: inc(r, 'smoke') })
    // 빌드가 연기 그림을 이 data URL 그대로 넣었는지 (data URL 이 아니면 파일 이름으로 알아본다)
    const js = readdirSync(`${DIST}/assets`).filter((f) => f.endsWith('.js')).map((f) => readFileSync(`${DIST}/assets/${f}`, 'utf8')).join('\n')
    const inlined = js.includes(SMOKE), named = readdirSync(`${DIST}/assets`).some((f) => f.startsWith('fx_smoke_smoke'))
    check('빌드가 연기 그림을 data URL 그대로 넣었거나 이름 붙은 파일로 냈다', inlined || named, { inlined, named })
    // 프레임 가르기: 위의 그리기는 모두 프레임 A 에 넣었다. 한 프레임 넘긴 프레임 B 의 값에 그것이 하나도 남지 않는다
    const A = fakes[fakes.length - 1].after
    await page.evaluate('__hold.step(1)')
    const B = await page.evaluate(`__count.read(${JSON.stringify(K)}, true)`)
    const KEYS = ['smoke', 'halfStar', 'halfBody', 'arms', 'deathWhite', 'deathTint', 'deathBody', 'armMax', 'chunk2']
    const mine = new Set()
    for (const f of fakes) for (const k of Object.keys(f.after.raw)) for (const p of f.after.raw[k]) if (!f.before.raw[k].some((q) => q[0] === p[0] && q[1] === p[1])) mine.add(`${k}:${p[0]},${p[1]}`)
    const left = Object.keys(B.raw).flatMap((k) => B.raw[k].map((p) => `${k}:${p[0]},${p[1]}`)).filter((s) => mine.has(s))
    check(
      '프레임 가르기: A 에 넣은 것이 B 에 남지 않는다 (B 의 값 = A 에 넣기 전 값, 넣은 자리가 B 에 없다)',
      B.frame === A.frame + 1 && KEYS.every((k) => B[k] === base[k]) && left.length === 0,
      { frameA: A.frame, frameB: B.frame, base: Object.fromEntries(KEYS.map((k) => [k, base[k]])), A: Object.fromEntries(KEYS.map((k) => [k, A[k]])), B: Object.fromEntries(KEYS.map((k) => [k, B[k]])), left },
    )
    // heroDist: 프레임 B 에서 주인공 고리 둘레에 가짜 몸을 그려 손으로 셈한 값과 견준다 (발밑은 그린 가운데에서 화면 아래로 9칸, 세로 ×1.6)
    const hero = await page.evaluate('({ x: __hold.hero.x, y: __hold.hero.y })')
    const KH = { x: hero.x * px, y: hero.y * px }
    const want = (cx, cy) => Math.hypot(cx - hero.x, (cy + 9 - hero.y) * 1.6)
    const newBody = (r) => r.after.bodyNear.find((b) => !r.before.bodyNear.some((q) => q.at[0] === b.at[0] && q.at[1] === b.at[1]))
    const HD = [
      ['옮기기만 한 18x18, 발밑이 고리에서 가로 12칸 → 12.00', `g.setTransform(1, 0, 0, 1, ${hero.x + 12}, ${hero.y - 9}); g.drawImage(${c3(18)}, -9, -9)`, hero.x + 12, hero.y - 9],
      ['옮기기만 한 18x18, 발밑이 고리에서 세로 10칸 → 16.00', `g.setTransform(1, 0, 0, 1, ${hero.x}, ${hero.y + 1}); g.drawImage(${c3(18)}, -9, -9)`, hero.x, hero.y + 1],
      ['90° 돌린 12x18 (발밑은 화면 아래로 9칸)', `g.setTransform(0, 1, -1, 0, ${hero.x + 5}, ${hero.y - 6}); g.drawImage(${c3(12)}, -6, -9)`, hero.x + 5, hero.y - 6],
      ['게임과 같은 꼴: translate(X, Y − 8) 뒤 18x18 을 (−8, −8) 에 3인자로', `g.setTransform(1, 0, 0, 1, 0, 0); g.translate(${hero.x + 10}, ${hero.y - 8}); g.drawImage(${c3(18)}, -8, -8)`, hero.x + 10 + 1, hero.y - 8 + 1],
    ]
    for (const [name, body, cx, cy] of HD) {
      r = await draw(`g.globalAlpha = 1; ${body}`, KH)
      const b = newBody(r), w = +want(cx, cy).toFixed(2)
      check(`heroDist: ${name} (셈 ${w})`, !!b && Math.abs(b.heroDist - w) <= 0.01 && Math.abs(b.at[0] - cx) < 1e-6 && Math.abs(b.at[1] - cy) < 1e-6, { got: b?.heroDist, want: w, at: b?.at, center: [cx, cy] })
    }
    // 두 몸을 한 프레임에: bodyNear 의 첫째가 killAt 에 더 가까운 몸 (먼 몸을 먼저 그린다)
    const K3 = { x: KH.x - 300, y: KH.y }, k3 = { x: K3.x / px, y: K3.y / px }
    r = await draw(`g.globalAlpha = 1; g.setTransform(1, 0, 0, 1, ${k3.x + 40}, ${k3.y}); g.drawImage(${c3(18)}, -9, -9); g.setTransform(1, 0, 0, 1, ${k3.x + 5}, ${k3.y}); g.drawImage(${c3(18)}, -9, -9)`, K3)
    const bn = r.after.bodyNear
    check('두 몸을 한 프레임에 → bodyNear 의 첫째가 killAt 에 더 가까운 몸', bn.length === 2 && Math.abs(bn[0].at[0] - (k3.x + 5)) < 1e-6 && bn[0].kDist < bn[1].kDist, { bodyNear: bn.map((b) => ({ at: b.at, kDist: b.kDist })) })
    if (errors.length) console.log(`페이지 오류: ${errors.join(' | ')}`)
  } finally {
    await ctx.close()
  }
  writeFileSync(`${OUT}/rows.json`, JSON.stringify({ mode: 'selftest', dist: DIST, lines }, null, 1))
  const bad = lines.filter((l) => !l.ok).length
  console.log(`${lines.length}줄 가운데 ${bad ? `${bad}줄 FAIL` : '모두 ok'}. 남김: ${OUT}/rows.json`)
  if (bad) process.exitCode = 1
}

const PORT = await freePort()
const { url, stop } = startPreview(PORT, opts['--dist'])
const url0 = url
let browser = null
try {
  if (!(await waitForServer(`${url}/`))) throw new Error(`미리보기 서버가 뜨지 않음 (포트 ${PORT})`)
  browser = await chromium.launch({ executablePath: exe })
  if (NAME === 'selftest') await runSelftest(browser)
  else if (NAME === 'shake' || NAME === 'shake-phone') await runShake(browser)
  else await runMoment(browser, url)
} catch (e) {
  console.error(String(e?.stack ?? e))
  process.exitCode = 1
} finally {
  await browser?.close().catch(() => {})
  stop()
}
process.exit(process.exitCode ?? 0)
