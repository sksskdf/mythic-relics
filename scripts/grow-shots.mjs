/**
 * 자라는 주먹질(#304 1단계)을 데모의 사본에서 찍는다. 저장소의 데모는 고치지 않는다: src 를 test-results 아래에 옮겨 놓고 거기에만 빛(grow.ts)을 끼운다.
 *   node scripts/grow-shots.mjs stills <나올 폴더> [보이는 넓이의 반(미터)=8.4] [1280x720] [0,1,2,3,4,5] [휘두른 뒤(초)=0.1] [책의 크기=1.5, 0이면 없음]
 *   node scripts/grow-shots.mjs parts <나올 폴더>      한 장(grow-sheet.mjs)에 들어갈 장면들
 * 단계마다 같은 자리, 같은 적, 같은 팔, 휘두른 뒤 같은 때에 멈춘다. 크롬은 보이지 않게 하나만 띄운다.
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

import { findBrowser } from './lib/local.mjs'

const [what = 'stills', folder = 'test-results/grow', half = '8.4', size = '1280x720', list = '0,1,2,3,4,5', when = '0.1', book = '1.5'] = process.argv.slice(2)
const STAGE = 'test-results/grow-stage'
const [W, H] = size.split('x').map(Number)

function build() {
  rmSync(STAGE, { recursive: true, force: true })
  mkdirSync(STAGE, { recursive: true })
  for (const f of ['src', 'night.html', 'tsconfig.json', 'package.json']) cpSync(f, join(STAGE, f), { recursive: true })
  const edit = (f, pairs) => {
    let s = readFileSync(join(STAGE, f), 'utf8').replaceAll('\r\n', '\n')
    for (const [a, b] of pairs) {
      if (s.split(a).length !== 2) throw new Error(`${f}: 한 곳이어야 한다: ${a}`)
      s = s.replace(a, () => b)
    }
    writeFileSync(join(STAGE, f), s)
  }
  // 빈손으로 시작한다
  edit('src/look3d/start.ts', [
    [`const LEVEL = 24\n`, `const LEVEL = 1\n`],
    [`  ['mjolnir', 5],\n  ['aegis', 5],\n  ['idun', 5],\n`, ''],
    [`  carry: 'mjolnir',\n`, ''],
    [`, { stat: 'relic', v: 1, relic: 'mjolnir' }`, ''],
  ])
  edit('src/look3d/night.ts', [
    [`import { Gods } from './gods'\n`, `import { Gods } from './gods'\nimport { Grow, STEPS } from './grow'\n`],
    [`  const gods = new Gods(painter, land)\n`, `  const gods = new Gods(painter, land)\n  const grow = new Grow(painter, land)\n`],
    [`    view = viewOf(w, h)\n`, `    view = viewOf(w, h)\n    const zoom = (window as never as { __half?: number }).__half ?? (Number(params.get('half')) || view.half.x)\n    view.half = { x: zoom, z: (zoom * view.half.z) / view.half.x }\n`],
    [`night.step(h, auto ? night.botMove() : moveInput())`, `night.step(h, (window as never as { __move?: { x: number; y: number } }).__move ?? { x: 0, y: 0 })`],
    [`        gods.update(run, all, h)\n`, `        gods.update(run, all, h)\n        grow.update(run, all, h)\n        ;(window as never as { __hit?: (g: Grow) => void }).__hit?.(grow)\n`],
    [`    eye.x += (at.x - eye.x) * k\n`, `    eye.x += (at.x + ((window as never as { __pan?: number }).__pan ?? 0) - eye.x) * k\n`],
    [`    gods.draw(run, body)\n`, `    gods.draw(run, body)\n    grow.draw()\n`],
    [`    if (!seen.result) requestAnimationFrame(frame)\n  }\n  // 점검`, `    if (!seen.result) Object.assign(window, { __tick: frame })\n  }\n  // 점검`],
    [`return void requestAnimationFrame(frame)`, `return void Object.assign(window, { __tick: frame })`],
    [`  requestAnimationFrame(frame)\n}\n`, `  Object.assign(window, { __tick: frame })\n}\n`],
    [`{ night, run, seen,`, `{ grow, STEPS, feel, land, eye, night, run, seen,`],
    // 토르의 빛은 미리 옮겨 둔다
    [`= born ? 'yes' : 'no'\n`, `= 'yes'\n`],
    [`      busy = false\n`, `      busy = false\n      Object.assign(seen, { all: true })\n`],
  ])
}

/** 적이 서는 자리 (주인공에게서, 규칙의 길이) */
/** 한 장에 들어갈 장면: 이름, 너비, 높이, 보이는 넓이의 반, 주인공에게서 옆으로 비킨 카메라, 대본 */
const PARTS = [
  ...[0, 1, 2, 3, 4].map((n) => [`s${n}`, 912, 642, 4.7, 1.75, { n }]),
  ['s5', 1232, 916, 6.6, 0, { n: 5 }],
  ['pick', 912, 642, 4.7, 0.9, { n: 0, scene: 'pick' }],
  ['boss', 912, 708, 4.9, 1.3, { n: 4, scene: 'boss' }],
]
const FOES = [
  ['grunt', 21, -3], ['runner', 30, 17], ['grunt', 47, -14], ['grunt', 63, 11], ['runner', 68, -31], ['grunt', 85, -8], ['grunt', 92, 27], ['runner', 112, -26], ['grunt', 118, 6],
  ['grunt', -46, 20], ['runner', -57, -20], ['grunt', -86, 2], ['grunt', -98, 34], ['grunt', -14, 48], ['runner', 32, 52], ['grunt', -20, -47], ['grunt', 24, -56], ['grunt', -112, -28],
]

mkdirSync(folder, { recursive: true })
build()
const server = await createServer({ configFile: false, root: STAGE, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null, fs: { strict: false } } })
await server.listen()
const browser = await chromium.launch({ executablePath: findBrowser(), args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--force_high_performance_gpu'] })
let bad = 0
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } })
  page.on('pageerror', (e) => (bad++, console.error('!!', e.message)))
  page.on('console', (m) => m.type() === 'error' && console.error('>>', m.text().slice(0, 600)))
  const from = Date.now()
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/night.html?q=high&half=${half}`, { timeout: 90000, waitUntil: 'commit' })
  for (let i = 0; ; i++) {
    if (await page.evaluate(() => { window.__tick?.(performance.now()); return !!window.__night?.seen.all })) break
    if (i > 3000) throw new Error('뜨지 않았다')
    await page.waitForTimeout(50)
  }
  await page.evaluate(() => window.__night.painter.ripen())
  await page.evaluate(async () => (window.__book = await import('/src/look3d/grow-book.ts')))
  await page.addScriptTag({ content: readFileSync('scripts/lib/grow-stage.js', 'utf8') })
  console.log(`${((Date.now() - from) / 1000).toFixed(1)}초에 섰다`)
  if (what === 'stills')
    for (const n of list.split(',').map(Number)) {
      const { url, ...told } = await page.evaluate((o) => window.__still(o), { n, foes: FOES, when: +when, book: +book })
      writeFileSync(join(folder, `${n}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
      console.log(n, JSON.stringify(told))
    }
  if (what === 'parts')
    for (const [name, w, h, half, pan, script] of PARTS) {
      if (process.argv[4] && !process.argv[4].split(',').includes(name)) continue
      await page.setViewportSize({ width: w, height: h })
      await page.evaluate(([half, pan]) => Object.assign(window, { __half: half, __pan: pan }), [half, pan])
      await page.evaluate(() => new Promise((r) => setTimeout(r, 120)))
      const { url, ...told } = await page.evaluate((o) => window.__still(o), { foes: FOES, when: 0.1, book: 0, ...script })
      writeFileSync(join(folder, `${name}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
      console.log(name, JSON.stringify(told))
    }
} finally {
  await Promise.race([Promise.all([browser.close(), server.close()]), new Promise((r) => setTimeout(r, 4000))])
}
process.exit(bad ? 1 : 0)
