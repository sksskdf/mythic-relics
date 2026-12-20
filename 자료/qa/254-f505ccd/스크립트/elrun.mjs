// Electron 길을 review-set 의 shootElectron 과 같은 인자로 부르고 stderr 전부를 남긴다. 사용: node elrun.mjs <strike|relic> <outdir> <runs>
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { freePort, startPreview, waitForServer } from '../../scripts/lib/local.mjs'
import { HOLD_INIT, holdScene } from '../../scripts/shots/moment.mjs'
const [name, out, runsArg] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const [path, size, js, wait] = holdScene(name)
const shotMain = fileURLToPath(new URL('../../scripts/shots/shot.mjs', import.meta.url))
const PORT = await freePort()
const { url, stop } = startPreview(PORT)
try {
  await waitForServer(url + '/')
  for (let i = 0; i < Number(runsArg || 1); i++) {
    const file = `${out}/${name}-${i + 1}.png`
    const t0 = Date.now()
    const r = spawnSync(process.execPath, [shotMain, url + path, size, file, js, String(wait)], { encoding: 'utf8', timeout: 120000, env: { ...process.env, INIT_JS: HOLD_INIT, UNTIL_JS: '', HOLD: name } })
    writeFileSync(`${out}/${name}-${i + 1}.txt`, `status ${r.status} err ${r.error}\n--stdout\n${r.stdout}\n--stderr\n${r.stderr}`)
    const holdLine = (r.stdout || '').split('\n').find((l) => l.startsWith('hold '))
    let s = ''
    if (holdLine) { const h = JSON.parse(holdLine.slice(5)), a = h.at; s = `ev ${a.event?.type}@${a.event?.frame} since ${a.since} reveal ${a.reveal} gameDt ${a.gameDt} cb ${JSON.stringify(a.coverBefore)} notice ${JSON.stringify(a.notice)} nShot ${JSON.stringify(h.noticeShot)} mode ${JSON.stringify(h.look.far300?.mode)} share ${h.look.far300?.share} u40 ${h.look.under40} canvasSame ${h.still.canvasSame}` }
    console.log(`${name} ${i + 1}: status ${r.status} ${Date.now() - t0}ms | ${s} | stderr ${(r.stderr || '').trim().split('\n').slice(0, 12).join(' / ').slice(0, 1500)}`)
  }
} finally { stop() }
