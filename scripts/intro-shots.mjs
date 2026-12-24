/**
 * 인트로 스토리보드를 찍는다 (intro.html). 크롬은 보이지 않게 하나만 띄우고, 끝나면 닫는다.
 *   node scripts/intro-shots.mjs bear <나올 폴더> [bark,fur,moss]     곰만: 네 자세와 흩어지기
 *   node scripts/intro-shots.mjs at <나올 폴더> 3.2,9.3,…  [너비x높이]  대본의 시각마다 한 장
 *   node scripts/intro-shots.mjs fight <나올 폴더> 봇,growl:1,aim:1.6,none:0.4  [너비x높이]  조작이 넘어간 뒤를 규칙으로 싸우며, 곰의 상태마다 한 장
 *   node scripts/intro-shots.mjs film <나올 폴더> [끝나는 때] [1280x720] 처음부터 영상으로
 *   node scripts/intro-shots.mjs demo <나올 폴더> 0,3.2,9.3,…  [너비x높이]  데모(night.html?intro)를 한 장씩 밀며, 밝아지기 시작한 뒤의 때마다 한 장. 0-26@20 이라고 적으면 0초부터 26초까지 1초에 스무 장
 *   node scripts/intro-shots.mjs book <나올 폴더> 20 [너비x높이]        데모에서 곰의 체력이 얼마 안 남은 때부터 책 메뉴가 다 떠오를 때까지, 1초에 스무 장
 *   node scripts/intro-shots.mjs pack <찍어 둔 폴더> 20 [너비x높이]    그 폴더의 그림을 차례대로 1초에 스무 장인 영상으로 묶는다
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

import { findBrowser } from './lib/local.mjs'

const [what, folder, list = '', size = '1280x720', query = 'intro'] = process.argv.slice(2)
if (!['bear', 'at', 'fight', 'film', 'demo', 'book', 'pack'].includes(what) || !folder) throw new Error('쓰는 법은 파일 머리에 있다')
mkdirSync(folder, { recursive: true })
const server = await createServer({ configFile: false, root: process.cwd(), logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } })
await server.listen()
const base = `http://127.0.0.1:${server.httpServer.address().port}`
const browser = await chromium.launch({ executablePath: findBrowser(), args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu'] })
let bad = 0
async function open(query) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('pageerror', (e) => (bad++, console.error('!!', e.message)))
  page.on('console', (m) => m.type() === 'error' && (bad++, console.error('!!', m.text().slice(0, 1500))))
  const from = Date.now()
  await page.goto(`${base}/intro.html?still&${query}`)
  await page.waitForFunction(() => document.title === 'ok' || document.title === 'bad', null, { timeout: 90000 })
  console.log(`${query || '처음 상태'} ${((Date.now() - from) / 1000).toFixed(1)}초에 섰다`)
  return page
}
const save = async (page, name) => {
  const url = await page.evaluate(() => window.__film.jpg())
  writeFileSync(join(folder, `${name}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
}
try {
  const [w, h] = size.split('x')
  if (what === 'bear') {
    for (const look of (list || 'bark,fur,moss').split(',')) {
      const page = await open(`look=${look}&w=800&h=600`)
      for (const [name, pose, yaw, half, gone] of [['1-서기', 'stand', -0.75, 4.2, 0], ['2-걷기', 'walk', -1.3, 4.2, 0], ['3-일어서기', 'rear', -0.75, 5, 0], ['4-내려치기', 'slam', -0.75, 4.6, 0], ['5-흩어지기', 'rear', -0.75, 5, 0.35], ['6-흩어진-뒤', 'rear', -0.75, 5, 1.6]]) {
        await page.evaluate((a) => window.__film.bear(...a), [pose, yaw, half, gone])
        await save(page, `${look}-${name}`)
      }
      await page.close()
    }
  } else if (what === 'fight') {
    const page = await open(`w=${w}&h=${h}`)
    const [who, ...when] = list.split(',')
    let i = 0
    for (const [phase, since] of when.map((v) => v.split(':'))) {
      console.log(phase, JSON.stringify(await page.evaluate((a) => window.__film.fight(...a), [who, phase, Number(since)])))
      await save(page, `${++i}-${phase}`)
    }
  } else if (what === 'demo' || what === 'book') {
    const phone = w < 600
    const context = await browser.newContext({ viewport: { width: Number(w), height: Number(h) }, hasTouch: phone, isMobile: phone, deviceScaleFactor: 1 })
    const page = await context.newPage()
    page.on('pageerror', (e) => (bad++, console.error('!!', e.message)))
    page.on('console', (m) => m.type() === 'error' && (bad++, console.error('!!', m.text().slice(0, 1500))))
    // 한 장에 0.05초까지만 나아간다: 손으로 놀 때와 같은 걸음이다
    const go = (dt) =>
      page.evaluate(async (dt) => {
        const { seen, stage, run, night } = window.__night
        for (let left = dt; left > 1e-6; left -= 0.05) {
          seen.nudge = Math.min(0.05, left)
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        }
        return { scene: stage.scene, phase: run.bear?.mind.phase ?? '', book: night.found.phase, bear: run.bear ? run.bear.foe.hp / run.bear.foe.max : 0 }
      }, dt)
    if (list.includes('@')) {
      // 영상은 얼굴을 고르는 데서 시작한다: 1초 남짓 멈춰 있는 그림
      await page.goto(`${base}/night.html?intro`)
      await page.waitForSelector('#faces .go')
      await page.waitForTimeout(1500)
      for (let i = 0; i < 24; i++) await page.screenshot({ path: join(folder, `-${String(i).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 90 })
    }
    await page.goto(`${base}/night.html?autoplay&${what === 'book' ? 'intro=bear' : query}`)
    await page.waitForFunction(() => window.__night && ((window.__night.seen.still = true), window.__night.seen.ready), null, { timeout: 90000 })
    const shot = (t) => page.screenshot({ path: join(folder, `${t.toFixed(2).padStart(6, '0')}.jpg`), type: 'jpeg', quality: 90 })
    if (what === 'book') {
      let told = await go(0.1)
      while (told.bear > 0.22) told = await go(0.1)
      const fps = Number(list || 20)
      let was = ''
      for (let i = 0; told.book !== 'worn' && i < 40 * fps; i++) {
        if (told.scene !== was) console.log((i / fps).toFixed(2), (was = told.scene))
        await shot(i / fps)
        told = await go(1 / fps)
      }
    } else {
      const [, from, to, fps] = /^([\d.]+)-([\d.]+)@(\d+)$/.exec(list) ?? []
      const when = fps ? Array.from({ length: Math.round((to - from) * fps) }, (_, i) => Number(from) + i / fps) : list.split(',').map(Number)
      let now = 0
      for (const t of when) {
        const told = await go(t - now)
        now = t
        if (!fps) console.log(t, told.scene, told.phase)
        await shot(t)
      }
    }
  } else if (what === 'pack') {
    const page = await open(`w=${w}&h=${h}`)
    page.setDefaultTimeout(0)
    const files = readdirSync(folder).filter((f) => f.endsWith('.jpg')).sort()
    await page.exposeFunction('shotAt', (i) => readFileSync(join(folder, files[i])).toString('base64'))
    const { data, ...told } = await page.evaluate(([n, fps]) => window.__film.record(n / fps, 2_000_000, fps, async (i) => createImageBitmap(await (await fetch(`data:image/jpeg;base64,${await window.shotAt(i)}`)).blob())), [files.length, Number(list)])
    writeFileSync(`${folder}.mp4`, Buffer.from(data, 'base64'))
    console.log(`${folder}.mp4`, JSON.stringify(told), `${((data.length * 0.75) / 1e6).toFixed(1)}MB`)
  } else if (what === 'film') {
    const page = await open(`w=${w}&h=${h}`)
    page.setDefaultTimeout(0)
    const { data, ...told } = await page.evaluate((end) => window.__film.record(end, 2_000_000), Number(list || 32.5))
    const file = join(folder, `film.${told.type.includes('mp4') ? 'mp4' : 'webm'}`)
    writeFileSync(file, Buffer.from(data, 'base64'))
    console.log(file, JSON.stringify(told), `${(data.length * 0.75 / 1e6).toFixed(1)}MB`)
  } else {
    const page = await open(`w=${w}&h=${h}`)
    console.log('곰의 키', JSON.stringify(await page.evaluate(() => window.__film.tall())))
    for (const t of list.split(',').map(Number).sort((a, b) => a - b)) {
      await page.evaluate((t) => window.__film.at(t), t)
      await save(page, t.toFixed(2).padStart(5, '0'))
    }
  }
} finally {
  // 크롬이 늦게 사라지는 일이 있어 5초만 기다린다
  await Promise.race([Promise.all([browser.close(), server.close()]), new Promise((r) => setTimeout(r, 5000))])
}
process.exit(bad ? 1 : 0)
