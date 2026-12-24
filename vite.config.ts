import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: './',
  server: { host: true },
  // night.html 은 따로 여는 밤숲 데모(src/look3d)다. 게임(index.html)은 그 코드를 받지 않는다
  build: { rollupOptions: { input: ['index.html', 'night.html'] } },
  // .mjs 시험은 명령과 파일을 다룬다: 작업 흐름 도구(scripts/flow)와 밤숲 데모의 묶음(scripts/night-pack.mjs)
  test: { include: ['tests/**/*.test.ts', 'tests/**/*.test.mjs'] },
})
