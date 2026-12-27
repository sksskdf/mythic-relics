// 성장의 바탕(#344)을 화면 없이 여러 판 돌려 잰다: 빈손의 표, 떼가 제대로 오나, 자 셋을 믿을 수 있나, 한 걸음의 셈.
//   node scripts/fist-rulers.mjs <맨손|떼|자|한 판|걸음> [일꾼 수, 안 적으면 2] [결과를 한 줄에 한 판씩 적을 파일] [한 묶음의 판 수, 안 적으면 24] [첫 씨앗, 안 적으면 1]
// 자는 씨앗 24개씩(고칠 수 있다) 네 묶음을 돌려 가운데 값이 얼마나 흔들리는지 본다. 걸음은 빠르기를 재는 것이라 늘 하나씩, 셋을 번갈아 돌린다.
// 판을 도는 코드는 tests/fist-run.ts 에 있다. 시간은 걸음 말고는 모두 규칙의 시간이다
import { mkdirSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { pathToFileURL } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'

const RULERS = { 떼: 'crowd', 덩치: 'brute' }
const FISTS = { 빈손: {}, '피해 두 배': { power: 2 }, '닿는 거리 66': { reach: 66 } }

if (!isMainThread) {
  const run = await import(workerData)
  const tables = run.HORDES
  const DO = {
    맨손: ({ seed, size, walk }) => run.bare(seed, walk, size),
    떼: ({ seed, size, walk, table }) => {
      const { comes, ...r } = run.sent(seed, tables[table], walk, size)
      return { ...r, comes: comes.length, late: comes.filter((t) => t === Infinity).length }
    },
    자: ({ seed, ruler, fist, walk, table }) => (table ? run.round(seed, tables[table], FISTS[fist], walk) : run[RULERS[ruler]](seed, FISTS[fist], walk)),
    '한 판': (job) => DO.자(job),
    // 처리기의 쓰임은 이 판을 도는 동안 컴퓨터 전체의 것이다
    걸음: ({ seed, table }) => {
      const load = () => cpus().map((c) => c.times).reduce(([idle, all], t) => [idle + t.idle, all + t.idle + t.user + t.sys + t.nice + t.irq], [0, 0])
      const from = load()
      const steps = run.pace(seed, table ? tables[table] : null)
      const to = load()
      return { steps, most: table ? tables[table].most : 0, busy: 1 - (to[0] - from[0]) / (to[1] - from[1]) }
    },
  }
  parentPort.on('message', (job) => parentPort.postMessage({ ...job, out: DO[job.what](job) }))
} else {
  const { build } = await import('vite')
  const [what, workers = '2', file, size = '24', first = '1'] = process.argv.slice(2)
  const each = Number(size)
  const dir = 'test-results/fist-rulers'
  mkdirSync(dir, { recursive: true })
  await build({ configFile: false, logLevel: 'error', publicDir: false, build: { ssr: 'tests/fist-run.ts', outDir: dir, emptyOutDir: false, rollupOptions: { output: { entryFileNames: 'run.mjs' } } } })
  const url = pathToFileURL(`${dir}/run.mjs`).href

  const seeds = (n) => Array.from({ length: n }, (_, i) => i + Number(first))
  const cross = (...lists) => lists.reduce((a, l) => a.flatMap((x) => l.map((y) => ({ ...x, ...y }))), [{ what }])
  const of = (key, list) => list.map((v) => ({ [key]: v }))
  const SIZE = of('size', ['컴퓨터', '휴대폰'])
  const JOBS = {
    맨손: () => cross(of('walk', ['봇', '화살표', '멈칫']), SIZE, of('seed', seeds(each))),
    떼: () => cross(of('table', ['one', 'two']), of('walk', ['봇', '화살표']), SIZE, of('seed', seeds(each))),
    자: () => cross(of('ruler', ['떼', '덩치']), of('fist', Object.keys(FISTS)), of('walk', ['봇', '화살표']), of('seed', seeds(each * 4))),
    '한 판': () => cross([{ ruler: '한 판', fist: '빈손' }], of('table', ['one', 'two']), of('walk', ['봇', '화살표']), of('seed', seeds(each * 4))),
    걸음: () => cross(of('seed', seeds(9)), of('table', [null, 'one', 'two'])),
  }
  if (!JOBS[what]) throw new Error('맨손 · 떼 · 자 · 한 판 · 걸음 가운데 하나를 적는다')
  const jobs = JOBS[what]()
  const rows = []
  await Promise.all(Array.from({ length: what === '걸음' ? 1 : Number(workers) }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: url })
    const next = () => (jobs.length ? w.postMessage(jobs.shift()) : void w.terminate().then(done))
    w.on('message', (row) => {
      rows.push(row)
      next()
    })
    w.on('error', fail)
    next()
  })))
  rows.sort((a, b) => a.seed - b.seed)
  if (file) writeFileSync(file, rows.map((r) => `${JSON.stringify(r)}\n`).join(''))

  const mid = (v) => {
    const s = [...v].sort((a, b) => a - b)
    return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN
  }
  const sum = (v) => v.reduce((a, b) => a + b, 0)
  const pct = (v) => `${(v * 100).toFixed(1)}%`
  const groups = (...keys) => Map.groupBy(rows, (r) => keys.map((k) => r[k]).filter(Boolean).join(' · '))
  if (what === '맨손') {
    const { hitsTo } = await import(url)
    for (const [name, rules] of [['지금', { sure: true, blows: true }], ['칸을 켜면', undefined]])
      console.log(`${name} 빈손 몇 대 (서쪽 끝 · 가운데 · 동쪽 끝): ${['grunt', 'runner', 'shooter', 'brute', 'elite'].map((k) => `${k} ${[0, 0.5, 1].map((p) => hitsTo(k, p, {}, rules)).join(' · ')}`).join(', ')}`)
    for (const [name, list] of groups('walk', 'size')) {
      const o = list.map((r) => r.out)
      const min = (k) => mid(o.map((r) => (r[k] / r.sec) * 60)).toFixed(1)
      console.log(`${name}: 한 주먹에 ${mid(o.map((r) => r.hits / r.fists)).toFixed(2)}마리(잎은 따로 ${mid(o.map((r) => r.leaves / r.fists)).toFixed(2)}), 만난 것의 ${pct(mid(o.map((r) => r.kills / r.met)))}를 잡음, 1분에 만남 ${min('met')} 잡음 ${min('kills')} 주먹 ${min('fists')}, 1분에 체력 ${pct(mid(o.map((r) => (r.lost / r.sec) * 60)))}를 잃음, 채우지 않았으면 쓰러졌을 판 ${o.filter((r) => r.falls).length}/${o.length}`)
    }
  }
  if (what === '떼')
    for (const [name, list] of groups('table', 'walk', 'size')) {
      const o = list.map((r) => r.out)
      const long = (sec) => o.filter((r) => r.blank > sec).length
      const odd = list.filter((r) => r.out.pops.length || r.out.stages < 5 || r.out.blank > 3)
      console.log(`${name}: 끝까지 ${o.filter((r) => r.stages === 5).length}/${o.length}, 갑자기 나타난 것 ${sum(o.map((r) => r.pops.length))}, 떼로 보낸 것이 곁에 가장 많았던 수 ${Math.max(...o.map((r) => r.near))}, 10초 안에 온 것 ${pct(1 - sum(o.map((r) => r.late)) / sum(o.map((r) => r.comes)))}, 안 보인 시간이 1초를 넘은 판 ${long(1)} · 2초 ${long(2)} · 2.5초 ${long(2.5)} · 3초 ${long(3)}, 가장 길게 ${Math.max(...o.map((r) => r.blank)).toFixed(2)}초, 한 판에 다시 세운 횟수 가운데 ${mid(o.map((r) => r.moves))} 많게 ${Math.max(...o.map((r) => r.moves))}, 가운데 값 ${mid(o.map((r) => r.sec)).toFixed(0)}초 · ${mid(o.map((r) => r.fists))}주먹, 유적이나 신단이 열린 판 ${o.filter((r) => r.trial).length} (그때 곁에 가장 많았던 수 ${Math.max(...o.map((r) => r.trial))}), 채우지 않았으면 쓰러졌을 판 ${o.filter((r) => r.falls).length}, 겹친 쌍이 한 장에 가장 많은 판 ${Math.max(...o.map((r) => r.pairs / r.shots)).toFixed(3)}, 한 점에 많게 ${Math.max(...o.map((r) => r.pile))}, 한 걸음에 튄 것 ${sum(o.map((r) => r.leaps))}`)
      if (odd.length) console.log(`  볼 판: ${odd.map((r) => `씨앗 ${r.seed} (단계 ${r.out.stages}, 안 보임 ${r.out.blank.toFixed(1)}초${r.out.pops.length ? `, ${r.out.pops[0]}` : ''})`).join(' / ')}`)
    }
  if (what === '자' || what === '한 판')
    for (const [name, list] of groups('ruler', 'table', 'fist', 'walk')) {
      const whole = (r) => (r.table ? { fists: sum(r.out.map((c) => c.fists)), sec: sum(r.out.map((c) => c.sec)), lost: sum(r.out.map((c) => c.lost)) } : r.out)
      const done = list.filter((r) => r.out)
      // 네 묶음의 값이 서로 얼마나 벌어지나. 기준은 가운데 값에 걸고, 평균은 나란히 적는다
      const four = (k, of) => {
        const v = [0, 1, 2, 3].map((q) => of(done.filter((r) => Math.floor((r.seed - Number(first)) / each) === q).map((r) => whole(r)[k])))
        return `${v.map((n) => n.toFixed(k === 'fists' ? 1 : 2)).join(' ')}, 벌어짐 ${pct((Math.max(...v) - Math.min(...v)) / Math.min(...v))}`
      }
      const mean = (v) => sum(v) / v.length
      const part = (k) => `${mid(done.map((r) => whole(r)[k])).toFixed(k === 'fists' ? 1 : 2)} (네 묶음 ${four(k, mid)} / 평균은 ${four(k, mean)})`
      console.log(`${name}: 주먹 ${part('fists')} · 초 ${part('sec')} · 잃은 체력 ${part('lost')}${done.length < list.length ? ` · 못 끝낸 판 ${list.length - done.length}` : ''}`)
      if (list[0].table) console.log(`  단계마다 주먹 ${[0, 1, 2, 3, 4].map((s) => mid(done.map((r) => r.out[s].fists))).join(' · ')}`)
    }
  if (what === '걸음')
    for (const [name, all] of groups('table')) {
      const list = all.filter((r) => r.seed > Number(first))
      const steps = list.flatMap((r) => r.out.steps)
      const { most } = list[0].out
      // 떼는 한도의 아홉 할이 넘게 함께 있을 때, 지금 데모는 산 적이 가장 많은 열에 하나의 걸음
      const full = most ? steps.filter((v) => v[2] >= most * 0.9) : steps.sort((a, b) => b[0] - a[0]).slice(0, Math.ceil(steps.length / 10))
      const at = (k, p) => full.map((v) => v[k]).sort((a, b) => a - b)[Math.floor((full.length - 1) * p)]
      const busy = list.map((r) => r.out.busy)
      console.log(`${name || '지금 데모'}: 산 적 ${at(0, 0)}에서 ${at(0, 1)}마리(잎까지, 가운데 ${at(0, 0.5)})${most ? `, 떼로 보낸 것 ${at(2, 0)}에서 ${at(2, 1)}` : ''}일 때 한 걸음에 가운데 ${at(1, 0.5).toFixed(2)}ms, 느린 1% ${at(1, 0.99).toFixed(2)}ms (${full.length}걸음, 그동안 처리기 ${pct(Math.min(...busy))}에서 ${pct(Math.max(...busy))})`)
    }
}
