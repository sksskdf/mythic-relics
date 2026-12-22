import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
import { findBrowser } from '../../../scripts/lib/local.mjs'
const b = await chromium.launch({ executablePath: findBrowser() }); const p = await b.newPage()
p.on('pageerror', (e) => console.log('ERR', e.stack?.slice(0, 600)))
await p.goto('http://localhost:5201/test-results/3d-clay/app/dump.html')
await p.waitForFunction('document.title==="ok"', null, { timeout: 40000 }).catch(() => console.log('시간 넘김'))
const d = await p.evaluate('__dump'); writeFileSync('test-results/3d-clay/now/layout.json', JSON.stringify(d)); console.log(d.mask); console.log(JSON.stringify({ ...d, mask: 0, items: d.items.length, route: d.route.filter((_, i) => i % 8 == 0) })); console.log(JSON.stringify(d.items.filter((i) => !/^tree/.test(i[0]) && Math.abs(i[1]) < 14 && Math.abs(i[2]) < 14)))
await b.close()
