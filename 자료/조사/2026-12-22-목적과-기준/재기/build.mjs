// 타입스크립트를 노드가 바로 돌릴 수 있는 한 파일로 묶는다
import { rolldown } from 'rolldown'
export async function bundle(input, file) {
  const b = await rolldown({ input, platform: 'node', logLevel: 'warn' })
  await b.write({ file, format: 'esm' })
}
if (process.argv[2]) await bundle(process.argv[2], process.argv[3])
