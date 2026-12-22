import { MODELS } from './models'
self.onmessage = (e: MessageEvent<{ key: string; q: number }>) => { const t = performance.now(), o = MODELS[e.data.key]!(e.data.q).out(); (self as any).postMessage({ key: e.data.key, o, ms: performance.now() - t }, [o.P.buffer, o.N.buffer, o.C.buffer, o.D.buffer, o.I.buffer]) }
