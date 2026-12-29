// 성장(#304)의 한 판이 끝까지 가는지, 숲의 끝의 현자가 알맞은지 화면 없이 여러 판 돌려 잰다 (#391). 판을 도는 코드와 셈, 넘을 값은 tests/grow-whole.ts 에 있다
//   node scripts/grow-fight.mjs 점검 [일꾼 수, 안 적으면 2] [파일]    재기 앞에 부른다. 봇과 화살표가 끝까지 도는 여덟 판에 넷을 묻고, 예 · 아니오만 찍고 적는다
//   node scripts/grow-fight.mjs 자8 [일꾼 수] [파일]      봇 · 화살표, 두 크기, 씨앗 24개. 현자가 깨어나면 멈춘다
//   node scripts/grow-fight.mjs 현자 [일꾼 수] [파일]     봇 · 화살표 · 서기. 이기거나 여섯 번 질 때까지 돌고, 서기는 첫 싸움만 한다
//     둘 다 값은 파일에만 적고, 화면에는 끝난 판 · 못 끝낸 판 · 걸린 시간만 찍는다
//   node scripts/grow-fight.mjs 어림 [일꾼 수] [파일] --책 묠묠묠메아니    그 책을 든 채 터 앞에서 시작하는 첫 싸움. 1분에 주는 피해와 받는 피해를 찍는다
//     --첫씨앗 1001  고친 뒤 다시 잴 때. 안 적으면 1    --씨앗 2  앞의 씨앗 몇 개만
//   node scripts/grow-fight.mjs 판정 <파일…>              자8과 현자의 줄을 읽어 표의 값과 넘었나를 찍는다. 칸마다 24판이 다 차야 한다
// 파일을 안 적으면 test-results/grow-fight/<명령>.jsonl 이다. 같은 파일로 다시 부르면 남은 판만 돈다. 그사이 코드가 달라졌으면 돌지 않는다: 한 파일에는 같은 코드로 돈 판만 둔다. 시간은 진짜 시간이라고 적은 것 말고는 모두 규칙의 시간이다
// 화면의 한 판은 규칙의 시간보다 5.9초쯤 더 길다: 꽂은 뒤의 첫 주먹 다섯 번이 느리다(여섯째를 꽂은 뒤에는 느리지 않다). 신이 된 판은 책이 찬 뒤에 FIST_GUESS.calm 초(src/data/fist.ts)가 더 든다
// 현자의 배수만 바뀌었는지는 test-results/grow-fight/grow-whole-<지문>.mjs 둘을 견줘 본다
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'

const DIR = 'test-results/grow-fight'
/** 판을 도는 코드를 묶는다. 이름에 내용의 지문을 넣는다: 도는 사이에 코드를 고쳐도 돌던 판은 끝까지 제 것을 읽는다 */
async function pack() {
  const { build } = await import('vite')
  mkdirSync(DIR, { recursive: true })
  const raw = `grow-whole-${process.pid}.mjs`
  await build({ configFile: false, logLevel: 'error', publicDir: false, build: { ssr: 'tests/grow-whole.ts', outDir: DIR, emptyOutDir: false, rollupOptions: { output: { entryFileNames: raw } } } })
  const code = createHash('sha1').update(readFileSync(`${DIR}/${raw}`)).digest('hex').slice(0, 8)
  const to = `${DIR}/grow-whole-${code}.mjs`
  if (existsSync(to)) rmSync(`${DIR}/${raw}`)
  else renameSync(`${DIR}/${raw}`, to)
  return { code, url: pathToFileURL(to).href }
}
/** 깨진 줄은 어느 파일의 몇째 줄인지만 댄다: 줄의 글을 옮기면 재는 중에 값이 보인다 */
const read = (file) => readFileSync(file, 'utf8').split('\n').flatMap((line, i) => {
  if (!line) return []
  try {
    return [JSON.parse(line)]
  } catch {
    throw new Error(`${file}:${i + 1} 깨진 줄이다`)
  }
})
const SIGNS = { 묠: 'mjolnir', 메: 'megingjord', 아: 'aegis', 니: 'nike', 신: 'hermes' }
const GODS = { thor: '토르', athena: '아테나', hermes: '헤르메스', null: '신이 안 됨' }
const STAGES = { fight: '떼', hidden: '숨은 동안', pick: '고르는 동안', titan: '큰 몬스터', last: '마지막 조각', flood: '끝의 떼', sage: '숲의 끝' }
/** 점검이 묻는 것 (tests/grow-whole.ts 의 check) */
const ASKS = { ended: '멈추는 때까지 갔나', six: '조각 여섯과 큰 몬스터 하나인가', same: '두 번 돌아 같은가', hp: '체력의 셈이 맞나' }

if (!isMainThread) {
  const { check, whole } = await import(workerData)
  parentPort.on('message', ({ what, ...where }) => {
    const from = performance.now()
    const row = what === '점검' ? { ...where, ...check(where) } : whole(where)
    parentPort.postMessage({ what, ...row, real: +((performance.now() - from) / 1000).toFixed(1) })
  })
} else {
  const { values: opt, positionals: [what, ...rest] } = parseArgs({ allowPositionals: true, options: Object.fromEntries(['첫씨앗', '씨앗', '책'].map((k) => [k, { type: 'string' }])) })
  const { code, url } = await pack()
  const run = await import(url)
  /** 일꾼이 0이면 아무것도 안 돌고 잘 끝난 것처럼 보인다 */
  const number = (name, text, basic) => {
    const n = Number(text ?? basic)
    if (!Number.isInteger(n) || n < 1) throw new Error(`${name}: 1 이상의 정수를 적는다. 파일은 일꾼 수 다음 자리다: ${text}`)
    return n
  }
  const who = { 점검: ['봇', '화살표'], 자8: ['봇', '화살표'], 현자: ['봇', '화살표', '서기'], 어림: ['봇', '화살표'] }[what]
  if (what === '판정') judge()
  else if (who) await play()
  else throw new Error('점검 · 자8 · 현자 · 어림 · 판정 가운데 하나를 적는다')

  async function play() {
    if (!!opt.책 !== (what === '어림')) throw new Error('--책 은 어림에 꼭 적고, 다른 명령에는 적지 않는다')
    const book = opt.책 && [...opt.책].map((s) => SIGNS[s] ?? (() => { throw new Error(`--책 의 「${s}」는 모르는 유물이다: ${Object.keys(SIGNS).join(' · ')} 로 적는다`) })())
    if (book && book.length !== 6) throw new Error('--책 에는 꽂은 차례로 여섯을 적는다')
    if (what === '점검' && (opt.첫씨앗 || opt.씨앗)) throw new Error('점검의 씨앗은 2001과 2002다')
    const workers = number('일꾼 수', rest[0], 2)
    const file = rest[1] ?? `${DIR}/${what}.jsonl`
    const first = what === '점검' ? 2001 : number('--첫씨앗', opt.첫씨앗, 1)
    const seeds = Array.from({ length: what === '점검' ? 2 : number('--씨앗', opt.씨앗, run.RUNS) }, (_, k) => first + k)
    const stop = (w) => (what === '자8' ? '현자' : what === '어림' || w === '서기' ? '첫 싸움' : '끝')
    const jobs = seeds.flatMap((seed) => Object.keys(run.SIZES).flatMap((size) => who.map((w) => ({ what, seed, who: w, size, stop: stop(w), ...(book ? { book } : {}) }))))

    const keyOf = (r) => [r.what, r.who, r.size, r.seed, r.book ?? ''].join(' ')
    const nameOf = (r) => `${r.who} · ${r.size} · 씨앗 ${r.seed}`
    const old = existsSync(file) ? read(file) : []
    if (old.some((r) => r.code !== code)) throw new Error(`${file} 에 다른 코드로 돈 판이 있다: 다른 이름을 적거나 그 파일을 치운다`)
    const ran = new Set(old.map(keyOf))
    const left = jobs.filter((j) => !ran.has(keyOf(j)))
    /** 이번에 부른 판의 줄: 파일에는 다른 씨앗이나 다른 책의 것도 있을 수 있다 */
    const mine = new Set(jobs.map(keyOf))
    const rows = old.filter((r) => mine.has(keyOf(r)))

    const from = Date.now()
    const say = () => console.log(`${what} ${rows.length}/${jobs.length}판${what === '점검' ? '' : ` · 못 끝낸 판 ${rows.filter((r) => !r.done).length}`} · 진짜 시간 ${Math.round((Date.now() - from) / 1000)}초`)
    const yes = (r) => console.log(`${nameOf(r)}: ${Object.entries(ASKS).map(([k, ask]) => `${ask} ${r[k] ? '예' : '아니오'}`).join(' · ')}`)
    if (rows.length) say()
    if (what === '점검') rows.forEach(yes)
    mkdirSync(dirname(file), { recursive: true })
    await Promise.all(Array.from({ length: Math.min(workers, left.length) }, () => new Promise((done, fail) => {
      const w = new Worker(new URL(import.meta.url), { workerData: url })
      const next = () => (left.length ? w.postMessage(left.shift()) : void w.terminate().then(done))
      w.on('message', (row) => {
        appendFileSync(file, `${JSON.stringify({ ...row, code })}\n`)
        rows.push(row)
        if (what === '점검') yes(row)
        else if (!row.done) console.log(`못 끝냈다: ${nameOf(row)}`)
        if (Math.floor((rows.length * 20) / jobs.length) > Math.floor(((rows.length - 1) * 20) / jobs.length)) say()
        next()
      })
      w.on('error', fail)
      next()
    })))

    if (what === '점검') {
      const no = rows.filter((r) => Object.keys(ASKS).some((k) => !r[k])).length
      console.log(no ? `「아니오」가 든 판 ${no}: 재지 말고 까닭부터 찾는다` : `네 물음이 ${rows.length}판에서 모두 예다`)
      if (no) process.exitCode = 1
    }
    if (what === '어림') guess(rows)
  }

  // ===== 값을 찍는 것 =====
  function sec(s) {
    return Number.isFinite(s) ? `${s.toFixed(2)}초` : s === Infinity ? '끝없음' : '없음'
  }
  function guess(rows) {
    console.log(`\n${opt.책}: 터 앞에서 시작한 첫 싸움. 현자의 배수는 체력 ${run.LORD_GROW.life} · 피해 ${run.LORD_GROW.hurt}`)
    const sum = (list, of) => list.reduce((s, f) => s + of(f), 0)
    for (const [name, list] of Map.groupBy(rows, (r) => `${r.who} · ${r.size}`)) {
      const fights = list.flatMap((r) => r.fights)
      const minutes = sum(fights, (f) => f.steps) / run.SECOND / 60
      const per = (of) => sum(fights, of) / minutes
      console.log(`  ${name}: 1분에 현자에게 주는 피해 ${per((f) => (1 - f.left) * f.max).toFixed(0)} (현자의 가득 찬 체력의 ${per((f) => 1 - f.left).toFixed(3)}배), 1분에 받는 피해는 내 가득 찬 체력의 ${per((f) => f.lost).toFixed(3)}배 (${fights.length}판, 이긴 판 ${fights.filter((f) => f.won).length})`)
    }
  }
  /** 나눌 것이 0이거나 셀 판이 없으면 NaN 이나 Infinity 다 */
  function part(v) {
    return Number.isFinite(v) ? v.toFixed(2) : '없음'
  }
  /** 문턱 없이 적는 줄들. 칸 하나(걸음과 크기)의 판을 받는다 */
  function notesOf(table, list) {
    const both = (of) => `${sec(run.middle(list.map(of)) / run.SECOND)} / ${sec(Math.max(...list.map((r) => of(r) ?? Infinity)) / run.SECOND)}`
    const mean = (of) => (list.reduce((s, r) => s + of(r), 0) / list.length).toFixed(2)
    const tell = (of) => [...Map.groupBy(list.flatMap(of), (v) => v)].map(([v, l]) => `${v} ${l.length}`).sort().join(' · ') || '없음'
    const undone = `20분이 지나 못 끝낸 판: ${list.filter((r) => !r.done).map((r) => `씨앗 ${r.seed} (${STAGES[r.stage]})`).join(' · ') || '없음'}`
    const early = `터가 열린 뒤 현자를 처음 깨우기 앞에 쓰러진 판 ${list.filter((r) => r.early).length}`
    if (table === '현자') {
      const lost = list.map((r) => r.fights[0]).filter((f) => f && !f.won)
      return [
        `진 첫 싸움에서 현자의 남은 체력 가운데 값 ${lost.length ? run.middle(lost.map((f) => f.left)).toFixed(2) : '없음'}`,
        `몇 번째에 이겼나: ${tell((r) => (r.fights.at(-1)?.won ? [`${r.fights.length}번째`] : ['못 이김']))}`,
        early,
        undone,
      ]
    }
    const met = list.flatMap((r) => (r.met ? [r.met] : []))
    return [
      `가운데 값 / 가장 늦은 판: 첫 조각 ${both((r) => r.first)} · 책이 차기까지 ${both((r) => r.full)} · 큰 몬스터가 처음 맞고 쓰러질 때까지 ${both((r) => r.big)} · 보인 때부터 ${both((r) => r.seen)}`,
      undone,
      `안 집혀 가라앉은 셋: 한 판에 ${mean((r) => r.sunk)}번 · 큰 몬스터를 놓친 판 ${list.filter((r) => r.gone).length}`,
      `대목마다 잃은 체력(한 판의 평균, 가득 찬 체력의 몇 배): ${Object.entries(STAGES).map(([k, name]) => `${name} ${mean((r) => r.lost[k] ?? 0)}`).join(' · ')} · 니케가 채운 체력 ${mean((r) => r.healed)}`,
      `쓰러진 데: ${tell((r) => r.fell.map((f) => `${STAGES[f.stage]} (${f.x}, ${f.y})`))}`,
      `된 신: ${tell((r) => [r.full === null ? '책이 안 참' : GODS[r.god]])}`,
      // 여기서 쓰러진 판은 가득 찬 체력으로 현자를 깨운다: 바로 아래의 체력에 그런 판이 몇이나 섞였는지를 알린다
      early,
      `현자가 깨어날 때: ${met.length ? `체력 가운데 값 ${run.middle(met.map((m) => m.hp)).toFixed(2)} · 가장 낮은 판 ${Math.min(...met.map((m) => m.hp)).toFixed(2)} · 곁의 적 가운데 값 ${run.middle(met.map((m) => m.near))}` : '없음'}`,
    ]
  }
  function judge() {
    if (!rest.length) throw new Error('판정할 줄 파일을 적는다')
    const rows = rest.flatMap(read)
    const tables = Object.keys(run.BARS).filter((table) => rows.some((r) => r.what === table))
    if (!tables.length) throw new Error(`${Object.keys(run.BARS).join('이나 ')}의 줄이 없다`)
    for (const table of tables) {
      const mine = rows.filter((r) => r.what === table)
      // 표 하나는 같은 코드로 돈 판이라야 한다. 두 표는 달라도 된다: 현자의 배수만 고치면 자 8은 그대로다
      const codes = [...new Set(mine.map((r) => r.code))]
      if (codes.length > 1) throw new Error(`${table}: 돈 코드가 하나가 아니라 판정하지 않는다: ${codes.join(' · ')}`)
      const marks = run.judge(table, mine)
      console.log(`\n${table}: ${marks.every((m) => m.ok) ? '넘었다' : '못 넘었다'} (${mine.length}판, 씨앗 ${Math.min(...mine.map((r) => r.seed))}부터, 돈 코드 ${codes[0]})`)
      for (const [name, list] of Map.groupBy(marks, (m) => `${m.what} · ${m.who}, ${m.bar}`)) console.log(`  ${name}: ${list.map((m) => `${m.size} ${m.unit === '초' ? `${sec(m.value)} (가장 늦은 판 ${sec(m.late)})` : `${m.value}판`} ${m.ok ? '넘음' : '못 넘음'}`).join(' / ')}`)
      console.log('  적기만 하는 것')
      for (const [name, list] of Map.groupBy(mine, (r) => `${r.who} · ${r.size}`)) console.log([`    ${name}`, ...notesOf(table, list)].join('\n      '))
      if (table === '자8') {
        const { runs, share, over } = run.nursing(mine)
        const each = [...Map.groupBy(mine, (r) => r.size)].map(([size, list]) => [size, run.nursing(list)]).map(([size, n]) => `${size} ${n.runs}판 ${part(n.share)}`)
        console.log(`  니케가 너무 채우나: 니케가 둘이 된 화살표의 판 ${runs}, 채운 체력 ÷ 잃은 체력 ${part(share)} (${each.join(' · ')}). ${over === null ? `${run.NURSE.runs}판이 안 되어 적기만 한다` : over ? `${run.NURSE.most}를 넘는다: 1초에 한 번으로 줄인다` : `${run.NURSE.most}를 넘지 않는다`}`)
      }
    }
  }
}
