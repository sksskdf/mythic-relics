/** 그래픽 카드의 이름. 알려 주지 않는 브라우저도 있고, 그릴 수 없으면 null 이다 */
export function nameOf(canvas: HTMLCanvasElement | OffscreenCanvas): string | null {
  const gl = canvas.getContext('webgl2', { powerPreference: 'high-performance' }) as WebGL2RenderingContext | null
  if (!gl) return null
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return name
}

/**
 * 브라우저를 켜고 처음 부르는 그래픽은 켜지는 데 1초, 바쁜 컴퓨터에서는 수십 초가 걸리고 부른 쪽은 그동안 멎는다.
 * 고르는 화면이 멎지 않게 일꾼이 먼저 켜고 이름을 알아 온다. 일꾼이 못 하는 브라우저에서는 여기서 바로 한다
 */
export const graphics = () =>
  new Promise<string | null>((done) => {
    const worker = new Worker(new URL('./card-worker.ts', import.meta.url), { type: 'module' })
    const end = (name: string | null) => {
      worker.terminate()
      done(name)
    }
    worker.onmessage = (e: MessageEvent<string | null>) => end(e.data)
    worker.onerror = () => end(null)
  }).then((name) => name ?? nameOf(document.createElement('canvas')) ?? '')
