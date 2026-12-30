import { themes } from '../../theme/tokens';

const { ring, size, space } = themes.light;

/** 使う豆の行と条件の面を重ねた高さ。 */
export const cardsHeight = size.chooserRow + space.gap + size.card;

/**
 * 用意と計測中の並び。width と height は画面の大きさ、top と bottom は上下の安全な余白、
 * extra は、使う豆の行から下で、標準の高さ（豆の行と条件の面）に加わる高さ（条件の下の文や吹き出し）。
 * 下の帯のボタンの上に条件の面、その上に使う豆の行を置き、円は上端の行との間の残りに収める。
 * diameter は円の直径、top は画面の上端から円の上端まで、body は上端の行の下の余白から、条件の面の下の余白の終わりまでの高さ。
 */
export function timerLayout({ width, height, top, bottom, extra }: { width: number; height: number; top: number; bottom: number; extra: number }) {
  const head = top + space.headerTop + size.touch;
  const button = height - Math.max(bottom, space.gap) - size.button;
  const bean = button - space.gap - cardsHeight - extra;
  const room = bean - head;
  const diameter = Math.max(ring.least, Math.min(ring.diameter, width - 2 * space.edge, room - ring.clearance));
  const under = Math.max(space.md, Math.round((room - diameter) * ring.below));
  return { diameter, top: head + Math.max(space.md, room - diameter - under), body: button - space.gap - head - space.sm };
}
