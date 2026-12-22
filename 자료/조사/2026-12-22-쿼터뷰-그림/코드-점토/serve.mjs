// 5201 을 듣고 있는 내 서버만 다시 띄운다 (work/pid 에 적어 둔 것)
import { spawn } from 'node:child_process'
import { existsSync, openSync, readFileSync, writeFileSync } from 'node:fs'
const D = 'test-results/3d-clay/work/'
if (existsSync(D + 'pid')) try { process.kill(Number(readFileSync(D + 'pid', 'utf8'))) } catch {}
await new Promise((r) => setTimeout(r, 400))
const f = openSync(D + 'vite.log', 'w'), c = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--config', 'test-results/3d-clay/app/vite.look.mjs'], { detached: true, stdio: ['ignore', f, f], windowsHide: true }); writeFileSync(D + 'pid', String(c.pid)); c.unref()
for (let i = 0; i < 40; i++) { try { await fetch('http://localhost:5201/'); break } catch { await new Promise((r) => setTimeout(r, 200)) } }
