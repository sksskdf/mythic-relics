/**
 * 밤숲 데모의 싸움에서 주인공과 적의 공격 표시가 배경과 갈리는지 잰다. 주인공이 휘두른 날은 곁에 따로 적는다.
 *   node scripts/night-contrast.mjs [pc,phone] [장수=100] [주소에 더할 것] [씨앗=7] [sage]
 * 주소를 안 붙이면 자라는 판이고, 옛 흐름은 grow=no 다.
 * 봇이 노는 싸움을 멈춰 세우고 같은 순간을 셋으로 그린다: 그대로, 주인공만 뺀 것, 적의 공격 표시만 뺀 것.
 * 둘이 다른 픽셀이 화면에 실제로 보이는 모양이다(가려진 곳은 저절로 빠진다). 그 윤곽을 따라 안쪽과 바로 바깥의 밝기 비(WCAG)를 재고,
 * 3 대 1이 넘는 곳이 윤곽의 절반을 넘으면 그 장은 읽힌다고 센다.
 * 뒤에 적이 들면 책은 일부러 옅어진다. 반 넘게 옅은 장에서는 주인공을 몸으로만 치고, 책까지 넣은 값은 곁에 따로 적는다.
 * 토르의 번개는 몸 위도 타는데, 뒤의 오라와 빛깔이 같아 그 자리가 몸에 난 구멍으로 잡힌다. 주인공은 구멍을 메우고 겉 윤곽만 잰다.
 * 주인공은 몸에 짙은 테를 두르고 있어서 바로 바깥은 배경이 아니라 그 테다. 테를 건너뛴 5~6픽셀 밖의 진짜 배경과 견준 값도 곁에 적는다.
 * 날은 값만 적는다: 문턱이 없고, 읽히는 장에도 끝 코드에도 들지 않는다. 둘레로 번진 희미한 빛까지 날로 잡지 않게, 모양은 번지는 빛을 끄고 그린 두 장(날이 있는 것, 없는 것)에서 얻고 밝기는 똑같이 실제 화면에서 읽는다.
 * 유물이 제 판에 그리는 날(fist-light.ts)은 날로 세지 않는다. 2026-12-29 앞에 적힌 「공격 표시」의 값은 적의 표시와 날을 함께 센 것이다.
 * 시계를 직접 돌려, 붐비는 때가 올 때까지는 그리지 않고 빨리 넘긴다: 토르의 유물을 고른 뒤에는 떼가 금방 쓸려 나가 붐비는 때가 0.5%뿐이다. 씨앗이 같으면 늘 같은 장을 잰다.
 * 가장 안 읽힌 장들을 test-results/night-contrast/ 에 남긴다. 먼저 `npm run build`.
 * 끝에 sage 를 주면 사슴뿔 현자와 싸우는 순간을 잰다(주소에는 thor=hook 을 준다). 같은 순간을 현자를 지우고 한 번 더 재어, 현자가 있을 때 읽히는 장이 100장에 다섯 장 넘게 줄면 떨어진다. 뒤의 절반은 성난 뒤다.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

import { findBrowser, freePort, startPreview, waitForServer } from './lib/local.mjs'

const [sizes = 'pc,phone', want = '100', query = '', seed = '7', foe = ''] = process.argv.slice(2)
const OUT = 'test-results/night-contrast'
/** 이만큼 가까이(규칙의 길이)에 적이 이만큼 모였을 때만 붐비는 싸움으로 친다 */
const CROWD = { near: 90, foes: 12 }

/** 페이지의 시계와 난수를 붙든다: __tick 을 부를 때만 한 장이 돈다 */
const clock = (seed) => {
  let dice = seed
  Math.random = () => (dice = (dice * 16807) % 2147483647) / 2147483647
  let now = 1000
  performance.now = () => now
  let queue = []
  window.requestAnimationFrame = (cb) => queue.push(cb)
  window.__tick = (ms) => {
    now += ms
    const list = queue
    queue = []
    for (const cb of list) cb(now)
  }
}

/** 페이지 안에서 돈다: 멈춘 순간 하나를 재어 윤곽 가운데 3 대 1이 넘는 몫을 돌려준다 */
const setup = () => {
  const n = window.__night
  // 재느라 멈칫거리는 것을 느린 기기로 알고 화질을 낮추지 않게 한다
  n.governor.feed = () => false
  const { painter, hero, lights } = n
  const gl = painter.r.getContext()
  /** 지워 볼 표시 (marks.ts SHAPE). 적의 공격 표시: 돌진의 길과 맞을 자리, 적의 불. 주인공의 날: 베기, 토르의 베기 */
  const MARKS = { enemy: new Set([0, 5]), blade: new Set([1, 20]) }
  /** 주인공을 그리는 묶음 셋(hero.ts 의 parts) 가운데 책과 멜빵 */
  const BOOK = 2
  let hide = ''
  /** 번지는 빛을 끄고 그리는가 */
  let sharp = false
  let done = null
  /** 넘기는 동안에는 그리지 않는다 */
  let quiet = false
  const shadows = painter.shadows.bind(painter)
  painter.shadows = (x, z) => {
    shadows(x, z)
    hero.parts.forEach((b, i) => (b.mesh.visible = hide !== 'hero' && !(hide === 'book' && i === BOOK)))
  }
  for (const m of [lights.ground, lights.air]) {
    const add = m.add.bind(m)
    m.add = (mark) => MARKS[hide]?.has(mark.shape[0]) ? undefined : add(mark)
  }
  // 번진 빛은 맨 끝에 한 판으로 더해진다 (draw.ts finish). 그 판만 비운다: 다음 장을 그릴 때 저절로 다시 걸린다
  const { out } = painter
  const last = out.run.bind(out)
  out.run = (...to) => {
    if (sharp) out.mat.uniforms.bloom.value = null
    last(...to)
  }
  const draw = painter.draw.bind(painter)
  painter.draw = (x, z) => {
    if (quiet) return
    draw(x, z)
    if (!done) return
    const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight]
    const px = new Uint8Array(w * h * 4)
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px)
    done({ w, h, px })
    done = null
  }
  const shot = (what, plain = false) => {
    hide = what
    sharp = plain
    let got
    done = (r) => (got = r)
    window.__tick(0)
    return got
  }
  const lin = Float32Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  /**
   * a 와 b 가 다른 곳이 모양이고, 밝기는 seen(실제 화면)에서 읽는다. from 은 바깥을 윤곽에서 몇 픽셀 떨어져 재는가. fill 은 모양에 난 구멍을 메운다.
   * lit: 표시가 밝힌 곳만 그 표시의 몸으로 친다. 표시가 두른 짙은 띠는 주인공 뒤의 그늘처럼 배경 쪽이다
   */
  const edge = (a, b, { lit = false, seen = a, from = 2, fill = false } = {}) => {
    const { w, h, px } = seen
    const mask = new Uint8Array(w * h)
    let area = 0
    for (let i = 0; i < w * h; i++) {
      const d = Math.max(...[0, 1, 2].map((k) => lit ? a.px[i * 4 + k] - b.px[i * 4 + k] : Math.abs(a.px[i * 4 + k] - b.px[i * 4 + k])))
      if (d > 40) area += mask[i] = 1
    }
    if (area < 60) return null
    if (fill) {
      // 화면의 귀퉁이에서 스며들어 닿지 않는 곳은 모두 모양이다
      const out = new Uint8Array(w * h)
      const next = [0]
      while (next.length) {
        const i = next.pop()
        if (mask[i] || out[i]) continue
        out[i] = 1
        if (i % w) next.push(i - 1)
        if (i % w < w - 1) next.push(i + 1)
        if (i >= w) next.push(i - w)
        if (i < w * (h - 1)) next.push(i + w)
      }
      out.forEach((v, i) => (mask[i] = 1 - v))
    }
    const lum = (x, y) => {
      const i = (Math.round(y) * w + Math.round(x)) * 4
      return 0.2126 * lin[px[i]] + 0.7152 * lin[px[i + 1]] + 0.0722 * lin[px[i + 2]]
    }
    const dense = w / innerWidth
    const rim = Math.ceil((from + 1) * dense) + 1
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
        const outer = (at(-from) + at(-from - 1)) / 2
        all++
        if ((Math.max(inner, outer) + 0.05) / (Math.min(inner, outer) + 0.05) >= 3) good++
      }
    return all < 30 ? null : good / all
  }
  window.__measure = (alone = false) => {
    n.seen.still = true
    // 다 빚지 않은 현자는 그리지 않는다. 땅에서 솟은 것은 앞 장의 것이 그대로 남으므로 따로 걷는다: 다음 보통 장이 다시 세운다
    const { ready, roots } = n.sage
    n.sage.ready = ready && !alone
    if (alone) for (const b of [roots.thorn, roots.slab, roots.rock, roots.chunk, roots.over]) b.mesh.visible = false
    const [seen, noHero] = [shot(''), shot('hero')]
    // 적이 비키면 책은 천천히 짙어진다: 반 넘게 옅을 때만 옅은 장이다
    const thin = (hero.mover.tome?.glass ?? 0) > 0.5
    const body = thin ? shot('book') : seen
    const r = { hero: edge(body, noHero, { seen, fill: true }), enemy: edge(seen, shot('enemy'), { lit: true }), far: edge(body, noHero, { seen, from: 5, fill: true }) }
    r.blade = edge(shot('', true), shot('blade', true), { seen, lit: true })
    if (thin) r.whole = edge(seen, noHero)
    n.sage.ready = ready
    // 이어서 찍는 그림이 화면 그대로이게
    shot('')
    return r
  }
  /** 다음에 붐빌 때까지 넘긴다. 곁이 빈 동안은 규칙만, 모여들면 그림도 함께 돌린다. 20초 안에 못 찾으면 false */
  window.__hunt = ({ near, foes }) => {
    const { night, run } = n
    const until = Date.now() + 20000
    n.seen.still = false
    quiet = true
    let found = false
    // 규칙만 넘긴 사이에는 주인공의 몸과 빛이 옛 자리에 남는다: 재기 전에 0.17초는 그림까지 이어서 돌린다. 앞에서 잰 장과도 그만큼 벌어진다
    for (let warm = 0; !found && Date.now() < until; ) {
      const c = run.foes.filter((f) => Math.hypot(f.x - run.hero.x, f.y - run.hero.y) < near).length
      found = warm > 10 && c >= foes && run.down <= 0 && !night.still
      if (found) break
      if (night.asking) night.pick(night.botPick())
      else if (night.over) night.restart()
      else if (c > foes / 2 || run.reveal > 0) {
        window.__tick(1000 / 60)
        warm++
      } else {
        night.step(1 / 60, night.botMove())
        warm = 0
      }
    }
    quiet = false
    return found
  }
  /** 현자와 싸우는 다음 순간까지 0.5초 넘게 넘긴다. 둘 다 쓰러지지 않게 붙들고, 현자의 체력은 share 만큼에 둔다: 절반 아래면 성난 현자다 */
  window.__duel = (share) => {
    const { night, run, sage } = n
    if (!run.boss) {
      const { lair } = night
      const [x, y] = run.map.route.filter(([x, y]) => x < lair.x && Math.hypot(x - lair.x, y - lair.y) > 220).at(-1)
      Object.assign(run.hero, { x, y })
      // 벼락을 세 번 부른 것으로 친다: 터가 열린다
      night.guide.calls = 3
    }
    const until = Date.now() + 20000
    n.seen.still = false
    quiet = true
    let found = false
    for (let warm = 0; !found && Date.now() < until; warm++) {
      if (run.boss) run.boss.hp = run.boss.max * share
      run.hero.hp = run.hero.max
      window.__tick(1000 / 60)
      found = warm > 30 && !!run.boss && sage.motion.act !== 'rise' && Math.hypot(run.boss.x - run.hero.x, run.boss.y - run.hero.y) < 120
    }
    quiet = false
    return found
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
    await page.addInitScript(clock, Number(seed))
    await page.goto(`http://localhost:${port}/night.html?autoplay&intro=no&${query}`)
    await page.waitForFunction(() => window.__night?.seen.ready, null, { polling: 100, timeout: 60000 })
    // 정예는 조금 뒤에 다 빚어진다
    await page.waitForTimeout(3000)
    if (foe) await page.waitForFunction(() => window.__tick(0) || window.__night.sage.ready, null, { polling: 100, timeout: 60000 })
    await page.evaluate(setup)
    const name = foe ? `${size}-${foe}` : size
    const list = []
    /** 같은 순간에 현자가 없었다면 */
    const alone = []
    const low = (r) => Math.min(r.hero ?? 0, r.enemy ?? 1)
    for (let tries = 0; list.length < Number(want) && tries < Number(want) * 2; tries++) {
      if (!(await page.evaluate(([c, share]) => (share ? window.__duel(share) : window.__hunt(c)), [CROWD, foe && (list.length < Number(want) / 2 ? 0.9 : 0.4)]))) continue
      const r = await page.evaluate(() => window.__measure())
      const worst = low(r)
      list.push({ ...r, worst, i: list.length })
      // 처음 보는 사람에게 주인공이 어디 있는지 물을 그림: 읽히든 안 읽히든 고르게 열 장
      if (list.length % Math.ceil(Number(want) / 10) === 1) await page.screenshot({ path: `${OUT}/${name}-ask-${list.length - 1}.png` })
      if (worst <= 0.5 && list.filter((l) => l.worst <= 0.5).length <= 12) await page.screenshot({ path: `${OUT}/${name}-${list.length - 1}.png` })
      if (foe) alone.push(await page.evaluate(() => window.__measure(true)))
    }
    const share = (key) => {
      const v = list.map((l) => l[key]).filter((x) => x != null).sort((a, b) => a - b)
      return `${v.filter((x) => x > 0.5).length}/${v.length} (가운데 값 ${(v[v.length >> 1] ?? 0).toFixed(2)}, 가장 낮은 값 ${(v[0] ?? 0).toFixed(2)})`
    }
    const good = list.filter((l) => l.worst > 0.5).length
    /** 옅어진 책까지 주인공으로 치면 */
    const strict = list.filter((l) => Math.min(l.whole ?? l.hero ?? 0, l.enemy ?? 1) > 0.5).length
    const bare = alone.filter((r) => low(r) > 0.5).length
    failed ||= list.length < Number(want) || (foe ? good < bare - list.length * 0.05 : good < list.length * 0.95)
    writeFileSync(`${OUT}/${name}.json`, JSON.stringify(foe ? list.map((l, i) => ({ ...l, alone: alone[i] })) : list))
    if (foe) console.log(`${size}: 현자와 싸우는 ${list.length}장 가운데 ${good}장이 읽힌다. 같은 순간에 현자가 없으면 ${bare}장`)
    console.log(`${size}: ${list.length}장 가운데 ${good}장이 읽힌다 · 주인공 ${share('hero')} · 적의 공격 표시 ${share('enemy')} · 테 바깥과 견준 주인공 ${share('far')} · 책이 옅은 장을 책까지 넣어 재면 ${share('whole')}, 그렇게 세면 읽히는 장은 ${strict}`)
    console.log(`${size}: 주인공의 날 ${share('blade')}. 값만 적는다`)
    await page.close()
  }
  // 닫기를 기다리지 않는다: 바쁜 컴퓨터에서는 크롬이 닫히는 데 몇 분이 걸리기도 한다
  void browser.close().catch(() => {})
} finally {
  stop()
}
setTimeout(() => process.exit(failed ? 1 : 0), 1500)
