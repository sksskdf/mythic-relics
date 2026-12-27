import type { FoeKind } from './world'

/** 성장(#304)의 바탕이 되는 숫자: 같은 생김새는 몇 대에 쓰러지나, 어떤 떼가 어떤 차례로 오나. 아직 어느 판도 켜지 않는다 (#344) */

/** 빈손으로 몇 대에 쓰러지나 (치명타는 빼고 센다). 여기 없는 잎 · 수호자 · 곰은 지금 체력 그대로다 */
export const FISTS: Partial<Record<FoeKind, number>> = { grunt: 4, runner: 4, shooter: 4, brute: 15, elite: 30 }

/** 한 번에 보내는 것. kinds 를 처음부터 되풀이해 n 마리를 채운다 */
export interface Wave {
  kinds: readonly FoeKind[]
  n: number
  /** 빽빽한 떼: 몸 사이가 절반이다 */
  dense?: boolean
  /** 표의 sides 와 달리, 화면 오른쪽에서 뭉쳐 온다. 오른쪽에 자리가 없으면 다른 쪽에서 온다 */
  east?: boolean
}
/** 꽂은 조각의 수 하나에 맞춘 줄 */
export type Stage =
  /** 앞의 것이 거의 쓰러지면 다음 것이 온다. need 만큼 쓰러뜨리면 다 찬다 */
  | { waves: readonly Wave[]; need: number }
  /** last 초 동안 같은 떼가 every 초마다, 그 전에 치우면 바로 온다 */
  | { wave: Wave; every: number; last: number }

export interface HordeTable {
  /** 한꺼번에 살아 있는 수의 한도 */
  most: number
  /** 떼가 몇 쪽에서 오나. 한 쪽은 90도 안이다: 1이면 한쪽에서 뭉쳐 오고, 4면 사방에서 온다 */
  sides: 1 | 4
  /** 꽂은 조각의 수마다. 없는 수에는 아무것도 보내지 않는다 (다섯은 큰 몬스터의 자리다) */
  stages: Readonly<Partial<Record<number, Stage>>>
}

/** 책을 낀 뒤 달려오는 첫 무리 (look3d/start.ts 의 FIRST 와 같다: 시험이 본다) */
const NINE: readonly FoeKind[] = ['runner', 'grunt', 'grunt', 'runner', 'grunt', 'shooter', 'grunt', 'runner', 'grunt']
/** 떼를 채우는 여섯. 셋째 조각부터는 그 가운데 하나가 쏘는 놈이다 */
export const PLAIN: readonly FoeKind[] = ['runner', 'grunt', 'grunt', 'runner', 'grunt', 'grunt']
export const MIXED: readonly FoeKind[] = ['runner', 'grunt', 'grunt', 'runner', 'grunt', 'shooter']

const first: Stage = { waves: [{ kinds: NINE, n: 9, east: true }], need: 8 }
const plain = (n: number): Wave => ({ kinds: PLAIN, n })
const mixed = (n: number, dense = false): Wave => ({ kinds: MIXED, n, dense })
const one = (kind: FoeKind): Wave => ({ kinds: [kind], n: 1 })

/** 두 안의 표. 사용자가 고르면 한 벌만 남는다 */
export const HORDES = {
  /** 무엇을 모으고 섞느냐 */
  one: {
    most: 50,
    sides: 4,
    stages: {
      0: first,
      1: { waves: [plain(16), plain(16)], need: 32 },
      2: { waves: [plain(24), one('brute'), plain(25)], need: 50 },
      3: { waves: [mixed(20), mixed(40, true)], need: 60 },
      4: { waves: [mixed(28), one('elite'), mixed(36)], need: 65 },
      6: { wave: mixed(48), every: 8, last: 30 },
    },
  },
  /** 어떻게 움직이느냐까지 */
  two: {
    most: 60,
    sides: 1,
    stages: {
      0: first,
      1: { waves: [plain(24), plain(24)], need: 48 },
      2: { waves: [plain(36), one('brute'), plain(38)], need: 75 },
      3: { waves: [mixed(30), mixed(60, true)], need: 90 },
      4: { waves: [mixed(42), one('elite'), mixed(55)], need: 98 },
      6: { wave: mixed(60), every: 8, last: 30 },
    },
  },
} satisfies Record<string, HordeTable>
