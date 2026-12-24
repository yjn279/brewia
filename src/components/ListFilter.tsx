import { useState, type ReactNode } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { useTheme } from '../theme';
import { CellGroup } from './Cell';
import { Fold } from './Fade';
import { IconButton } from './Icon';
import { finishTip } from './tips';

// 絞り込みを教える、一覧の件数の下限。
const MANY = 5;

// 一覧の絞り込み。items は一覧のすべて、none は何も選んでいない欄の値。keep は一覧からなくなった値を「すべて」に戻し（変わらなければ同じものを返す）、apply は絞り込む。
// filter は欄の値で、欄を閉じている間は null。閉じれば必ず元の一覧に戻り、閉じたまま絞り込まれていることはない。空の一覧には欄もアイコンも出さない。
// button は上端の行に置くアイコン、shown は絞り込んだ一覧、many は、絞り込みを教えるほど一覧が長いこと。欄の値は change で変え、reset で欄ごと閉じる。
export function useListFilter<Item, Filter extends object>({ items, none, keep, apply }: {
  items: readonly Item[]; none: Filter; keep: (filter: Filter) => Filter; apply: (filter: Filter) => readonly Item[];
}) {
  const [chosen, setFilter] = useState<Filter | null>(null);
  const filterable = items.length > 0;
  const filter = chosen && filterable ? keep(chosen) : null;
  if (filter !== chosen) setFilter(filter);
  const found = (next: Filter | null) => (next ? apply(next) : items);
  const change = (next: Filter | null) => {
    setFilter(next);
    // 選択肢の面が閉じて欄が読まれたあとに、続けて読む。
    AccessibilityInfo.announceForAccessibilityWithOptions(`${found(next && keep(next)).length} 件`, { queue: true });
  };
  return {
    filter, change, shown: found(filter), many: items.length >= MANY,
    reset: () => setFilter(null),
    button: filterable && (
      <IconButton icon={filter ? 'filterOn' : 'filter'} label="絞り込み" value={filter ? '開いています' : '閉じています'} onPress={() => { finishTip('filter'); if (filter) change(null); else setFilter(none); }} />
    ),
  };
}

// 一覧の上に開け閉めする、絞り込みの欄の組。children がなければ閉じる。動く一覧の行に、薄れていく欄が重ならないよう、場所の外は見せない。
export function FilterFields({ children }: { children: ReactNode }) {
  const { space } = useTheme();
  return <Fold style={{ overflow: 'hidden' }}>{children && <View style={{ paddingBottom: space.md }}><CellGroup>{children}</CellGroup></View>}</Fold>;
}
