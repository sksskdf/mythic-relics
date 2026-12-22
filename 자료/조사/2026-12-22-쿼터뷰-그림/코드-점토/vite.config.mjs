import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../../../', import.meta.url))
// 디스크의 src 는 그대로 두고, 불러올 때만 화면 글자(피해 숫자 · 화살표)를 빼고 장면을 밖으로 내놓는다
const patch = {
  name: 'look-patch', enforce: 'pre',
  transform(code, id) {
    if (!id.replaceAll('\\', '/').endsWith('/src/render/scene.ts') || id.includes('3d-clay')) return
    const rep = [['this.text(n.text, nx, yy, n.color, sc)', '0'], ['if (!run.down) this.drawThreats(run, sx, sy)', ''], ['if (this.target && !run.down) this.drawArrow(', 'if (0) this.drawArrow('], ["this.out = canvas.getContext('2d')!", "this.out = canvas.getContext('2d')!; (window as any).__scene = this"]]
    for (const [a, b] of rep) { if (!code.includes(a)) throw new Error('못 찾음: ' + a); code = code.replace(a, b) }
    return code
  },
}
export default defineConfig({
  root, base: '/', plugins: [patch], appType: 'mpa',
  resolve: { alias: { '@game': root + 'src' } },
  server: { port: 5202, strictPort: true, hmr: false, watch: { ignored: ['**/node_modules/**', '**/.git/**', '**/.vite*/**', '**/*.png'] } },
  optimizeDeps: { entries: ['test-results/3d-clay/app/scene.html', 'test-results/3d-clay/app/dump.html'], include: ['three'] },
  cacheDir: root + 'test-results/3d-clay/.vite',
})
