import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: './',
  server: { host: true },
  // .mjs 시험은 작업 흐름 도구(scripts/flow) 것이다
  test: { include: ['tests/**/*.test.ts', 'tests/**/*.test.mjs'] },
})
