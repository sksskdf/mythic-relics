import { chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from '../../scripts/lib/local.mjs'
import { HOLD_INIT, MOMENTS, holdJs, waitHeld } from '../../scripts/shots/moment.mjs'
const M = MOMENTS.strike, PORT = await freePort(); const { url, stop } = startPreview(PORT); let browser
try {
  await waitForServer(url + '/'); browser = await chromium.launch({ executablePath: findBrowser() })
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage()
  await page.addInitScript(HOLD_INIT); await page.goto(url + M.path); await page.waitForTimeout(1500)
  await page.evaluate(holdJs('strike', 15)); await page.waitForTimeout(M.wait); await waitHeld(page, M.timeout)
  console.log(JSON.stringify(await page.evaluate(`(() => { const r = __game.run, h = r.hero, d = (o) => Math.round(Math.hypot(o.x - h.x, o.y - h.y));
    return { hero: [Math.round(h.x), Math.round(h.y)], trial: r.trial ? { wave: r.trial.wave, secret: r.trial.secret } : null, ruinsWon: r.ruinsWon.size, relicGems: r.gems.filter((g) => g.relic).map((g) => [g.relic, d(g)]),
      nearestRuin: Math.min(...r.map.ruins.map(d)), nearestSecret: Math.min(...(r.map.secrets || []).map(d)), secretXY: (r.map.secrets||[]).filter(s=>s.region===2).map(s=>[Math.round(s.x),Math.round(s.y)]) } })()`)))
} finally { await browser?.close().catch(() => {}); stop() }
process.exit(0)
