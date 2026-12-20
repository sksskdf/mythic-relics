// 점검 스크립트가 함께 쓰는 것: 깔린 브라우저 찾기, 빈 포트, 미리보기 서버.
// 리눅스(클라우드 · CI)는 예전 그대로 띄우고, 윈도우에서만 띄우는 길이 갈린다.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'

const WIN = process.platform === 'win32'

/** 깔린 크롬(없으면 엣지)의 실행 파일. 못 찾으면 undefined. 늘 새 임시 프로필로 띄우므로 쓰던 브라우저의 로그인 · 탭은 건드리지 않는다 */
export function findBrowser() {
  const dirs = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)
  const list = [
    process.env.CHROMIUM_PATH,
    '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
    '/usr/bin/google-chrome',
    ...dirs.map((d) => join(d, 'Google', 'Chrome', 'Application', 'chrome.exe')),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ...dirs.map((d) => join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe')),
  ]
  return list.find((p) => p && existsSync(p))
}

/** 지금 비어 있는 포트 하나. 워크트리 둘이 같은 포트를 잡아 남의 빌드를 보는 일을 막는다 */
export const freePort = () =>
  new Promise((resolve, reject) => {
    const s = createServer()
    s.once('error', reject)
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => resolve(port))
    })
  })

/** 지금 폴더의 dist 를 그 포트에 띄운다 (outDir 를 주면 그 폴더의 빌드를). 돌려주는 것: { url, stop } */
export function startPreview(port, outDir) {
  const args = ['preview', '--port', String(port), '--strictPort', ...(outDir ? ['--outDir', outDir] : [])]
  // 윈도우에는 npx 실행 파일도 프로세스 묶음 죽이기도 없어, node 로 vite 를 바로 띄운다
  const child = WIN ? spawn(process.execPath, [join('node_modules', 'vite', 'bin', 'vite.js'), ...args], { stdio: 'ignore' }) : spawn('npx', ['vite', ...args], { stdio: 'ignore', detached: true })
  const stop = () => {
    try {
      if (WIN) child.kill()
      else process.kill(-child.pid)
    } catch {}
  }
  return { url: `http://localhost:${port}`, stop }
}

/** 서버가 답할 때까지 기다린다 (0.2초 간격). 끝내 답이 없으면 false */
export async function waitForServer(url, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try {
      if ((await fetch(url)).ok) return true
    } catch {}
    await new Promise((r) => setTimeout(r, 200))
  }
  return false
}
