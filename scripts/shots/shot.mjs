// 사용: node shot.mjs <url> <size> <out.png> [js before shot] [wait ms]
import { _electron } from 'playwright-core'
import { createRequire } from 'node:module'
const require = createRequire(new URL('../../package.json', import.meta.url))
const [url, size, out, js, wait] = process.argv.slice(2)
const app = await _electron.launch({ executablePath: require('electron'), args: ['' + new URL('./main.cjs', import.meta.url).pathname + '', '--no-sandbox', ...(process.env.DPR ? ['--force-device-scale-factor=' + process.env.DPR] : [])], env: { ...process.env, START_URL: url, WIN_SIZE: size } })
const page = await app.firstWindow()
const errs = []
page.on('pageerror', (e) => errs.push(e.message))
await page.waitForTimeout(1500)
if (js) await page.evaluate(js)
await page.waitForTimeout(Number(wait || 1500))
if (process.env.PRINT) console.log('print', await page.evaluate(process.env.PRINT))
await page.screenshot({ path: out })
console.log('shot', out, errs.join(' | '))
await app.close()
