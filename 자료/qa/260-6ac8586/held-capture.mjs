// QA #260: 흔들림 도중 창을 열고, 창이 떠 있는 채 이어진 프레임들을 찍는다 (HOLD_INIT 으로 붙잡고 __hold.step 으로 한 프레임씩).
// 사용법(검사대 뿌리에서): node test-results/qa/held-capture.mjs --dist <빌드 폴더> --size 1280x720|390x844 --out <폴더>
// 경우: pause · build(창 30프레임 뒤 닫고 이어서) · pick · hitstop(맞음 멈춤) · relic(유물 줍기 연출 → 고르기 창) · still(흔들지 않는 대조)
// 창이 다 뜬 뒤(1초) CSS 애니메이션(고르기 창의 도는 빛살 · 카드 빛남)을 CDP Animation.setPlaybackRate(0) 으로 멈춘다: 프레임 사이에 달라지는 것이 캔버스뿐이게. 닫기 전에 되돌린다.
// 남기는 것: <out>/<경우>-<줄>-fN.png(스크린숏), -cN.png(장면 캔버스 그대로, 창 뒤 장면) 와 <out>/frames.json(프레임마다 주인공 발밑 고리의 낮은 해상도 좌표, 화면, 페이지 오류)
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from '../../scripts/lib/local.mjs'
import { HOLD_INIT, waitHeld } from '../../scripts/shots/moment.mjs'

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined }
const DIST = arg('--dist') ?? 'dist', SIZE = arg('--size') ?? '1280x720', OUT = arg('--out')
if (!OUT) throw new Error('--out 이 없다')
mkdirSync(OUT, { recursive: true })
const N = 6 // 이어 찍는 프레임 수
const FREE_PATH = '/?fresh&world&at=1'
// probe.mjs 의 FREE_HOLD 와 같다: 적 · 쏜 것 · 적 탄을 프레임마다 지운다
const FREE_HOLD = `{const H=__hold,r=__game.run; H.tick=(r)=>{r.foes.length=0; r.shots.length=0; r.bullets.length=0}; H.after=0; H.ev={type:"probe",t:+r.t.toFixed(4),frame:H.frames}}`
const pos = `(() => { const h = __hold.hero; return { f: __hold.frames, x: h ? h.x : null, y: h ? h.y : null, screen: __game.screen, t: +__game.run.t.toFixed(4) } })()`

const [w, h] = SIZE.split('x').map(Number)
const phone = SIZE === '390x844'
const PORT = await freePort()
const { url, stop } = startPreview(PORT, DIST === 'dist' ? undefined : DIST)
const out = { dist: DIST, size: SIZE, method: 'HOLD_INIT 으로 붙잡고 __hold.step(1) 마다 한 장', cases: {} }
let browser
try {
  if (!(await waitForServer(`${url}/`))) throw new Error('미리보기 서버가 뜨지 않음')
  browser = await chromium.launch({ executablePath: findBrowser() })
  for (const kase of ['pause', 'build', 'pick', 'hitstop', 'relic', 'still']) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(phone ? { deviceScaleFactor: 2, hasTouch: true, isMobile: true } : {}) })
    const page = await ctx.newPage()
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Animation.enable')
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(HOLD_INIT)
    await page.goto(url + FREE_PATH)
    await page.waitForTimeout(1500)
    await page.evaluate(FREE_HOLD)
    await waitHeld(page, 10000)
    await page.evaluate('__hold.step(603)')
    // 카메라가 자리를 잡을 때까지 (30프레임 동안 고리 좌표가 그대로)
    let win = []
    for (let i = 0; i < 500; i++) {
      win = [...win, await page.evaluate(`(__hold.step(1), ${pos})`)].slice(-30)
      if (win.length === 30 && win.every((r) => r.x === win[0].x && r.y === win[0].y)) break
    }
    const rec = { rest: win[29], rows: {} }
    const shotSeq = async (row, n, firstWait) => {
      const list = []
      const freeze = async () => { await page.waitForTimeout(1000); await cdp.send('Animation.setPlaybackRate', { playbackRate: 0 }) } // 창은 진짜 시계로 나타난다: 다 뜬 뒤 멈추고 찍는다
      if (firstWait === true) await freeze()
      for (let i = 1; i <= n; i++) {
        await page.evaluate('__hold.step(1)')
        if (i === 1 && firstWait === 'after-step') await freeze()
        await page.screenshot({ path: `${OUT}/${kase}-${row}-f${i}.png` })
        const du = await page.evaluate(`[...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0].toDataURL('image/png')`)
        writeFileSync(`${OUT}/${kase}-${row}-c${i}.png`, Buffer.from(du.split(',')[1], 'base64'))
        list.push(await page.evaluate(pos))
      }
      rec.rows[row] = list
    }
    // 흔들기 앞 자리 한 장 (닫은 뒤와 견줄 기준)
    await page.screenshot({ path: `${OUT}/${kase}-rest-f0.png` })
    { const du = await page.evaluate(`[...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0].toDataURL('image/png')`); writeFileSync(`${OUT}/${kase}-rest-c0.png`, Buffer.from(du.split(',')[1], 'base64')) }
    if (kase === 'relic') {
      await page.evaluate(`__game.run.pickQueue.push('elite')`)
      let found = false
      for (let i = 0; i < 10 && !found; i++) {
        await page.evaluate('__hold.step(1)')
        found = await page.evaluate(`__hold.log.some((e) => e.type === 'relicFound' && e.from !== 'start')`)
      }
      if (!found) throw new Error('relicFound 가 나지 않았다')
      await shotSeq('reveal', N) // 유물 줍기 연출 첫 프레임들: 흔들려야 한다
      for (let i = 0; i < 300 && (await page.evaluate('__game.screen')) !== 'pick'; i++) await page.evaluate('__hold.step(1)')
      if ((await page.evaluate('__game.screen')) !== 'pick') throw new Error('고르기 창이 뜨지 않았다')
      await page.evaluate('__hold.step(1)')
      await shotSeq('open', N, true)
      rec.canvas = await page.evaluate(`(() => { const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]; return { w: c.width, h: c.height, vw: __hold.hero.vw } })()`)
    } else {
      if (kase !== 'still') {
        await page.evaluate(`{__game.freeze=0; const r=__game.run,h=r.hero; r.events.push({type:'slam',x:h.x+40,y:h.y,r:20}); ${kase === 'pick' ? `r.pickFrom='elite'; r.picking=r.options('elite');` : ''}}`)
        await page.evaluate('__hold.step(1)')
        rec.shake = await page.evaluate(pos)
      }
      if (kase === 'pause' || kase === 'still') await page.keyboard.press('Escape')
      else if (kase === 'build') await page.keyboard.press('b')
      else if (kase === 'hitstop') await page.evaluate('__game.freeze = 0.5')
      rec.openedScreen = await page.evaluate('__game.screen')
      // 창이 뜬 다음 프레임부터 N장 (첫 프레임에 제자리로 옮겨 가는 것은 받아들인 것: 그 뒤를 본다)
      await shotSeq('open', N, kase === 'hitstop' ? false : 'after-step')
      if (kase === 'pause' || kase === 'build' || kase === 'still') {
        await page.evaluate(`__hold.step(${30 - N})`)
        await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 })
        await page.keyboard.press(kase === 'build' ? 'b' : 'Escape')
        rec.closedScreen = await page.evaluate('__game.screen')
        await page.waitForTimeout(400)
        await shotSeq('closed', N)
        await page.evaluate('__hold.step(14)')
        await shotSeq('late', 2) // 닫은 뒤 21~22프레임
      }
    }
    rec.errors = errors
    out.cases[kase] = rec
    await ctx.close()
    const fmt = (l) => l.map((r) => `${r.x},${r.y}`).join(' ')
    console.log(`${kase}: 자리 ${rec.rest.x},${rec.rest.y}${rec.openedScreen ? ` 창 ${rec.openedScreen}` : ''} | ${Object.entries(rec.rows).map(([k, l]) => `${k}[${l[0].screen}] ${fmt(l)}`).join(' | ')}${errors.length ? ` 오류 ${errors.join(';')}` : ''}`)
  }
  writeFileSync(`${OUT}/frames.json`, JSON.stringify(out, null, 1))
} finally {
  await browser?.close().catch(() => {})
  stop()
}
process.exit(0)
