// 사용: node shot.mjs <url> <size> <out.png> [js before shot] [wait ms]
// 환경 변수 INIT_JS: 페이지의 스크립트보다 먼저 돌릴 JS (넣고 나서 같은 주소를 다시 연다)
// 환경 변수 UNTIL_JS: 기다린 뒤 이 식이 참이 되는 순간 찍는다 (15초 안에 안 되면 실패)
// 환경 변수 HOLD: moment.mjs 의 사건 이름. 붙잡혔다는 표시를 기다려 찍고, 확인한 기록을 `hold <JSON>` 줄로 찍는다 (확인이 틀리면 끝 코드 1)
import { _electron } from 'playwright-core'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { MOMENTS, holdReport, waitHeld } from './moment.mjs'
const require = createRequire(new URL('../../package.json', import.meta.url))
const [url, size, out, js, wait] = process.argv.slice(2)
const app = await _electron.launch({ executablePath: require('electron'), args: [fileURLToPath(new URL('./main.cjs', import.meta.url)), '--no-sandbox', ...(process.env.DPR ? ['--force-device-scale-factor=' + process.env.DPR] : [])], env: { ...process.env, START_URL: url, WIN_SIZE: size } })
const page = await app.firstWindow()
const errs = []
page.on('pageerror', (e) => errs.push(e.message))
if (process.env.INIT_JS) {
  await page.addInitScript(process.env.INIT_JS)
  await page.goto(url)
} else await page.waitForLoadState('load') // 창이 막 뜬 때라 아직 다 읽지 못했을 수 있다 (제목 화면이 빈 채로 찍혔다)
await page.waitForTimeout(1500)
if (js) await page.evaluate(js)
await page.waitForTimeout(Number(wait || 1500))
const HOLD = process.env.HOLD
if (HOLD) {
  // 사건을 못 잡아도 까닭(잡지 못한 사건, 프레임 수)을 첫 줄에 남기고 끝 코드 1 로 끝낸다
  try {
    await waitHeld(page, MOMENTS[HOLD].timeout)
  } catch (e) {
    console.error(String(e?.message ?? e).split('\n')[0])
    await app.close().catch(() => {})
    process.exit(1)
  }
} else if (process.env.UNTIL_JS) await page.waitForFunction(process.env.UNTIL_JS, null, { timeout: 15000 })
if (process.env.PRINT) console.log('print', await page.evaluate(process.env.PRINT))
await page.screenshot({ path: out })
let bad = null
if (HOLD) {
  try {
    console.log('hold', JSON.stringify(await holdReport(page, out, HOLD)))
  } catch (e) {
    if (e.report) console.log('hold', JSON.stringify(e.report))
    bad = e
  }
}
console.log('shot', out, errs.join(' | '))
await app.close()
if (bad) {
  console.error(bad.message)
  process.exit(1)
}
