// 검증 #260: 재는 경우 밖의 길을 probe 와 같은 방법(HOLD_INIT 으로 붙잡고 __hold.step 으로 한 프레임씩, 좌표는 __hold.hero)으로 잰다.
// 사용법 (검사대 뿌리에서): node test-results/verify-260/mine/paths.mjs --dist <빌드 폴더> --size 1280x720|390x844 --out <폴더>
// 길: fuseChain(합성 카드를 고른 뒤 곧바로 다음 합성 카드) · autoPause(visibilitychange 로 저절로 멈춤) · hudPause(#pausebtn → #resume) ·
//     hudBuild(#buildbtn → #bclose) · keyPause(Esc, 견줄 거리) · shrine(흔든 뒤 제단 창) · shrineStill(흔들지 않고 제단 창, 견줄 거리)
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from './scripts/lib/local.mjs'
import { HOLD_INIT, waitHeld } from './scripts/shots/moment.mjs'

const arg = (k, d) => {
  const i = process.argv.indexOf(k)
  return i > 0 ? process.argv[i + 1] : d
}
const DIST = arg('--dist', 'dist')
const SIZE = arg('--size', '1280x720')
const OUT = arg('--out', 'test-results/verify-260/mine/out')
const ONLY = arg('--only', null)
mkdirSync(OUT, { recursive: true })

const FREE_PATH = '/?fresh&world&at=1'
const FREE_HOLD = `{const H=__hold,r=__game.run; H.tick=(r)=>{r.foes.length=0; r.shots.length=0; r.bullets.length=0}; window.__probeEv=[]; const push=r.events.push; r.events.push=function(...a){for(const e of a) __probeEv.push({type:e.type,frame:H.frames}); return push.apply(this,a)}; H.after=0; H.ev={type:"probe",t:+r.t.toFixed(4),frame:H.frames}}`
const STEP_REC = (n) =>
  `(() => { const out = []; for (let i = 0; i < ${n}; i++) { __hold.step(1); const h = __hold.hero, r = __game.run; out.push({ f: __hold.frames, x: h ? h.x : null, y: h ? h.y : null, screen: __game.screen, t: +r.t.toFixed(4), left: r.events.length, cards: document.querySelectorAll('.pcard').length, picking: !!r.picking, altarUi: !!document.querySelector('.altar-ui') }) } return out })()`
const range = (rec) => {
  const xs = rec.map((r) => r.x).filter((v) => v != null), ys = rec.map((r) => r.y).filter((v) => v != null)
  return { n: rec.length, x: xs.length ? +(Math.max(...xs) - Math.min(...xs)).toFixed(2) : null, y: ys.length ? +(Math.max(...ys) - Math.min(...ys)).toFixed(2) : null }
}

async function freePage(browser, url) {
  const [w, h] = SIZE.split('x').map(Number)
  const phone = SIZE === '390x844'
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(phone ? { deviceScaleFactor: 2, hasTouch: true, isMobile: true } : {}) })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(HOLD_INIT)
  await page.goto(url + FREE_PATH)
  await page.waitForTimeout(1500)
  await page.evaluate(FREE_HOLD)
  await waitHeld(page, 10000)
  await page.evaluate('__hold.step(3)')
  await page.evaluate('__hold.step(600)')
  const rec = (n) => page.evaluate(STEP_REC(n))
  let win = [], settle = 0
  for (;;) {
    win = [...win, ...(await rec(5))].slice(-30)
    settle += 5
    const rg = range(win)
    if (win.length === 30 && rg.x === 0 && rg.y === 0) break
    if (settle > 2400) throw new Error('카메라가 자리를 잡지 않았다')
  }
  return { ctx, page, errors, rec, rest: win[29], settle }
}
const slam = (page) => page.evaluate(`{__game.freeze=0; const r=__game.run,h=r.hero; r.events.push({type:'slam',x:h.x+40,y:h.y,r:20})}`)
const screenOf = (page) => page.evaluate('__game.screen')
const otherEv = (page, mark, allow) => page.evaluate(`__probeEv.filter((e) => e.frame > ${mark})`).then((l) => l.filter((e) => !allow.includes(e.type)))
const off = (rest, fr) => ({ x: fr.x - rest.x, y: fr.y - rest.y })

const PATHS = {
  // 합성 카드 → 곧바로 다음 합성 카드
  async fuseChain(P, out) {
    const { page, rec } = P
    const mark = await page.evaluate('__hold.frames')
    await page.evaluate(`{const r=__game.run; r.relics.mjolnir=5; r.relics.megingjord=5; r.relics.gungnir=5; r.relics.huginn=5; r.refreshPower(); r.pickQueue.unshift('fuse','fuse')}`)
    const first = await rec(1)
    out.firstOpen = { screen: first[0].screen, cards: first[0].cards, fusable: await page.evaluate('__game.run.fusable()') }
    if (first[0].screen !== 'pick') throw new Error(`첫 합성 카드가 뜨지 않았다: ${first[0].screen}`)
    const firstMore = await rec(29) // 진짜 시계가 아닌 performance.now 가 400ms 를 넘게 (창이 열린 직후 누름은 막힌다)
    out.ranges = { first30: range([...first, ...firstMore]) }
    const labels = await page.evaluate(`[...document.querySelectorAll('.pcard .nm, .pcard')].length && [...document.querySelectorAll('.pcard')].map((b) => b.innerText.replace(/\\s+/g, ' ').slice(0, 40))`)
    out.firstCards = labels
    await page.screenshot({ path: `${OUT}/fuse-first-open.png` })
    // 첫 카드(토르 합성)를 누른다: 게임의 단추 click 처리 그대로
    const clickedBefore = await page.evaluate('__hold.frames')
    await page.evaluate(`document.querySelectorAll('.pcard')[0].click()`)
    out.afterClick = { screen: await screenOf(page), classes: await page.evaluate('__game.run.classes.map((c) => c.id)') }
    if (out.afterClick.screen !== 'world') throw new Error(`카드를 눌렀는데 화면이 ${out.afterClick.screen}`)
    const second = await rec(30)
    const fuseLog = await page.evaluate(`__hold.log.filter((e) => e.type === 'fuse' && e.frame >= ${clickedBefore}).map((e) => e.frame)`)
    out.secondFrames = second.map((r) => ({ ...r, off: off(P.rest, r) }))
    out.secondOpenFrame = second[0].f
    out.secondOpenScreen = second[0].screen
    out.secondCards = await page.evaluate(`[...document.querySelectorAll('.pcard')].map((b) => b.innerText.replace(/\\s+/g, ' ').slice(0, 40))`)
    out.fuseEventFrames = fuseLog // choose() 가 낸 fuse 사건은 누른 순간에 events 에 들어가므로 기록 프레임은 누르기 직전 프레임 번호다
    out.sameFrame = second[0].screen === 'pick' // 사건이 소비된 첫 프레임에 이미 둘째 카드가 떴는가
    out.ranges.second30 = range(second)
    out.allPick = second.every((r) => r.screen === 'pick')
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${OUT}/fuse-second-open.png` })
    // 둘째 카드(오딘 합성)도 고른다: 닫은 뒤 세계에서 그 합성의 흔들림은 보여야 한다 (두 빌드 모두)
    const c2 = await page.evaluate('__hold.frames')
    await page.evaluate(`document.querySelectorAll('.pcard')[0].click()`)
    out.afterSecondClick = { screen: await screenOf(page), classes: await page.evaluate('__game.run.classes.map((c) => c.id)') }
    const after = await rec(30)
    out.afterSecondFuse = await page.evaluate(`__hold.log.filter((e) => e.type === 'fuse' && e.frame >= ${c2}).map((e) => e.frame)`)
    out.closedFrames = after.map((r) => ({ ...r, off: off(P.rest, r) }))
    out.ranges.closed1_10 = range(after.slice(0, 10))
    out.ranges.closed21_30 = range(after.slice(20, 30))
    out.closedScreens = [...new Set(after.map((r) => r.screen))].join(',')
    out.otherEvents = await otherEv(page, mark, ['fuse'])
  },
  // 다른 앱으로 넘어가 저절로 멈춤 (document.hidden 을 참으로 바꿔 visibilitychange 를 보낸다)
  async autoPause(P, out) {
    const { page, rec } = P
    const mark = await page.evaluate('__hold.frames')
    await slam(page)
    out.shakeFrame = (await rec(1))[0]
    out.shakeOff = off(P.rest, out.shakeFrame)
    await page.evaluate(`{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true}); Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'}); document.dispatchEvent(new Event('visibilitychange'))}`)
    out.screenAfterHide = await screenOf(page)
    await page.evaluate(`{delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange'))}`)
    out.screenAfterShow = await screenOf(page)
    if (out.screenAfterShow !== 'pause') throw new Error(`저절로 멈추지 않았다: ${out.screenAfterShow}`)
    const open = await rec(30)
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${OUT}/autopause-open.png` })
    await page.keyboard.press('Escape')
    out.screenAfterClose = await screenOf(page)
    const closed = await rec(30)
    out.open = open
    out.closed = closed
    out.ranges = { open30: range(open), closed10: range(closed.slice(0, 10)), closed30: range(closed) }
    out.camDrift = { x: Math.max(...closed.slice(20).map((r) => Math.abs(r.x - P.rest.x))), y: Math.max(...closed.slice(20).map((r) => Math.abs(r.y - P.rest.y))) }
    out.otherEvents = await otherEv(page, mark, [])
  },
  async hudPause(P, out) {
    await hudCase(P, out, '#pausebtn', 'pause', '#resume', 'hudpause')
  },
  async hudBuild(P, out) {
    await hudCase(P, out, '#buildbtn', 'build', '#bclose', 'hudbuild')
  },
  async keyPause(P, out) {
    await hudCase(P, out, 'Escape', 'pause', 'Escape', 'keypause')
  },
  async shrine(P, out) {
    await shrineCase(P, out, true)
  },
  async shrineStill(P, out) {
    await shrineCase(P, out, false)
  },
}

async function press(page, what, out, tag) {
  if (what === 'Escape') {
    await page.keyboard.press('Escape')
    out[tag] = 'key'
    return
  }
  try {
    await page.click(what, { timeout: 4000 })
    out[tag] = 'page.click'
  } catch (e) {
    await page.evaluate(`document.querySelector(${JSON.stringify(what)}).click()`)
    out[tag] = `dom.click (page.click 실패: ${String(e.message).split('\n')[0]})`
  }
}

async function hudCase(P, out, openSel, want, closeSel, tag) {
  const { page, rec } = P
  const mark = await page.evaluate('__hold.frames')
  await slam(page)
  out.shakeFrame = (await rec(1))[0]
  out.shakeOff = off(P.rest, out.shakeFrame)
  await press(page, openSel, out, 'openBy')
  out.screenOpen = await screenOf(page)
  if (out.screenOpen !== want) throw new Error(`${openSel} 뒤 화면 ${out.screenOpen}`)
  const open = await rec(30)
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${OUT}/${tag}-open.png` })
  await press(page, closeSel, out, 'closeBy')
  out.screenClosed = await screenOf(page)
  if (out.screenClosed !== 'world') throw new Error(`${closeSel} 뒤 화면 ${out.screenClosed}`)
  const closed = await rec(30)
  out.open = open
  out.closed = closed
  out.ranges = { open30: range(open), closed10: range(closed.slice(0, 10)), closed30: range(closed) }
  out.camDrift = { x: Math.max(...closed.slice(20).map((r) => Math.abs(r.x - P.rest.x))), y: Math.max(...closed.slice(20).map((r) => Math.abs(r.y - P.rest.y))) }
  out.otherEvents = await otherEv(page, mark, [])
}

async function shrineCase(P, out, doSlam) {
  const { page, rec } = P
  const mark = await page.evaluate('__hold.frames')
  out.atAltar = await page.evaluate('!!__game.run.altar()')
  out.altarBtnShown = await page.evaluate(`!document.getElementById('altarbtn').classList.contains('hide')`)
  if (doSlam) {
    await slam(page)
    out.shakeFrame = (await rec(1))[0]
    out.shakeOff = off(P.rest, out.shakeFrame)
  }
  await press(page, '#altarbtn', out, 'openBy')
  out.screenOpen = await screenOf(page)
  out.altarUi = await page.evaluate(`!!document.querySelector('.altar-ui')`)
  if (!out.altarUi) throw new Error('제단 창이 열리지 않았다')
  const open = await rec(60)
  await page.screenshot({ path: `${OUT}/${doSlam ? 'shrine' : 'shrinestill'}-open.png` })
  out.open = open
  out.ranges = { '1-10': range(open.slice(0, 10)), '11-20': range(open.slice(10, 20)), '21-30': range(open.slice(20, 30)), '31-60': range(open.slice(30, 60)) }
  out.allWorld = open.every((r) => r.screen === 'world')
  out.otherEvents = await otherEv(page, mark, [])
}

const PORT = await freePort()
const { url, stop } = startPreview(PORT, DIST === 'dist' ? undefined : DIST)
let browser = null
const result = { dist: DIST, size: SIZE, cases: {} }
try {
  if (!(await waitForServer(`${url}/`))) throw new Error('서버가 뜨지 않음')
  browser = await chromium.launch({ executablePath: findBrowser() })
  for (const [name, fn] of Object.entries(PATHS)) {
    if (ONLY && !ONLY.split(',').includes(name)) continue
    const out = { case: name }
    let P = null
    try {
      P = await freePage(browser, url)
      out.rest = P.rest
      out.settle = P.settle
      await fn(P, out)
      out.errors = P.errors
    } catch (e) {
      out.error = String(e?.message ?? e)
      if (P) out.errors = P.errors
    } finally {
      await P?.ctx.close()
    }
    result.cases[name] = out
    const r = out.ranges ? Object.entries(out.ranges).map(([k, v]) => `${k} ${v.x}/${v.y}`).join('  ') : ''
    console.log(`${name.padEnd(12)} ${out.error ? `오류: ${out.error}` : r}${out.camDrift ? `  drift ${out.camDrift.x}/${out.camDrift.y}` : ''}${out.otherEvents?.length ? `  다른 사건 ${JSON.stringify(out.otherEvents)}` : ''}`)
    writeFileSync(`${OUT}/paths.json`, JSON.stringify(result, null, 1))
  }
} finally {
  await browser?.close().catch(() => {})
  stop()
}
process.exit(0)
