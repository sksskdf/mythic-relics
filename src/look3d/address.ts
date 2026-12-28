import { THOR_RELICS, type ThorRelicId } from '../data/classes'
import { PARTS, SEATS, SHARD_IDS, type ShardId } from '../game/shards'
import type { Start } from './start'

/** 주소에 적힌 말(뜻은 night.ts 의 맨 위에 있다)로 어떤 판을 열지 정한다 */
export function opening(params: URLSearchParams) {
  const heavy = params.has('heavy')
  const power = params.get('thor') ?? ''
  const born = heavy || params.has('thor')
  /** 책에 꽂고 시작할 조각 (점검: ?book). 모르는 이름과, 한 유물의 넷째부터는 뺀다: 유물은 세 조각이고, 넘치면 번개의 굵기가 숫자가 아니게 된다 */
  const asked = params.get('book')?.split(',').filter((id): id is ShardId => (SHARD_IDS as readonly string[]).includes(id))
  const book = born ? undefined : asked?.filter((id, i) => asked.slice(0, i).filter((o) => o === id).length < PARTS).slice(0, SEATS)
  /** 떼에서 떼로 자라는 판 (#304). 주소를 안 붙이면 이것이고, 옛 흐름은 ?grow=no 다. 빈 ?book= 도 책을 든 것으로 친다 */
  const grows = !born && !book && params.get('grow') !== 'no'
  const intro = !born && !book && params.get('intro') !== 'no'
  const start: Start = book ? { book, endless: true } : grows ? { grow: true, bear: intro } : { thor: power in THOR_RELICS ? (power as ThorRelicId) : born, endless: heavy, bear: intro }
  /** 유물의 빛을 처음부터 쓰는 판이다: 빛을 그릴 채비를 시작하기 앞에 마친다 */
  return { heavy, intro, start, lit: born || !!book }
}
