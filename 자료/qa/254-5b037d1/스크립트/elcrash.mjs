import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { freePort, startPreview, waitForServer } from '../../scripts/lib/local.mjs'
import { HOLD_INIT, holdScene } from '../../scripts/shots/moment.mjs'
const [path, size, js] = holdScene('strike')
const child = fileURLToPath(new URL('./elcrash-child.mjs', import.meta.url))
const PORT = await freePort(); const { url, stop } = startPreview(PORT)
try {
  await waitForServer(url + '/')
  for (const W of ['0', '0', '300']) {
    const r = spawnSync(process.execPath, [child, url + path, size, js], { encoding: 'utf8', timeout: 90000, env: { ...process.env, INIT_JS: HOLD_INIT, W } })
    const why = (r.stderr || '').split('\n').map((l) => l.trim()).filter((l) => l && !/^\((node:\d+|Use `node)/.test(l))
    console.log(`W=${W} status ${r.status} | stdout ${(r.stdout||'').trim().replace(/\n/g,' / ')} | first ${why[0]} | ${why.slice(1, 8).join(' / ').slice(0, 600)}`)
  }
} finally { stop() }
