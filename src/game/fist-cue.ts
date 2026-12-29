import type { ShardGod, ShardId, Seated } from './shards'

/**
 * 성장(#304, 답 1)에서 규칙 · 그림 · 한 판의 세 손이 주고받는 꼴. 화면을 모른다. run.ts 는 여기서 이름만 들인다.
 * 값은 data/fist.ts, 그림의 꼴은 look3d/shard-light.ts, 규칙이 없어도 그려 보고 시험할 수 있는 정해진 장면은 dev/fist-clips.ts 와 dev/grow-clips.ts 에 있다.
 * 규칙의 원문은 답 1의 글이다. 원문에 없어 여기서 채운 것에는 「빈 데」라고 적었다.
 *
 * 그림이 기대도 되는 것 다섯.
 *   1. 때는 규칙이 센다. 사건은 그 일이 일어나는 걸음에 나오고, 그림은 또 늦추지 않는다 (0초에 오는 것과, 주먹에 쓰러진 놈의 성장 사건만 다르다: 2장의 「한 걸음 안의 차례」)
 *   2. 사건이 먼저고, 거기 적힌 차례대로 hit 과 kill 이 바로 뒤따른다
 *   3. 옛 이름(bolt · ring · thunder, src 'storm')은 다시 쓰지 않는다: 옛 그림과 땅 짚는 몸짓이 딸려 온다
 *   4. 자리는 모두 터진 순간의 것이다. 그 뒤 놈이 움직여도 빛은 그 자리에 남는다
 *   5. ghost 는 미리 나가는 주먹이다: 반쯤 비치고, hit 도 kill 도 뒤따르지 않는다
 *
 * 길이는 규칙의 단위(19.2 = 1m), 각은 atan2(dy, dx)의 라디안, 때는 초다. +y 는 화면 아래쪽(땅의 +z)이다.
 */

/** 꽂은 차례대로 이어 터지는 셋. 메긴교르드와 니케는 차례에 끼지 않고 주먹을 바꾼다 */
export type ChainId = 'mjolnir' | 'aegis' | 'hermes'
/** 그 유물의 조각을 몇 개 모았나 (1부터). part 와 섞지 않으려고 이름이 다르다 */
export type Pieces = 1 | 2 | 3
/** 사건에 싣는 자리: 숫자 둘. 살아 있는 것의 자리(At)와 꼴로 가른다 */
export type Spot = readonly [x: number, y: number]
export interface At {
  x: number
  y: number
}

// ===== 2. 꼴 =====

/** 맞은 놈과, 맞기 바로 앞에 그 발밑이 있던 자리. hit 사건에는 누가 맞았는지가 없어 여기 싣는다. dead 는 이 맞음으로 쓰러졌나. 뒤따르는 hit 은 맞고 밀린 뒤의 자리라(run.ts 의 hurtFoe 가 3을 민 다음 사건을 낸다) 이것과 3까지 다르다. 덩치와 정예의 몸은 그 사건 뒤에 이 자리로 돌아와 있다 */
export interface Struck {
  id: number
  x: number
  y: number
  dead: boolean
}
/** 유물에 맞은 hit 의 src. 니케의 옆 주먹은 주먹이라 'slash' 그대로다: feel.ts 가 팔이 닿을 때까지 미룬다 */
export type FistSrc = 'fistBolt' | 'fistRing' | 'fistArc' | 'fistGod'

/** 이어 터지는 유물 하나. 터지는 그 걸음에 나온다: 그림은 또 늦추지 않는다 */
export interface FistBurst {
  type: 'fistBurst'
  /** 몇 번째 주먹의 것인가 (1부터) */
  punch: number
  relic: ChainId
  pieces: Pieces
  /** 이 주먹에서 몇째로 터졌나 (0부터), 모두 몇인가. 책이 같은 차례로 빛난다 */
  turn: number
  of: number
  /** 벼락은 그놈의 발밑, 고리는 58까지 당긴 가운데 (미리 나가는 고리는 당기지 않은 그놈의 자리다), 신발은 주인공의 자리 */
  x: number
  y: number
  /** 벼락과 고리는 주먹이 나간 쪽, 되부른 것(echo)이면 나에게서 그놈 쪽, 신발은 앞의 호가 뻗은 쪽 */
  a: number
  /** 고리의 반지름. 벼락과 신발은 0이다 */
  r: number
  /** 이 유물이 터진 놈. 떠 있으면 벼락은 그 높이에서 떨어지고, 고리와 호는 땅에 그린다(맞는 넓이라서다). 내 둘레에서 터진 고리만 null 이다 */
  from: number | null
  /** a 쪽 반만 있는 고리인가 */
  half: boolean
  /** 비어 있을 수 있다: 이미 쓰러진 놈에게서 터진 벼락은 빛만 있다 */
  hits: Struck[]
  /** 그림이 더한 것: 벼락이 건너간 줄. 건너간 차례대로다 */
  hops: { id: number; from: Spot; to: Spot }[]
  /** 신발의 호: 앞, 셋째 조각이면 등 뒤까지. stop 은 호를 멈춘 놈이고 r 은 거기까지의 길이다 */
  arcs: { a: number; r: number; stop: number | null }[]
  /** 지워진 탄의 자리 */
  wiped: Spot[]
  /** 니케의 셋째 조각이 다시 부른 첫 유물이다 */
  echo: boolean
  /** 미리 나가는 주먹이다: 반쯤 비치고, hit 도 kill 도 뒤따르지 않는다 */
  ghost: boolean
}
/** 니케의 옆 주먹. 주먹과 같은 걸음에 나온다. sides 는 두 주먹의 한가운데 쪽이고, 양옆이 비어 앞의 놈을 한 번 더 쳤으면(again) 비어 있다 */
export interface FistSides {
  type: 'fistSides'
  punch: number
  pieces: Pieces
  x: number
  y: number
  r: number
  sides: number[]
  again: boolean
  hits: Struck[]
  ghost: boolean
}
export type FistEvent =
  | FistBurst
  | FistSides
  /** 메긴교르드에 맞아 난다. (dx, dy)는 길이 1. 가는 동안의 자리는 run.fist.air 에서 읽는다 */
  | { type: 'fistToss'; punch: number; id: number; x: number; y: number; dx: number; dy: number; dead: boolean }
  /** 떨어져 눕는다 (by 가 null), 날아온 by 에 부딪혀 넘어진다 */
  | { type: 'fistFall'; id: number; by: number | null; x: number; y: number }
  /** 옆 주먹에 쓰러뜨려 체력의 몫 amt 가 돌아왔다. 주먹 하나에 한 번이고, 자리는 쓰러진 놈 가운데 나에게 가장 가까운 놈의 것이다: fistSides 의 hits 에 적힌, 맞기 바로 앞의 자리다 (그림이 더한 것: 주인공의 자리는 그림이 이미 안다) */
  | { type: 'fistHeal'; x: number; y: number; amt: number }
  /**
   * 신의 힘. 마지막 유물의 맞음 바로 뒤, 같은 걸음.
   * whole 은 그림이 더한 것: 책이 찬 뒤 온 화면에 한 번이다. (x, y)는 주인공이고 r 은 0, hits 는 화면 안의 놈 모두다. 뻗은 팔의 뒤를 비우는 데는 바로 앞 swing 의 a 를 쓴다
   */
  | { type: 'fistGod'; punch: number; god: ShardGod; x: number; y: number; r: number; whole: boolean; hits: Struck[] }
  /** 미리 나가는 주먹이 시작됐다: swing 대신이다. 넓어진 날(메긴교르드)은 r 로 그린다 */
  | { type: 'fistPeek'; id: ShardId; x: number; y: number; a: number; r: number }

/** 나는 중이거나 누워 있다 (Foe 에 더할 칸). t 는 난 시간(0.25에 머문다. 부딪혀 넘어진 놈은 처음부터 0.25), lie 는 누운 뒤의 시간이고 나는 중이면 null */
export interface Air {
  dx: number
  dy: number
  t: number
  lie: number | null
}
/** run.fist.air: 나는 몸과 누운 몸. 이미 쓰러져 run.foes 에서 빠진 몸도 여기에는 있다 (hp 가 0) */
export interface Airborne {
  id: number
  x: number
  y: number
  hp: number
  air?: Air
}
/**
 * 큰 몬스터가 가슴에 박고 온 조각 (Foe 에 더할 칸). 그림이 더한 것: foes.ts 는 이 칸이 있는 놈을 유물을 지닌 정예의 몸으로, 1.7배로 세운다. 확정한 11번이 그렇다(film.ts:573).
 * relic 이나 gift 를 빌리지 않는다: 쓰러질 때 옛 유물을 떨구고, 토르의 번개가 딸려 온다
 */
export interface Core {
  id: ShardId
  part: number
}

/*
 * 한 걸음 안의 차례
 *   주먹이 나간 걸음    swing → 맞은 놈마다 hit · kill → fistSides → 그 hit · kill → fistHeal
 *   FIST_GUESS.first 뒤 fistToss 들 → 첫 fistBurst → 그 hit · kill → echo 인 fistBurst → 그 hit · kill
 *   그다음 0.12초마다   fistBurst → 그 hit · kill. 마지막이면 이어서 fistGod → 그 hit · kill
 * - kill 은 늘 그 hit 바로 뒤다. swing 은 주먹 하나에 한 번이다
 * - 0초에 오는 fistSides 와 fistHeal 은 그림이 늦춘다: 옆 날은 주먹의 날과 같이 0.045초 뒤, 체력의 빛은 팔이 닿는 0.08초에 그린다 (feel.ts 의 DRAWN · REACHED).
 *   fistBurst · fistToss · fistFall · fistGod 는 받은 그때 그린다. 규칙이 이미 기다린 것이라 또 늦추면 두 번 늦어진다
 * - 주먹에 쓰러진 놈의 rimGain · bigDown 은 그림이 그 kill 과 함께 0.08초 늦춘다. rimFull 과 떨군 하나의 shardRise 는 아직 안 나온 그것들과 함께 나온다 (feel.ts)
 * - 메긴교르드의 첫 조각은 swing.r 이 66이 되는 것이 전부다. 책은 swing 에서 메긴교르드와 니케의 그림을 빛낸다
 * - 옛 ring · bolt · thunder 와 src 'storm' 은 다시 쓰지 않는다: 옛 그림과 땅 짚는 몸짓이 딸려 온다
 */

/*
 * 한 주먹의 셈. 주먹을 세는 손(src/game/fist.ts)이 그대로 옮긴다. 원문에 없는 것은 (빈 데)라고 적었다.
 * 거리는 몸의 가운데로 잰다. 주먹만 지금처럼 몸의 반지름을 더해 잰다. 「나」는 그 걸음의 주인공이다.
 * 가깝다 · 멀다 · 붐빈다는 그 유물이 터지는 걸음의 자리로 잰다. 붐비는 것은 그놈 둘레 39에 살아 있는 놈의 수다: 자기도, 나는 놈도 살았으면 센다.
 *
 * 0초, 주먹
 *   - 지금의 베기 그대로다. 닿는 거리는 40, 메긴교르드가 있으면 66이고 그때 40보다 바깥은 피해의 절반이다. 휘두르기 시작하는 거리도 같다
 *   - 덩치와 정예(data/fist.ts 의 HEAVY)는 조각이 하나라도 든 책의 주먹에 밀리다가 40 + 몸의 반지름에서 멎는다: 넓어지지 않은 주먹이 닿는 데다. 맞는 걸음에 옮겨지는 1과 3(run.ts 의 hurtFoe)까지 합쳐서 재고,
 *     맞기 앞에 이미 그 밖이면 안 밀린다. 그래서 66에서 맞기 시작한 큰 놈도 제 걸음으로 들어온 뒤로는 온몫을 맞는다. 빈 책이면 지금의 베기 그대로 밀린다 (#388)
 *   - 그 주먹의 책 · 피해 · 맞은 놈을 여기서 붙든다. 뒤의 유물은 모두 이것으로 센다 (빈 데)
 * 0초, 니케
 *   - 양옆으로 하나씩: 주먹이 덮는 데의 바로 바깥 한쪽 72도에서 143도까지다 (빈 데). 등 뒤는 빈다. 거리와 바깥의 절반은 그 주먹과 같고, 피해는 그 주먹의 strong(니케) 배다
 *   - 양옆이 다 비었을 때만 앞의 가장 가까운 놈을 한 번 더 친다
 *   - 앞을 한 번 더 칠 때의 바깥 절반은 주먹에 3 밀린 뒤의 자리로 잰다 (빈 데). 덩치와 정예는 금에서 멎은 뒤의 자리다: 온몫으로 맞은 큰 놈은 한 번 더도 온몫이다
 *   - 앞의 놈이 주먹에 다 쓰러졌으면 한 번 더 칠 놈이 없다: again 은 거짓이고 양옆의 날만 낸다 (빈 데)
 *   - 옆 주먹도 (앞을 한 번 더 친 것도) 맞은 놈을 주먹처럼 5의 힘으로 바깥으로 민다. 치명타는 없다 (빈 데). 덩치와 정예는 안 밀린다
 *   - 둘째 조각부터 옆 주먹에 (앞을 한 번 더 친 것도) 쓰러진 놈이 있으면 체력 2%가 돌아온다. 몇이 쓰러져도 한 번이다
 * 0.08초 (빈 데: 팔이 닿는 때), 첫 유물
 *   - 메긴교르드 둘째의 날아가기가 먼저다
 *   - 첫 유물이 주먹이 맞힌 가장 가까운 놈에게서 터진다. 잎은 뺀다. 잎뿐이면 잎이다. 아이기스면 내 둘레 56이다
 *   - 니케 셋째: 옆 주먹이 맞힌 놈 하나에게서 첫 유물이 같은 때에 한 번 더 터진다 (echo). 잎부터 빼고(잎뿐이면 잎이다), 첫 유물에 아직 안 맞은 가장 가까운 놈이다. 모두 이미 맞았으면 그냥 가장 가까운 놈이다: 그놈은 또 맞지 않고 둘레의 안 맞은 놈만 맞는다 (빈 데).
 *     옆 주먹에 쓰러진 놈도 친다: 아직 안 맞은 놈이라, 가장 가까우면 쓰러진 자리에서 되부른다. 첫 유물이 97 밖이라 안 터졌으면 되부르지도 않는다 (빈 데)
 *     아이기스면 그놈 둘레 39이고 가운데는 여기서도 58까지 당긴다. 반 고리는 그놈 쪽 반이다
 * 0.20초와 0.32초, 다음 유물
 *   - 앞 유물이 닿은 놈 가운데 하나에게서 터진다: 나에게서 58 안이고, 둘레 39에 산 놈이 가장 많은 놈. 같으면 나에게 가까운 놈, 그것도 같으면 먼저 난 놈 (빈 데)
 *   - 58 안에 없으면 나에게 가장 가까운 놈. 고리의 가운데는 나에게서 58까지 당긴다. 97 밖의 놈은 고르지 않고, 고를 놈이 없으면 그 유물은 안 터진다
 *   - 앞 유물이 아무에게도 안 닿았으면 (이미 쓰러진 놈에게서 터진 벼락) 앞 유물이 터진 그놈, 내 둘레의 고리였으면 주먹이 맞힌 가장 가까운 놈이다 (빈 데)
 *   - 「앞 유물이 닿은 놈」은 그 유물에 맞은 놈 모두다: 벼락이 건너간 놈, 등 뒤의 호에 맞은 놈, 되부른 유물에 맞은 놈까지
 *   - 고를 놈이 없어 안 터진 유물은 건너뛴다. 그다음 유물은 제때에, 그 앞에 터진 유물을 보고 고른다
 *   - 쓰러진 놈이면 쓰러진 자리, 나는 놈이면 그때 몸이 있는 자리다. 잎은 맞기는 하되 자리로는 고르지 않는다. 잎만 맞았으면 잎에게서 터진다 (빈 데)
 * 묠니르
 *   - 거리가 똑같은 두 놈이면, 옮겨 갈 먼 놈은 먼저 난 놈이고 줄은 벼락이 떨어진 놈에게서 먼 놈으로 먼저 간다 (빈 데)
 *   - 그놈, 그리고 그놈에게서 65 안이고 나에게서 90 안인 놈 가운데 가장 먼 0 · 1 · 3. 먼 것은 나에게서가 아니라 벼락이 떨어진 그놈에게서 잰다. 그놈이 이미 쓰러졌으면 벼락의 빛만 그 자리에 떨어지고, 옮겨 가는 것은 그대로다
 *   - 줄(hops)은 앞의 놈에게서 가장 가까운 놈으로 한 놈씩 이어 달린다: 확정한 8번 그림(src/look3d/grow.ts 의 사슬)이 그렇다
 * 아이기스
 *   - 하나면 주먹이 나간 쪽 반만 (그놈은 늘 맞는다: 가운데가 58로 당겨져 한가운데가 아니어도 그렇다. 반의 금은 고리의 가운데를 지나고 a 와 직각이다), 둘이면 온 고리, 셋이면 고리 안의 탄을 지운다: 그 탄은 이 걸음부터 아무도 다치게 하지 않는다
 *   - 맞은 놈을 나에게서 바깥으로 민다 (FIST_GUESS.push). 나는 놈과 덩치와 정예는 밀지 않는다
 * 신발
 *   - 나에게서 그놈 쪽으로 90, 한쪽 각은 FIST_GUESS.arcHalf. 하나면 처음 닿은 놈에서 멈추고, 둘이면 다 꿰뚫고, 셋이면 등 뒤로도 하나 나간다
 * 메긴교르드
 *   - 둘째: 그 주먹과 옆 주먹에 맞은 작은 놈이 나에게서 바깥으로 0.25초에 38.4를 고르게 난다. 그 주먹에 쓰러진 몸도 난다. 벽에서 멈추고, 성소 둘레의 금 앞에서도 멈춘다 (성소가 밀어내지 않는 첫 싸움 동안은 벽뿐이다: run.first). 떨어져 0.4초 눕는다 (빈 데). 벌써 나는 중인 놈은 겹쳐 날지 않는다
 *   - 셋째: 나는 몸에 닿은 (두 반지름의 합) 작은 놈도 넘어져 0.4초 눕는다. 피해는 없다 (빈 데)
 *   - 덩치 · 큰 덩치 · 수호자 · 큰 몬스터 · 잎은 날지도 넘어지지도 않는다 (빈 데). 나는 몸과 누운 몸은 걷지도 벼르지도 치지도 않는다
 *   - 주인공이 나는 몸이나 누운 몸에 붙어 있어도 탄에 안 맞는다 (blows.ts 의 pressed). 떼에 파묻히면 탄이 몸에 가려 안 보여서 둔 규칙이고, 떠 있는 몸도 가린다 (빈 데)
 * 신의 힘
 *   - 신이 됐고 지난 것에서 5초가 지났으면, 이 주먹에서 마지막으로 터진 유물의 맞음 바로 뒤에 그 자리에서 터진다. 신발이면 겨눈 놈의 자리다. 가운데를 나에게서 33 안으로 당긴다
 *   - 반지름 64, 주먹의 4배, 세 신이 같다. 미는 힘은 지금 천둥의 것(FIST_GUESS.godPush)이고 나에게서 바깥으로 민다. 덩치와 정예는 안 밀린다. 튀는 번개는 없다 (빈 데)
 *   - 책에서 마지막 차례의 유물이 터지는 걸음에만 나온다: 그것이 안 터졌으면 5초를 쓰지 않고 다음 주먹으로 미룬다. 유물이 하나뿐이라 되부른 것이 뒤따라도 자리는 되부르지 않은 처음 것의 자리다 (빈 데)
 *   - whole(half) 를 부른 뒤의 첫 주먹은 닿는 놈이 없어도 화면 안의 가장 가까운 놈 쪽으로 나가고, 0.08초에 화면 안의 놈 모두가 4배를 맞는다. 이것이 첫 신의 힘이다: 여기서부터 5초를 센다 (빈 데). 밀지 않는다: 치기만 한다
 *   - 그 주먹에서 보통 신의 힘은 안 나온다. 닿은 놈이 있으면 옆 주먹과 유물은 여느 주먹처럼 나가고, 0.08초에는 첫 유물과 되부른 것이 먼저, 온 화면이 뒤다 (빈 데)
 *   - 그 주먹이 겨눈 놈에게 안 닿았으면, 옆에 닿는 놈이 있어도 옆 주먹과 유물은 안 나간다 (빈 데)
 * 모두에
 *   - 한 주먹에서 같은 유물은 한 놈을 한 번만 친다. 니케가 다시 부른 것도 같은 유물이고, 이미 맞은 놈은 없는 셈 치고 고른다. 유물이 다르면 또 친다
 *   - 유물은 치명타도 난수도 없다. 주먹의 치명타는 Rules.plain 이 0으로 둔다. 작은 놈이 맞을 때마다 3 밀리는 것(run.ts 의 hurtFoe)은 그대로다
 *   - 덩치와 정예는 유물과 옆 주먹과 신의 힘에 맞아도 맞기 앞의 자리 그대로다: hurtFoe 가 옮기는 1과 3도 되돌린다. 밀려나면 서서 치거나 못 넘는 선 앞에 선 주인공이 따라붙지 못한다 (#388)
 *   - 다음 주먹이 먼저 나가도 앞 주먹의 유물은 제때 터진다. 주인공이 쓰러지면 기다리던 것을 버린다
 *   - 누운 놈도 맞고, 메긴교르드 둘째에 또 맞으면 다시 난다. 양옆이 비어 앞을 한 번 더 친 주먹은 첫 유물을 되부르지 않는다 (빈 데)
 * 미리 나가는 주먹 (peek)
 *   - 지금 책에 그 조각을 더한 책으로, 준 놈에게서 위의 차례대로 사건만 낸다. swing 대신 fistPeek 이 나오고 팔은 안 움직이고 아무도 다치거나 밀리지 않는다
 *   - 58과 97, 벼락의 90의 한도를 따르지 않는다. 고리도 당기지 않고 그놈의 자리에서 터진다: 그때 놈들은 99.8 밖으로 밀려나 있고, 원문이 「닿는 거리 밖이라도 터진다」고 했다
 *   - 니케는 양옆이 비어도 양옆의 날을 보인다. 앞을 한 번 더 치지 않는다
 */

/** 땅에 솟은 조각 하나. near 는 1.5m 안인가, hold 는 집히기까지 머문 몫 (0에서 1) */
export interface RiseSpot {
  id: ShardId
  part: number
  x: number
  y: number
  hold: number
  near: boolean
}
/** 조각과 책의 모습. 매 걸음 읽는다 */
export interface GrowView {
  phase: 'away' | 'rise' | 'up' | 'sink'
  /** 이 대목에 들어선 뒤 흐른 초. 땅의 것과 책의 자국이 같은 박자로 빛날 때(6번의 솟은 조각, 11번의 가슴) 둘 다 이것으로 센다 */
  t: number
  /** 솟은 셋. 큰 몬스터가 떨군 것이면 하나. 하나를 집으면 남은 둘이 'sink' 로 남는다 */
  spots: readonly RiseSpot[]
  /** 신이 되는 순간에만 자리가 바뀐다 */
  seats: readonly Seated[]
  /** 오른쪽 쪽에 크게 비칠 유물: 첫 유물의 짝이고, 신이 된 뒤에는 그 신의 다른 유물(자리 3의 것)이다. 빈 책이면 없다 */
  mate: ShardId | null
  /** 테두리가 찬 몫. 고르는 동안과 숨은 동안에는 1이고, 꽂히면 0이 된다. 마지막 조각을 기다리는 동안은 0이다: 11번 그림의 책은 테두리가 비어 있다 */
  rim: number
  level: number
  god: ShardGod | null
  /** 큰 몬스터와 가슴에 박힌 조각. 책에 하나 남은 빈칸이 같은 박자로 빛난다 */
  big: { id: number; shard: ShardId; part: number; hp: number } | null
}
export type GrowEvent =
  | { type: 'shardRise'; again: boolean; spots: RiseSpot[] }
  /** left 는 가라앉는 것들: 안 집어서 셋 다, 또는 하나를 집고 남은 둘 */
  | { type: 'shardSink'; left: ShardId[] }
  /** 집었다: fly 초 뒤에 seat 에 꽂힌다. 여섯째의 seat 은 다섯이 앉고 남은 한 칸이다. 신이 되면 bookGod 의 seats 로 다시 앉는다 */
  | { type: 'shardTake'; id: ShardId; part: number; seat: number; x: number; y: number; fly: number }
  | { type: 'shardSet'; id: ShardId; part: number; seat: number }
  /** 쓰러진 놈의 빛이 테두리로 간다. rim 은 더한 뒤의 몫 */
  | { type: 'rimGain'; x: number; y: number; rim: number }
  | { type: 'rimFull'; level: number }
  /**
   * 책이 찼다. seats 는 다시 앉은 자리다. 온 화면의 벼락은 여기가 아니라 뒤따르는 fistGod 의 whole 이다.
   * god 이 null 이면 신이 되지 못한 책이다 (그림이 더한 것): 세상도 서지 않고 whole 도 뒤따르지 않는다
   */
  | { type: 'bookGod'; god: ShardGod | null; seats: Seated[]; x: number; y: number }
  | { type: 'bigCome' | 'bigGone' | 'bigDown'; id: number; x: number; y: number }
  /**
   * 끝의 세 쪽이 넘어간다. lit 이면 된 신이다. 판이 끝난 뒤의 것이라 규칙은 내지 않는다: LastPages 가 open 한 번에 스스로 넘기고,
   * 정해진 편(「끝의 세 쪽」)만 넘어갈 때를 이것으로 적어 시험이 견준다
   */
  | { type: 'bookPage'; god: ShardGod; lit: boolean }
export type GrowCue = FistEvent | GrowEvent

// ===== 2-1. 규칙의 칸과 손잡이 =====

/** run.ts 의 Rules 에 더하는 칸 둘. 둘 다 안 넣으면 지금 게임과 같다 */
export interface GrowRules {
  /**
   * 책의 유물이 주먹에서 터진다 (run.fist 가 생긴다). 책이 비어 있으면 켜도 끈 것과 같다.
   * 안의 둘은 재는 판에서만 바꾼다. gap: 유물 사이의 시간. together: 차례 없이 모두 0.08초에, 주먹이 맞힌 가장 가까운 놈 하나에게서. 그놈은 주먹마다 한 번, 첫 유물이 터지기 앞에 고른다 (첫 유물인 아이기스만 내 둘레). 미리 나가는 주먹에도 듣는다
   */
  shards?: { gap?: number; together?: boolean }
  /** 조각 말고는 세지지 않는 판: 구슬 · 정예의 장비 · 유적과 신단 · 상자가 없고, 주먹의 치명타와 저절로 차는 체력이 0이다. 수호자의 유물과 장비, 유물을 지닌 정예의 유물은 그대로 나온다 */
  plain?: boolean
}
/** run.ts 의 Run 에 더하는 손잡이 셋. 한 판의 흐름만 돌리고, 아무도 안 돌리면 지금과 같다 */
export interface GrowDials {
  /** 적이 나오고 움직이는 시간에만 곱한다 (spawn 과 moveFoes: 몬스터 · 탄 · 벼르기). 1보다 작은 동안에는 체력이 1 밑으로 안 내려간다 */
  slow: number
  /** 켜 둔 동안 잎 떼의 시계가 멈춘다: 큰 몬스터는 홀로 온다 */
  hush: boolean
  /** 지난 시간이 t 에 닿는 첫 걸음에 f 를 부른다. run.ts 의 later 와 달리 넣은 그 걸음의 dt 를 세지 않는다: 세면 유물이 팔보다 한 장 먼저 터진다. slow 를 따르지 않고, 주인공이 쓰러지면 비운다 */
  after(t: number, f: () => void): void
}
/** run.fist. Rules.shards 가 없으면 null 이다 */
export interface FistFace {
  /** 꽂은 차례. 한 판의 흐름이 조각이 꽂히는 걸음에 새 목록을 넣는다 */
  book: readonly ShardId[]
  /** 여섯 칸이 찬 책이 되는 신 (shards.ts 의 godOf). 신의 빛깔이 걸린 그림은 모두 run.fist?.god ?? (run.hasClass('thor') ? 'thor' : null) 하나를 읽는다 */
  readonly god: ShardGod | null
  /** 나는 몸과 누운 몸 */
  readonly air: readonly Airborne[]
  /** 미리 나가는 주먹. from 은 화면 안의 가장 가까운 놈: 화면을 아는 쪽이 고른다 */
  peek(id: ShardId, from: Airborne): void
  /** 다음 주먹이 온 화면에 친다. half 는 화면에 보이는 넓이의 반 (규칙의 길이) */
  whole(half: At): void
}

// ===== 2-2. 한 판 =====

/**
 * 한 판의 대목.
 *   fight 떼와 싸우며 테두리를 채운다 / pick 셋이 솟아 있다 / hidden 가라앉은 것을 기다린다
 *   titan 큰 몬스터를 기다리거나 싸운다 / last 떨어진 마지막 조각을 꽂으러 간다 / flood 책이 찬 뒤 세 곱의 떼 / sage 터가 열렸다
 */
export type Stage = 'fight' | 'pick' | 'hidden' | 'titan' | 'last' | 'flood' | 'sage'
export interface GrowNow extends GrowView {
  stage: Stage
  /** 이 대목에 남은 초: 다시 솟기까지, 큰 몬스터가 오기까지, 떼가 끝나기까지. 셀 것이 없으면 null */
  left: number | null
  /** 화면이 온 시간에 곱하는 빠르기. 꽂은 뒤 첫 주먹의 0.39초 동안만 0.25고 나머지는 1이다. 규칙은 이것을 모른다 */
  pace: number
  /** 이 판에서 된 신. 끝의 세 쪽이 읽는다 */
  gods: readonly ShardGod[]
}
/** src/game/growth.ts 의 Growth. 데모의 하루(start.ts 의 Night)가 하나 들고 run.step 바로 뒤에 부른다. 사건은 run.events 에 넣는다 */
export interface GrowFace {
  readonly now: GrowNow
  step(dt: number, half: At): void
  /** 쓰러진 뒤 다시 일어설 때 돌려놓을 것을 적어 두고 되돌린다 */
  save(): unknown
  load(from: unknown): void
  /** 큰 화살표가 가리킬 데: 가장 가까운 몬스터, 큰 몬스터, 떨어진 마지막 조각. 셋이 솟아 있는 동안에는 null 이다 (짧은 화살표 셋이 대신한다) */
  readonly goal: At | null
}
