/**
 * 인트로 스토리보드를 찍는다 (intro.html). 크롬은 보이지 않게 하나만 띄우고, 끝나면 닫는다.
 *   node scripts/intro-shots.mjs bear <나올 폴더> [bark,fur,moss]     곰만: 네 자세와 흩어지기
 *   node scripts/intro-shots.mjs at <나올 폴더> 3.2,9.3,…  [너비x높이]  대본의 시각마다 한 장
 *   node scripts/intro-shots.mjs film <나올 폴더> [끝나는 때] [1280x720] 처음부터 영상으로 (1분 남짓)
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

import { findBrowser } from './lib/local.mjs'

const [what, folder, list = '', size = '1280x720'] = process.argv.slice(2)
if (!['bear', 'at', 'film'].includes(what) || !folder) throw new Error('쓰는 법은 파일 머리에 있다')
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
  } else if (what === 'film') {
    const page = await open(`w=${w}&h=${h}`)
    page.setDefaultTimeout(0)
    const { data, ...told } = await page.evaluate((end) => window.__film.record(end, 1_900_000), Number(list || 32.5))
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
