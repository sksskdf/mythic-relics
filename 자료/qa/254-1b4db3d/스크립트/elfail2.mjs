// Electron 길에서 사건을 못 잡았을 때의 FAIL 글: shot.mjs 를 review-set 의 shootElectron 과 같은 인자 · 환경으로 부르되, 꾸밈 JS 만 「강타를 영영 막음」으로 바꾼다.
// 저장소 파일은 고치지 않는다. 그 뒤 review-set 의 거르개(Node 경고 줄 건너뜀)를 그대로 적용해 첫 줄을 찍는다.
import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { freePort, startPreview, waitForServer } from '../../scripts/lib/local.mjs'
import { HOLD_INIT, MOMENTS, holdJs } from '../../scripts/shots/moment.mjs'

const out = 'test-results/verify-254b/elfail2'
mkdirSync(out, { recursive: true })
const M = MOMENTS.strike
const js = holdJs('strike', M.frame) + " {const H=__hold,inner=H.tick; H.tick=(r)=>{for(const f of r.foes){const d=Math.hypot(f.x-r.hero.x,f.y-r.hero.y); if(d<100){f.x=r.hero.x+(f.x-r.hero.x)/(d||1)*300;f.y=r.hero.y+(f.y-r.hero.y)/(d||1)*300}} inner(r)}}"
const shotMain = fileURLToPath(new URL('../../scripts/shots/shot.mjs', import.meta.url))
const PORT = await freePort()
const { url, stop } = startPreview(PORT)
try {
  await waitForServer(url + '/')
  const t0 = Date.now()
  const r = spawnSync(process.execPath, [shotMain, url + M.path, M.size, `${out}/07.png`, js, String(M.wait)], { encoding: 'utf8', timeout: 120000, env: { ...process.env, INIT_JS: HOLD_INIT, UNTIL_JS: '', HOLD: 'strike' } })
  const why = (r.stderr || r.stdout || '').split('\n').map((l) => l.trim()).filter((l) => l && !/^\((node:\d+|Use `node)/.test(l))
  console.log('status', r.status, 'ms', Date.now() - t0)
  console.log('stderr:', JSON.stringify(r.stderr))
  console.log('stdout:', JSON.stringify(r.stdout))
  console.log('review-set would print: FAIL 07-thor-fight.png:', why[0])
} finally {
  stop()
}
