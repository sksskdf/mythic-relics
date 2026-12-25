/** 그래픽 카드의 이름. 알려 주지 않는 브라우저도 있고, 그릴 수 없으면 null 이다 */
export function nameOf(canvas: HTMLCanvasElement | OffscreenCanvas): string | null {
  const gl = canvas.getContext('webgl2', { powerPreference: 'high-performance' }) as WebGL2RenderingContext | null
  if (!gl) return null
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return name
}

/** 일꾼의 답을 이만큼(ms) 기다린다 */
export const PATIENCE = 8000

/**
 * 브라우저를 켜고 처음 부르는 그래픽은 켜지는 데 1초, 바쁜 컴퓨터에서는 수십 초가 걸리고 부른 쪽은 그동안 멎는다.
 * 고르는 화면이 멎지 않게 일꾼이 먼저 켜고 이름을 알아 온다. 일꾼이 못 하는 브라우저에서는 여기서 바로 한다.
 * 이름을 알려 주지 않는 브라우저면 빈 글이고, 끝내 답이 없으면 null 이다
 */
export const graphics = () =>
  new Promise<string | null | undefined>((done) => {
    const worker = new Worker(new URL('./card-worker.ts', import.meta.url), { type: 'module' })
    // 답도 오류도 없는 일꾼을 끝없이 기다리지 않는다. 여기서 다시 물어보면 또 멎으므로 묻지도 않는다
    const late = setTimeout(() => end(undefined), PATIENCE)
    const end = (name: string | null | undefined) => {
      clearTimeout(late)
      worker.terminate()
      done(name)
    }
    worker.onmessage = (e: MessageEvent<string | null>) => end(e.data)
    worker.onerror = () => end(null)
  }).then((name) => (name === undefined ? null : (name ?? nameOf(document.createElement('canvas')) ?? '')))
