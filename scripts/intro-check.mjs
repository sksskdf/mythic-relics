/**
 * 데모의 인트로를 사람이 하듯 눌러 본다 (night.html?intro). 크롬은 보이지 않게 하나만 띄운다.
 *   node scripts/intro-check.mjs [너비x높이]
 * 얼굴을 고른 누름이 인트로를 넘기지 않나, 고른 뒤 밝아지기까지 몇 초인가, 쥐고 있던 글쇠가 넘어오는 순간 이어지나, 넘어오는 앞뒤에서 몸이 튀지 않나,
 * 처음에는 넘기기가 숨어 있다가 누르면 뜨나, 넘기면 곧장 7번인가, 한 번 본 뒤에는 처음부터 떠 있나를 본다.
 */
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

import { findBrowser } from './lib/local.mjs'

const [w, h] = (process.argv[2] ?? '1280x720').split('x').map(Number)
const server = await createServer({ server: { port: 0 }, logLevel: 'error' })
await server.listen()
const base = server.resolvedUrls.local[0]
const browser = await chromium.launch({ executablePath: findBrowser(), args: ['--mute-audio'] })
const wrong = []
const say = (ok, what) => {
  console.log(ok ? '맞음' : '틀림', what)
  if (!ok) wrong.push(what)
}
try {
  const phone = w < 600
  const context = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone })
  const page = await context.newPage()
  page.on('pageerror', (e) => wrong.push(e.message))
  page.on('console', (m) => m.type() === 'error' && wrong.push(m.text().slice(0, 600)))
  const open = async () => {
    await page.goto(`${base}night.html?intro&fps`)
    await page.waitForSelector('#faces .go')
    // 고르는 화면이 눌리는 때까지
    await page.waitForTimeout(1500)
    const t = Date.now()
    if (phone) await page.tap('#faces .go')
    else await page.keyboard.press('Enter')
    return t
  }
  const plays = (t) => page.waitForFunction((t) => window.__night?.stage?.film.t > t, t, { timeout: 90000 })
  const film = () => page.evaluate(() => ({ t: window.__night.stage.film.t, filming: window.__night.stage.filming, scene: window.__night.stage.scene, next: Number(getComputedStyle(document.querySelector('#intro .next')).opacity) }))

  // ===== 처음 여는 사람 =====
  const t = await open()
  await page.waitForTimeout(700)
  say(await page.evaluate(() => !document.querySelector('#faces') && Number(getComputedStyle(document.querySelector('#intro .black')).opacity) > 0.9), '고르자마자 검은 화면')
  await plays(0.05)
  console.log(`   고른 뒤 대본이 돌기까지 ${((Date.now() - t) / 1000).toFixed(1)}초`)
  let now = await film()
  say(now.filming && now.t < 3 && now.next < 0.05, `얼굴을 고른 누름이 인트로를 넘기지 않는다 (${now.t.toFixed(1)}초, 넘기기 ${now.next})`)
  await plays(13)
  if (!phone) await page.keyboard.down('KeyA')
  // 한 장씩 밀어 넘어오는 앞뒤를 잰다. 장마다 나아가는 시간이 들쭉날쭉하다
  const { out, x } = await page.evaluate(async () => {
    const { seen, stage, run, hero } = window.__night
    seen.still = true
    const spot = () => ({ x: hero.mover.root.x, z: hero.mover.root.z, bx: stage.cast.bear.x, bz: stage.cast.bear.z })
    const out = []
    let was = spot()
    for (let i = 0; i < 400 && out.filter((o) => !o.filming).length < 30; i++) {
      const dt = [0.016, 0.041, 0.009, 0.05, 0.023][i % 5]
      seen.nudge = dt
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const at = spot()
      out.push({ filming: stage.filming, dt, hero: Math.hypot(at.x - was.x, at.z - was.z), bear: Math.hypot(at.bx - was.bx, at.bz - was.bz) })
      was = at
    }
    seen.still = false
    return { out, x: run.hero.x }
  })
  const over = out.findIndex((o) => !o.filming)
  console.log('   넘어오는 앞뒤 (한 장에 움직인 미터)')
  for (const [i, o] of out.slice(Math.max(0, over - 4), over + 6).entries()) console.log(`   ${i === Math.min(4, over) ? '→' : ' '} ${o.dt}초  주인공 ${o.hero.toFixed(3)}  곰 ${o.bear.toFixed(3)}`)
  if (!phone) {
    await page.waitForTimeout(500)
    say((await page.evaluate(() => window.__night.run.hero.x)) < x - 5, '넘어오기 전부터 쥐고 있던 글쇠로 바로 걷는다')
    await page.keyboard.up('KeyA')
  }
  console.log('   0.1초 넘게 끊긴 자리', JSON.stringify(await page.evaluate(() => window.__night.seen.gaps)))

  // ===== 넘기기 =====
  await page.evaluate(() => localStorage.removeItem('mythic-night-intro'))
  await open()
  await plays(2)
  if (phone) await page.touchscreen.tap(w / 2, h / 2)
  else await page.mouse.click(w / 2, h / 2)
  await page.waitForTimeout(500)
  now = await film()
  say(now.filming && now.next > 0.9, `화면을 누르면 넘기기가 뜨고, 그것만으로는 넘어가지 않는다 (${now.next})`)
  if (phone) await page.tap('#intro .next')
  else await page.keyboard.press('Enter')
  await page.waitForTimeout(200)
  now = await film()
  say(!now.filming || now.scene === '7 넘어옴', `넘기면 7번 (${now.scene})`)
  await open()
  await plays(0.6)
  now = await film()
  say(now.next > 0.5, `한 번 본 뒤에는 처음부터 넘기기가 떠 있다 (${now.next})`)
} finally {
  await browser.close()
  await server.close()
}
if (wrong.length) {
  console.error(wrong.join('\n'))
  process.exitCode = 1
}
