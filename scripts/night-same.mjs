/**
 * 밤숲 데모의 화면이 앞뒤 커밋에서 그대로인지 본다. 봇이 노는 같은 판을 다시 돌려, 시작 둘에서 때 셋씩 여섯 장을 찍고 픽셀을 견준다.
 *   node scripts/night-same.mjs <이름> [--dist dist] [--query grow=no] [--stir]   여섯 장을 test-results/night-same/<이름>/ 에 찍는다. 먼저 `npm run build`
 *   node scripts/night-same.mjs <앞> <뒤>                                         장마다 다른 픽셀의 수를 적는다. 하나라도 다르면 끝 코드가 1이다
 * 주소를 안 붙이면 자라는 판이고, 옛 흐름은 --query grow=no 다.
 * --dist 는 다른 자리에 지어 둔 빌드를, --query 는 주소에 더할 것을 받는다. 화질은 적지 않으면 높음이고, 휴대폰이 시작하는 화질로 보려면 --query q=low 다.
 * --stir 는 찍는 쪽을 시험한다: 그리는 물건을 하나 더 만든 만큼 난수를 더 불러도 여섯 장이 그대로여야 한다.
 *
 * 붙들어 두는 것
 *   시계    한 장은 늘 1/60초이고, 부를 때만 돈다. 모델이 다 오고 토르의 빛이 다 옮겨질 때까지는 첫 걸음도, 다음 걸음도 떼지 않는다
 *   난수    규칙이 쥔 줄과 나머지를 가른다. three 가 물건마다 이름을 짓느라 같은 Math.random 을 부르므로, 하나로 두면 그림만 하나 더해도 봇의 판이 통째로 달라진다
 *   화면 표시   CSS 의 움직임은 진짜 시계로 간다: 찍을 때 끝까지 보낸다. 그림(svg) 안의 움직임은 거기에 안 걸려 처음 꼴로 세운다. 따로 떼어 둔 층(will-change)은 풀고 찍는다: 튀는 피해 숫자가 처음 칠해진 크기로 굳어, 언제 한 번 쉬었는지에 따라 글자의 결이 달라진다
 *   그리기    그래픽 카드가 아니라 처리기로 그린다. 카드는 멈춰 세운 같은 한 장을 다시 그려도 픽셀 몇이 조금씩 달라진다. 넘기는 동안에는 그리지 않으므로 여섯 장에 1분이 안 걸린다
 *
 * 못 보는 것
 *   카드에서만 나는 차이, 적지 않은 화질(높음과 낮음을 따로 찍어야 둘 다 본다), 60초 뒤의 판, 찍은 장과 장 사이, 유물을 고르는 창과 끝 화면, 소리
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'

import { findBrowser, freePort, startPreview, waitForServer } from './lib/local.mjs'
import { readPng } from './shots/png.mjs'

const OUT = 'test-results/night-same'
/** 찍은 빌드의 페이지를 함께 남긴다. 부르는 묶음 파일의 이름(night-….js)이 거기 있고, 이름은 내용에서 나온다: 페이지가 같으면 같은 빌드다 */
const PAGE = 'night.html'
const SEED = 7
const PC = { viewport: { width: 1280, height: 720 } }
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }
/** 시작마다 화면의 크기와 찍는 때 (첫 걸음부터 센 초) */
const STARTS = {
  no: { size: PC, at: [6, 30, 60] },
  bear: { size: PHONE, at: [6, 30, 60] },
}
const SHOTS = Object.entries(STARTS).flatMap(([start, { at }]) => at.map((s) => ({ start, s, name: `${start}-${s}` })))

/** 페이지가 실리기 앞에 시계와 난수를 붙든다. __tick 을 부를 때만 한 장이 돈다 */
const hold = (seed) => {
  const line = (dice) => () => (dice = (dice * 16807) % 2147483647) / 2147483647
  // 규칙은 이 함수를 쥐고 간다 (night.ts 의 new Night)
  let rule = line(seed)
  Math.random = () => rule()
  window.__split = () => {
    rule = line(seed)
    Math.random = line(seed + 1)
  }
  let now = 1000
  performance.now = () => now
  let queue = []
  window.requestAnimationFrame = (cb) => queue.push(cb)
  window.__tick = (ms) => {
    now += ms
    const list = queue
    queue = []
    for (const cb of list) cb(now)
  }
}

/** 다 실린 뒤, 첫 걸음 앞에 */
const setup = () => {
  const { run, seen, painter, governor } = window.__night
  // 멈춰 세운 것을 느린 기기로 알고 화질을 낮추지 않게 한다
  governor.feed = () => false
  seen.still = true
  // 곰은 판이 설 때 난수를 셋 받았다: 그 앞에 물건을 몇이나 만들었는지에 따라 달라지는 값이다
  for (const f of run.foes) if (f.kind === 'bear') Object.assign(f, { speed: 0, phase: 5, cd: 2.5 })
  window.__split()

  let quiet = false
  const draw = painter.draw.bind(painter)
  painter.draw = (x, z) => void (quiet || draw(x, z))
  let late
  const ripen = painter.ripen.bind(painter)
  painter.ripen = () => (late = ripen())
  /** n 장을 넘기고 마지막 한 장만 그린다 */
  window.__go = async (n) => {
    for (let i = 1; i <= n; i++) {
      quiet = i < n
      seen.nudge = 1 / 60
      window.__tick(1000 / 60)
      if (!late) continue
      // 토르의 빛은 진짜 시간을 들여 옮긴다. 옮긴 것을 night.ts 가 알아차릴 때까지 쉰다
      await late.catch(() => {})
      await new Promise((done) => setTimeout(done))
      late = undefined
    }
    await Promise.all([document.fonts.ready, ...[...document.images].map((e) => e.decode().catch(() => {}))])
  }
}

/** 그리는 물건 하나가 이름을 짓느라 부르는 만큼 */
const stir = () => {
  for (let i = 0; i < 12; i++) Math.random()
}

async function shoot(name, { dist, query, stir: more }) {
  // 있던 폴더를 비우고 찍으므로, 다른 자리를 가리키는 이름은 받지 않는다
  if (!/^[^\\/.][^\\/]*$/.test(name)) throw new Error(`폴더 이름 하나만 받는다: ${name}`)
  const folder = join(OUT, name)
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })
  const port = await freePort()
  const { stop } = startPreview(port, dist)
  let bad = 0
  try {
    await waitForServer(`http://localhost:${port}/`)
    const browser = await chromium.launch({ executablePath: findBrowser(), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
    for (const [start, { size, at }] of Object.entries(STARTS)) {
      const page = await browser.newPage(size)
      page.on('pageerror', (e) => (bad++, console.error('!!', e.message)))
      await page.addInitScript(hold, SEED)
      if (more) await page.addInitScript(stir)
      const got = await page.goto(`http://localhost:${port}/night.html?autoplay&intro=${start}${query && `&${query}`}&q=high`)
      writeFileSync(join(folder, PAGE), await got.text())
      // 다 섰다고 한 뒤에도 정예와 현자가 온다. 차오르던 줄(#note)은 두 장이 더 돌아야 걷히므로, 다 온 뒤에 시간을 멈춘 채로 돌린다
      await page.waitForFunction(() => window.__night?.night.ready && (window.__tick(0), !document.querySelector('#note')), null, { polling: 100, timeout: 90000 })
      await page.evaluate(setup)
      let from = 0
      for (const s of at) {
        const n = Math.round((s - from) * 60)
        if (more) {
          await page.evaluate((n) => window.__go(n), n >> 1)
          await page.evaluate(stir)
        }
        await page.evaluate((n) => window.__go(n), more ? n - (n >> 1) : n)
        await page.evaluate(() => {
          for (const e of document.querySelectorAll('svg')) if (!e.ownerSVGElement) (e.pauseAnimations(), e.setCurrentTime(0))
        })
        // 찍기의 기본 한도(30초)를 넘긴 적이 있어 넉넉히 둔다
        await page.screenshot({ path: join(folder, `${start}-${s}.png`), timeout: 120000, animations: 'disabled', style: '* { will-change: auto !important }' })
        from = s
      }
      await page.close()
    }
    // 닫기를 기다리지 않는다: 바쁜 컴퓨터에서는 크롬이 닫히는 데 몇 분이 걸리기도 한다
    void browser.close().catch(() => {})
  } finally {
    stop()
  }
  console.log(`여섯 장을 찍었다: ${folder}`)
  return bad
}

/** 두 그림의 다른 픽셀: 몇인가, 가장 크게 다른 값, 그것을 다 담는 네모 */
function differ(a, b) {
  const [A, B] = [readPng(a), readPng(b)]
  if (A.width !== B.width || A.height !== B.height) return { n: Infinity, say: `크기가 다르다 (${A.width}×${A.height}, ${B.width}×${B.height})` }
  let [n, most, left, top, right, low] = [0, 0, Infinity, Infinity, 0, 0]
  for (let i = 0; i < A.data.length; i += 4) {
    const d = Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2]))
    if (!d) continue
    n++
    const [x, y] = [(i / 4) % A.width, Math.floor(i / 4 / A.width)]
    ;[most, left, top, right, low] = [Math.max(most, d), Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(low, y)]
  }
  return { n, say: n ? `${n.toLocaleString()}픽셀이 다르다 (${((n / A.width / A.height) * 100).toFixed(2)}%, 가장 큰 차이 ${most}/255, 자리 ${left},${top}에서 ${right},${low})` : '같다 (0픽셀)' }
}

const { values, positionals } = parseArgs({ allowPositionals: true, options: { dist: { type: 'string' }, query: { type: 'string', default: '' }, stir: { type: 'boolean', default: false } } })
if (positionals.length === 2) {
  let bad = 0
  const [a, b] = positionals.map((p) => join(OUT, p, PAGE)).map((f) => (existsSync(f) ? readFileSync(f, 'utf8') : ''))
  if (a && a === b) console.log(`둘 다 같은 빌드(${a.match(/night-[\w-]+\.js/)})로 찍었다. 코드를 고쳤다면 새로 짓고 다시 찍는다`)
  for (const { name } of SHOTS) {
    const { n, say } = differ(...positionals.map((p) => join(OUT, p, `${name}.png`)))
    if (n) bad++
    console.log(`${name}초  ${say}`)
  }
  process.exitCode = bad ? 1 : 0
} else if (positionals.length === 1) {
  const bad = await shoot(positionals[0], values)
  setTimeout(() => process.exit(bad ? 1 : 0), 1500)
} else throw new Error('쓰는 법은 파일 머리에 있다')
