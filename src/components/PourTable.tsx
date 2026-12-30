import { View, useWindowDimensions } from 'react-native';
import type { Pour } from '@/domain/types';
import { pourEndStart, pourWaterStart } from '@/logic/dial';
import { spokenPour, type PourField, type PourIssue } from '@/logic/pours';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { CellGroup, Divider } from './Cell';
import { NumberCell } from './NumberCell';

type PourTableProps = {
  // pours は 1 投目からの並び。
  pours: readonly Pour[];
  // onChange がなければ、面を消して読むだけになり、1 行を「n 投目」として読み上げる。数字の位置は変わらない。
  onChange?: (index: number, field: PourField, value: number | null) => void;
  disabled?: boolean;
  issue?: PourIssue | null;
  // waterWeight は湯量で、累計湯量の始まりの値を決める。
  waterWeight: number | null;
};

const names: Record<PourField, string> = { start: '注ぎ始め', end: '注ぎ終わり', water: '累計湯量' };

// 投目の並び。1 枚のまとまりの面に、列の名前と、番号・注ぎ始め・注ぎ終わり・累計湯量の数字を 1 行ずつ並べ、行の間を線で分ける。
// 大きな文字では、投目ごとに 3 つの数字を縦に積み、数字の 1 つずつに名前を出す。
export function PourTable({ pours, onChange, disabled, issue, waterWeight }: PourTableProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  const editable = onChange !== undefined;
  const waters = pours.map((pour) => pour.water);
  const row = (index: number, pour: Pour) => {
    const cell = (field: PourField, start: number) => (
      <NumberCell kind={field === 'water' ? 'pourWater' : 'pourTime'} variant="number" label={`${index + 1} 投目の${names[field]}${field === 'water' ? '' : 'の時刻'}`}
        name={stacked ? names[field] : undefined} unit={field === 'water' ? 'g' : undefined} value={pour[field]} start={start} required={field === 'start'}
        onChange={onChange && ((value) => onChange(index, field, value))} disabled={disabled} error={issue?.index === index && issue.field === field ? issue.spoken : undefined} />
    );
    const column = !stacked && { flex: 1 };
    return (
      <View key={index} accessible={!editable} accessibilityRole={editable ? undefined : 'text'} accessibilityLanguage="ja-JP"
        accessibilityLabel={editable ? undefined : `${index + 1} 投目`} accessibilityValue={editable ? undefined : { text: spokenPour(pour) }}
        style={{ flexDirection: 'row', alignItems: stacked ? 'flex-start' : 'stretch' }}>
        {(!stacked || index > 0) && <Divider />}
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: theme.size.pourNumber, minHeight: theme.size.touch, justifyContent: 'center', paddingLeft: theme.space.lg }}>
          <AppText variant="number" tone="textMuted">{index + 1}</AppText>
        </View>
        <View style={{ flex: 1, flexDirection: stacked ? 'column' : 'row' }}>
          <View style={column}>{cell('start', pour.start)}</View>
          <View style={column}>{cell('end', pourEndStart(pour.start, pours[index + 1]?.start ?? null))}</View>
          <View style={column}>{cell('water', pourWaterStart(waters, index, waterWeight))}</View>
        </View>
      </View>
    );
  };
  return (
    <CellGroup shown={editable}>
      <View>
        {!stacked && (
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
            style={{ flexDirection: 'row', paddingLeft: theme.size.pourNumber, paddingTop: theme.space.sm, paddingBottom: theme.space.xs }}>
            {(['start', 'end', 'water'] as const).map((field) => (
              <AppText key={field} variant="caption" tone="textMuted" style={{ flex: 1, paddingLeft: theme.size.pourInset }}>{names[field]}</AppText>
            ))}
          </View>
        )}
        {pours.map((pour, index) => row(index, pour))}
      </View>
    </CellGroup>
  );
}
