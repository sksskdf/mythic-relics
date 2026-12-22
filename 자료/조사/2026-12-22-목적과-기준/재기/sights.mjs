// 실제 게임을 띄워 지역마다 큰 볼거리가 놓인 자리를 읽는다 (npm run build 뒤에)
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { findBrowser } from '../../scripts/lib/local.mjs'
const root = new URL('../../dist/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' }
const srv = createServer(async (q, s) => { try { const p = decodeURIComponent(q.url.split('?')[0]); const b = await readFile(join(root, p === '/' ? 'index.html' : p)); s.writeHead(200, { 'content-type': mime[extname(p)] ?? 'text/html' }); s.end(b) } catch { s.writeHead(404); s.end() } }).listen(0, '127.0.0.1')
await new Promise((r) => srv.once('listening', r))
const exe = findBrowser()
const b = await chromium.launch({ executablePath: typeof exe === 'string' ? exe : exe?.path ?? exe?.exe })
const out = {}
await Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(async (r) => {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
  await p.goto(`http://127.0.0.1:${srv.address().port}/?fresh&world&at=${r}`)
  await p.waitForTimeout(4000)
  out[r] = await p.evaluate((r) => { for (const k of Object.keys(window)) { const v = window[k]; if (v && typeof v === 'object' && v.sights instanceof Map) return { at: v.sights.get(r) ?? null, region: v.run?.region ?? null, spawn: v.run?.spawnRadius ?? null } } return null }, r)
}))
await b.close(); srv.close()
console.log(JSON.stringify(out))
writeFileSync(new URL('./out/sights.json', import.meta.url), JSON.stringify(out))
