// 창 없는 크롬으로 견본을 찍는다. 인자마다 「질의|파일|너비x높이|(있으면)찍은 뒤 돌릴 JS」
import { chromium } from 'playwright-core'
import { findBrowser } from '../../../scripts/lib/local.mjs'
const b = await chromium.launch({ executablePath: findBrowser(), args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu'] })
await Promise.all(process.argv.slice(2).map(async (a) => {
  const [q, out, size = '1920x1080', js] = a.split('|'), [width, height] = size.split('x').map(Number)
  const page = await b.newPage({ viewport: { width, height } }); let bad; const fail = new Promise((r) => (bad = r))
  page.on('pageerror', (e) => { console.log('ERR', out, e.message, e.stack?.slice(0, 500)); bad() })
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && console.log(out, m.text().slice(0, 1500)))
  await page.goto('http://localhost:5198/test-results/3d-ink/app/scene.html?' + q, { waitUntil: 'commit' })
  await Promise.race([fail, page.waitForFunction('document.title==="ok"', null, { timeout: 55000 }).catch(() => console.log('시간 넘김', out))])
  console.log(out, JSON.stringify(await page.evaluate(js ?? 'window.__info ?? null').catch((e) => e.message.slice(0, 200))))
  await page.screenshot({ path: 'test-results/3d-ink/' + out })
}))
await b.close()
