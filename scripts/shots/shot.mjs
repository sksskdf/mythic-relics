// 사용: node shot.mjs <url> <size> <out.png> [js before shot] [wait ms]
// 환경 변수 INIT_JS: 페이지의 스크립트보다 먼저 돌릴 JS (넣고 나서 같은 주소를 다시 연다)
// 환경 변수 UNTIL_JS: 기다린 뒤 이 식이 참이 되는 순간 찍는다 (15초 안에 안 되면 실패)
import { _electron } from 'playwright-core'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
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
if (process.env.UNTIL_JS) await page.waitForFunction(process.env.UNTIL_JS, null, { timeout: 15000 })
if (process.env.PRINT) console.log('print', await page.evaluate(process.env.PRINT))
await page.screenshot({ path: out })
console.log('shot', out, errs.join(' | '))
await app.close()
