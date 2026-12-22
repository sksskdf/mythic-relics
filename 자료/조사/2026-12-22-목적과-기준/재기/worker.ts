import { parentPort } from 'node:worker_threads'
import { god, plain, play, telegraphs } from './sim'
import { CLASSES, CLASS_IDS } from '../../src/data/classes'
import { hold } from './save'
import { still } from './still'
import { press } from './press'
import { world } from './world'
const jobs: Record<string, (...a: any[]) => unknown> = { play, plain, god, telegraphs, world, press, hold, still, godList: () => CLASS_IDS.map((id) => ({ id, name: CLASSES[id].name, pair: [CLASSES[id].a, CLASSES[id].b] })) }
parentPort!.on('message', ({ i, fn, args }: { i: number; fn: string; args: unknown[] }) => {
  const t = Date.now()
  try {
    parentPort!.postMessage({ i, out: jobs[fn]!(...args), ms: Date.now() - t })
  } catch (e) {
    parentPort!.postMessage({ i, err: String((e as Error).stack), ms: Date.now() - t })
  }
})
