// 흑백 4분의 1 크기, 휴대폰 390 폭으로 줄여 본다
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import { findBrowser } from '../../../scripts/lib/local.mjs'
const b = await chromium.launch({ executablePath: findBrowser() }), [, , ...a] = process.argv
for (const s of a) { const [i, o, w, f] = s.split('|'), p = await b.newPage({ viewport: { width: +w, height: 900 } }); await p.setContent(`<body style="margin:0"><img style="width:${w}px;display:block;filter:${f || 'none'}" src="data:image/png;base64,${readFileSync(i).toString('base64')}">`); await p.locator('img').screenshot({ path: o }) }
await b.close()
