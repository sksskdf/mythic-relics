// 브라우저 스모크: 빌드한 게임을 열어 제목 → 이어진 세계(움직이고, 유물을 고르고, 제단 앞에 서고, 쓰러졌다 일어남)까지 돈다.
// 따로 여는 밤숲 데모(night.html)도 열어 얼굴을 고르면 시작하는지, 봇이 떼를 쓰러뜨려 솟은 조각을 책에 꽂는지, 현자를 이기면 책의 마지막 세 쪽이 펼쳐지는지, 열지 못했을 때 무엇이 뜨는지 본다. 보는 것은 사용자가 여는 길(자라는 판)이고, 옛 흐름(?grow=no)은 보지 않는다.
// 컴퓨터(1280×720)와 휴대폰(390×844) 두 크기로 보고, 스크린숏을 test-results/smoke/에 남긴다.
// 사용법: npm run build && node scripts/smoke.mjs
// 크롬이 없는 곳에서는 개발용으로 깔린 Electron 창으로 대신 본다 (화면 없는 리눅스면 xvfb-run 아래에서).
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron, chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from './lib/local.mjs'

// 포트는 그때 빈 것을 잡는다: 고정 포트면 다른 워크트리의 서버(남의 빌드)를 보고 통과할 수 있다
const PORT = Number(process.env.SMOKE_PORT) || (await freePort())
const OUT = 'test-results/smoke'
const exe = findBrowser()
mkdirSync(OUT, { recursive: true })
const { stop } = startPreview(PORT)
const GAME = `http://localhost:${PORT}/?fresh`
const NIGHT = `http://localhost:${PORT}/night.html`
const SIZES = [['pc', 1280, 720, false], ['phone', 390, 844, true]]

/** 크롬이 있으면 크롬 탭, 없으면 Electron 창 하나를 연다 */
async function open(browser, url, w, h, touch) {
  if (browser) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
    await page.goto(url)
    return { page, close: () => page.close() }
  }
  const main = join(tmpdir(), 'mythic-smoke-main.cjs')
  writeFileSync(
    main,
    `const { app, BrowserWindow } = require('electron')
app.commandLine.appendSwitch('use-angle', 'swiftshader')
app.commandLine.appendSwitch('enable-unsafe-swiftshader')
app.whenReady().then(() => {
  const win = new BrowserWindow({ width: ${w}, height: ${h}, useContentSize: true, show: true, autoHideMenuBar: true })
  win.loadURL(${JSON.stringify(url)})
})`,
  )
  const require = createRequire(import.meta.url)
  const app = await _electron.launch({ executablePath: require('electron'), args: [main, '--no-sandbox'] })
  const page = await app.firstWindow()
  return { page, close: () => app.close() }
}

/** 밤숲: 창이 떠 있는 동안 크롬이 끝난 덜컥임을 치워도, 다음에 맞을 때 체력 막대가 보인다 (pick.css 의 .alone) */
const barStays = async (page, name) => {
  const cdp = await page.context().newCDPSession(page)
  const act = async (f, ms) => {
    await page.evaluate(f)
    await page.waitForTimeout(ms)
  }
  const hurt = () => window.__night.hud.update([{ type: 'hurt', amt: 1, big: false }], { x: 0, y: 0 }, 0, false)
  // 움직임이 한 번 지나간 뒤부터 나타나는 흠이라 세 번 되풀이한다
  for (let i = 0; i < 3; i++) {
    await act(hurt, 400)
    await act(() => document.body.classList.add('picking', 'alone'), 100)
    await cdp.send('HeapProfiler.collectGarbage')
    await act(() => document.body.classList.remove('picking', 'alone'), 100)
    await act(hurt, 100)
    if ((await page.evaluate(() => getComputedStyle(window.__night.hud.bar).visibility)) !== 'visible') throw new Error(`${name}: 창이 닫힌 뒤에 맞으면 체력 막대가 사라짐`)
  }
}

/** 밤숲: 움직임 줄이기를 켜면 가운데의 말과 잃은 체력 숫자가 떠 있는 내내 제자리에 있다 (hud.css) */
const staysPut = async (page, name) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const moved = await page.evaluate(() => {
    const { hud } = window.__night
    hud.tell('토르', 'god', 2)
    hud.update([{ type: 'hurt', amt: 5, big: false }], { x: 200, y: 200 }, 0, false)
    const out = {}
    for (const what of ['.say', '.num']) {
      const e = document.querySelector(`#hud ${what}`)
      const [a] = e.getAnimations()
      if (!a) return `${what} 뜨지 않음`
      a.pause()
      const { duration } = a.effect.getComputedTiming()
      const at = [0.02, 0.3, 0.98].map((k) => ((a.currentTime = k * duration), e.getBoundingClientRect().top))
      out[what] = Math.max(...at) - Math.min(...at)
      a.finish()
    }
    return out
  })
  await page.emulateMedia({ reducedMotion: null })
  if (typeof moved === 'string' || Object.values(moved).some((d) => d > 0.5)) throw new Error(`${name}: 움직임 줄이기에서 말이나 숫자가 움직임 (${JSON.stringify(moved)})`)
}

/**
 * 밤숲의 끝: 책을 다 채워 터 앞에 세우면 사슴뿔 현자가 깨어나 화면에 서고, 쓰러지면 「다시 싸우기」로 처음부터 다시 싸우고, 멀리서 이겨도 허물어진 몸이 화면에 들어오고, 몸이 다 누운 뒤에 책의 마지막 세 쪽이 펼쳐진다.
 * 현자가 차지한 화면의 몫(%)을 돌려준다
 */
const duel = async (page, name) => {
  await page.goto(`${NIGHT}?autoplay&intro=no`)
  // 쓰러져 있을 때 세우면 빈 책이 된다: 서 있는 것을 본 그 자리에서 세운다
  const set = () => {
    const { night, run, seen, sage } = window.__night ?? {}
    if (!(seen?.ready && sage.ready && run.down <= 0)) return false
    night.growth.load({ book: ['mjolnir', 'mjolnir', 'mjolnir', 'megingjord', 'megingjord', 'megingjord'], gods: [], stage: 'sage', up: null, share: 1, whole: false })
    night.restart('lair')
    return (seen.still = true)
  }
  await page.waitForFunction(set, null, { timeout: 90000 })
  await page.evaluate(() => {
    const { seen } = window.__night
    // 그렇게 될 때까지 한 장에 0.15초씩 나아간다: 그리는 것이 느린 컴퓨터에서도 백 장 남짓이면 끝난다
    window.__until = (what, done, dt = 0.15) =>
      new Promise((ok, no) => {
        const end = Date.now() + 60000
        const tick = () => {
          const got = done()
          if (got) return ok(got)
          if (Date.now() > end) return no(new Error(`1분이 지나도 일어나지 않음: ${what}`))
          seen.nudge = dt
          requestAnimationFrame(tick)
        }
        tick()
      })
    // 같은 순간을 그것 없이 한 번 더 그려, 달라진 점의 몫(화면의 %)과 그 점들을 두른 네모(CSS 픽셀)를 돌려준다
    window.__drawn = (show) =>
      new Promise((done, fail) => {
        // 그리기에 닿기 전에 오류가 나면 다음 장이 오지 않는다
        setTimeout(() => fail(new Error('30초가 지나도 다음 장이 그려지지 않음')), 30000)
        const { painter } = window.__night
        const { draw } = painter
        painter.draw = (x, z) => {
          painter.draw = draw
          try {
            const gl = painter.r.getContext()
            const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight]
            const [bare, full] = [false, true].map((on) => {
              show(on)
              painter.draw(x, z)
              const px = new Uint8Array(w * h * 4)
              gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px)
              return px
            })
            const [rows, cols] = [new Uint32Array(h), new Uint32Array(w)]
            for (let i = 0; i < w * h; i++) {
              if (![0, 1, 2].some((c) => Math.abs(full[i * 4 + c] - bare[i * 4 + c]) > 12)) continue
              rows[Math.floor(i / w)]++
              cols[i % w]++
            }
            // 홀로 튄 점은 네모에 넣지 않는다
            const span = (n) => [n.findIndex((v) => v > 1), n.findLastIndex((v) => v > 1) + 1].map((v) => (v * innerWidth) / w)
            const [[left, right], [low, high]] = [span(cols), span(rows)]
            done({ share: (100 * rows.reduce((a, b) => a + b, 0)) / (w * h), left, right, top: innerHeight - high, bottom: innerHeight - low })
          } catch (e) {
            fail(e)
          }
        }
        seen.nudge = 0.001
      })
  })
  /** 끝 화면의 글과 칸과 단추 가운데 주인공의 몸과 책을 가린 것 */
  const clash = () =>
    page.evaluate(async () => {
      const { hero, painter } = window.__night
      // 글이 튀어나오는 동안에는 네모가 제 크기보다 크다
      await Promise.all(document.querySelector('.end').getAnimations({ subtree: true }).map((a) => a.finished))
      const body = await window.__drawn((on) => {
        for (const p of hero.parts) p.mesh.visible = on
        painter.hull.visible = on
      })
      if (!(body.right - body.left > 20 && body.bottom - body.top > 20)) return '주인공이 안 보인다'
      return [...document.querySelectorAll('.end :is(h2, .last-pages, .facts, .walk, .tried, button)')]
        .filter((e) => {
          const r = e.getBoundingClientRect()
          return r.left < body.right && r.right > body.left && r.top < body.bottom && r.bottom > body.top
        })
        .map((e) => e.textContent.trim() || e.getAttribute('class'))
        .join(', ')
    })
  const meet = () =>
    page.evaluate(() =>
      window.__until('현자가 깨어난다', () => {
        const { night, run } = window.__night
        const who = document.querySelector('#hud .lord.on b')
        return run.boss && who && `${who.textContent} ${night.lord.tries}번 짐, 체력 ${Math.ceil((run.boss.hp / run.boss.max) * 10) * 10}%`
      }),
    )
  const first = await meet()
  if (first !== '밤숲의 사슴뿔 현자 0번 짐, 체력 100%') throw new Error(`${name}: 터에 들어섰는데 현자가 처음 세기로 깨어나지 않음 (${first})`)
  await page.evaluate(() => window.__until('현자가 다 일어선다', () => window.__night.sage.motion.act !== 'rise'))
  const { share } = await page.evaluate(() => window.__drawn((on) => (window.__night.sage.batch.mesh.visible = on)))
  if (!(share > 1)) throw new Error(`${name}: 깨어난 현자가 화면에 없음 (화면의 ${share.toFixed(2)}%)`)
  await page.screenshot({ path: `${OUT}/${name}-sage.png` })
  await page.evaluate(() => {
    window.__night.run.hero.hp = -1e9
    // 봇이 그 단추를 누른다
    return window.__until('「다시 싸우기」가 뜬다', () => document.querySelector('.end .btn')?.textContent === '다시 싸우기')
  })
  const under = await clash()
  if (under) throw new Error(`${name}: 쓰러진 끝 화면이 주인공을 가림 (${under})`)
  await page.screenshot({ path: `${OUT}/${name}-fall.png` })
  const again = await meet()
  if (again !== '밤숲의 사슴뿔 현자 1번 짐, 체력 100%') throw new Error(`${name}: 「다시 싸우기」를 눌렀는데 현자가 가득 찬 채 다시 깨어나지 않음 (${again})`)
  const { done, t, lain } = await page.evaluate(() => {
    const { run, sage, painter } = window.__night
    // 벼락은 멀리서도 친다: 6.5미터 떨어져 이긴다. 세로로 긴 화면에서는 카메라가 가 주지 않으면 화면 밖에서 쓰러진다
    const { boss, hero } = run
    const [x, y] = run.map.route.filter(([x, y]) => x < boss.x && Math.hypot(x - boss.x, y - boss.y) > 125).at(-1)
    Object.assign(hero, { x, y })
    run.hurtFoe(boss, 1e12, '#ffffff', false)
    let lain = null
    return window.__until('이긴 뒤의 끝 화면이 뜬다', () => {
      const { act, t, root } = sage.motion
      // 다 누웠고 세상이 아직 멈춰 있는 동안: 몸의 끝점들이 화면의 끝에서 얼마나 벗어났나 (미터, 안에 있으면 0 아래)
      if (act === 'fall' && t > 0.9 && t < 1.5) {
        const { right, top, matrixWorldInverse: { elements: e } } = painter.cam
        const out = sage.motion.lies(root).map(({ x, y, z }) => Math.max(Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]) - right, Math.abs(e[1] * x + e[5] * y + e[9] * z + e[13]) - top))
        lain = Math.max(lain ?? -9, ...out)
      }
      return document.querySelector('.end .last-pages') && { done: !sage.falling, t: sage.motion.t, lain }
    })
  })
  // 화면이 울리는 만큼은 봐준다
  if (!(lain !== null && lain < 0.3)) throw new Error(`${name}: 멀리서 이겼는데 허물어진 현자가 화면 밖에 있음 (${lain === null ? '눕는 장을 보지 못함' : `${lain.toFixed(1)}미터`})`)
  if (!done) throw new Error(`${name}: 현자가 다 눕기 전에 끝 화면이 뜸 (쓰러진 지 ${t.toFixed(2)}초)`)
  // 세 쪽을 다 넘긴다. 봇이 2.5초 뒤에 단추를 누르므로 진짜 시간으로 기다리지 않는다
  await page.evaluate(() => window.__until('세 쪽이 다 넘어간다', () => window.__night.pick.pages.done, 0.05))
  // 놓인 너비대로 구웠나: 페이지에 붙기 앞에 구우면 흐리다. 같은 책이 둘로 보이지 않게 화면의 책은 감춘다
  const pages = await page.evaluate(() => {
    const canvas = document.querySelector('.end .last-pages canvas')
    return { baked: canvas.width, want: canvas.getBoundingClientRect().width * Math.min(3, devicePixelRatio), book: getComputedStyle(document.querySelector('#hud .shard-book')).opacity }
  })
  if (!(pages.want > 0 && Math.abs(pages.baked - pages.want) <= 1)) throw new Error(`${name}: 끝의 세 쪽이 흐리게 구워짐 (${pages.baked}점, 놓인 자리는 ${pages.want.toFixed(1)}점)`)
  if (pages.book !== '0') throw new Error(`${name}: 끝의 세 쪽과 화면의 책이 함께 보임 (${pages.book})`)
  const over = await clash()
  if (over) throw new Error(`${name}: 이긴 끝 화면이 주인공을 가림 (${over})`)
  await page.screenshot({ path: `${OUT}/${name}-end.png` })
  return share.toFixed(1)
}

/** 이 쪽이 받은 코드에 3D 그리기(three)가 들어 있나 */
const has3d = (page) =>
  page.evaluate(async () => {
    const urls = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.endsWith('.js'))
    const texts = await Promise.all(urls.map((u) => fetch(u).then((r) => r.text())))
    return texts.some((t) => t.includes('WebGLRenderer'))
  })

/** 찍은 화면이 한 색으로 비어 있지 않은가: 밝기가 고루 퍼진 정도(표준편차)를 잰다 */
const spread = async (page, png) =>
  page.evaluate(async (src) => {
    const im = await createImageBitmap(await (await fetch(src)).blob())
    const c = new OffscreenCanvas(64, 64).getContext('2d')
    c.drawImage(im, 0, 0, 64, 64)
    const d = c.getImageData(0, 0, 64, 64).data
    const l = Array.from({ length: 64 * 64 }, (_, i) => (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3)
    const mean = l.reduce((a, b) => a + b) / l.length
    return Math.sqrt(l.reduce((a, b) => a + (b - mean) ** 2, 0) / l.length)
  }, `data:image/png;base64,${png.toString('base64')}`)

let failed = false
let at = null // 지금 보는 탭. 실패하면 그 순간의 화면과 상태를 남긴다 (흔들리는 시험의 원인을 찾을 수 있게)
try {
  if (!(await waitForServer(`http://localhost:${PORT}/`))) throw new Error(`미리보기 서버가 뜨지 않음 (포트 ${PORT})`)
  const browser = exe ? await chromium.launch({ executablePath: exe }) : null
  for (const [name, w, h, touch] of SIZES) {
    const { page, close } = await open(browser, GAME, w, h, touch)
    at = { page, name }
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await page.waitForSelector('#begin')
    await page.waitForTimeout(600)
    await page.screenshot({ path: `${OUT}/${name}-title.png` })
    await page.click('#begin')
    await page.waitForFunction(() => window.__game.screen === 'world')
    await page.waitForTimeout(900)
    await page.screenshot({ path: `${OUT}/${name}-town.png` })
    const x0 = await page.evaluate(() => window.__game.run.hero.x)
    // 동쪽으로 걸으며, 유물 고르는 창이 뜨면 첫 장을 고른다
    await page.evaluate(() => {
      window.__smokeTimer = setInterval(() => {
        const b = document.querySelector('.pcard')
        if (b) b.click()
      }, 300)
    })
    await page.keyboard.down('d')
    let picked = false
    for (let i = 0; i < 48; i++) {
      await page.waitForTimeout(250)
      if (!picked && (await page.$('.pcard'))) {
        await page.screenshot({ path: `${OUT}/${name}-pick.png` })
        picked = true
      }
    }
    await page.keyboard.up('d')
    await page.screenshot({ path: `${OUT}/${name}-world.png` })
    const state = await page.evaluate(() => ({ t: window.__game.run.t, x: window.__game.run.hero.x, kills: window.__game.run.kills }))
    if (!(state.t > 3)) throw new Error(`${name}: 시간이 흐르지 않음 ${JSON.stringify(state)}`)
    if (!(state.x > x0 + 60)) throw new Error(`${name}: 주인공이 움직이지 않음 ${JSON.stringify(state)}`)
    // 제단 앞에 걸어 들어서면 창이 열린다
    await page.evaluate(() => {
      const r = window.__game.run
      const s = r.map.shrines[0]
      r.hero.x = s.x
      r.hero.y = s.y + 6
      r.foes.length = 0
    })
    await page.waitForSelector('.altar-ui', { timeout: 5000 })
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${OUT}/${name}-altar.png` })
    // 쓰러지면 성소에서 다시 일어난다
    await page.evaluate(() => {
      const r = window.__game.run
      r.hero.x += 120
      // 0 으로 두면 초당 회복(니케의 날개 · 그리스 묶음 · 장비)이 쓰러짐 판정보다 먼저 돌아 되살아난다: 고른 유물에 따라 통과와 실패가 갈렸다
      r.hero.hp = -1e9
    })
    await page.waitForFunction(() => window.__game.run.down > 0, null, { timeout: 5000 })
    await page.waitForFunction(() => window.__game.run.down <= 0 && window.__game.run.life > 1, null, { timeout: 8000 })
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${OUT}/${name}-revive.png` })
    if (await has3d(page)) throw new Error(`${name}: 게임이 밤숲 데모의 3D 코드를 받음`)
    if (errors.length) throw new Error(`${name}: 오류 ${errors.join(' / ')}`)
    console.log(`${name}: 제목 → 세계 ${state.t.toFixed(1)}초(처치 ${state.kills}, ${Math.round(state.x - x0)}px 이동) → 제단 → 쓰러졌다 일어남, 오류 없음`)
    await close()
  }
  for (const [size, w, h, touch] of SIZES) {
    const name = `${size}-night`
    const { page, close } = await open(browser, NIGHT, w, h, touch)
    at = { page, name }
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    // 얼굴부터 고른다: 한 화면에 담기고, 손가락과 글쇠로 골라지고, 고르면 숲이 서기 전부터 누름이 게임으로 가고, 다시 열면 그 얼굴이 골라져 있다
    const held = () => page.evaluate(() => [...document.querySelectorAll('#faces [role=radio]')].findIndex((b) => b.ariaChecked === 'true') + 1)
    await page.waitForSelector('#faces', { timeout: 60000 })
    if (!browser) {
      // Electron 은 앞서 고른 얼굴이 남은 채로 열린다
      await page.evaluate(() => localStorage.removeItem('mythic-night-face'))
      await page.reload()
      await page.waitForSelector('#faces', { timeout: 60000 })
    }
    if ((await held()) !== 1) throw new Error(`${name}: 처음 열었는데 ${await held()}번이 골라져 있음`)
    const low = await page.evaluate(() => Math.max(...[...document.querySelectorAll('#faces button')].map((b) => b.getBoundingClientRect().bottom)))
    if (low > h) throw new Error(`${name}: 얼굴을 고르는 단추가 화면 밖에 있음 (${Math.round(low)} / ${h})`)
    // 세로로 긴 화면에서 큰 얼굴은 제 높이보다도 화면보다도 넓어지지 않는다: 네모에 가까운 데서 넓어지면 입과 턱이 가림 밑으로 내려간다 (faces.css)
    if (browser) {
      for (const [W, H] of [[690, 820], [390, 844]]) {
        await page.setViewportSize({ width: W, height: H })
        const [wide, high] = await page.evaluate(() => (({ width, height }) => [width, height])(document.querySelector('#faces .big').getBoundingClientRect()))
        if (!(wide > 200 && wide <= Math.min(W, high) + 1)) throw new Error(`${name}: ${W}×${H}에서 큰 얼굴이 ${Math.round(wide)}×${Math.round(high)}로 잘림`)
      }
      await page.setViewportSize({ width: w, height: h })
    }
    // 고르는 동안의 누름과 글쇠는 뒤의 게임(window)까지 가지 않고, 시작은 한 번만 된다: 새어 나온 것과, 고른 얼굴을 적은 횟수를 센다
    await page.evaluate(() => {
      const seen = (window.__seen = { leaks: [], kept: 0 })
      for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(type, (e) => seen.leaks.push(`${type} ${e.code ?? ''}`.trim()))
      const { setItem } = Storage.prototype
      Storage.prototype.setItem = function (key, value) {
        if (key === 'mythic-night-face') seen.kept++
        return setItem.call(this, key, value)
      }
    })
    const quiet = async () => {
      const leaks = await page.evaluate(() => window.__seen.leaks)
      if (leaks.length) throw new Error(`${name}: 얼굴을 고르는 동안의 누름이나 글쇠가 게임으로 샘 (${leaks.join(', ')})`)
    }
    if (touch && browser) {
      // 엄지를 큰 얼굴에 댄 채 다른 손가락으로 고르고 시작한다
      const cdp = await page.context().newCDPSession(page)
      const thumb = { x: w / 2, y: 120, id: 0 }
      const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
      const second = async (what) => {
        const { x, y, width, height } = await page.locator(what).boundingBox()
        const at = { x: x + width / 2, y: y + height / 2, id: 1 }
        await send('touchStart', thumb, at)
        await send('touchEnd', at)
      }
      await send('touchStart', thumb)
      await second('#faces .all button:nth-child(8)')
      if ((await held()) !== 8) throw new Error(`${name}: 한 손가락을 댄 채 다른 손가락으로 8번을 눌렀는데 ${await held()}번이 골라져 있음`)
      await quiet()
      await page.screenshot({ path: `${OUT}/${name}-faces.png` })
      await second('#faces .go')
      await send('touchEnd', thumb)
    } else if (touch) {
      // Electron 창은 손가락을 모른다
      await page.click('#faces .all button:nth-child(8)')
      await quiet()
      await page.screenshot({ path: `${OUT}/${name}-faces.png` })
      await page.click('#faces .go')
    } else {
      // 다른 글쇠를 함께 눌렀을 때와, 시작하는 단추에 초점이 있을 때도
      for (const code of ['KeyD', 'Control+KeyD', 'Alt+KeyD', 'Meta+ArrowRight']) await page.keyboard.press(code)
      for (const code of ['ArrowRight', 'KeyW', 'KeyQ']) {
        await page.focus('#faces .go')
        await page.keyboard.press(code)
      }
      await quiet()
      await page.keyboard.press('Digit8')
      await page.screenshot({ path: `${OUT}/${name}-faces.png` })
      await page.keyboard.press('Enter')
    }
    // 고른 뒤에 또 눌러도 다시 시작하지 않는다
    await page.evaluate(() => document.querySelector('#faces .go')?.click())
    const kept = await page.evaluate(() => window.__seen.kept)
    if (kept !== 1) throw new Error(`${name}: 얼굴을 한 번 골랐는데 시작이 ${kept}번 됨`)
    const under = await page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.id)
    if (under !== 'view') throw new Error(`${name}: 얼굴을 골랐는데 누름이 게임으로 가지 않음 (${under})`)
    await page.waitForFunction(() => window.__night?.seen.frames > 5 && !document.querySelector('#faces'), null, { timeout: 60000 })
    // 선 머리의 점과 면의 수. 얼굴마다 다르다
    const head = () => page.evaluate(() => (({ geometry: g }) => `${g.attributes.position.count} ${g.index?.count}`)(window.__night.hero.parts[1].mesh))
    const chosen = await head()
    await page.reload()
    await page.waitForSelector('#faces', { timeout: 60000 })
    if ((await held()) !== 8) throw new Error(`${name}: 다시 열었는데 ${await held()}번이 골라져 있음 (8번을 골랐다)`)

    // 소리 장치는 시작을 누르는 그 처리 안에서 만들어진다: 숲이 선 뒤에 만들면 다시 누를 때까지 대본과 첫 싸움이 조용하고, 아이폰은 그 뒤로도 조용할 수 있다
    await page.evaluate(() => {
      window.__made = []
      const { AudioContext } = window
      window.AudioContext = class extends AudioContext {
        constructor() {
          super()
          window.__made.push(window.event?.type ?? '누름 밖')
        }
      }
    })
    // 숲이 서기를 기다리는 동안: 읽어 주는 기기의 수가 줄을 따라가고, 성급하게 넘기기를 눌러도 듣지 않는다. 낼 소리를 읽는 것(sound.hear)도 센다
    await page.evaluate(() => {
      const wait = (window.__wait = { said: new Set(), wrong: [], dry: '', end: '', heard: { film: 0, fight: 0 } })
      const [note, bar] = [document.querySelector('#note'), document.querySelector('#note [role=progressbar]')]
      let hooked = false
      const look = () => {
        const n = window.__night
        if (n && !hooked) {
          hooked = true
          const { hear } = n.sound
          n.sound.hear = function (score) {
            if (score === n.stage.score) wait.heard[n.stage.filming ? 'film' : 'fight']++
            return hear.call(this, score)
          }
        }
        if (n?.seen.ready) return
        if (document.body.classList.contains('dry')) {
          const [hud, intro] = [document.querySelector('#hud'), document.querySelector('#intro')]
          const as = (q, ...what) => [...hud.querySelectorAll(q)].map((e) => what.map((k) => getComputedStyle(e)[k]).join(' ')).join(', ')
          wait.dry = [as('.life', 'opacity', 'visibility', 'transform'), as('.shard-book', 'opacity', 'visibility', 'transform'), as('.shard-book .flash', 'opacity'), `${hud.compareDocumentPosition(intro) & 4 ? '막 아래' : '막 위'} ${getComputedStyle(intro.querySelector('.black')).opacity}`].join(' / ')
          const pick = document.querySelector('#pick')
          const { zIndex, visibility, transform } = pick ? getComputedStyle(pick) : {}
          wait.end = pick ? `${pick.className} / 그림 ${pick.querySelectorAll('img').length} / 세 쪽 ${pick.querySelectorAll('.last-pages').length} / ${visibility} ${transform} / ${zIndex === 'auto' && pick.compareDocumentPosition(intro) & 4 ? '막 아래' : '막 위'} / ${pick.inert ? '눌리지 않음' : '눌림'}` : '없음'
        }
        const [said, came] = [Number(bar.getAttribute('aria-valuenow')), Math.round(100 * Number(note.style.getPropertyValue('--came')))]
        wait.said.add(said)
        if (said !== came) wait.wrong.push(`${said} / ${came}`)
        document.querySelector('#intro .next')?.click()
        requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
    })
    await page.click('#faces .go')
    await page.waitForFunction(() => window.__night, null, { timeout: 60000 })
    const made = await page.evaluate(() => window.__made)
    if (made.length !== 1 || !/^(click|pointerup|touchend)$/.test(made[0])) throw new Error(`${name}: 시작을 누르는 처리 안에서 소리가 깨어나지 않음 (${made.join(', ') || '만들지 않음'})`)

    await page.waitForFunction(() => window.__night.seen.ready && window.__wait.heard.film > 5, null, { timeout: 40000 }).catch(async () => {
      throw new Error(`${name}: 숲이 서지 않거나, 대본의 소리를 읽지 않음 (${await page.evaluate(() => `숲이 선 때 ${window.__night.seen.ready}, ${JSON.stringify(window.__wait.heard)}`)})`)
    })
    const { said, wrong } = await page.evaluate(() => ({ said: [...window.__wait.said], wrong: window.__wait.wrong }))
    if (wrong.length || !(Math.max(...said) > 0)) throw new Error(`${name}: 기다리는 줄의 읽어 줄 수가 줄을 따라가지 않음 (${wrong[0] ?? said.join(' ')})`)
    // 검은 막 뒤에서 막대와 여섯 칸 책, 그 책의 번쩍임을 나중에 뜰 모습 그대로 그려 본다(board.css · shard-book.ts). 막은 비치지 않을 만큼 짙되 꼭 1은 아니어야 한다: 1이면 브라우저가 가려진 것을 그리지 않는다. 옅게 하거나 옮겨 두면 브라우저가 다른 셈으로 칠해, 첫 조각이 꽂힐 때 오류 없이 다시 멎는다
    const dry = await page.evaluate(() => window.__wait.dry)
    if (dry !== '1 visible none / 1 visible none / 0.9 / 막 아래 0.996') throw new Error(`${name}: 숲이 서기 전에 막대와 책을 뜰 모습 그대로 그려 보지 않음 (${dry || '아무것도'})`)
    // 이긴 끝도 그때 한 번 그려 본다(pick.ts rehearse): 그러지 않으면 현자를 이기고 끝 화면이 뜰 때 두 번 멎는다
    const [end, left] = await page.evaluate(() => [window.__wait.end, !!document.querySelector('#pick')])
    if (end !== 'end paged / 그림 0 / 세 쪽 1 / visible none / 막 아래 / 눌리지 않음') throw new Error(`${name}: 숲이 서기 전에 이긴 끝을 뜰 모습 그대로 그려 보지 않음 (${end || '아무것도'})`)
    if (left) throw new Error(`${name}: 미리 그려 본 끝 화면이 숲이 선 뒤에도 남음`)
    // 넘기기는 대본이 시작된 뒤에만 듣는다. 앞에서 누른 것이 새어 나갔으면 벌써 넘어갔거나, 이제 눌러도 듣지 않는다
    const [early, late] = await page.evaluate(() => {
      const { film } = window.__night.stage
      const was = film.t
      document.querySelector('#intro .next').click()
      return [was, film.t]
    })
    if (!(early < 8 && late > 15)) throw new Error(`${name}: 숲이 서기 전에 누른 넘기기가 새어 나감 (누르기 앞 ${early.toFixed(1)}초, 뒤 ${late.toFixed(1)}초)`)
    // 소리 파일은 숲이 선 뒤에야 받고, 그러고는 모두 찬다. 받지 않으면 판 전체가 조용하다
    await page.waitForFunction(() => (({ buffers, loading }) => buffers.size > 20 && buffers.size === loading.size)(window.__night.audio), null, { timeout: 30000 }).catch(async () => {
      throw new Error(`${name}: 숲이 섰는데 소리 파일이 차지 않음 (${await page.evaluate(() => (({ buffers, loading }) => `${buffers.size} / ${loading.size}`)(window.__night.audio))})`)
    })
    const files = await page.evaluate(() => performance.getEntriesByType('resource').filter((e) => /\.mp3/.test(e.name)).map((e) => e.startTime - window.__night.seen.ready))
    if (!files.length || files.some((ms) => ms < 0)) throw new Error(`${name}: 숲이 서기 전에 소리 파일을 청함 (${files.filter((ms) => ms < 0).length} / ${files.length}개)`)
    await page.waitForFunction(() => window.__wait.heard.fight > 5, null, { timeout: 30000 }).catch(async () => {
      throw new Error(`${name}: 싸움이 시작되지 않거나, 싸움의 소리를 읽지 않음 (${await page.evaluate(() => `${window.__night.stage.scene}, ${JSON.stringify(window.__wait.heard)}`)})`)
    })

    // 미리 그려 본 번쩍임은 거둬졌다. 대본이 도는 동안에는 책을 새로 그리지 않으므로 싸움이 시작된 뒤에 본다
    const flash = await page.evaluate(() => getComputedStyle(document.querySelector('.shard-book .flash')).opacity)
    if (flash !== '0') throw new Error(`${name}: 미리 그려 본 책의 번쩍임이 싸움이 시작된 뒤에도 남음 (${flash})`)

    // 곰과의 싸움부터 봇이 혼자 간다: 곰을 이기고, 책을 끼고, 떼를 이겨 솟은 셋 가운데 하나를 책에 꽂는다
    await page.goto(`${NIGHT}?autoplay&intro=bear&face=8`)
    await page.waitForFunction(() => window.__night?.stage?.bout, null, { timeout: 60000 })
    const eighth = await head()
    if (chosen !== eighth) throw new Error(`${name}: 8번 얼굴을 골랐는데 다른 머리가 섬 (${chosen} / 8번은 ${eighth})`)
    const saved = await page.evaluate(() => JSON.stringify(localStorage))
    await page.evaluate(() => {
      const look = () => {
        window.__told ||= !!document.querySelector('#hud .task')?.getAttribute('aria-label')?.includes('솟은 유물 하나를 고른다')
        requestAnimationFrame(look)
      }
      look()
    })
    await page.waitForFunction(() => window.__night.night.growth.now.seats.length >= 1 && !window.__night.run.first, null, { timeout: 120000 })
    if (!(await page.evaluate(() => window.__told))) throw new Error(`${name}: 조각 셋이 솟았는데 하나를 고르라고 읽어 주지 않음`)
    // 꽂은 조각만큼 화면의 레벨이 오른다
    const level = () => page.evaluate(() => [Number(document.querySelector('#hud .row b').textContent), window.__night.night.growth.now.level])
    let [told, rule] = await level()
    for (let i = 0; i < 60 && !(told === rule && rule >= 2); i++) {
      await page.waitForTimeout(250)
      ;[told, rule] = await level()
    }
    if (!(told === rule && rule >= 2)) throw new Error(`${name}: 조각을 꽂았는데 화면의 레벨이 규칙과 다름 (${told} / ${rule})`)
    // 인트로의 렌즈가 물러난 뒤에도 주인공의 테와 빛이 그려진다. 같은 순간을 테만 빼고, 빛만 빼고 다시 그려 달라진 점을 센다: 굵기가 수가 아니게 되면 오류 없이 사라진다
    await page.waitForFunction(() => window.__night.stage.free, null, { timeout: 30000 })
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${OUT}/${name}-book.png` })
    let seen = { rim: 0, light: 0 }
    for (let i = 0; i < 40 && !(seen.rim > 60 && seen.light > 150); i++) {
      const now = await page.evaluate(
        () =>
          new Promise((done) => {
            const { painter, lights } = window.__night
            const { draw, hull } = painter
            painter.draw = (x, z) => {
              painter.draw = draw
              const gl = painter.r.getContext()
              const take = () => {
                painter.draw(x, z)
                const px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4)
                gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px)
                return px
              }
              const [ground, air] = [lights.ground.mesh, lights.air.mesh]
              hull.visible = false
              const bare = take()
              hull.visible = true
              ground.visible = air.visible = false
              const dim = take()
              ground.visible = air.visible = true
              const full = take()
              const count = (f) => full.reduce((n, v, i) => n + (i % 4 === 1 && f(v, i)), 0)
              done({ rim: count((v, i) => bare[i] - v > 24), light: count((v, i) => v - dim[i] > 24) })
            }
          }),
      )
      seen = { rim: Math.max(seen.rim, now.rim), light: Math.max(seen.light, now.light) }
      await page.waitForTimeout(250)
    }
    if (!(seen.rim > 60)) throw new Error(`${name}: 책을 낀 뒤 주인공의 짙은 테가 없음 (짙어진 점 ${seen.rim}개)`)
    if (!(seen.light > 150)) throw new Error(`${name}: 책을 낀 뒤 빛이 그려지지 않음 (밝아진 점 ${seen.light}개)`)
    // 인트로를 건너뛰는 주소: 빈 책으로 성소에서 바로 시작한다. 떼가 어느 쪽에서 오든 싸우러 나간다
    await page.goto(`${NIGHT}?autoplay&intro=no`)
    await page.waitForFunction(() => window.__night?.seen.frames > 5, null, { timeout: 60000 })
    if ((await head()) === eighth) throw new Error(`${name}: 1번과 8번의 머리가 같음 (${eighth}): 고른 머리가 섰는지 가리지 못한다`)
    const from = await page.evaluate(() => (({ x, y }) => [x, y])(window.__night.run.hero))
    await page.waitForFunction(([x, y]) => window.__night.seen.kills > 0 && Math.hypot(window.__night.run.hero.x - x, window.__night.run.hero.y - y) > 60, from, { timeout: 60000 })
    const light = await spread(page, await page.screenshot({ path: `${OUT}/${name}.png` }))
    if (!(light > 8)) throw new Error(`${name}: 화면이 비어 있음 (밝기의 퍼짐 ${light.toFixed(1)})`)
    if (!(await has3d(page))) throw new Error(`${name}: 3D 코드를 찾지 못함 (게임 쪽 검사가 헛돈다)`)
    if ((await page.evaluate(() => JSON.stringify(localStorage))) !== saved) throw new Error(`${name}: 데모가 게임의 저장을 건드림`)
    // 잇달아 맞아도 잃은 체력 숫자는 하나다: 0.1초마다 여덟 번 맞으면 그 합이 뜬다. 꺼진 뒤에는 새로 세고, 고르는 창이 뜰 참이면 걷힌다.
    // 0.1초는 움직임의 시계를 손으로 옮겨 보낸다: 바쁜 컴퓨터에서 한 장이 1초씩 걸려도 답이 같다
    const lost = await page.evaluate(async () => {
      const { night, hud } = window.__night
      const { step } = night
      night.step = () => [] // 재는 동안 정말로 맞지 않게 규칙을 세운다
      const nums = () => [...document.querySelectorAll('#hud .num')]
      const out = []
      const update = (events, busy) => {
        hud.update(events, { x: 0, y: 0 }, 0, busy)
        out.push(nums().map((n) => n.textContent).join('+') || '없음')
      }
      const hit = () => update([{ type: 'hurt', amt: 29, x: 0, y: 0, big: false }], false)
      update([], true)
      for (let i = 0; i < 8; i++) {
        hit()
        nums()[0].getAnimations()[0].currentTime += 100
      }
      const [last] = nums()[0].getAnimations()
      out.push(`${last.currentTime}ms`)
      last.finish()
      for (let i = 0; i < 60 && nums().length; i++) await new Promise((r) => requestAnimationFrame(r))
      hit()
      update([], true)
      night.step = step
      return out.join(' ')
    })
    if (lost !== '없음 -29 -58 -87 -116 -145 -174 -203 -232 100ms -29 없음') throw new Error(`${name}: 잃은 체력 숫자가 하나로 모이지 않음 (${lost})`)
    // 신단의 싸움을 남기고 떠나 닫히면 표지가 그쪽을 가리켰다가 저절로 꺼진다. 다음 걸음에 규칙이 낸 것처럼 끼운다
    await page.evaluate(() => {
      const { night, run } = window.__night
      const { step } = night
      night.step = (...a) => {
        night.step = step
        return [...step.apply(night, a), { type: 'trial', state: 'left', wave: 1, x: run.hero.x + 900, y: run.hero.y, secret: true }]
      }
    })
    await page.waitForSelector('.mark.shrine', { state: 'attached', timeout: 30000 })
    await page.waitForSelector('.mark.shrine', { state: 'detached', timeout: 30000 })
    if (browser) {
      await staysPut(page, name)
      await barStays(page, name)
      // 가로로 든 휴대폰은 막대를 감추는 줄이 따로 있다 (pick.css)
      if (touch) {
        await page.setViewportSize({ width: 844, height: 390 })
        await page.waitForTimeout(300)
        await barStays(page, `${name} 844×390`)
        await page.setViewportSize({ width: w, height: h })
        // 되돌린 크기로 다시 그릴 때까지 기다린다: 바로 이어서 아래의 윤곽선을 세면 누운 화면의 그림을 센다
        await page.waitForFunction(
          ([w, h]) => {
            const { drawingBufferWidth, drawingBufferHeight } = window.__night.painter.r.getContext()
            return Math.abs(drawingBufferWidth / drawingBufferHeight - w / h) < 0.02
          },
          [w, h],
          { timeout: 30000 },
        )
      }
    }
    const calm = () => {
      if (errors.length) throw new Error(`${name}: 오류 ${errors.join(' / ')}`)
    }
    calm()
    // 몬스터의 둘레에 검은 선이 선다. 같은 순간을 선 없이 한 번, 선을 두고 한 번 그려 짙어진 점을 센다: 기기에 따라 선만 조용히 빠져도 다른 검사는 모른다
    await page.waitForFunction(() => window.__night.run.foes.some((f) => f.hp > 0 && Math.hypot(f.x - window.__night.run.hero.x, f.y - window.__night.run.hero.y) < 80), null, { timeout: 60000 })
    const ink = await page.evaluate(
      () =>
        new Promise((done, fail) => {
          // 그리기에 닿기 전에 오류가 나면 다음 장이 오지 않는다
          setTimeout(() => fail(new Error('30초가 지나도 다음 장이 그려지지 않음')), 30000)
          const { painter } = window.__night
          const { draw, rim } = painter
          painter.draw = (x, z) => {
            painter.draw = draw
            try {
              const gl = painter.r.getContext()
              const [bare, inked] = [0, rim].map((k) => {
                painter.rim = k
                painter.draw(x, z)
                const px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4)
                gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px)
                return px
              })
              done({ dots: bare.reduce((n, v, i) => n + (i % 4 === 1 && v - inked[i] > 24), 0), all: bare.length / 4 })
            } catch (e) {
              fail(e)
            }
          }
        }),
    ).catch((e) => {
      throw new Error(`${name}: ${[e.message, ...errors].join(' / ')}`)
    })
    // 문턱은 그린 화소의 만분의 일이다: 느린 기기에서 안쪽 해상도를 내리면 선도 그만큼 적은 점으로 그려진다
    if (!(ink.dots > ink.all / 1e4)) throw new Error(`${name}: 몬스터의 검은 윤곽선이 없음 (${ink.all}점 가운데 짙어진 점 ${ink.dots}개)`)
    calm()
    const frames = await page.evaluate(() => window.__night.seen.frames)
    const body = await duel(page, name).catch((e) => {
      throw new Error([e.message, ...errors].join(' / '))
    })
    calm()
    console.log(`${name}: 얼굴 고르기 → 조각을 책에 꽂음 → 밤숲 ${frames}장, 테 ${seen.rim}점 · 빛 ${seen.light}점, 윤곽선 ${ink.dots}점 → 현자(화면의 ${body}%) → 쓰러짐 → 다시 싸우기 → 이김 → 책의 마지막 세 쪽, 오류 없음`)
    await close()
  }
  // 열지 못했을 때: 본문이나 일꾼을 받지 못했으면 다시 여는 단추, 그릴 수 없는 브라우저면 글 한 줄이 뜬다.
  // 얼굴을 고른 뒤에도 그렇다. 막대와 책을 미리 그려 보기(body.dry) 앞에서 넘어지든 뒤에서 넘어지든, 검은 막이나 막대가 단추를 덮지 않는다
  const LOST = [['night-no-code', 'night'], ['night-no-worker', 'hero-bake'], ['night-lost-before', 'hero-bake', '앞'], ['night-lost-after', 'hero-bake', '뒤'], ['night-no-webgl']]
  for (const [name, file, dry] of browser ? LOST : []) {
    const page = await browser.newPage()
    at = { page, name }
    // 화면에 보이지 않아도 잡히지 않은 오류는 하나도 없어야 한다. 받지 못했다는 것은 잡아서 적는다 (night.ts broken)
    const fell = []
    page.on('pageerror', (e) => fell.push(e.message))
    // 미리 그려 보기 시작한 적이 있나
    await page.addInitScript(() => new MutationObserver(() => (window.__dried ||= !!document.body?.classList.contains('dry'))).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] }))
    // 주인공을 빚는 일꾼이 그래픽의 이름을 알아 오는 일꾼(card.ts)보다 먼저 넘어지는 차례가 늘 나오게 한다: 그때는 아직 듣는 데가 없었다
    if (dry === '앞')
      await page.route(/\/card-worker-[^/]*\.js/, async (r) => {
        await new Promise((done) => setTimeout(done, 600))
        await r.continue()
      })
    if (file)
      await page.route(new RegExp(`/${file}-[^/]*\\.js`), async (r) => {
        if (dry === '뒤') await page.waitForSelector('body.dry')
        await r.abort()
      })
    else await page.addInitScript(() => (HTMLCanvasElement.prototype.getContext = () => null))
    await page.goto(dry ? `${NIGHT}?face=3` : NIGHT)
    await (file ? page.getByRole('button', { name: '다시 열기' }) : page.getByText('이 브라우저에서는')).waitFor({ timeout: 60000 })
    if (dry) {
      await page.waitForSelector('#hud', { state: 'attached' })
      const over = await page.evaluate(() => [document.querySelector('#intro') && '검은 막', document.body.classList.contains('dry') && '막대와 책', document.querySelector('#pick') && '이긴 끝'].filter(Boolean).join(' · '))
      if (over) throw new Error(`${name}: 다시 여는 단추 위에 남은 것이 있음 (${over})`)
      const dried = await page.evaluate(() => !!window.__dried)
      if (dried !== (dry === '뒤')) throw new Error(`${name}: 미리 그려 보기 ${dry}에서 넘어지는 차례가 아님`)
    }
    if (fell.length) throw new Error(`${name}: 열지 못한 뒤에 잡히지 않은 오류가 남 (${fell[0]})`)
    console.log(`${name}: ${file ? '다시 여는 단추가 뜸' : '그리지 못한다는 글이 뜸'}`)
    await page.close()
  }
  await browser?.close()
} catch (e) {
  failed = true
  console.error(String(e?.stack ?? e))
  if (at) {
    await at.page.screenshot({ path: `${OUT}/${at.name}-fail.png` }).catch(() => {})
    const state = await at.page
      .evaluate(() => {
        const g = window.__game ?? window.__night
        const r = g.run
        // 밤숲에서는 걸린 초와 체력을 적지 않는다: 유물의 세기를 아직 정하는 중이다 (#388)
        const told = window.__night ? {} : { t: r.t, hp: r.hero.hp, max: r.hero.max }
        return { screen: g.screen, ...told, down: r.down, life: r.life, picking: r.picking ? r.pickFrom : null, cards: document.querySelectorAll('.pcard').length, x: r.hero.x, y: r.hero.y }
      })
      .catch(() => null)
    console.error(`${at.name}: 실패한 순간 ${JSON.stringify(state)} (화면은 ${OUT}/${at.name}-fail.png)`)
  }
} finally {
  stop()
}
process.exit(failed ? 1 : 0)
