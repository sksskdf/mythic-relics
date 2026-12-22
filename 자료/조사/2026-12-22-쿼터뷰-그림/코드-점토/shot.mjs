// node shot.mjs 이름 가로x세로 주소 [이름 가로x세로 주소 …] : 한 브라우저에서 나란히 찍는다
import { chromium } from 'playwright-core'
import { findBrowser } from '../../../scripts/lib/local.mjs'
const a = process.argv.slice(2), t0 = Date.now()
const b = await chromium.launch({ executablePath: findBrowser(), args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu'] })
await Promise.all(a.flatMap((_, i) => (i % 3 ? [] : [i])).map(async (i) => { const [w, h] = a[i + 1].split('x').map(Number), page = await b.newPage({ viewport: { width: w, height: h } }); let bad; const fail = new Promise((r) => (bad = r))
  page.on('pageerror', (e) => { console.log('ERR', e.stack?.slice(0, 700)); bad() }); page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/404|GPU stall|X3595/.test(m.text()) && (console.log(m.type(), m.text().slice(0, 1500)), m.type() === 'error' && bad()))
  await page.goto('http://localhost:5201/test-results/3d-clay/app/scene.html?' + a[i + 2]); await Promise.race([fail, page.waitForFunction('document.title==="ok"', null, { timeout: 50000 }).catch(() => console.log('시간 넘김'))])
  console.log(a[i], JSON.stringify(await page.evaluate('window.__info ?? null'))); await page.screenshot({ path: decodeURIComponent(new URL('../' + a[i] + '.png', import.meta.url).pathname.slice(1)) }); await page.close() }))
await b.close(); console.log('걸린 시간', Date.now() - t0, 'ms')
