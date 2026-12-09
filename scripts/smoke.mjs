// 브라우저 스모크: 빌드한 게임을 열어 제목 → 제단 → 원정(봇이 움직이고 유물을 고름) → 결과 → 제단까지 돈다.
// 컴퓨터(1280×720)와 휴대폰(390×844) 두 크기로 보고, 스크린숏을 test-results/smoke/에 남긴다.
// 사용법: npm run build && node scripts/smoke.mjs
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const PORT = 4191
const OUT = 'test-results/smoke'
const BROWSERS = [process.env.CHROMIUM_PATH, '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/usr/bin/google-chrome'].filter(Boolean)
const exe = BROWSERS.find((p) => existsSync(p))
mkdirSync(OUT, { recursive: true })
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', detached: true })
const stop = () => {
  try {
    process.kill(-server.pid)
  } catch {}
}
let failed = false
try {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`http://localhost:${PORT}/`)).ok) break
    } catch {}
    await new Promise((r) => setTimeout(r, 200))
  }
  const browser = await chromium.launch({ executablePath: exe })
  for (const [name, w, h, touch] of [['pc', 1280, 720, false], ['phone', 390, 844, true]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await page.goto(`http://localhost:${PORT}/?fresh`)
    await page.waitForSelector('#begin')
    await page.waitForTimeout(600)
    await page.screenshot({ path: `${OUT}/${name}-title.png` })
    await page.click('#begin')
    await page.waitForSelector('#start')
    await page.waitForTimeout(600)
    await page.screenshot({ path: `${OUT}/${name}-altar.png` })
    await page.click('#start')
    // 봇처럼 움직인다: 게임 안의 봇을 빌려 쓴다
    await page.evaluate(() => {
      const g = window.__game
      window.__smokeTimer = setInterval(() => {
        const r = g.run
        if (!r) return
        const b = document.querySelector('.pcard')
        if (b) b.click()
      }, 200)
    })
    let picked = false
    for (let i = 0; i < 40; i++) {
      await page.waitForTimeout(250)
      if (!picked && (await page.$('.pcard'))) {
        await page.screenshot({ path: `${OUT}/${name}-pick.png` })
        picked = true
      }
    }
    await page.screenshot({ path: `${OUT}/${name}-run.png` })
    const state = await page.evaluate(() => ({ screen: window.__game.screen, t: window.__game.run?.t ?? 0, kills: window.__game.run?.kills ?? 0 }))
    if (!(state.t > 3)) throw new Error(`${name}: 원정이 흐르지 않음 ${JSON.stringify(state)}`)
    // 끝내고 제단으로
    await page.evaluate(() => window.__game.run.giveUp())
    await page.waitForSelector('#back', { timeout: 10000 })
    await page.screenshot({ path: `${OUT}/${name}-end.png` })
    await page.click('#back')
    await page.waitForSelector('#start')
    if (errors.length) throw new Error(`${name}: 오류 ${errors.join(' / ')}`)
    console.log(`${name}: 제단 → 원정 ${state.t.toFixed(1)}초(처치 ${state.kills}) → 결과 → 제단, 오류 없음`)
    await page.close()
  }
  await browser.close()
} catch (e) {
  failed = true
  console.error(String(e?.stack ?? e))
} finally {
  stop()
}
process.exit(failed ? 1 : 0)
