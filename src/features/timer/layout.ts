import { themes } from '../../theme/tokens';

const { ring, size, space } = themes.light;

/** 使う豆の行（listed ならプリセットの行も）と条件の面を重ねた高さ。rows は条件の面の段の数。 */
export const cardsHeight = (rows: 1 | 2 = 2, listed = false) => size.chooserRow + (listed ? size.chooserRow : 0) + space.gap + (rows === 2 ? size.card : size.condition + 2 * space.inset);

// 画面の大きさと、上下の安全な余白。
type Screen = { width: number; height: number; top: number; bottom: number };

// 上端の行の下端と、下の帯のボタンの上端。
const edges = ({ height, top, bottom }: Screen) => ({ head: top + space.headerTop + size.touch, button: height - Math.max(bottom, space.gap) - size.button });

/**
 * 用意の並び。cards は使う豆の行と条件の面の実際の高さ、below はその下の吹き出しと文の高さ、footerTip は下の帯の吹き出しの高さで、省くと標準の高さ（cardsHeight）だけ。
 * 円は、上端の行の下端と使う豆の行の上端の間の中央に置き、その間に入る大きさにする。
 * diameter は円の直径、top は画面の上端から円の上端まで、card は画面の上端から使う豆の行の上端まで、body は上端の行の下の余白から、本文の終わりまでの高さ。
 */
export function readyLayout(screen: Screen, { rows, listed, cards = 0, below = 0, footerTip = 0 }: { rows?: 1 | 2; listed?: boolean; cards?: number; below?: number; footerTip?: number } = {}) {
  const { head, button } = edges(screen);
  const card = button - space.gap - Math.max(cardsHeight(rows, listed), cards) - below - footerTip;
  const diameter = Math.max(ring.least, Math.min(ring.diameter, screen.width - 2 * space.edge, card - head - ring.clearance));
  const top = head + Math.max(space.md, (card - head - diameter) / 2);
  return { diameter, top, card, body: button - space.gap - head - space.sm };
}

/**
 * 計測中の並び。ready は直前の用意の並びで、円の位置と直径、下の面の上端を引き継ぐ。footerTip は下の帯の吹き出しの高さ。
 * 下の面は本文の終わりまでを占め、高さは size.card を下限にする。足りないときだけ面の上端を上げ、円が面にかかるなら上げるか縮める。
 * shown は下の面が出ていること。出ていなければ下限を持たず、本文は下の帯の吹き出しの分も含めて送らずに収まる。
 * slot は下の面の高さ、middle は投目の予定がない計測の円の上端で、上端の行と下の帯のボタンの中央。
 */
export function runningLayout(screen: Screen, ready: ReturnType<typeof readyLayout>, footerTip: number, shown = true) {
  const { head, button } = edges(screen);
  const end = button - space.gap - footerTip;
  const card = Math.min(ready.card, end - (shown ? size.card : 0));
  const diameter = Math.max(ring.least, Math.min(ready.diameter, card - head - ring.clearance));
  const top = Math.max(head + space.md, Math.min(ready.top, card - space.md - diameter));
  return { diameter, top, card, slot: end - card, middle: head + (button - head - diameter) / 2 };
}
