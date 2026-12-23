import { bellPack } from './bell'
import { body } from './body'
import { bookPack } from './book'
import { thin, type Doll, type Rigged } from './doll'
import { head } from './head'
import { LOOKS } from './heads'

interface Part {
  make: () => Doll
  gather: number
}
/** 얼굴 여덟: head1 ~ head8 */
const heads = Object.fromEntries(LOOKS.map((look, i): [string, Part] => [`head${i + 1}`, { make: () => head(look), gather: 0.013 }]))
/** 주인공의 부품: 빚는 법과, 빚은 뒤 점을 하나로 모으는 칸 크기. 머리도 등짐도 이름만 바꾸면 갈아 끼워진다 */
export const PARTS: Record<string, Part> = {
  ...heads,
  body: { make: body, gather: 0.02 },
  head: heads.head1!,
  book: { make: bookPack, gather: 0.014 },
  bell: { make: bellPack, gather: 0.02 },
}
/** coarse 를 키우면 점을 더 크게 모아 면이 준다 */
export const bakePart = (name: string, coarse = 1): Rigged => thin(PARTS[name]!.make().bake(), PARTS[name]!.gather * coarse)
