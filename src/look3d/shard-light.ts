import type { At, Airborne, FistFace, GrowView } from '../game/fist-cue'
import { PAIRS, type ShardGod, type ShardId } from '../game/shards'

/** 성장(#304)의 빛깔과 그림의 꼴. 주먹의 빛 · 땅의 조각 · 책 · 끝의 쪽을 그리는 손이 이 꼴로 만든다. 사건과 규칙의 꼴은 game/fist-cue.ts 에 있다 */

/** 유물의 빛깔 (marks.ts 의 Hue). 다섯 모두 이야기 영상(story/screen.ts 의 HUE)의 것이다: 사용자가 확정한 열다섯 장이 그 영상에서 나왔다. 짧은 영상의 아이기스는 이보다 짙은 파랑이었다 */
export const LIGHT: Readonly<Record<ShardId, readonly [number, number, number]>> = {
  mjolnir: [2.2, 1.35, 0.35],
  megingjord: [2.3, 0.85, 0.2],
  aegis: [0.16, 0.5, 2.5],
  nike: [1.7, 1.8, 2],
  hermes: [0.75, 1.75, 0.16],
}
/** 신의 빛깔: 책의 왼쪽에 앉는 유물의 것이다 */
export const GOD_LIGHT: Readonly<Record<ShardGod, (typeof LIGHT)[ShardId]>> = { thor: LIGHT[PAIRS.thor[0]], athena: LIGHT[PAIRS.athena[0]], hermes: LIGHT[PAIRS.hermes[0]] }
/** 지금 어느 신인가: 책이 신이 됐거나, 책이 없는 판(지금의 데모)에서 토르가 됐다 */
export const godNow = (run: { readonly fist: { readonly god: ShardGod | null } | null; hasClass(id: 'thor'): boolean }): ShardGod | null => run.fist?.god ?? (run.hasClass('thor') ? 'thor' : null)

// ===== 2-3. 그림의 꼴 =====
// 만드는 꼴은 지금의 것과 같다: 빛은 gods.ts 처럼 new …(painter, land), HUD 의 것은 book-menu.ts 처럼 new …(before)

/** 이번 장의 화면: 규칙의 자리를 땅의 미터로 옮기는 셈, 한가운데, 보이는 넓이의 반. hud.draw 가 받는 넷을 묶은 것이다 */
export interface Framing {
  at(x: number, y: number): { x: number; z: number }
  cx: number
  cz: number
  half: { x: number; z: number }
}
/** 그려진 몸이 선 데 (feel.ts 의 Stand 와 같은 꼴) */
export interface Stand {
  x: number
  y: number
  z: number
  yaw: number
}
export interface Picture {
  /** 남은 빛을 다 치운다: 다시 일어설 때, 처음부터 할 때 */
  clear(): void
  /** 검은 화면 동안 한 번 그려 보고 치운다. 처음 쓰는 판과 글자가 싸움 중에 빚어지지 않게 */
  rehearse(on: boolean): void
}
/** 주먹의 빛이 읽는 만큼의 Run. 진짜 Run 이 그대로 들어맞고, 점검 페이지는 clipAt 의 것으로 흉내 낸다 */
export interface FistRun {
  readonly hero: At
  readonly foes: readonly Airborne[]
  readonly fist: Pick<FistFace, 'book' | 'god' | 'air'> | null
}
/** src/look3d/fist-light.ts · god-light.ts. shown 은 feel.ts 가 이번 장에 보이기로 한 사건이다 (gods.update 가 받는 그것) */
export interface FistPicture extends Picture {
  update(run: FistRun, shown: readonly { type: string }[], dt: number): void
  draw(run: FistRun, body?: Stand): void
}
/** 소리와 땅의 울림은 내놓기만 한다. 트는 것은 night.ts 다 (본보기: intro/gift.ts 의 sounds) */
export interface Noise {
  readonly sounds: [cue: string, rate: number][]
  /** 이번 장에 화면을 흔들 세기 (0에서 1) */
  readonly quake: number
}
/** src/look3d/shard-ground.ts. chest 는 그려진 큰 몬스터의 가슴이다 (foes.ts 의 core 가 준다. 없으면 null). back 은 그 몸을 깊이로 물려 그린 거리 (미터) */
export interface GroundPicture extends Picture, Noise {
  update(shown: readonly { type: string }[], view: GrowView, dt: number): void
  draw(eye: Framing, chest: { x: number; y: number; z: number; back?: number } | null): void
}
/** src/look3d/shard-book.ts */
export interface BookPicture extends Picture, Noise {
  /** HUD 의 책이 서던 자리에 넣는 것 */
  readonly root: unknown
  /** 얼마나 보이나 (0에서 1) */
  show(k: number): void
  update(shown: readonly { type: string }[], view: GrowView, dt: number): void
  draw(eye: Framing): void
  /** 그 칸이 화면의 어디에 있나 (화면의 점). 화살표와 글이 비켜 간다 */
  slot(seat: number): { x: number; y: number; size: number }
}
/** src/look3d/last-pages.ts */
export interface PagesPicture {
  readonly root: unknown
  open(gods: readonly ShardGod[]): void
  update(dt: number): void
  close(): void
  readonly done: boolean
}
