// 검증 #260: ?autoplay 로 봇을 돌려 고르기가 같은 프레임에 끝나 화면이 world 로 돌아오는지, 오류가 없는지 본다.
// 사용법: node test-results/verify-260/mine/autoplay.mjs --dist <빌드 폴더>
import { chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from './scripts/lib/local.mjs'
const i = process.argv.indexOf('--dist')
const DIST = i > 0 ? process.argv[i + 1] : 'dist'
const PORT = await freePort()
const { url, stop } = startPreview(PORT, DIST === 'dist' ? undefined : DIST)
let browser
try {
  if (!(await waitForServer(`${url}/`))) throw new Error('서버가 뜨지 않음')
  browser = await chromium.launch({ executablePath: findBrowser() })
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${url}/?fresh&autoplay&fast`)
  const screens = {}
  let last = null
  for (let k = 0; k < 100; k++) {
    await page.waitForTimeout(200)
    const s = await page.evaluate(`({ screen: __game.screen, relics: __game.run ? Object.keys(__game.run.relics).length : 0, lv: __game.run ? __game.run.level : 0, kills: __game.run ? __game.run.kills : 0, picking: !!(__game.run && __game.run.picking), region: __game.run ? __game.run.region : null })`)
    screens[s.screen] = (screens[s.screen] ?? 0) + 1
    last = s
  }
  console.log(JSON.stringify({ dist: DIST, screens, last, errors }))
} finally {
  await browser?.close().catch(() => {})
  stop()
}
process.exit(0)
