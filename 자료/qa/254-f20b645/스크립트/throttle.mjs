// CPU 를 느리게 한 크롬에서 화면 07 · 26 을 review-set 과 같은 차례로: 헛 FAIL 이 나는지, 글에 frames 가 보이는지
import { chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from '../../scripts/lib/local.mjs'
import { HOLD_INIT, MOMENTS, holdJs, holdReport, waitHeld } from '../../scripts/shots/moment.mjs'
const rate = Number(process.argv[2] || 6)
const PORT = await freePort(); const { url, stop } = startPreview(PORT); let browser
try {
  await waitForServer(url + '/')
  browser = await chromium.launch({ executablePath: findBrowser() })
  for (const name of ['strike', 'relic']) {
    const M = MOMENTS[name]
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }); const page = await ctx.newPage()
    const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate })
    const t0 = Date.now()
    try {
      await page.addInitScript(HOLD_INIT); await page.goto(url + M.path); await page.waitForTimeout(1500)
      await page.evaluate(holdJs(name, M.frame)); await page.waitForTimeout(M.wait)
      await waitHeld(page, M.timeout); const f = `test-results/verify-254/thr-${name}.png`; await page.screenshot({ path: f })
      const rep = await holdReport(page, f, name)
      console.log(name, 'ok', JSON.stringify(rep.at), 'secs', (Date.now() - t0) / 1000)
    } catch (e) { console.log(name, 'FAIL', String(e.message).split('\n')[0], 'secs', (Date.now() - t0) / 1000) }
    await ctx.close()
  }
} finally { await browser?.close().catch(() => {}); stop() }
process.exit(0)
