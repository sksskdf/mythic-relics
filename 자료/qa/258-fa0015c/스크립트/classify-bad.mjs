// 자기 시험 결과 폴더의 BAD 줄을 하나씩 갈라, 이슈 #255 기준 6에 적은 두 헛 실패 길 가운데 어느 것인지 본다 (브라우저 없이 selftest.json 과 저장된 그림만 읽는다)
// 사용법: node classify-bad.mjs <검사대 폴더> <자기 시험 결과 폴더>
import { pathToFileURL } from 'node:url'
import { readFileSync, existsSync } from 'node:fs'
const [ST, DIR] = process.argv.slice(2)
const m = await import(pathToFileURL(ST + '/scripts/shots/moment.mjs').href)
const { readPng } = await import(pathToFileURL(ST + '/scripts/shots/png.mjs').href)
const all = JSON.parse(readFileSync(DIR + '/selftest.json', 'utf8'))
const SNOW = [142, 150, 183]
let total = 0, bad = 0, known = 0
for (const [name, recs] of Object.entries(all)) for (const rec of recs) {
  total++
  if (rec.pass) continue
  bad++
  const out = { case: name, run: rec.run, result: rec.result, note: rec.note, noticeShot: rec.noticeShot, floorMode: rec.floorMode, veiled: rec.veiled, msg: rec.msg }
  // 길 2 (막 잣대가 HUD 를 바닥으로 센다): ① 결과 ok ② 까닭이 「조용한 ok: 막 (먼 바닥 13,8,22)」 하나뿐, 안내 없음 ③ 맨 위 12줄 · HUD 두 상자를 빼고 재면 눈 바닥 ±12
  const c1 = rec.result === 'ok'
  const c2 = rec.note === '조용한 ok: 막 (먼 바닥 13,8,22)' && !(rec.noticeShot?.length)
  let c3 = false, look0 = null, look1 = null
  const file = DIR + '/' + name + '-' + rec.run + '.png'
  if (existsSync(file) && rec.at?.hero) {
    const img = readPng(file)
    look0 = m.worldStats(img, rec.at.hero, []).far300
    look1 = m.worldStats(img, rec.at.hero, [[0, 0, img.width, 12], [0, 0, 330, 160], [img.width - 130, 0, img.width, 110]]).far300
    c3 = !!look1?.mode && look1.mode.every((v, i) => Math.abs(v - SNOW[i]) <= 12)
  }
  // 길 1 (부르는 프레임에 넣는 경우에서 강타가 헛나가 무장이 풀린 판): unlogged@call 에서 「픽셀 확인이 아닌 까닭으로 FAIL」이고 까닭이 thunder 를 잡지 못한 것
  const p1 = name === 'unlogged@call' && rec.result === 'FAIL' && /잡지 못했다/.test(rec.msg ?? '')
  const path = c1 && c2 && c3 ? '길 2 (막 잣대가 HUD 를 센다: 그림은 직접 열어 본다)' : p1 ? '길 1 (부른 강타가 헛나감)' : '어느 길도 아님'
  if (path !== '어느 길도 아님') known++
  console.log(JSON.stringify({ ...out, c1, c2, c3, mode0: look0?.mode, mode1: look1?.mode, share1: look1?.share, path, file: file.split('/').slice(-2).join('/') }))
}
console.log(`판 ${total}, BAD ${bad}, 알려진 길 ${known}, 어느 길도 아님 ${bad - known}`)
