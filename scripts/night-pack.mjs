/**
 * 밤숲 데모를 폴더 하나로 묶는다. 그 폴더를 어디에 올려도 안의 index.html 로 열린다 (주소가 모두 상대 경로다).
 *   node scripts/night-pack.mjs <나올 폴더> [처음 상태]
 *   예: node scripts/night-pack.mjs test-results/night-pack heavy=tap   화면을 누르면 1분 동안 빠르기를 잰다
 * 처음 상태는 night.html 의 주소 끝(?…)과 같은 말이다. 주소 끝을 넘겨주지 않는 곳에 올려도 되게 페이지 안에 적어 둔다.
 * 파일을 두 번 눌러서는 열리지 않는다(브라우저가 모듈과 워커를 막는다). 서버에 올려 주소로 연다.
 * 앞서 묶은 폴더를 적으면 그 안을 모두 비우고 새로 묶는다.
 */
import { copyFileSync, existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const [folder, open = ''] = process.argv.slice(2)
if (!folder) throw new Error('나올 폴더를 적는다: node scripts/night-pack.mjs <나올 폴더> [처음 상태]')
const root = fileURLToPath(new URL('..', import.meta.url))
const out = resolve(folder)
const page = join(out, 'index.html')
/** 처음 상태를 적을 자리. 이 자리에 적힌 것이 있으면 이 스크립트가 묶은 폴더다 */
const VIEW = '<canvas id="view"'
// 다시 묶을 때만 비운다: 폴더를 잘못 적어 남의 파일을 지우는 일을 막는다
const mine = existsSync(page) && readFileSync(page, 'utf8').includes(`${VIEW} data-open=`)
if (existsSync(out) && readdirSync(out).length && !mine) throw new Error(`${out} 에 이미 다른 것이 있다. 빈 폴더나 앞서 묶은 폴더를 적는다`)

/** 고르기 창이 빌려 쓰는 ui/panels.ts 는 지금 게임의 픽셀 그림을 모두 끌고 온다(177장). 데모는 제 문양으로 바꿔 보이므로 빼고 묶는다 */
const bare = {
  name: 'night-bare',
  enforce: 'pre',
  load: (id) => (id.replace(/\\/g, '/').split('?')[0].endsWith('/src/render/assets.ts') ? 'export const IMG_URL = {}' : null),
}

await build({
  root,
  configFile: false,
  plugins: [bare],
  base: './',
  publicDir: false,
  logLevel: 'warn',
  // 작은 소리도 코드에 박지 않고 파일로 낸다: 보안 규칙이 엄한 자리는 박힌 것(data:)을 받지 못하게 막아 싸우는 소리만 사라진다
  // 아이폰의 옛 사파리(15)까지 읽는 문법으로 낸다. ios15 를 함께 적지 않으면 아이폰에만 쓰는 -webkit-text-size-adjust 가 빠져, 가로로 돌렸을 때 글이 제멋대로 커진다
  build: { target: ['safari15', 'ios15'], outDir: out, emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 1000, rollupOptions: { input: join(root, 'night.html') } },
})
renameSync(join(out, 'night.html'), page)
// 글꼴은 라이선스 글과 함께 나눠 준다 (OFL)
copyFileSync(join(root, 'src/fonts/pretendard/LICENSE.txt'), join(out, 'assets', 'Pretendard-LICENSE.txt'))
const html = readFileSync(page, 'utf8')
if (!html.includes(VIEW)) throw new Error(`night.html 에서 ${VIEW} 를 찾지 못했다: 처음 상태를 적을 자리가 없다`)
writeFileSync(page, html.replace(VIEW, `${VIEW} data-open="${open.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`))

const files = readdirSync(out, { recursive: true }).map(String).filter((f) => statSync(join(out, f)).isFile())
// 뿌리(/)에서 시작하는 주소가 하나라도 있으면 옮긴 자리에서 뜨지 않는다
const rooted = files.filter((f) => /\.(html|css|js)$/.test(f) && /(?:src|href)="\/|url\(["']?\/|["'`]\/assets\//.test(readFileSync(join(out, f), 'utf8')))
if (rooted.length) throw new Error(`상대 경로가 아닌 주소가 있다: ${rooted.join(', ')}`)
console.log(`${out}\n파일 ${files.length}개, ${(files.reduce((n, f) => n + statSync(join(out, f)).size, 0) / 1e6).toFixed(1)}MB, 처음 상태 「${open || '없음'}」`)
