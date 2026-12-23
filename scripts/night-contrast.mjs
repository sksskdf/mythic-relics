/**
 * 밤숲 데모의 싸움에서 주인공과 공격 표시가 배경과 갈리는지 잰다.
 *   node scripts/night-contrast.mjs [pc,phone] [장수=100] [주소에 더할 것]
 * 봇이 노는 싸움을 멈춰 세우고 같은 순간을 셋으로 그린다: 그대로, 주인공만 뺀 것, 공격 표시만 뺀 것.
 * 둘이 다른 픽셀이 화면에 실제로 보이는 모양이다(가려진 곳은 저절로 빠진다). 그 윤곽을 따라 안쪽과 바로 바깥의 밝기 비(WCAG)를 재고,
 * 3 대 1이 넘는 곳이 윤곽의 절반을 넘으면 그 장은 읽힌다고 센다.
 * 가장 안 읽힌 장들을 test-results/night-contrast/ 에 남긴다. 먼저 `npm run build`.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

import { findBrowser, freePort, startPreview, waitForServer } from './lib/local.mjs'

const [sizes = 'pc,phone', want = '100', query = ''] = process.argv.slice(2)
const OUT = 'test-results/night-contrast'
/** 이만큼 가까이(규칙의 길이)에 적이 이만큼 모였을 때만 붐비는 싸움으로 친다 */
const CROWD = { near: 90, foes: 12 }

/** 페이지 안에서 돈다: 멈춘 순간 하나를 재어 윤곽 가운데 3 대 1이 넘는 몫을 돌려준다 */
const setup = () => {
  const n = window.__night
  // 재느라 멈칫거리는 것을 느린 기기로 알고 화질을 낮추지 않게 한다
  n.governor.feed = () => false
  const { painter, hero, lights } = n
  const gl = painter.r.getContext()
  /** 공격 표시: 돌진의 길, 베기, 적의 불, 토르의 베기 (marks.ts SHAPE) */
  const ATTACK = new Set([0, 1, 5, 20])
  let hide = ''
  let done = null
  const shadows = painter.shadows.bind(painter)
  painter.shadows = (x, z) => {
    shadows(x, z)
    for (const b of hero.parts) b.mesh.visible = hide !== 'hero'
  }
  for (const m of [lights.ground, lights.air]) {
    const add = m.add.bind(m)
    m.add = (mark) => hide === 'attack' && ATTACK.has(mark.shape[0]) ? undefined : add(mark)
  }
  const draw = painter.draw.bind(painter)
  painter.draw = (x, z) => {
    draw(x, z)
    if (!done) return
    const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight]
    const px = new Uint8Array(w * h * 4)
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px)
    done({ w, h, px })
    done = null
  }
  const shot = async (what) => {
    // 고른 것을 뺀 장이 처음부터 끝까지 그려지도록 한 장을 넘긴다
    hide = what
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    return new Promise((r) => (done = r))
  }
  const lin = Float32Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  /** lit: 표시가 밝힌 곳만 그 표시의 몸으로 친다. 표시가 두른 짙은 띠는 주인공 뒤의 그늘처럼 배경 쪽이다 */
  const edge = (a, b, lit) => {
    const { w, h, px } = a
    const mask = new Uint8Array(w * h)
    let area = 0
    for (let i = 0; i < w * h; i++) {
      const d = Math.max(...[0, 1, 2].map((k) => lit ? px[i * 4 + k] - b.px[i * 4 + k] : Math.abs(px[i * 4 + k] - b.px[i * 4 + k])))
      if (d > 40) area += mask[i] = 1
    }
    if (area < 60) return null
    const lum = (x, y) => {
      const i = (Math.round(y) * w + Math.round(x)) * 4
      return 0.2126 * lin[px[i]] + 0.7152 * lin[px[i + 1]] + 0.0722 * lin[px[i + 2]]
    }
    const dense = w / innerWidth
    const rim = Math.ceil(3 * dense) + 1
    let all = 0
    let good = 0
    for (let y = rim; y < h - rim; y++)
      for (let x = rim; x < w - rim; x++) {
        const i = y * w + x
        if (!mask[i] || (mask[i - 1] && mask[i + 1] && mask[i - w] && mask[i + w])) continue
        let gx = 0
        let gy = 0
        for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) if (mask[i + v * w + u]) [gx, gy] = [gx + u, gy + v]
        const l = Math.hypot(gx, gy)
        if (!l) continue
        // 촘촘한 화면에서도 눈에 보이는 거리는 같게 (CSS 픽셀)
        const at = (d) => lum(x + (gx / l) * d * dense, y + (gy / l) * d * dense)
        const inner = (at(1) + at(2)) / 2
        const outer = (at(-2) + at(-3)) / 2
        all++
        if ((Math.max(inner, outer) + 0.05) / (Math.min(inner, outer) + 0.05) >= 3) good++
      }
    return all < 30 ? null : good / all
  }
  window.__measure = async () => {
    n.seen.still = true
    const [base, noHero, noAttack] = [await shot(''), await shot('hero'), await shot('attack')]
    hide = ''
    return { hero: edge(base, noHero, false), attack: edge(base, noAttack, true) }
  }
}

mkdirSync(OUT, { recursive: true })
const port = await freePort()
const { stop } = startPreview(port)
let failed = false
try {
  await waitForServer(`http://localhost:${port}/`)
  const browser = await chromium.launch({ executablePath: findBrowser() })
  for (const size of sizes.split(',')) {
    const phone = size === 'phone'
    const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 720 } })
    page.on('pageerror', (e) => console.error('!!', e.message))
    const open = async () => {
      await page.goto(`http://localhost:${port}/night.html?autoplay&${query}`)
      await page.waitForFunction(() => window.__night?.seen.ready, null, { timeout: 60000 })
      await page.evaluate(setup)
    }
    await open()
    const list = []
    let idle = 0
    for (let tries = 0; list.length < Number(want) && tries < Number(want) * 60; tries++) {
      // 봇이 길을 다 걸어 더 싸울 것이 없으면 처음부터 다시
      if (idle++ > 90) {
        await open()
        idle = 0
      }
      await page.waitForTimeout(170)
      const busy = await page.evaluate(({ near, foes }) => {
        const { run } = window.__night
        return run.down <= 0 && run.foes.filter((f) => Math.hypot(f.x - run.hero.x, f.y - run.hero.y) < near).length >= foes
      }, CROWD)
      if (!busy) continue
      idle = 0
      const r = await page.evaluate(() => window.__measure())
      const worst = Math.min(r.hero ?? 0, r.attack ?? 1)
      list.push({ ...r, worst, i: list.length })
      if (worst <= 0.5 && list.filter((l) => l.worst <= 0.5).length <= 12) await page.screenshot({ path: `${OUT}/${size}-${list.length - 1}.png` })
      await page.evaluate(() => (window.__night.seen.still = false))
    }
    const share = (key) => {
      const v = list.map((l) => l[key]).filter((x) => x !== null).sort((a, b) => a - b)
      return `${v.filter((x) => x > 0.5).length}/${v.length} (가운데 값 ${(v[v.length >> 1] ?? 0).toFixed(2)}, 가장 낮은 값 ${(v[0] ?? 0).toFixed(2)})`
    }
    const good = list.filter((l) => l.worst > 0.5).length
    failed ||= good < list.length * 0.95 || list.length < Number(want)
    writeFileSync(`${OUT}/${size}.json`, JSON.stringify(list))
    console.log(`${size}: ${list.length}장 가운데 ${good}장이 읽힌다 · 주인공 ${share('hero')} · 공격 표시 ${share('attack')}`)
    await page.close()
  }
  // 닫기를 기다리지 않는다: 바쁜 컴퓨터에서는 크롬이 닫히는 데 몇 분이 걸리기도 한다
  void browser.close().catch(() => {})
} finally {
  stop()
}
setTimeout(() => process.exit(failed ? 1 : 0), 1500)
