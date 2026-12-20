// shot.mjs 의 앞부분과 같다. 다만 goto 뒤 기다림을 0 으로 (느린 첫 기동을 흉내)
import { _electron } from 'playwright-core'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
const require = createRequire(new URL('../../package.json', import.meta.url))
const [url, size, js] = process.argv.slice(2)
const app = await _electron.launch({ executablePath: require('electron'), args: [fileURLToPath(new URL('../../scripts/shots/main.cjs', import.meta.url)), '--no-sandbox'], env: { ...process.env, START_URL: url, WIN_SIZE: size } })
const page = await app.firstWindow()
await page.addInitScript(process.env.INIT_JS)
await page.goto(url)
await page.waitForTimeout(Number(process.env.W || 0))
console.log('run?', await page.evaluate('!!(window.__game && window.__game.run)'))
await page.evaluate(js)
console.log('evaluated')
await app.close()
