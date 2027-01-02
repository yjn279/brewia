import type { ReactNode } from 'react';
import { View } from 'react-native';
import type { BrewConditions } from '@/domain/types';
import { dialStarts } from '@/logic/dial';
import { useTheme } from '../theme';
import { CellGroup, CellRow } from './Cell';
import { shownFields, type ConditionField, type Delta } from './conditions';
import { useGear } from './gear';
import { NumberCell } from './NumberCell';

// 抽出条件の数字を、1 枚の面に 2 列で並べる。持っていない道具の欄は、値がなければ出さず、3 欄なら下の段の 1 つが幅いっぱいになる。children はそのすぐ上に置く面（総抽出時間）。
// onChange がなければ読むだけになり、面が消える。commitOnClose は、直接打つ数字を、キーボードを閉じたときに値へ入れる。deltas は提案の動きで、その項目の数字の後ろに差を出す。
export function ConditionCells({ conditions, onChange, disabled, commitOnClose, deltas, children }: {
  conditions: BrewConditions; onChange?: (field: ConditionField, value: number | null) => void; disabled?: boolean; commitOnClose?: boolean;
  deltas?: Partial<Record<ConditionField, Delta>>; children?: ReactNode;
}) {
  const { space } = useTheme();
  const cells = shownFields(useGear(), conditions).map(({ field, name, unit, hint }) => (
    <NumberCell key={field} kind={field} label={name} name={name} unit={unit} hint={hint} value={conditions[field]} start={dialStarts[field]}
      onChange={onChange && ((value) => onChange(field, value))} disabled={disabled} commitOnClose={commitOnClose} delta={deltas?.[field]} />
  ));
  return (
    <View style={{ gap: space.gap }}>
      {children}
      <CellGroup shown={onChange !== undefined} pad={cells.length > 2 ? space.none : space.inset}>
        <CellRow>{cells.slice(0, 2)}</CellRow>
        {cells.length > 2 && <CellRow>{cells.slice(2)}</CellRow>}
      </CellGroup>
    </View>
  );
}
