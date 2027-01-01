import { useState, type ReactNode } from 'react';
import { AccessibilityInfo, useWindowDimensions, View } from 'react-native';
import { useTheme } from '../theme';
import { Button } from './Button';
import { Stand } from './Cell';
import { Fold } from './Fade';
import { Tip } from './Tip';
import { finishTip, type TipId } from './tips';

// 絞り込みを教える、一覧の件数の下限。
const MANY = 5;

// 一覧の絞り込み。items は一覧のすべて、none は何も選んでいない欄の値。keep は一覧からなくなった値を「すべて」に戻し（変わらなければ同じものを返す）、apply は絞り込む。
// filter は欄の値で、欄を閉じている間は null。閉じれば必ず元の一覧に戻り、閉じたまま絞り込まれていることはない。
// shown は絞り込んだ一覧、focus は一覧を送る位置（欄の値を変えるたびに先頭へ。欄を開いただけでは送らない）、bar は ListFooter に渡すもの。欄の値は change で変え、reset で欄ごと閉じる。
export function useListFilter<Item, Filter extends object>({ items, none, keep, apply }: {
  items: readonly Item[]; none: Filter; keep: (filter: Filter) => Filter; apply: (filter: Filter) => readonly Item[];
}) {
  const [chosen, setFilter] = useState<Filter | null>(null);
  const filter = chosen && items.length > 0 ? keep(chosen) : null;
  if (filter !== chosen) setFilter(filter);
  const found = (next: Filter | null) => (next ? apply(next) : items);
  const change = (next: Filter | null) => {
    setFilter(next);
    // 選択肢の面が閉じて欄が読まれたあとに、続けて読む。
    AccessibilityInfo.announceForAccessibilityWithOptions(`${found(next && keep(next)).length} 件`, { queue: true });
  };
  return {
    filter, change, shown: found(filter), reset: () => setFilter(null),
    focus: filter && filter !== none ? { key: JSON.stringify(filter) } : undefined,
    bar: { count: items.length, open: filter !== null, onToggle: () => { finishTip('filter'); if (filter) change(null); else setFilter(none); } },
  };
}

// 一覧の画面の下の帯。右端に絞り込みのボタンを置き、「追加」のボタン（add）があれば、その左の残りの幅に並べる。一覧が空なら、絞り込みのボタンは出さない。
// そのすぐ上に、絞り込みの欄（children。null なら閉じる）と、ボタンを指す吹き出しを開き、ボタンの位置は変えない。addTip は「追加」を指す吹き出し。
export function ListFooter({ count, open, onToggle, add, addTip = null, children }: {
  count: number; open: boolean; onToggle: () => void; add?: ReactNode; addTip?: TipId | null; children: ReactNode;
}) {
  const { size, space } = useTheme();
  const { width } = useWindowDimensions();
  const filterable = count > 0;
  return (
    <>
      {/* 開け閉めの途中ではみ出した欄を切る。欄のまわりに広がる台は切らないように、上と左右を台の分だけ広げる。 */}
      <Fold style={{ overflow: 'hidden', marginHorizontal: -space.sm }}>
        {children && (
          <View style={{ paddingTop: space.sm, paddingHorizontal: space.sm, paddingBottom: space.md }}>
            <Stand><View style={{ gap: space.gap }}>{children}</View></Stand>
          </View>
        )}
      </Fold>
      <Tip id={addTip} points="down" at={filterable ? { left: (width - 2 * space.edge - space.gap - size.button) / 2 } : undefined} />
      <Tip id={count >= MANY ? 'filter' : null} points="down" at={{ right: size.button / 2 }} />
      <View pointerEvents="box-none" style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: space.gap }}>
        {add !== undefined && <View style={{ flex: 1 }}>{add}</View>}
        {filterable && (
          <Button label="絞り込み" icon={open ? 'close' : 'filter'} iconOnly tone="surface" accessibilityValue={open ? '開いています' : '閉じています'} onPress={onToggle} style={{ width: size.button }} />
        )}
      </View>
    </>
  );
}
