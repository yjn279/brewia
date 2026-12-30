import type { Ref } from 'react';
import { View, useWindowDimensions, type HostInstance } from 'react-native';
import type { Pour } from '@/domain/types';
import { pourEndStart, pourWaterStart } from '@/logic/dial';
import { nextPourStep, spokenPour, type PourField, type PourIssue } from '@/logic/pours';
import { formatClock } from '@/logic/timer';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { CellGroup, Divider } from './Cell';
import { NumberCell } from './NumberCell';

type PourTableProps = {
  // pours は 1 投目からの並び。
  pours: readonly Pour[];
  // plan は、読むだけのときに添える 1 投目からの予定。あれば累計湯量の列を出し、まだ注いでいない投目の行を続ける。
  plan?: readonly Pour[];
  // onChange がなければ読むだけになり、面を消し、1 行を「n 投目」として読み上げる。累計湯量の列は、予定があるときだけ出す。注ぎ始めと注ぎ終わりの位置は変わらない。
  onChange?: (index: number, field: PourField, value: number | null) => void;
  disabled?: boolean;
  issue?: PourIssue | null;
  // waterWeight は湯量で、累計湯量の始まりの値を決める。
  waterWeight: number | null;
  // live は計測が進んでいること。いま目安にする 1 行だけを、色で目立たせる。注いでいる投目は強調色にし、注ぎ終わりの予定がなければ強調色の点を出す。注いでいない間は、次に注ぐ予定の行を本文の色にする。数字の大きさ・太さ・位置は変えない。
  live?: boolean;
  // ref は並びの全体。子は、列の名前と投目の 1 行ずつ。
  ref?: Ref<HostInstance>;
};

const names: Record<PourField, string> = { start: '注ぎ始め', end: '注ぎ終わり', water: '累計湯量' };
const NO_PLAN: readonly Pour[] = [];

// 投目の並び。1 枚のまとまりの面に、列の名前と、番号・注ぎ始め・注ぎ終わり・累計湯量の数字を 1 行ずつ並べ、行の間を線で分ける。
// 大きな文字では、投目ごとに 3 つの数字を縦に積み、数字の 1 つずつに名前を出す。
export function PourTable({ pours, plan = NO_PLAN, onChange, disabled, issue, waterWeight, live = false, ref }: PourTableProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  const editable = onChange !== undefined;
  const rows = [...pours, ...plan.slice(pours.length)];
  const waters = rows.map((pour) => pour.water);
  const waiting = live && nextPourStep(pours).phase === 'start';
  const row = (index: number, written: Pour) => {
    const poured = index < pours.length;
    const pouring = live && poured && written.end === null;
    // まだ注ぎ終えていない投目には、いつ、どこまで注ぐかの予定を出す。
    const planned = pouring ? plan[index]?.end ?? null : null;
    const pour = written.end === null ? { ...written, end: planned, water: plan[index]?.water ?? written.water } : written;
    const tone = editable ? 'text' : pouring ? 'accent' : waiting && index === pours.length ? 'text' : 'textMuted';
    const cell = (field: PourField, start: number) => (
      <NumberCell kind={field === 'water' ? 'pourWater' : 'pourTime'} variant="number" label={`${index + 1} 投目の${names[field]}${field === 'water' ? '' : 'の時刻'}`}
        name={stacked ? names[field] : undefined} unit={field === 'water' ? 'g' : field === 'end' && planned !== null ? '予定' : undefined} value={pour[field]} start={start} required={field === 'start'}
        onChange={onChange && ((value) => onChange(index, field, value))} disabled={disabled} tone={tone} error={issue?.index === index && issue.field === field ? issue.spoken : undefined} />
    );
    const column = !stacked && { flex: 1 };
    return (
      <View key={index} accessible={!editable} accessibilityRole={editable ? undefined : 'text'} accessibilityLanguage="ja-JP"
        accessibilityLabel={editable ? undefined : `${index + 1} 投目${poured ? '' : 'の予定'}`} accessibilityValue={editable ? undefined : { text: planned === null ? spokenPour(pour) : `${spokenPour({ ...pour, end: null })}、注ぎ終わりの予定 ${formatClock(planned)}` }}
        style={{ flexDirection: 'row', alignItems: stacked ? 'flex-start' : 'stretch' }}>
        {(!stacked || index > 0) && <Divider />}
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: theme.size.pourNumber, minHeight: theme.size.touch, justifyContent: 'center', paddingLeft: theme.space.lg }}>
          <AppText variant="number" tone={editable ? 'textMuted' : tone}>{index + 1}</AppText>
        </View>
        <View style={{ flex: 1, flexDirection: stacked ? 'column' : 'row' }}>
          <View style={column}>{cell('start', pour.start)}</View>
          <View style={column}>
            {pouring && planned === null ? (
              <View style={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: theme.size.pourInset, paddingVertical: plan.length > 0 ? theme.space.sm : theme.space.none }}>
                <View style={{ width: theme.size.liveDot, height: theme.size.liveDot, borderRadius: theme.radius.full, backgroundColor: theme.colors.accent }} />
              </View>
            ) : cell('end', pourEndStart(pour.start, rows[index + 1]?.start ?? null))}
          </View>
          <View style={column}>{(editable || index < plan.length) && cell('water', pourWaterStart(waters, index, waterWeight))}</View>
        </View>
      </View>
    );
  };
  return (
    <CellGroup shown={editable}>
      <View ref={ref}>
        {!stacked && (
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
            style={{ flexDirection: 'row', paddingLeft: theme.size.pourNumber, paddingTop: theme.space.sm, paddingBottom: theme.space.xs }}>
            {(['start', 'end', 'water'] as const).map((field) => (
              <AppText key={field} variant="caption" tone="textMuted" style={{ flex: 1, paddingLeft: theme.size.pourInset }}>{field === 'water' && !editable && plan.length === 0 ? '' : names[field]}</AppText>
            ))}
          </View>
        )}
        {rows.map((pour, index) => row(index, pour))}
      </View>
    </CellGroup>
  );
}
