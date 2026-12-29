import type { ReactNode } from 'react';
import type { BrewConditions } from '@/domain/types';
import { dialStarts } from '@/logic/dial';
import { CellGroup, CellRow } from './Cell';
import { shownConditions, type ConditionField, type Delta } from './conditions';
import { useGear } from './gear';
import { NumberCell } from './NumberCell';

// 抽出条件の数字を、2 列 2 段の組で並べる。器具がなく値もない項目は出さず、段に 1 つだけ残れば幅いっぱいにする。children は組のいちばん上に置く面（総抽出時間）。
// onChange がなければ読むだけになり、面が消える。deltas は提案の動きで、その項目の面の右上に出す。
export function ConditionCells({ conditions, onChange, disabled, deltas, children }: {
  conditions: BrewConditions; onChange?: (field: ConditionField, value: number | null) => void; disabled?: boolean;
  deltas?: Partial<Record<ConditionField, Delta>>; children?: ReactNode;
}) {
  const cells = shownConditions(conditions, useGear()).map(({ field, name, unit, hint }) => (
    <NumberCell key={field} kind={field} label={name} name={name} unit={unit} hint={hint} value={conditions[field]} start={dialStarts[field]}
      onChange={onChange && ((value) => onChange(field, value))} disabled={disabled} delta={deltas?.[field]} />
  ));
  return (
    <CellGroup>
      {children}
      <CellRow>{cells.slice(0, 2)}</CellRow>
      {cells.length > 2 && <CellRow>{cells.slice(2)}</CellRow>}
    </CellGroup>
  );
}
