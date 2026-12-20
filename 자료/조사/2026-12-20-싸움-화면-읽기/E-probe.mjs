// 싸움 장면 프레임 조사 (읽기 전용 조사용, 저장소에 넣지 않는다)
// 사용: cd station && node test-results/fight-probe/probe.mjs <pc|phone|multi|kill>
// rAF 를 붙잡아 한 프레임(1/60초)씩 넘기며 찍는다. performance.now 도 붙잡는 동안은 가상 시각.
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from '../../scripts/lib/local.mjs'

const require = createRequire(import.meta.url)
const png = require('<작업 폴더>/look/png.cjs')
const MODE = process.argv[2] ?? 'pc'
const OUT = `test-results/fight-probe/${MODE}`
mkdirSync(OUT, { recursive: true })
if (!existsSync('dist/index.html')) {
  console.error('dist/index.html 없음')
  process.exit(3)
}

// review-set.mjs 와 같은 조각
const P = 'const r=__game.run,m=__game.meta; {let hp=r.hero.hp; Object.defineProperty(r.hero,"hp",{get:()=>hp,set:(v)=>{hp=Math.max(1,v)}})} setInterval(()=>{if(r.hero.hp<r.hero.max*0.6)r.hero.hp=r.hero.max},40);'
const G =
  'm.bag=[{uid:901,slot:"weapon",kind:"hammer",rarity:2,tier:2,plus:3,aff:[{stat:"dmg",v:14},{stat:"crit",v:5}]},{uid:902,slot:"armor",kind:"plate",rarity:1,tier:2,plus:1,aff:[{stat:"hp",v:18}]},{uid:903,slot:"charm",kind:"amulet",rarity:3,tier:3,plus:0,aff:[{stat:"cd",v:-8},{stat:"relic",v:1,relic:"mjolnir"},{stat:"faith",v:20}]},{uid:904,slot:"weapon",kind:"spear",rarity:1,tier:1,plus:0,aff:[{stat:"reach",v:10}]},{uid:905,slot:"armor",kind:"leather",rarity:0,tier:1,plus:0,aff:[{stat:"speed",v:6}]},{uid:906,slot:"charm",kind:"ring",rarity:2,tier:2,plus:2,aff:[{stat:"aspd",v:12}]}]; m.eq={weapon:901,armor:902,charm:903}; m.ore=37; r.refreshBase&&r.refreshBase();'
const THOR =
  'r.relics.mjolnir=5; r.relics.megingjord=5; r.relics.gungnir=3; r.relics.apollo=2; r.relics.hermes=2; r.refreshPower(); r.pickFrom="fuse"; r.choose({id:"fuse",cls:"thor",level:0,synergy:null}); r.picking=null;'

const CFG = {
  // 화면 07: review-set 은 7.7초에 c_thor=0 으로 강타를 부르고 8초에 찍는다
  pc: { path: '/?fresh&world&at=2&autoplay', size: [1280, 720], phone: false, js: `${P} ${G} ${THOR}`, wait: 7700, minNear: 3 },
  // 화면 17: 같은 꾸밈, 8초
  phone: { path: '/?fresh&world&at=2&autoplay', size: [390, 844], phone: true, js: `${P} ${G} ${THOR}`, wait: 8000, minNear: 3 },
  // 4번: 눈밭에서 여러 적이 한 번에
  plain: { path: '/?fresh&world&at=2&autoplay', size: [1280, 720], phone: false, js: `${P} ${G} ${THOR}`, wait: 7700, minNear: 3, noRelic: true },
  phonePlain: { path: '/?fresh&world&at=2&autoplay', size: [390, 844], phone: true, js: `${P} ${G} ${THOR}`, wait: 8000, minNear: 3, noRelic: true },
  pure: { path: '/?fresh&world&at=2&autoplay', size: [1280, 720], phone: false, js: `${P} ${G} ${THOR}`, wait: 7700, minNear: 3, noRelic: true, noLevel: true },
  pureNE: { path: '/?fresh&world&at=2&autoplay', size: [1280, 720], phone: false, js: `${P} ${G} ${THOR}`, wait: 7700, minNear: 3, noRelic: true, noLevel: true, noElite: true },
  multi: { path: '/?fresh&world&at=2&autoplay', size: [1280, 720], phone: false, js: `${P} ${G} ${THOR}`, wait: 7700, minNear: 6, noRelic: true },
  // 화면 06: 보통 싸움
  kill: { path: '/?fresh&world&at=1&autoplay', size: [1280, 720], phone: false, js: `${P} r.relics.gungnir=2; r.relics.mjolnir=3; r.relics.megingjord=2; r.refreshPower();`, wait: 7000 },
  hitN: { path: '/?fresh&world&at=1&autoplay', size: [1280, 720], phone: false, js: `${P} r.relics.gungnir=2; r.relics.mjolnir=3; r.relics.megingjord=2; r.refreshPower();`, wait: 7000, hitMode: true, normal: true },
  hit: { path: '/?fresh&world&at=1&autoplay', size: [1280, 720], phone: false, js: `${P} r.relics.gungnir=2; r.relics.mjolnir=3; r.relics.megingjord=2; r.refreshPower();`, wait: 7000, hitMode: true },
}[MODE]

const INIT = `(() => {
  const realRaf = window.requestAnimationFrame.bind(window)
  const realNow = performance.now.bind(performance)
  let q = []
  const PR = window.__probe = { held: false, vnow: 0, hero: null, nums: 0, numsBig: 0, log: [], frames: 0 }
  performance.now = () => (PR.held ? PR.vnow : realNow())
  const pre = () => {
    const r = window.__game && window.__game.run
    if (r && r.pickQueue && r.pickQueue[0] === 'start') { r.pickQueue.shift(); r.reveal = 0 }
    if (r && !r.__hooked) {
      r.__hooked = true
      const push = r.events.push
      r.events.push = function (...a) {
        for (const e of a) if (['thunder','kill','hit','relicFound','levelUp'].includes(e.type)) PR.log.push({ type: e.type, from: e.from, level: e.level, x: e.x, y: e.y, kind: e.kind, id: e.id, amt: e.amt, crit: e.crit, big: e.big, src: e.src, t: r.t, vt: PR.vnow, f: PR.frames })
        if (PR.log.length > 4000) PR.log.splice(0, 2000)
        return push.apply(this, a)
      }
    }
    PR.hero = null; PR.nums = 0; PR.numsBig = 0
  }
  window.requestAnimationFrame = (cb) => {
    if (PR.held) { q.push(cb); return 0 }
    return realRaf((t) => { if (PR.held) { q.push(cb); return } pre(); cb(t) })
  }
  PR.hold = () => { PR.vnow = realNow(); PR.held = true }
  PR.step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      PR.vnow += 1000 / 60
      PR.frames++
      const cbs = q; q = []
      pre()
      for (const cb of cbs) cb(PR.vnow)
    }
  }
  const E = CanvasRenderingContext2D.prototype.ellipse
  CanvasRenderingContext2D.prototype.ellipse = function (x, y, rx, ry, ...rest) {
    if (rx === 9 && ry === 4 && /255,\\s*230,\\s*150/.test(String(this.strokeStyle))) PR.hero = { x, y, vw: this.canvas.width, vh: this.canvas.height }
    return E.call(this, x, y, rx, ry, ...rest)
  }
  const d = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'fillStyle')
  let run = 0
  Object.defineProperty(CanvasRenderingContext2D.prototype, 'fillStyle', {
    configurable: true,
    get() { return d.get.call(this) },
    set(v) {
      if (v === '#140c18') run++
      else { if (run >= 11) { PR.nums++; if (run >= 29) PR.numsBig++ } run = 0 }
      d.set.call(this, v)
    },
  })
})()`

// 한 프레임의 상태
const STATE = `(() => {
  const PR = window.__probe, r = __game.run, h = r.hero
  const W = Math.round(innerWidth * Math.min(2, devicePixelRatio || 1))
  const hp = PR.hero
  let px = null, hx = null, hy = null, sx = null, sy = null
  if (hp) { px = Math.round(W / hp.vw); hx = hp.x * px; hy = (hp.y - 9) * px; sx = h.x - (hp.x - 0.5); sy = h.y - (hp.y - 0.5) }
  const near = r.foes.filter((f) => f.hp > 0 && Math.hypot(f.x - h.x, f.y - h.y) < 72).length
  return { vt: PR.vnow, t: r.t, f: PR.frames, px, hx, hy, footX: hp ? hp.x * px : null, footY: hp ? hp.y * px : null, sx, sy, near, foes: r.foes.length, cd: r.cds.c_thor, nums: PR.nums, numsBig: PR.numsBig, picking: !!r.picking, pq: r.pickQueue.length, reveal: +(r.reveal||0).toFixed(3), eliteNear: r.foes.some((f) => f.hp > 0 && f.kind === "elite" && Math.hypot(f.x - h.x, f.y - h.y) < 110), relicNear: r.foes.some((f) => f.hp > 0 && f.relic && Math.hypot(f.x - h.x, f.y - h.y) < 160), region: r.region, heroW: { x: h.x, y: h.y } }
})()`

function measure(file, st) {
  const img = png.read(file)
  const cx = Math.round(st.hx), cy = Math.round(st.hy)
  let white = 0, dark = 0
  for (let y = cy - 50; y < cy + 50; y++) for (let x = cx - 50; x < cx + 50; x++) {
    if (x < 0 || y < 0 || x >= img.width || y >= img.height) continue
    const o = (y * img.width + x) * 4, r = img.data[o], g = img.data[o + 1], b = img.data[o + 2]
    if (r > 235 && g > 235 && b > 235) white++
    if (r < 40 && g < 40 && b < 40) dark++
  }
  let sum = 0, n = 0
  for (let y = cy - 150; y <= cy + 150; y++) for (let x = cx - 150; x <= cx + 150; x++) {
    if (x < 0 || y < 0 || x >= img.width || y >= img.height) continue
    if ((x - cx) ** 2 + (y - cy) ** 2 > 150 * 150) continue
    const o = (y * img.width + x) * 4
    sum += 0.299 * img.data[o] + 0.587 * img.data[o + 1] + 0.114 * img.data[o + 2]
    n++
  }
  return { white, dark, lum150: +(sum / n).toFixed(1), img }
}

function strip(items, file, w = 360, h = 300) {
  let out = null
  for (const { img, cx, cy } of items) {
    const c = png.crop(img, Math.round(cx - w / 2), Math.round(cy - h / 2), w, h, 2)
    out = out ? png.side(out, c, 8) : c
  }
  png.write(file, out)
}

const PORT = await freePort()
console.log('port', PORT)
const { url, stop } = startPreview(PORT)
let browser = null
const cleanup = async () => {
  try { await browser?.close() } catch {}
  stop()
}
const dog = setTimeout(async () => {
  console.error('watchdog: 시간 초과')
  await cleanup()
  process.exit(2)
}, 240000)

const rows = []
try {
  if (!(await waitForServer(`${url}/`))) throw new Error('서버 안 뜸')
  browser = await chromium.launch({ executablePath: findBrowser() })
  const [w, h] = CFG.size
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(CFG.phone ? { deviceScaleFactor: 2, hasTouch: true, isMobile: true } : {}) })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(INIT)
  await page.goto(url + CFG.path)
  await page.waitForTimeout(1500)
  await page.evaluate(CFG.js)
  await page.waitForTimeout(CFG.wait)
  await page.evaluate('__probe.hold()')
  await page.evaluate('__probe.step(1)')
  const st = () => page.evaluate(STATE)
  const shot = async (name, s, tag) => {
    const file = `${OUT}/${name}`
    await page.screenshot({ path: file })
    const m = measure(file, s)
    rows.push({ name, tag, ...s, white: m.white, dark: m.dark, lum150: m.lum150 })
    return { img: m.img, cx: s.hx, cy: s.hy, s }
  }

  if (MODE !== 'kill' && !CFG.hitMode) {
    // 강타를 붙들어 두고, 둘레 72 안에 적이 minNear 이상 모일 때를 기다린다 (가상 시간 최대 25초)
    let s = await st()
    let ok = false
    for (let i = 0; i < 1500; i++) {
      await page.evaluate('__game.run.cds.c_thor = 99; ' + (CFG.noRelic ? 'for (const f of __game.run.foes) f.relic = undefined; ' : '') + (CFG.noLevel ? '__game.run.need = 1e9; ' : '') + '__probe.step(1)')
      s = await st()
      const lastThunder = await page.evaluate('(()=>{const l=__probe.log.filter(e=>e.type==="thunder"); return l.length? l[l.length-1].vt : -1e9})()')
      if (s.near >= CFG.minNear && s.vt - lastThunder > 1000 && s.hx != null && !s.picking && !s.reveal && !s.pq && !(CFG.noRelic && s.relicNear) && !(CFG.noElite && s.eliteNear)) { ok = true; break }
    }
    console.log('gather', ok, JSON.stringify(s))
    const strikeLog0 = await page.evaluate('__probe.log.length')
    const before = await shot('f-before.png', s, 'before')
    // 다음 걸음에 강타가 나가게 한다
    await page.evaluate('__game.run.cds.c_thor = 0')
    let fired = null
    for (let i = 0; i < 90 && !fired; i++) {
      await page.evaluate('__probe.step(1)')
      fired = await page.evaluate(`(()=>{const l=__probe.log.slice(${strikeLog0}).filter(e=>e.type==="thunder"); return l[0]||null})()`)
    }
    if (!fired) throw new Error('강타가 나가지 않음')
    const t0 = fired.vt, g0 = fired.t
    const seq = [before]
    // 강타가 그려진 프레임부터 0.9초 동안 매 프레임 찍는다
    const all = []
    for (let i = 0; i <= 54; i++) {
      if (i) await page.evaluate('__probe.step(1)')
      const s2 = await st()
      const dt = (s2.vt - t0) / 1000
      const name = `f-${String(i).padStart(2, '0')}-${dt.toFixed(3)}s.png`
      all.push({ ...(await shot(name, s2, `+${dt.toFixed(3)}s wall / +${(s2.t - g0).toFixed(3)}s game`)), dt })
    }
    // 표 그림: 앞 프레임 + 0.0 0.03 0.08 0.15 0.25 0.4 0.6 0.8
    const want = [0, 0.03, 0.08, 0.15, 0.25, 0.4, 0.6, 0.8]
    for (const t of want) seq.push(all.reduce((a, b) => (Math.abs(b.dt - t) < Math.abs(a.dt - t) ? b : a)))
    strip(seq, `${OUT}/strip.png`)
    const kills = await page.evaluate(`__probe.log.slice(${strikeLog0}).filter(e=>e.type==="kill" && e.vt - ${t0} < 900).length`)
    const hits = await page.evaluate(`__probe.log.slice(${strikeLog0}).filter(e=>e.type==="hit" && e.vt - ${t0} < 900).map(e=>[Math.round(e.vt-${t0}),e.src,Math.round(e.amt),e.crit])`)
    const other = await page.evaluate(`__probe.log.slice(${strikeLog0}).filter(e=>(e.type==="relicFound"||e.type==="levelUp") && e.vt - ${t0} < 900).map(e=>[e.type, Math.round(e.vt-${t0}), e.from||e.level])`)
    console.log("other", JSON.stringify(other))
    writeFileSync(`${OUT}/events.json`, JSON.stringify({ fired, kills, other, hits, picked: seq.map((x) => x.s.f) }, null, 1))
    console.log('strike', JSON.stringify(fired), 'kills in 0.9s', kills)
  } else {
    // 보통 싸움: 매 프레임 찍어 고리 버퍼에 두고, 주인공 가까이에서 보통 적이 쓰러지면 앞 6장 + 뒤 40장
    const ring = []
    let killE = null
    let logN = await page.evaluate('__probe.log.length')
    for (let i = 0; i < 900 && !killE; i++) {
      await page.evaluate('__probe.step(1)')
      const s = await st()
      const buf = await page.screenshot()
      ring.push({ buf, s })
      if (ring.length > 7) ring.shift()
      const ev = await page.evaluate(`__probe.log.slice(${logN})`)
      logN += ev.length
      for (const e of ev) if ((CFG.hitMode ? e.type === 'hit' && (CFG.normal ? !e.big && !ev.some((k) => k.type === 'kill' && Math.abs(k.x - e.x) < 4) : e.big && e.src === 'slash') : e.type === 'kill' && e.kind !== 'elite' && e.kind !== 'boss') && s.sx != null) {
        const ex = (e.x - s.sx) * s.px, ey = (e.y - s.sy) * s.px
        if (ring.length >= 7 && Math.hypot(ex - s.hx, ey - s.hy) < 220 && ex > 200 && ex < 1080 && ey > 150 && ey < 600) killE = { ...e, ex, ey }
      }
    }
    if (!killE) {
      const c = await page.evaluate(`(()=>{const L=__probe.log; const hits=L.filter(e=>e.type==="hit"&&!e.big); const kills=L.filter(e=>e.type==="kill"&&e.kind!=="elite"&&e.kind!=="boss"); const lethal=hits.filter(h=>kills.some(k=>k.f===h.f&&Math.abs(k.x-h.x)<4)); const bySrc={}; for(const h of hits){const k=h.src+(lethal.includes(h)?":kill":":live"); bySrc[k]=(bySrc[k]||0)+1} return {hits:hits.length, lethal:lethal.length, kills:kills.length, bySrc, span:(L[L.length-1].vt-L[0].vt)/1000}})()`)
      console.log('counts', JSON.stringify(c))
      throw new Error('쓰러지는 적을 못 잡음')
    }
    console.log('kill', JSON.stringify(killE))
    const k0 = killE.vt
    const seq = []
    const sav = async (name, buf, s, tag) => {
      const file = `${OUT}/${name}`
      writeFileSync(file, buf)
      const m = measure(file, s)
      rows.push({ name, tag, ...s, white: m.white, dark: m.dark, lum150: m.lum150 })
      return { img: m.img, s }
    }
    for (const r of ring) {
      const dt = (r.s.vt - k0) / 1000
      seq.push({ ...(await sav(`${CFG.hitMode ? "h" : "k"}${dt >= 0 ? '+' : ''}${dt.toFixed(3)}.png`, r.buf, r.s, `${dt.toFixed(3)}s`)), dt })
    }
    for (let i = 1; i <= 40; i++) {
      await page.evaluate('__probe.step(1)')
      const s = await st()
      const dt = (s.vt - k0) / 1000
      seq.push({ ...(await sav(`${CFG.hitMode ? "h" : "k"}+${dt.toFixed(3)}.png`, await page.screenshot(), s, `+${dt.toFixed(3)}s`)), dt })
    }
    for (const extra of [1.0, 1.5, 2.0, 3.0]) {
      const cur = seq[seq.length - 1].dt
      await page.evaluate(`__probe.step(${Math.max(1, Math.round((extra - cur) * 60))})`)
      const s = await st()
      const dt = (s.vt - k0) / 1000
      seq.push({ ...(await sav(`${CFG.hitMode ? "h" : "k"}+${dt.toFixed(3)}.png`, await page.screenshot(), s, `+${dt.toFixed(3)}s`)), dt })
    }
    // 쓰러진 자리(세계 좌표)를 가운데 둔 표: 0.05초 간격
    const pick = [-0.05, 0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.65, 1.0, 1.5, 3.0]
    const items = pick.map((t) => seq.reduce((a, b) => (Math.abs(b.dt - t) < Math.abs(a.dt - t) ? b : a))).map((x) => ({ img: x.img, cx: (killE.x - x.s.sx) * x.s.px, cy: (killE.y - 6 - x.s.sy) * x.s.px }))
    strip(items.slice(0, 7), `${OUT}/strip-a.png`, 240, 200)
    strip(items.slice(7), `${OUT}/strip-b.png`, 240, 200)
    const hitsBefore = await page.evaluate(`__probe.log.filter(e=>e.type==="hit" && Math.abs(e.x-${killE.x})<4 && e.vt>${k0}-1500 && e.vt<=${k0}).map(e=>[Math.round(e.vt-${k0}),e.src,Math.round(e.amt),e.crit])`)
    writeFileSync(`${OUT}/events.json`, JSON.stringify({ killE, hitsBefore, pick }, null, 1))
  }
  writeFileSync(`${OUT}/rows.json`, JSON.stringify(rows, null, 1))
  console.log('errors', JSON.stringify(errors))
  for (const r of rows) console.log([r.name, r.tag, `t=${r.t.toFixed(3)}`, `hero=${r.hx?.toFixed(0)},${r.hy?.toFixed(0)}`, `px=${r.px}`, `w=${r.white}`, `d=${r.dark}`, `L=${r.lum150}`, `nums=${r.nums}/${r.numsBig}`, `near=${r.near}`, `pick=${r.picking ? 1 : 0}`, `relicNear=${r.relicNear ? 1 : 0}`].join(' '))
  await ctx.close()
} catch (e) {
  console.error(String(e?.stack ?? e))
  process.exitCode = 1
} finally {
  clearTimeout(dog)
  await cleanup()
}
process.exit(process.exitCode ?? 0)
