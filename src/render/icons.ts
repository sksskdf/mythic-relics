import { IMG_URL } from './assets'

/** 유물·제단 강화·묶음 효과의 그림 (src/assets/img/icon/*.png, 24×24) */
export const RELIC_ICON: Record<string, string> = {
  mjolnir: 'relic_mjolnir',
  megingjord: 'relic_megingjord',
  aegis: 'relic_aegis',
  hermes: 'relic_hermes',
  gungnir: 'relic_gungnir',
  apollo: 'relic_apollo',
  fenrir: 'relic_fenrir',
  trident: 'relic_trident',
  brisingamen: 'relic_brisingamen',
  medusa: 'relic_medusa',
  draupnir: 'relic_draupnir',
  artemis: 'relic_artemis',
  sleipnir: 'relic_sleipnir',
  idun: 'relic_idun',
  kronos: 'relic_kronos',
  nike: 'relic_nike',
  huginn: 'relic_huginn',
  hephaestus: 'relic_hephaestus',
  loki: 'relic_loki',
  hades: 'relic_hades',
  heal: 'relic_heal',
  norse: 'relic_emb_norse',
  greek: 'relic_emb_greek',
}
export const UPGRADE_ICON: Record<string, string> = { str: 'magicweapon', vit: 'helmet', agi: 'upgrade', fth: 'amulet', start: 'ring', choice: 'luckupgrade', reroll: 'counter' }

/** 그림 이름 또는 유물 id → 주소 */
export function iconUrl(id: string): string {
  return IMG_URL[`icon/${RELIC_ICON[id] ?? id}`] ?? ''
}
