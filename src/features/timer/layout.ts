import { themes } from '../../theme/tokens';

const { ring, size, space } = themes.light;

/** 使う豆の行と条件の面を重ねた高さ。rows は条件の面の段の数。 */
export const cardsHeight = (rows: 1 | 2 = 2) => size.chooserRow + space.gap + (rows === 2 ? size.card : size.condition + 2 * space.md);

/**
 * 円より下の場所。cards は使う豆の行と条件の面の実際の高さ、below はその下の吹き出しと文の高さ、footerTip は下の帯の吹き出しの高さ。
 * slot は面を置く高さ、extra は timerLayout に渡す高さ。
 * 計測中は目安の累計湯量の面の高さだけを取る。下の帯の吹き出しは、2 段なら面の上の空きに収まるので、円を動かさない。
 * 1 段では空きが狭いので、収まらない分を extra に入れる。
 */
export function timerSpace({ running, rows, cards, below, footerTip }: { running: boolean; rows: 1 | 2; cards: number; below: number; footerTip: number }) {
  const standard = cardsHeight(rows);
  if (running) return { slot: size.card, extra: below + (rows === 1 ? Math.max(0, size.card + footerTip - standard) : 0) };
  return { slot: standard, extra: Math.max(0, cards - standard) + below + footerTip };
}

/**
 * 用意と計測中の並び。width と height は画面の大きさ、top と bottom は上下の安全な余白、
 * rows は条件の面の段の数。extra は、使う豆の行から下で、標準の高さ（豆の行と条件の面）に加わる高さ（条件の下の文や吹き出し）。
 * 下の帯のボタンの上に条件の面、その上に使う豆の行を置き、円は上端の行との間の残りに収める。
 * diameter は円の直径、top は画面の上端から円の上端まで、body は上端の行の下の余白から、条件の面の下の余白の終わりまでの高さ。
 */
export function timerLayout({ width, height, top, bottom, extra, rows }: { width: number; height: number; top: number; bottom: number; extra: number; rows?: 1 | 2 }) {
  const head = top + space.headerTop + size.touch;
  const button = height - Math.max(bottom, space.gap) - size.button;
  const bean = button - space.gap - cardsHeight(rows) - extra;
  const room = bean - head;
  const diameter = Math.max(ring.least, Math.min(ring.diameter, width - 2 * space.edge, room - ring.clearance));
  const under = Math.max(space.md, Math.round((room - diameter) * ring.below));
  return { diameter, top: head + Math.max(space.md, room - diameter - under), body: button - space.gap - head - space.sm };
}
