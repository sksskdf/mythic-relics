// 일을 작업 스레드 몇 개에 나눠 돌린다 (이 컴퓨터 코어의 절반까지)
import { availableParallelism } from 'node:os'
import { Worker } from 'node:worker_threads'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
export function pool(jobs, size = Math.max(1, Math.min(8, availableParallelism() >> 1))) {
  return new Promise((ok, no) => {
    const out = Array(jobs.length)
    let next = 0, done = 0
    if (!jobs.length) return ok(out)
    const ws = Array.from({ length: Math.min(size, jobs.length) }, () => new Worker(join(here, 'out/worker.mjs')))
    const give = (w) => { if (next < jobs.length) { const i = next++; w.postMessage({ i, ...jobs[i] }) } }
    for (const w of ws) {
      w.on('error', no)
      w.on('message', ({ i, out: o, err }) => {
        if (err) { ws.forEach((x) => x.terminate()); return no(new Error(JSON.stringify(jobs[i]) + '\n' + err)) }
        out[i] = o
        if (++done === jobs.length) { ws.forEach((x) => x.terminate()); ok(out) } else give(w)
      })
      give(w)
    }
  })
}
