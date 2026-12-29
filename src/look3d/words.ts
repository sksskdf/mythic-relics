import type { ThorRelicId } from '../data/classes'
import type { EmblemId } from './emblem'

/**
 * 데모의 화면에 적는 말은 여기 있는 것과 유물의 이름(data), 숫자뿐이다: 문장은 쓰지 않는다.
 * 온전한 설명은 화면을 읽어 주는 기기에만 들려준다 (aria-label).
 */
export const WORDS = {
  move: '끌어서 움직이기',
  thor: '토르',
  fallen: '쓰러졌다',
  spring: '샘물',
  heal: '체력 +40%',
  redo: '다시 고르기',
  fight: '다시 싸우기',
  anew: '처음부터',
  bear: '곰',
  book: '지워진 신화',
  level: '레벨',
}

/** 그 단계에서 유물이 하는 일, 열두 자 안으로 */
export const EFFECT: Record<Exclude<EmblemId, ThorRelicId>, (level: number) => string> = {
  mjolnir: (l) => `적 ${2 + l}마리에 번개`,
  megingjord: (l) => `주는 피해 +${30 * l}%`,
  aegis: (l) => `받는 피해 -${12 * l}%`,
  idun: (l) => `치명타 +${6 * l}%`,
  artemis: (l) => `달빛 ${1 + l}줄기`,
  sleipnir: (l) => `이동 속도 +${10 * l}%`,
  hermes: (l) => `이동·공격속도 +${15 * l}%`,
  nike: (l) => `베기 거리 +${12 * l}%`,
}

/** 같은 신화권의 유물이 모이면 붙는 효과 (data/relics.ts 의 SETS) */
export const SET_EFFECT: Record<string, string> = {
  norse2: '공격 속도 +20%',
  norse4: '처치하면 벼락 25%',
  greek2: '초당 체력 +1.5%',
  greek4: '유물 대기 -30%',
}
