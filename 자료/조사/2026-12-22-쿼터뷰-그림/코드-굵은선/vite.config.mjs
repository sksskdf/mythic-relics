import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../../../', import.meta.url))
export default defineConfig({ root, base: '/', appType: 'mpa', resolve: { alias: { '@game': root + 'src' } }, server: { port: 5198, strictPort: true, hmr: false, watch: null }, optimizeDeps: { entries: ['test-results/3d-ink/app/scene.html'], include: ['three', 'three/examples/jsm/utils/BufferGeometryUtils.js'] }, cacheDir: root + 'test-results/3d-ink/.vite' })
