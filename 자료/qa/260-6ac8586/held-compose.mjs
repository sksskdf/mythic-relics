// QA #260: held-capture.mjs 가 찍은 프레임을 고치기 전 · 뒤로 나란히 붙인다 (브라우저 캔버스로 그린다).
// 사용법(검사대 뿌리에서): node test-results/qa/held-compose.mjs <찍은 폴더(before-pc 따위가 든 곳)> <내보낼 폴더>
// 그림마다: 줄 = 한 빌드의 이어진 프레임의 장면 캔버스(창 뒤 장면, DOM 없이)를 주인공 둘레로 같은 자리에서 잘라 붙인 띠 (하늘색 십자 = 흔들기 앞 주인공 발밑 자리, 프레임이 움직이면 그림이 십자에서 어긋난다)
//           아래 = 창이 떠 있는 이어진 프레임 6장의 스크린숏(보이는 그대로)에서 이웃한 두 장 사이 다른 픽셀을 빨갛게 칠한 그림 (바탕은 첫 장을 어둡게)
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { findBrowser } from '../../scripts/lib/local.mjs'
import { readPng } from '../../scripts/shots/png.mjs'
const diffN = (a, b) => { const A = readPng(a).data, Bb = readPng(b).data; let n = 0; for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - Bb[i]) > 10 || Math.abs(A[i + 1] - Bb[i + 1]) > 10 || Math.abs(A[i + 2] - Bb[i + 2]) > 10) n++; return n }

const [SRC, DST] = process.argv.slice(2)
const B = 'before (1f7a0ce)', A = 'after (6ac8586)'
const img = (p) => `data:image/png;base64,${readFileSync(p).toString('base64')}`
const browser = await chromium.launch({ executablePath: findBrowser() })
const page = await browser.newPage()
await page.setContent('<html><body></body></html>')
const DRAW = `async ({ blocks, scale, crop, rest }) => {
  const load = (s) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = s })
  const T = 18, GAP = 6, LBL = 30
  const out = [], counts = []
  // 덩어리를 차례로 그릴 크기 계산
  const parts = []
  for (const b of blocks) {
    if (b.kind === 'strip') { const ims = await Promise.all(b.frames.map(load)); parts.push({ ...b, ims, w: ims.length * (crop + GAP), h: crop + LBL }) }
    else { const pair = []; for (const side of b.sides) { const ims = await Promise.all(side.frames.map(load)); pair.push({ ...side, ims }) } const W0 = pair[0].ims[0].width, H0 = pair[0].ims[0].height, k = b.k; parts.push({ ...b, pair, W0, H0, w: pair.length * (W0 * k + GAP), h: H0 * k + LBL }) }
  }
  const W = Math.max(...parts.map((p) => p.w)), H = parts.reduce((s, p) => s + p.h + GAP * 2, 0)
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, W, H)
  g.font = '18px "Malgun Gothic", sans-serif'; g.textBaseline = 'top'
  let y = 0
  const px = (im) => { const k = document.createElement('canvas'); k.width = im.width; k.height = im.height; const kg = k.getContext('2d'); kg.drawImage(im, 0, 0); return kg.getImageData(0, 0, im.width, im.height) }
  for (const p of parts) {
    g.fillStyle = '#fff'; g.fillText(p.label, 4, y + 6)
    if (p.kind === 'strip') {
      const cx = Math.round((rest.x - 0.5) * scale), cy = Math.round((rest.y - 0.5) * scale)
      const sx = cx - crop / 2, sy = cy - crop / 2
      p.ims.forEach((im, i) => {
        const x = i * (crop + GAP), yy = y + LBL
        g.drawImage(im, sx, sy, crop, crop, x, yy, crop, crop)
        g.strokeStyle = 'rgba(0,230,255,0.9)'; g.lineWidth = 1
        g.beginPath(); g.moveTo(x, yy + crop / 2 + 0.5); g.lineTo(x + crop, yy + crop / 2 + 0.5); g.moveTo(x + crop / 2 + 0.5, yy); g.lineTo(x + crop / 2 + 0.5, yy + crop); g.stroke()
        g.fillStyle = '#ff0'; g.fillText(p.tags[i], x + 4, yy + crop - 22)
      })
    } else {
      p.pair.forEach((side, si) => {
        const d = side.ims.map(px), base = d[0], w = base.width, h = base.height
        const o = new ImageData(w, h), mark = new Uint8Array(w * h), cnt = []
        for (let j = 1; j < d.length; j++) {
          let n = 0; const a = d[j - 1].data, b2 = d[j].data
          for (let q = 0; q < w * h; q++) { const e = q * 4; if (Math.abs(a[e] - b2[e]) > 10 || Math.abs(a[e + 1] - b2[e + 1]) > 10 || Math.abs(a[e + 2] - b2[e + 2]) > 10) { mark[q] = 1; n++ } }
          cnt.push(n)
        }
        // 빨간 점이 줄여도 보이게 둘레 2px 로 넓힌다
        const big = new Uint8Array(w * h)
        for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) if (mark[yy * w + xx]) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const X = xx + dx, Y = yy + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) big[Y * w + X] = 1 }
        for (let q = 0; q < w * h; q++) { const e = q * 4; if (big[q]) { o.data[e] = 255; o.data[e + 1] = 30; o.data[e + 2] = 30 } else { const l = (base.data[e] * 0.3 + base.data[e + 1] * 0.59 + base.data[e + 2] * 0.11) * 0.45; o.data[e] = o.data[e + 1] = o.data[e + 2] = l } o.data[e + 3] = 255 }
        const k = document.createElement('canvas'); k.width = w; k.height = h; k.getContext('2d').putImageData(o, 0, 0)
        const x = si * (p.W0 * p.k + GAP)
        g.imageSmoothingEnabled = false
        g.drawImage(k, x, y + LBL, w * p.k, h * p.k)
        g.fillStyle = '#ff0'; g.fillText(side.name, x + 4, y + LBL + 4); g.font = '14px "Malgun Gothic", sans-serif'; g.fillText(cnt.join(' / '), x + 4, y + LBL + 26); g.font = '18px "Malgun Gothic", sans-serif'
        counts.push({ side: side.name, pairs: cnt })
      })
    }
    y += p.h + GAP * 2
  }
  return { url: c.toDataURL('image/png'), counts }
}`
const report = {}
for (const sz of ['pc', 'phone']) {
  const f = (tag, kase, row, i, t = 'f') => img(`${SRC}/${tag}-${sz}/${kase}-${row}-${t}${i}.png`)
  const seq = (tag, kase, row, n = 6) => Array.from({ length: n }, (_, i) => f(tag, kase, row, i + 1))
  const cseq = (tag, kase, row, n = 6) => Array.from({ length: n }, (_, i) => f(tag, kase, row, i + 1, 'c'))
  const tags6 = (p) => Array.from({ length: 6 }, (_, i) => `${p}${i + 1}`)
  const meta = JSON.parse(readFileSync(`${SRC}/after-${sz}/frames.json`, 'utf8'))
  const rest = meta.cases.pause.rest
  const scale = sz === 'pc' ? 3 : 4
  const crop = sz === 'pc' ? 240 : 240
  const k = sz === 'pc' ? 0.6 : 0.45
  const jobs = {}
  for (const kase of ['pause', 'pick', 'build', 'hitstop']) {
    const win = kase === 'hitstop' ? 'hitstop (world, freeze 0.5)' : `${kase} window open`
    jobs[kase] = [
      { kind: 'strip', label: `${B}: ${win}, frames +1..+6`, frames: cseq('before', kase, 'open'), tags: tags6('+') },
      { kind: 'strip', label: `${A}: ${win}, frames +1..+6`, frames: cseq('after', kase, 'open'), tags: tags6('+') },
      { kind: 'diff', k, label: 'changed pixels between neighbouring frames (red), pixel counts per pair', sides: [{ name: B, frames: seq('before', kase, 'open') }, { name: A, frames: seq('after', kase, 'open') }] },
    ]
  }
  jobs.relic = [
    { kind: 'strip', label: `${B}: relic reveal (world) frames 1..6 after relicFound`, frames: cseq('before', 'relic', 'reveal'), tags: tags6('r') },
    { kind: 'strip', label: `${A}: relic reveal (world) frames 1..6 after relicFound`, frames: cseq('after', 'relic', 'reveal'), tags: tags6('r') },
    { kind: 'strip', label: `${B}: pick window after relic, frames +1..+6`, frames: cseq('before', 'relic', 'open'), tags: tags6('+') },
    { kind: 'strip', label: `${A}: pick window after relic, frames +1..+6`, frames: cseq('after', 'relic', 'open'), tags: tags6('+') },
    { kind: 'diff', k, label: 'pick window after relic: changed pixels between neighbouring frames', sides: [{ name: B, frames: seq('before', 'relic', 'open') }, { name: A, frames: seq('after', 'relic', 'open') }] },
  ]
  const closedRow = (tag, kase) => ({ kind: 'strip', label: `${tag === 'before' ? B : A}: ${kase} - rest before shake, closed +1..+6, closed +21`, frames: [img(`${SRC}/${tag}-${sz}/${kase}-rest-c0.png`), ...cseq(tag, kase, 'closed'), f(tag, kase, 'late', 1, 'c')], tags: ['rest', ...tags6('c'), 'c21'] })
  jobs.closed = [closedRow('before', 'pause'), closedRow('after', 'pause'), closedRow('before', 'build'), closedRow('after', 'build'), closedRow('after', 'still')]
  for (const [kase, blocks] of Object.entries(jobs)) {
    const r = await page.evaluate(`(${DRAW})(${JSON.stringify({ blocks, scale, crop, rest })})`)
    writeFileSync(`${DST}/${sz}-${kase}.png`, Buffer.from(r.url.split(',')[1], 'base64'))
    report[`${sz}-${kase}`] = r.counts
  }
  for (const tag of ['before', 'after']) for (const [kase, row] of [['pause', 'open'], ['pick', 'open'], ['build', 'open'], ['hitstop', 'open'], ['relic', 'reveal'], ['relic', 'open'], ['still', 'open'], ['pause', 'closed'], ['build', 'closed']]) report[`canvas ${tag}-${sz} ${kase}-${row}`] = Array.from({ length: 5 }, (_, i) => diffN(`${SRC}/${tag}-${sz}/${kase}-${row}-c${i + 1}.png`, `${SRC}/${tag}-${sz}/${kase}-${row}-c${i + 2}.png`)).join('/')
  for (const kase of ['pause', 'pick', 'build']) copyFileSync(`${SRC}/after-${sz}/${kase}-open-f6.png`, `${DST}/${sz}-${kase}-open.png`)
}
for (const [k, v] of Object.entries(report)) console.log(k, typeof v === 'string' ? v : v.map((x) => x.side + ' ' + x.pairs.join('/')).join(' | '))
await browser.close()
