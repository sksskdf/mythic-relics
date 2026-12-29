import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

import { RISE_RULE } from '../src/data/fist'
import { CELLS, gather, lineOf, pathsFrom, PICKERS, PLANS, PUNCHES, punchKey, rowsOf, sumsFrom } from './fist-picks'
import { stageRun } from './fist-run'

/** 유물의 값을 재는 명령 (scripts/fist-rulers.mjs, #369): 판정이 받는 꼴로 적나, 재는 동안 값을 안 보이나, 멈출 때 멈추나. 정말로 불러서 본다 */

// 바쁜 컴퓨터에서는 판정 한 번이 1분 가까이 걸린다
describe('재는 명령', { timeout: 240_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'fist-rulers-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))
  const call = (...args) => {
    // 안 끝나는 명령은 끊는다: 끝난 값이 없어 시험이 떨어진다
    const { status, stdout, stderr } = spawnSync(process.execPath, ['scripts/fist-rulers.mjs', ...args], { encoding: 'utf8', timeout: 200_000, env: { ...process.env, NODE_ENV: 'production' } })
    return { status, lines: stdout.trim().split('\n'), stderr }
  }
  /** 빈손을 나란히 적지 않는다. 안 적으면 이 폴더에서 잰 진짜 파일을 읽는다 */
  const NO_BARE = ['--빈손', join(dir, '빈손-없이.jsonl')]
  writeFileSync(NO_BARE[1], '')
  const read = (file) => rowsOf(readFileSync(file, 'utf8'), file)
  const put = (file, list) => writeFileSync(file, list.map(lineOf).join(''))
  /** 다 돈 것처럼 꾸민 줄 */
  const full = (cells, more, first = 1) => cells.flatMap(({ runs, ...where }) => Array.from({ length: runs }, (_, k) => ({ ...where, seed: first + k, done: true, lost: 0, slow: 0, healable: 0, ...more(where, k) })))
  const signs = (book) => book.map((id) => ({ mjolnir: '묠', megingjord: '메', aegis: '아', nike: '니', hermes: '신' })[id]).join('')
  /** 재는 동안 나와도 되는 줄: 몇 판이 끝났나, 어느 판을 못 끝냈나, 왜 멈추나 */
  const QUIET = /^((자[2-7]|빈손|맞추기|확인) \d+\/\d+판 · 못 끝낸 판 \d+( \(뺀 판 \d+\))? · \d+[초분]|못 끝냈다: (한 판|떼|이어 도는 판)( · 단계 \d)? · (봇|화살표)( · [가-힣 ]+)* · 씨앗 \d+|멈춘다: \D*(씨앗 \d+에서 \d+|100에 하나)\D*)$/
  const loud = ({ lines, stderr }) => [...lines.filter((l) => !QUIET.test(l)), stderr].filter((l) => l)
  /** 지금 코드의 표. 한 판만 돈 파일에서 얻는다 */
  let known
  const codeNow = () => {
    if (known) return known
    const file = join(dir, '한 판.jsonl')
    const { status, stderr } = call('빈손', '1', file, '--단계', '1', '--씨앗', '1')
    expect(status, stderr).toBe(0)
    return (known = read(file)[0].code)
  }

  it('돌 판이 없거나 인자를 잘못 적으면 까닭을 대고 멈춘다: 아무것도 안 돌고 「모두 0이다」가 나오지 않게', () => {
    const file = join(dir, '없다.jsonl')
    const workers = '일꾼 수는 1 이상의 정수로 적는다'
    const none = '그런 책이나 단계의 판은 이 명령에 없다'
    // 여섯 칸 책은 자 4에 없고, 묠 · 아 · 신은 이어 터지는 것이 셋이라 어느 자에도 없다
    for (const [args, why] of [
      [['훑기', file], workers],
      [['훑기', '0', file], workers],
      [['아는답', '0'], workers],
      [['자2', file], workers],
      [['훑기', '1', file, '--책', '묠아신'], none],
      [['아는답', '1', '--책', '묠아신'], none],
      [['자4', '1', file, '--단계', '6'], none],
      [['자4', '1', file, '--책', '묠매'], '「매」는 모르는 유물이다'],
      [['자4', '1', file, '--책', '묠', '--한도', '짧게'], '--한도 에는 0보다 큰 수를 적는다'],
      [['자4', '1', file, '--책', '묠', '--씨앗', '1.5'], '--씨앗 에는 1 이상의 정수를 적는다'],
      [['판정'], '판정할 줄 파일을 적는다'],
    ]) {
      const { status, lines, stderr } = call(...args)
      expect([status, lines.join(''), stderr.includes(why)], args.join(' ')).toEqual([1, '', true])
    }
    expect(existsSync(file)).toBe(false)
  })
  const PACKS = 'test-results/fist-rulers'
  const hash = (...files) => createHash('sha1').update(Buffer.concat(files.map((f) => readFileSync(f)))).digest('hex').slice(0, 8)
  it('줄에 적는 코드의 표는 묶음의 내용에서 나오고, 묶음의 이름에도 든다: 도는 사이에 코드를 고쳐도 돌던 판은 제 묶음을 읽는다', () => {
    const code = codeNow()
    expect(hash(`${PACKS}/fist-run-${code}.mjs`)).toBe(code)
    // 앞서 만든 묶음이 남아 있으면 위의 줄로는 모른다: 표가 없는 이름으로는 하나도 안 만든다
    expect(readdirSync(PACKS)).not.toContain('fist-run.mjs')
  })

  it('적은 줄이 판정의 칸에 그대로 앉고, 화면에는 끝난 판 · 못 끝낸 판 · 걸린 시간만 나온다. 다시 부르면 남은 판만 돈다', () => {
    const file = join(dir, '자7.jsonl')
    const one = call('자7', '1', file, '--씨앗', '1')
    expect(one.status, one.stderr).toBe(0)
    for (const line of one.lines) expect(line).toMatch(/^자7 \d+\/2판 · 못 끝낸 판 0 · \d+초$/)
    const first = readFileSync(file, 'utf8')
    const two = call('자7', '2', file, '--씨앗', '2')
    expect([two.status, two.lines[0]], two.stderr).toEqual([0, expect.stringMatching(/^자7 2\/4판/)])
    expect(readFileSync(file, 'utf8').startsWith(first)).toBe(true)
    const rows = read(file)
    expect(rows.map((r) => `${r.walk} ${r.seed}`).sort()).toEqual(['봇 1', '봇 2', '화살표 1', '화살표 2'])
    // 모자라다고만 하고, 정하지 않은 줄이나 수가 빠진 줄은 없다
    const { why, got } = gather(rows, CELLS[7], 1)
    expect(why).toEqual([expect.stringContaining('판이 모자라다: 2/2칸')])
    expect(got.map((g) => [...g.done.slice(0, 3)])).toEqual([[1, 1, 0], [1, 1, 0]])
    const { fists, sec, lost, slow, healable } = stageRun(2, 4, { book: [] })
    expect(rows.find((r) => r.walk === '봇' && r.seed === 2)).toMatchObject({ ruler: '한 판', stage: 4, how: '이어', book: [], done: true, fists, sec, lost, slow, healable })
    // 한도를 달리하면 다른 판이라 같은 파일에 섞지 않는다
    const cut = call('자7', '1', file, '--씨앗', '3', '--한도', '1')
    expect([cut.status, cut.stderr.includes('다른 코드나 다른 한도')]).toEqual([1, true])
    expect(read(file).length).toBe(4)
  })
  it('책이 든 판을 돌아도 화면에는 끝난 판 · 못 끝낸 판 · 걸린 시간만 나온다. 값은 줄 파일에만 든다', () => {
    for (const what of ['자2', '자3', '자4', '맞추기']) {
      const file = join(dir, `${what}-책.jsonl`)
      const said = call(what, '2', file, '--책', signs(PLANS[what][0].book), '--씨앗', '1')
      expect([said.status, loud(said)], what).toEqual([0, []])
      const rows = read(file)
      expect(rows.length > 0 && rows.every((r) => r.book.length && r.done && r.fists > 0 && r.sec > 0), what).toBe(true)
    }
  })
  it('못 끝낸 판은 어느 판인지 바로 찍고, 판정이 안 나올 수가 되면 멈춘다', () => {
    const cut = call('자7', '1', join(dir, '짧게.jsonl'), '--씨앗', '9', '--한도', '1')
    expect(cut.status).toBe(1)
    const lame = cut.lines.filter((l) => l.startsWith('못 끝냈다'))
    // 192판 가운데 둘이면 100에 하나를 넘는다. 화살표의 판은 적기만 하는 것이라 세지 않는다
    expect(lame).toEqual(['못 끝냈다: 한 판 · 단계 4 · 봇 · 빈손 · 씨앗 1', '못 끝냈다: 한 판 · 단계 4 · 화살표 · 빈손 · 씨앗 1', '못 끝냈다: 한 판 · 단계 4 · 봇 · 빈손 · 씨앗 2'])
    expect([loud(cut), cut.lines.at(-1)]).toEqual([[], expect.stringMatching(/^멈춘다: 못 끝낸 판이 100에 하나를 넘는/)])
  })
  it('자 4는 첫 토막에서 하나라도 못 끝내면 멈춘다. 그 뒤의 것은 100에 하나까지 봐준다', () => {
    const cut = call('자4', '1', join(dir, '자4-짧게.jsonl'), '--책', '묠', '--씨앗', '2', '--한도', '1')
    expect([cut.status, cut.lines.filter((l) => l.startsWith('못 끝냈다'))]).toEqual([1, [1, 2].map((seed) => `못 끝냈다: 한 판 · 단계 1 · 봇 · 묠 · 씨앗 ${seed}`)])
    expect([loud(cut), cut.lines.at(-1)]).toEqual([[], expect.stringMatching(/^멈춘다: 첫 토막\(씨앗 1에서 24\)/)])
    const file = join(dir, '자4.jsonl')
    expect(call('자4', '1', file, '--책', '묠', '--씨앗', '1').status).toBe(0)
    const [row] = read(file)
    writeFileSync(file, [row, { ...row, seed: 25, done: false }].map(lineOf).join(''))
    expect([call('자4', '1', file, '--책', '묠', '--씨앗', '2').status, read(file).map((r) => r.seed)]).toEqual([0, [1, 25, 2]])
  })
  /** 뺄 판을 파일에 적고 부른다 */
  const spare = (args, ...lines) => {
    const list = join(dir, '뺄.txt')
    writeFileSync(list, lines.join('\r\n'))
    return call(...args, '--뺄', list)
  }
  it('빼기로 한 판만 봐주고 이어 돈다. 끝까지 간 판 · 줄에 없는 판 · 모르는 판 · 까닭이 빈 줄은 거절한다', () => {
    const file = join(dir, '뺄-자4.jsonl')
    expect(call('자4', '1', file, '--책', '묠', '--씨앗', '1').status).toBe(0)
    const [row] = read(file)
    // 첫 토막을 다 돈 파일이다. 씨앗 5와 9를 못 끝냈다
    put(file, Array.from({ length: 24 }, (_, k) => ({ ...row, seed: k + 1, done: k !== 4 && k !== 8 })))
    const run = (...lines) => spare(['자4', '1', file, '--책', '묠', '--씨앗', '25'], ...lines)
    const [five, nine, one, next] = [5, 9, 1, 25].map((seed) => `한 판 · 단계 1 · 봇 · 묠 · 씨앗 ${seed}`)
    for (const [line, why] of [
      [`${one} | 느리다`, `끝까지 간 판은 빼지 않는다: ${one}`],
      [`${next} | 느리다`, `줄에 없는 판은 빼지 않는다: ${next}`],
      ['한 판 · 단계 1 · 봇 · 뮬 · 씨앗 5 | 느리다', '어느 명령에도 없는 판이다: 한 판 · 단계 1 · 봇 · 뮬'],
      [`${nine} | `, '뺄.txt:2 「판 | 까닭」으로 적는다'],
    ]) {
      const { status, lines, stderr } = run(`${five} | 느리다`, line)
      expect([status, lines.join(''), stderr.includes(why)], why).toEqual([1, '', true])
    }
    // 하나만 적으면 다른 하나 때문에 그대로 멈춘다
    const half = run(`${five} | 느리다`)
    expect([half.status, half.lines.at(-1), read(file).length]).toEqual([1, expect.stringMatching(/^멈춘다: 첫 토막/), 24])
    // 다른 명령의 판이 함께 적혀 있어도 된다
    const both = run(`${five} | 느리다`, '', `${nine} | 늦게 왔다 | 두 번 봤다`, '떼 · 봇 · 함께 · 묠아 · 씨앗 3 | 느리다', '이어 도는 판 · 단계 2 · 봇 · 늘 짝 · 묠아 · 씨앗 3 | 느리다')
    expect([both.status, both.lines.at(-1), read(file).length, loud(both)], both.stderr).toEqual([0, expect.stringMatching(/^자4 25\/25판 · 못 끝낸 판 2 \(뺀 판 2\) · /), 25, []])
    // 화면에 못 끝낸 판이 하나라도 걸리는 명령에는 주지 않는다
    const sweep = spare(['훑기', '1', join(dir, '뺄-훑기.jsonl'), '--책', '묠'], '')
    expect([sweep.status, sweep.stderr.includes('에만 준다')]).toEqual([1, true])
  })
  it('판정은 뺀 판의 수와 까닭을 맨 앞에 적는다. 적지 않은 것이 더 있으면 판정하지 않는다', () => {
    const file = join(dir, '뺄-자2.jsonl')
    const { book } = CELLS[2].find((c) => c.how === '함께')
    // 한 칸 96판 가운데 씨앗 3과 4를 못 끝냈다
    put(file, full(CELLS[2], (c, k) => ({ fists: c.how === '이어' ? 8 : 10, sec: 5, done: c.how === '이어' || punchKey(c.book) !== punchKey(book) || (k !== 2 && k !== 3) })))
    const lines = [3, 4, 5, 97].map((seed) => `떼 · 봇 · 함께 · ${signs(book)} · 씨앗 ${seed} | 느리다`)
    const run = (...list) => spare(['판정', file, ...NO_BARE], ...list)
    const two = ({ lines }) => lines.find((l) => l.startsWith('자 2'))
    expect(two(run(lines[0]))).toBe('자 2: 판정하지 않는다 · 못 끝낸 판 2')
    const said = run(lines[0], lines[1])
    expect([said.lines.slice(0, 3), two(said)], said.stderr).toEqual([['뺀 판 2', `  ${lines[0]}`, `  ${lines[1]}`], expect.stringMatching(/^자 2: 넘었다 .+ · 못 끝낸 판 2$/)])
    for (const [line, why] of [[lines[2], '끝까지 간 판은'], [lines[3], '줄에 없는 판은']]) {
      const { status, lines: none, stderr } = run(lines[0], lines[1], line)
      expect([status, none.join(''), stderr.includes(`${why} 빼지 않는다: ${line.split(' | ')[0]}`)]).toEqual([1, '', true])
    }
  })
  /** 판정이 찍은 글과 칸마다.tsv 의 표. 뺄 판을 안 주면 그 선택지가 없던 때와 글자까지 같다. 글을 일부러 고쳤으면 새 표를 적는다 */
  const wordsOf = ({ lines }) => createHash('sha1').update([...lines, readFileSync(join(dir, '칸마다.tsv'), 'utf8')].join('\n').replaceAll(dir, '').replaceAll('\\', '/').replaceAll(codeNow(), '')).digest('hex').slice(0, 8)
  it('돈 코드가 하나가 아니면 판정은 값을 하나도 내지 않는다. 알고 섞을 때만 낸다', () => {
    const [two, bare, trip] = ['섞은-자2', '섞은-빈손', '섞은-확인'].map((name) => join(dir, `${name}.jsonl`))
    const table = join(dir, '칸마다.tsv')
    const fill = (code) => full(CELLS[2], ({ how }, k) => ({ fists: how === '이어' ? 8 : 10, sec: 987654, code: code(k) }))
    const idle = (code) => full([{ ruler: '떼', walk: '봇', how: '이어', book: [], runs: 2 }], () => ({ fists: 987654, sec: 8, code }))
    const [now, old] = [codeNow(), '01234567']
    const leg = { ruler: '이어 도는 판', walk: '봇', how: '이어', who: '아무거나', stage: 0, book: [], seed: 1, done: true, fists: 10, sec: 2, lost: 0, slow: 0, healable: 0 }
    writeFileSync(table, '앞의 표')
    // 한 파일 안에서, 빈손의 파일에서, 시간 한도만 다르게, 코드를 안 적은 줄로 섞였다. 확인이 함께 적는 표의 지문은 섞인 것이 아니다
    for (const [rows, idles, legs, why] of [
      [fill((k) => (k ? now : old)), idle(now), [], '섞은-자2.jsonl: 01234567 24줄'],
      [fill(() => now), idle(old), [], '섞은-빈손.jsonl: 01234567 2줄'],
      [fill(() => now), idle(now), [{ ...leg, code: `${now} 표 89abcdef (5초까지만)` }], `섞은-확인.jsonl: ${now} (5초까지만) 1줄`],
      [fill(() => now), idle(now), [leg], '섞은-확인.jsonl: 코드 없음 1줄'],
    ]) {
      for (const [file, list] of [[two, rows], [bare, idles], [trip, legs]]) put(file, list)
      const { status, lines, stderr } = call('판정', two, trip, '--빈손', bare)
      expect([status, lines.join(''), stderr.includes('돈 코드가 하나가 아니라 판정하지 않는다'), stderr.includes(why), stderr.includes('987654'), readFileSync(table, 'utf8')], why).toEqual([1, '', true, true, false, '앞의 표'])
    }
    put(two, fill((k) => (k ? now : old)))
    put(trip, [{ ...leg, code: `${now} 표 89abcdef` }])
    const mixed = call('판정', two, trip, '--빈손', bare, '--섞은코드')
    expect(mixed.status, mixed.stderr).toBe(0)
    expect(mixed.lines[0].endsWith('. 코드가 하나가 아니다')).toBe(true)
    expect(wordsOf(mixed)).toBe('7c1da49e')
  })
  it('훑기와 바탕을 재는 명령 다섯은 재는 명령이 남긴 기록을 덮지 않는다', () => {
    codeNow()
    const file = join(dir, '한 판.jsonl')
    const before = readFileSync(file, 'utf8')
    for (const args of [['훑기', '1', file, '--책', '묠'], ...['맨손', '떼', '자', '한 판', '걸음'].map((what) => [what, '1', file, '1'])]) {
      const { status, lines, stderr } = call(...args)
      expect([status, lines.join(''), stderr.includes('기록이라 덮지 않는다'), readFileSync(file, 'utf8') === before], args[0]).toEqual([1, '', true, true])
    }
  })
  it('훑기는 무엇이 걸린 판이 몇인지만, 아는답은 같은지만 찍는다. 하나라도 걸리면 재지 말라고 한다', () => {
    const file = join(dir, '훑기.jsonl')
    const [clean, bad] = [[], ['--일부러']].map((more) => call('훑기', '2', file, '--책', '묠', ...more))
    expect([clean.status, clean.lines.at(-1)], clean.stderr).toEqual([0, '모두 0이다'])
    expect([bad.status, bad.lines.at(-1)]).toEqual([1, expect.stringMatching(/^0이 아닌 것이 있다: 재지 말고 멈춘다/)])
    expect(bad.lines).toContain('어긋났다: 단계 1 · 묠 · 씨앗 1: 나에게로 민 것')
    expect(bad.lines).toContain('  나에게로 민 것: 1판')
    for (const line of [...clean.lines, ...bad.lines.slice(0, -1)]) expect(line).toMatch(/^(훑기 \d\/2판|어긋났다: .+: [^\d]+|  .+: (0|\d판)|모두 0이다)$/)
    // 못 끝낸 판도 걸린 것이다
    const cut = call('훑기', '2', file, '--책', '묠', '--한도', '5')
    expect([cut.status, cut.lines.includes('  못 끝낸 판: 2판')]).toEqual([1, true])
    const [same, off] = [[], ['--일부러']].map((more) => call('아는답', '2', '--책', '묠', ...more))
    expect([same.status, same.lines], same.stderr).toEqual([0, ['빈 책은 조각을 안 켠 판과 같다: 0/0', '이어 터지는 유물이 하나뿐인 책은 이어와 함께가 같다: 2/2', '덩치 하나가 쓰러지는 대수가 셈과 같다: 1/1', '모두 같다']])
    expect([off.status, off.lines[0], off.lines.at(-1)]).toEqual([1, '다르다: 덩치 · 묠', '다른 것이 있다: 재지 말고 멈춘다'])
    // 이어 터지는 유물이 둘이면 이어와 함께가 다른 것이 맞으니 견주지 않는다
    const two = call('아는답', '2', '--책', '묠신')
    expect([two.status, two.lines.slice(1)], two.stderr).toEqual([0, ['이어 터지는 유물이 하나뿐인 책은 이어와 함께가 같다: 0/0', '덩치 하나가 쓰러지는 대수가 셈과 같다: 1/1', '모두 같다']])
  })
  it('맞추기: 처음 맞고 쓰러질 때까지의 평균이 8에서 15초 밖일 때만 대수를 바꾸라고 한다. 두 번째에는 적기만 한다', () => {
    // 다 돈 파일을 꾸며 놓으면 판을 돌지 않는다
    const code = codeNow()
    const say = (first, sec) => {
      const file = join(dir, `맞추기-${first}-${sec(['mjolnir'], 0)}.jsonl`)
      const cells = CELLS[4].filter((c) => c.stage === 5).map((c) => ({ ...c, runs: 4 }))
      put(file, full(cells, ({ book }, k) => ({ fists: 99, sec: sec(book, k), lost: 9, code }), first))
      // 안 적으면 2001부터다: 자 4의 씨앗과 겹치지 않는다
      const { status, lines, stderr } = call('맞추기', '1', file, ...(first === 2001 ? [] : ['--첫씨앗', String(first)]))
      expect(status, stderr).toBe(0)
      return lines.at(-1)
    }
    // 첫 조각이 묠니르일 몫은 꼭 셋에 하나다
    const slow = (book, k) => (book[0] === 'mjolnir' ? 36 : 9) + 2 * k - 2
    const [head, big] = ['큰 몬스터가 처음 맞고 쓰러질 때까지 평균', RISE_RULE.big]
    /** 10초가 되는 대수를 열 단위로 맞춘다: 120대가 17초면 70.6이 아니라 70이다 */
    const ten = (sec) => Math.round(big / sec) * 10
    expect(say(2001, slow)).toBe(`${head} 19.00초 (빈손 ${big}대, 씨앗 2001에서 2004). 8에서 15초 밖이라 빈손 ${ten(19)}대로 한 번 바꾼다`)
    expect(say(2005, slow)).toBe(`${head} 19.00초 (빈손 ${big}대, 씨앗 2005에서 2008). 적기만 한다`)
    const next = (sec) => say(2001, () => sec).split('. ')[1]
    expect([7.99, 8.01, 14.99, 15.01, 17].map(next)).toEqual([`8에서 15초 밖이라 빈손 ${ten(7.99)}대로 한 번 바꾼다`, ...Array(2).fill(`8에서 15초 안이라 빈손 ${big}대 그대로 둔다`), ...[15.01, 17].map((sec) => `8에서 15초 밖이라 빈손 ${ten(sec)}대로 한 번 바꾼다`)])
  })
  it('판정은 줄 파일을 모아 한 번에 말하고, 빈손을 나란히 적는다. 깨진 줄은 파일과 줄 번호를 댄다', () => {
    const [two, bare, trip] = ['자2', '빈손', '확인'].map((name) => join(dir, `${name}.jsonl`))
    const rows = full(CELLS[2], ({ how }) => ({ fists: how === '이어' ? 8 : 10, sec: 5, slow: 0.05 }))
    // 자 3은 판이 모자라 판정하지 않는다
    put(two, [...rows, ...full([{ ...CELLS[3][1], runs: 2 }], () => ({ fists: 987654, sec: 987654, lost: 987654, slow: 987654, healable: 987654 }))])
    put(bare, [16, 18].map((fists, i) => ({ ruler: '떼', walk: '봇', how: '이어', book: [], seed: i + 1, done: true, fists, sec: 8, lost: 0.5, slow: 0.1 + i / 5, healable: 0 })))
    // 씨앗 2는 셋째 단계를, 3은 큰 몬스터를 못 끝냈다: 견주지 않는다
    put(trip, [[1, 6, 6], [2, 4, 3], [3, 6, 5]].flatMap(([seed, legs, whole]) => Array.from({ length: legs }, (_, stage) => ({ ruler: '이어 도는 판', walk: '봇', how: '이어', who: '아무거나', stage, book: Array(stage).fill('aegis'), seed, done: stage < whole, fists: 10 + stage, sec: 2, lost: 0, slow: 0, healable: 0 }))))
    const said = call('판정', two, trip, '--빈손', bare)
    expect(said.status, said.stderr).toBe(0)
    const text = said.lines.join('\n')
    expect(text).toContain('자 2: 넘었다 (다시 뽑아 뒤집힌 몫 0.0%) · 못 끝낸 판 0\n  이어가 덜 든 몫 0.200, 문턱 0.1: 넘음')
    expect(text).toContain('자 3: 판정하지 않는다')
    expect(text).toContain('떼 · 봇: 2판, 주먹 17.000 · 초 8.000 · 잃은 체력 0.500 · 주먹 사이가 0.6초를 넘은 몫 0.200')
    // 판정하지 않은 자의 칸과 자 4에서 6을 기다리는 확인 판은 몇 판이 끝났는지만 적는다
    expect(said.lines).toContain('  봇 · 아무거나: 끝까지 1/3판')
    const table = readFileSync(join(dir, '칸마다.tsv'), 'utf8').split('\n')
    expect(table[0].split('\t').at(-1)).toBe('돌아올 수 있던 몫')
    expect(table.slice(-3, -1)).toEqual([expect.stringContaining('「잃은 체력」에는 니케가 돌려준 것이 안 들어 있'), expect.stringMatching(/^값이 빈 칸은 판정하지 않은 자의 것이다/)])
    expect(table).toContain(['떼', '봇', '', '이어', '묠아', 96, 0, '8.000', '5.000', '0.000', '0.050', '0.200', '0.000'].join('\t'))
    expect(table).toContain(['떼', '봇', '', '이어', signs(CELLS[3][1].book), 2, 0, '', '', '', '', '', ''].join('\t'))
    expect(table).toContain(['이어 도는 판', '봇', 3, '이어', '아아아', 3, 1, '', '', '', '', '', ''].join('\t'))
    expect(table).toContain(['빈손', '봇', '', '이어', '빈손', 2, 0, '17.000', '8.000', '0.500', '0.200', '0.200', '0.000'].join('\t'))
    expect(`${text}${table.join()}`).not.toContain('987654')
    expect(wordsOf(said)).toBe('617f802a')
    // 빈손의 값은 늘 보인다. 그러니 책이 든 파일을 빈손이라고 대면 받지 않는다
    const wrong = call('판정', bare, '--빈손', two)
    expect([wrong.status, wrong.lines.join(''), wrong.stderr.includes('빈손의 파일이 아니다')]).toEqual([1, '', true])
    // 적은 이름이 틀렸는데 빈손 없이 넘어가지 않는다
    const lost = call('판정', two, '--빈손', join(dir, '빈손이.jsonl'))
    expect([lost.status, lost.lines.join(''), lost.stderr.includes('빈손이.jsonl 이 없다')]).toEqual([1, '', true])
    const bad = join(dir, '깨진.jsonl')
    writeFileSync(bad, `${JSON.stringify(rows[0])}\n{"fists":987654,"sec"\n`)
    const broken = call('판정', two, bad)
    expect([broken.status, broken.stderr.includes('깨진.jsonl:2 깨진 줄이다'), broken.stderr.includes('987654')]).toEqual([1, true, false])
  })
  /** 꾸민 자 4의 표. 고친 뒤의 씨앗(1001부터)이고, 묠니르가 많은 책일수록 덜 들고, 초는 단계의 수다 */
  const four = (code = codeNow()) => full(CELLS[4], ({ book, stage }) => ({ fists: 60 - 10 * book.filter((id) => id === 'mjolnir').length, sec: stage, code }), 1001)
  /** 꾸민 확인의 줄. 봇의 씨앗 1002는 셋째 단계를, 1003은 큰 몬스터를 못 끝냈다: 견주지 않는다 */
  const trips = (code = codeNow()) =>
    [['봇', 1, 6, 6], ['봇', 2, 4, 3], ['봇', 3, 6, 5], ['화살표', 1, 6, 6]].flatMap(([walk, seed, upto, whole]) => Array.from({ length: upto }, (_, stage) => ({ ruler: '이어 도는 판', walk, how: '이어', who: '아무거나', stage, book: Array(stage).fill('aegis'), seed: 1000 + seed, done: stage < whole, fists: 10 + stage, sec: 2, lost: 0, slow: 0, healable: 0, code: `${code} 표 01234567` })))
  it('확인은 같은 코드로 돈 자 4의 표를 보고 집는다. 표가 달라지면 같은 파일에 이어 적지 않는다', () => {
    const code = codeNow()
    const [table, file] = ['표', '표를 보고'].map((name) => join(dir, `${name}.jsonl`))
    const rows = four()
    put(table, rows)
    const run = () => call('확인', '2', file, '--씨앗', '1', '--첫씨앗', '1001', '--한도', '20', '--표', table)
    // 20초 안에 못 끝낸 단계에서 그친다. 확인은 적기만 하는 판이라 그래도 끝까지 돈다
    const one = run()
    expect([one.status, loud(one), one.lines.at(-1)]).toEqual([0, [], expect.stringMatching(/^확인 14\/14판/)])
    const legs = read(file)
    const people = Object.keys(PICKERS)
    expect(new Set(legs.map((l) => `${l.ruler} ${l.walk} ${l.who} ${l.seed}`))).toEqual(new Set(['봇', '화살표'].flatMap((walk) => people.map((who) => `이어 도는 판 ${walk} ${who} 1001`))))
    const paths = pathsFrom(rows, 1001)
    expect(legs.every((l) => `${l.book}` === `${paths(l.who, 1001)[l.stage]}`)).toBe(true)
    // 유물을 꽂은 단계까지 간 판이 있어야 위의 줄이 무엇을 본 것이다
    expect(people.filter((who) => legs.some((l) => l.who === who && l.stage > 0))).toEqual(people)
    // 코드의 표에는 집는 코드와 본 표가 함께 든다
    const tags = readdirSync(PACKS).filter((f) => /^fist-picks-[0-9a-f]{8}\.mjs$/.test(f)).map((f) => `${code} 표 ${hash(`${PACKS}/${f}`, table)} (20초까지만)`)
    expect(legs.every((l) => l.code === legs[0].code && tags.includes(l.code))).toBe(true)
    // 같은 표로 다시 부르면 돈 판을 알아보고 하나도 더 안 돈다
    const same = run()
    expect([same.status, read(file).length]).toEqual([0, legs.length])
    // 표가 달라지면 집는 차례가 달라진다. 다른 코드로 돈 표는 받지도 않는다
    for (const [change, why] of [[{ fists: 1 }, '다른 코드나 다른 한도'], [{ code: '01234567' }, '지금과 다른 코드로 돈 판이다']]) {
      put(table, [{ ...rows[0], ...change }, ...rows.slice(1)])
      const again = run()
      expect([again.status, again.stderr.includes(why)], why).toEqual([1, true])
    }
    expect(read(file).length).toBe(legs.length)
  })
  it('확인이 볼 자 4의 표에서도 빼기로 한 판을 봐준다', () => {
    const [table, file] = ['뺄-표', '뺄-확인'].map((name) => join(dir, `${name}.jsonl`))
    // 한 칸 192판 가운데 셋을 못 끝냈다. 하나까지는 봐주니 둘을 빼야 표를 본다
    put(table, four().map((r) => ({ ...r, done: `${r.book}` !== 'mjolnir' || r.seed > 1003 })))
    const run = (...seeds) => spare(['확인', '2', file, '--씨앗', '1', '--첫씨앗', '1001', '--한도', '1', '--표', table], ...seeds.map((seed) => `한 판 · 단계 1 · 봇 · 묠 · 씨앗 ${seed} | 느리다`))
    for (const [seeds, why] of [[[1001], '못 끝낸 판이 100에 하나를 넘는다'], [[1001, 1002, 1004], '끝까지 간 판은 빼지 않는다']]) {
      const { status, lines, stderr } = run(...seeds)
      expect([status, lines.join(''), stderr.includes(why)], why).toEqual([1, '', true])
    }
    const said = run(1001, 1002)
    expect([said.status, loud(said), said.lines.at(-1)], said.stderr).toEqual([0, [], expect.stringMatching(/^확인 14\/14판 · 못 끝낸 판 14 · /)])
  })
  it('자 4에서 6이 다 판정되면 더한 초와 확인의 값이 보인다. 고친 뒤의 씨앗은 첫 씨앗을 대야 읽힌다', () => {
    const [table, two, trip] = ['표', '자2 다시', '이어'].map((name) => join(dir, `${name}.jsonl`))
    const [code, rows] = [codeNow(), four()]
    put(table, rows)
    put(two, full(CELLS[2], ({ how }) => ({ fists: how === '이어' ? 8 : 10, sec: 5, code }), 1001))
    put(trip, trips())
    const said = call('판정', table, two, trip, '--첫씨앗', '1001', ...NO_BARE)
    expect(said.status, said.stderr).toBe(0)
    for (const n of [2, 4, 5, 6]) expect(said.lines.find((l) => l.startsWith(`자 ${n}: `))).toMatch(/^자 \d: (넘었다|못 넘었다) /)
    // 표의 이름을 뗀 코드는 하나다
    expect(said.lines[0].endsWith(`돈 코드 ${code}`)).toBe(true)
    expect(said.lines).toContain('  늘 키우기: 1.0 · 2.0 · 3.0 · 4.0 · 5.0, 15.0')
    // 첫 무리(단계 0)는 표에 없어 뺀다
    const whole = sumsFrom(rows, 1001)('아무거나').fists.reduce((a, b) => a + b, 0)
    expect(said.lines).toContain(`  봇 · 아무거나: 끝까지 1/3판, 주먹 65.000 (표에서 더한 것 ${whole.toFixed(3)}, 그보다 ${((65 / whole - 1) * 100).toFixed(1)}%) · 초 10.000 · 잃은 체력 0.000`)
    // 표는 봇이 돈 것이라 화살표의 판은 견주지 않는다
    expect(said.lines).toContain('  화살표 · 아무거나: 끝까지 1/1판, 주먹 65.000 · 초 10.000 · 잃은 체력 0.000')
    const cells = readFileSync(join(dir, '칸마다.tsv'), 'utf8').split('\n')
    expect(cells).toContain(['이어 도는 판', '봇', 3, '이어', '아아아', 3, 1, '13.000', '2.000', '0.000', '0.000', '', '0.000'].join('\t'))
    expect(cells.at(-2)).toContain('「잃은 체력」에는')
    expect(wordsOf(said)).toBe('131be66b')
    // 같은 자 2의 표도 첫 씨앗을 안 대면 판이 모자란 것이다
    const early = call('판정', two, trip, ...NO_BARE)
    expect([early.status, early.lines.filter((l) => /^자 \d: 판정하지 않는다/.test(l)).length, early.lines.includes('  봇 · 아무거나: 끝까지 1/3판')]).toEqual([0, 6, true])
  })
  it('단계 5의 홀수 씨앗이 다 빠져 자 4만 판정되면, 표가 차 있어도 더한 초와 확인의 값은 안 보인다', () => {
    const [table, trip] = ['표', '이어'].map((name) => join(dir, `${name}.jsonl`))
    const fives = PUNCHES.filter((p) => p.stage === 5).map((p) => p.key)
    put(table, four().map((r) => ({ ...r, done: r.stage !== 5 || r.seed !== 1001 + 2 * fives.indexOf(punchKey(r.book)) })))
    put(trip, trips())
    const { status, lines, stderr } = call('판정', table, trip, '--첫씨앗', '1001', ...NO_BARE)
    expect(status, stderr).toBe(0)
    expect([4, 5, 6].map((n) => lines.some((l) => l.startsWith(`자 ${n}: 판정하지 않는다`)))).toEqual([false, true, true])
    expect([lines.includes('  봇 · 아무거나: 끝까지 1/3판'), lines.some((l) => l.startsWith('  늘 키우기: '))]).toEqual([true, false])
  })
})
