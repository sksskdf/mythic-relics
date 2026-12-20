// 자기 시험 vowPre 1/3 의 「조용한 ok: 막」이 그림의 무엇에서 나왔는지, main(74de23c) 의 함수로도 같은 값이 나오는지 본다 (브라우저 없이 저장된 그림만 읽는다)
import { pathToFileURL } from 'node:url'
import { readFileSync } from 'node:fs'
const ST = process.argv[2]
const head = await import(pathToFileURL(ST + '/scripts/shots/moment.mjs').href)
const base = await import(pathToFileURL(ST + '/test-results/verify-258/base/scripts/shots/moment.mjs').href)
const { readPng } = await import(pathToFileURL(ST + '/scripts/shots/png.mjs').href)
const dir = ST + '/test-results/verify-258/v2/mself1'
const all = JSON.parse(readFileSync(dir + '/selftest.json', 'utf8'))
const rec = all.vowPre[0]
console.log('rec', JSON.stringify({ run: rec.run, result: rec.result, hero: rec.at?.hero, floorMode: rec.floorMode, veiled: rec.veiled, under40: rec.under40, noticeShot: rec.noticeShot, note: rec.note }))
const img = readPng(dir + '/vowPre-1.png')
const VEIL = { color: [142, 150, 183], darker: 0.9 }
for (const [name, m] of [['fa0015c', head], ['74de23c', base]]) {
  const look = m.worldStats(img, rec.at.hero, [])
  console.log(name, 'rects=[] →', JSON.stringify(look.far300), 'floorCheck(VEIL)=', JSON.stringify(m.floorCheck(VEIL, look)), '→ veiled', !m.floorCheck(VEIL, look))
  console.log(name, 'strike.floor 로 (rects=[]) →', JSON.stringify(m.floorCheck(m.MOMENTS.strike.floor, look)))
}
console.log('same function text worldStats', String(head.worldStats) === String(base.worldStats), 'floorCheck', String(head.floorCheck) === String(base.floorCheck))
// 먼 곳(300px 밖)에서 색마다 몇 개인지, 위 띠(맨 위 12줄) · 왼쪽 위 HUD(0..330 x 0..160) · 오른쪽 위(1150.. x 0..110) 를 따로
const { width: W, height: H, data } = img
const hero = rec.at.hero
const key = (r, g, b) => r + ',' + g + ',' + b
const tally = new Map(), zone = { top12: 0, hudLeft: 0, hudRight: 0, rest: 0 }
let far = 0
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  if (x >= hero.x - 50 && x < hero.x + 50 && y >= hero.y - 50 && y < hero.y + 50) continue
  if ((x - hero.x) ** 2 + (y - hero.y) ** 2 <= 300 * 300) continue
  far++
  const o = (y * W + x) * 4, k = key(data[o], data[o + 1], data[o + 2])
  tally.set(k, (tally.get(k) ?? 0) + 1)
  if (k === '13,8,22') { if (y < 12) zone.top12++; else if (x < 330 && y < 160) zone.hudLeft++; else if (x >= 1150 && y < 110) zone.hudRight++; else zone.rest++ }
}
const top = [...tally].sort((a, b) => b[1] - a[1]).slice(0, 6)
console.log('far pixels', far, 'top colours', JSON.stringify(top))
console.log('13,8,22 by zone', JSON.stringify(zone))
// 맨 위 12줄과 HUD 두 상자를 DOM 자리로 쳐서 빼면
const rects = [[0, 0, W, 12], [0, 0, 330, 160], [1150, 0, W, 110]]
try {
  const look2 = head.worldStats(img, hero, rects)
  console.log('rects=어림한 HUD →', JSON.stringify(look2.far300), 'VEIL', JSON.stringify(head.floorCheck(VEIL, look2)), 'strike.floor', JSON.stringify(head.floorCheck(head.MOMENTS.strike.floor, look2)))
} catch (e) { console.log('rects 꼴이 다르다:', e.message) }
