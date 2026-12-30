import type { Ref } from 'react';
import { View, useWindowDimensions, type HostInstance } from 'react-native';
import type { Pour } from '@/domain/types';
import { pourEndStart, pourWaterStart } from '@/logic/dial';
import { nextPourStep, spokenPour, type PourField, type PourIssue } from '@/logic/pours';
import { formatClock } from '@/logic/timer';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { CellRow } from './Cell';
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
  // live は計測が進んでいること。注いでいる投目は、番号と注ぎ始めと、どこまで注ぐか（予定の累計湯量）を強調色にし、注ぎ終わりの予定がなければ強調色の点を出す。
  // 注いでいない間は、次に注ぐ予定の行だけを濃く太くする。どちらも、いま目安にする数字だけを大きくする。
  live?: boolean;
  // ref は並びの全体。子は、列の名前と投目の 1 行ずつ。
  ref?: Ref<HostInstance>;
};

const names: Record<PourField, string> = { start: '注ぎ始め', end: '注ぎ終わり', water: '累計湯量' };
const NO_PLAN: readonly Pour[] = [];

// 投目の並び。左に番号、列の名前の下に注ぎ始め・注ぎ終わり・累計湯量の数字を 1 行ずつ並べる。
// 大きな文字では、投目ごとに 3 つの数字を縦に積み、面の 1 つずつに名前を出す。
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
    const endTarget = pouring && plan[index]?.end != null ? formatClock(plan[index].end) : null;
    // まだ注ぎ終えていない投目には、どこまで注ぐかの予定を出す。
    const pour = written.end === null ? { ...written, water: plan[index]?.water ?? written.water } : written;
    const look = pouring ? 'live' : poured ? undefined : waiting && index === pours.length ? 'next' : 'plan';
    const strong = look === 'live' || look === 'next';
    // 離れた所からも読む数字。注いでいる間はどこまで注ぐか、注いでいない間は次にいつ、どこまで注ぐか。
    const targets: readonly PourField[] = look === 'live' ? ['water'] : look === 'next' ? ['start', 'water'] : [];
    const cell = (field: PourField, start: number) => (
      <NumberCell kind={field === 'water' ? 'pourWater' : 'pourTime'} variant={targets.includes(field) ? 'target' : 'number'} label={`${index + 1} 投目の${names[field]}${field === 'water' ? '' : 'の時刻'}`}
        name={stacked ? names[field] : undefined} unit={field === 'water' ? 'g' : undefined} value={pour[field]} start={start} required={field === 'start'}
        onChange={onChange && ((value) => onChange(index, field, value))} disabled={disabled} look={look} error={issue?.index === index && issue.field === field ? issue.spoken : undefined} />
    );
    const top = index === 0 || stacked ? theme.radius.outer : theme.radius.none;
    const bottom = index === rows.length - 1 || stacked ? theme.radius.outer : theme.radius.none;
    return (
      <View key={index} accessible={!editable} accessibilityRole={editable ? undefined : 'text'} accessibilityLanguage="ja-JP"
        accessibilityLabel={editable ? undefined : `${index + 1} 投目${poured ? '' : 'の予定'}`} accessibilityValue={editable ? undefined : { text: endTarget ? `${spokenPour(pour)}、注ぎ終わりの予定 ${endTarget}` : spokenPour(pour) }}
        style={{ flexDirection: 'row', alignItems: stacked ? 'flex-start' : 'stretch', gap: theme.space.hair }}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: theme.size.pourNumber, minHeight: theme.size.touch, justifyContent: 'center', paddingLeft: theme.space.lg }}>
          <AppText variant="number" tone={look === 'live' ? 'accent' : look === 'next' ? 'text' : 'textMuted'} style={strong && { fontWeight: theme.typography.label.fontWeight }}>{index + 1}</AppText>
        </View>
        <View style={{ flex: 1, overflow: 'hidden', borderTopLeftRadius: top, borderTopRightRadius: top, borderBottomLeftRadius: bottom, borderBottomRightRadius: bottom }}>
          <CellRow>
            {cell('start', pour.start)}
            {endTarget ? (
              <View style={{ flexGrow: 1, justifyContent: 'center', paddingLeft: theme.size.pourInset }}>
                {stacked && <AppText variant="caption" tone="textMuted">{names.end}</AppText>}
                <AppText variant="number" tone="accent" numberOfLines={1} adjustsFontSizeToFit style={{ fontWeight: theme.typography.label.fontWeight }}>
                  {endTarget} 予定
                </AppText>
              </View>
            ) : pouring ? (
              <View style={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: theme.size.pourInset, paddingVertical: plan.length > 0 ? theme.space.sm : theme.space.none }}>
                <View style={{ width: theme.size.liveDot, height: theme.size.liveDot, borderRadius: theme.radius.full, backgroundColor: theme.colors.accent }} />
              </View>
            ) : cell('end', pourEndStart(pour.start, rows[index + 1]?.start ?? null))}
            {editable || index < plan.length ? cell('water', pourWaterStart(waters, index, waterWeight)) : null}
          </CellRow>
        </View>
      </View>
    );
  };
  return (
    <View ref={ref} style={{ gap: stacked ? theme.space.sm : theme.space.hair }}>
      {!stacked && (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={{ flexDirection: 'row', gap: theme.space.hair, marginLeft: theme.size.pourNumber + theme.space.hair, paddingBottom: theme.space.xs }}>
          {(['start', 'end', 'water'] as const).map((field) => (
            <AppText key={field} variant="caption" tone="textMuted" style={{ flex: 1, paddingLeft: theme.size.pourInset }}>{field === 'water' && !editable && plan.length === 0 ? '' : names[field]}</AppText>
          ))}
        </View>
      )}
      {rows.map((pour, index) => row(index, pour))}
    </View>
  );
}
